/* js/save.js —— 由 index.html 拆分，原行 7161–7670 */
'use strict';

import { MINERALS } from './anim/minerals.js';
import { MONSTERS } from './anim/monsters.js';
import { EQUIPMENT } from './anim/equipment.js';

/* === 7.存档 === */
/* 浏览器本地存档：localStorage 单档位，键名 CONFIG.SAVE.KEY（farm_save_v1）
 *
 * 存档结构（版本 CONFIG.SAVE.VERSION）：
 * {
 *   v    : 1,                        // 存档版本号（对不上会提示并可选择重置）
 *   at   : 1730000000000,            // 保存时刻（时间戳）
 *   seed : 20240613,                 // 地图种子（读档时按它重新生成底图）
 *   player : {x, y},                 // 位置
 *   gold, stamina, staminaMax, canWater, canLevel, hotSel,
 *   time  : {day, min, hold},        // 第几天 / 从 6:00 起过的分钟 / 2:00 停留计时
 *   weather : 'sun',                 // 天气 id
 *   map   : {"x,y": 地块类型},          // 只存与初始生成不同的格子（diff）
 *   crops : [{x,y,type,stage,grown,watered,mature,dead}],   // 只存有作物的格
 *   buildings : [{type,x,y,slots:[{id,n}]}],                 // 建造物（木箱带储物）
 *   roads : ["x,y"],                 // 石板路（叠加层）
 *   inv   : [{slot,id,n}]            // 背包（只存有物品的格）
 * }
 *
 * 读档流程：按 seed 重新生成底图 → 叠加 map 的 diff → 还原其余状态。
 * 底图 diff 是省体积的关键：整张 64×64 地图要 ~8KB，改 20 格只要几百字节。 */
window.baseMap = new Uint8Array(MAP_W*MAP_H);   /* 初始生成的底图（用来算 diff） */
window.lastSaveBytes = 0;                      /* 最近一次存档的字节数 */
window.sessionActive = false;                  /* 本次会话是否已开始（标题界面没选之前不覆盖旧档） */

/* 把当前地图记成"底图" */
function snapshotBaseMap(){ baseMap.set(map); }

/* 地图 diff：只记录与底图不同的格子 */
function mapDiff(){
  const d = {};
  const C = CONFIG.TOWN;
  for(let i=0;i<map.length;i++){
    if(map[i] === baseMap[i]) continue;
    const y = (i / MAP_W) | 0;
    /* 第 24 轮：小镇是静态结构，不进存档；第 40 轮起只有当前地图是小镇时才跳过城镇带 */
    if(typeof currentMap !== 'undefined' && currentMap === 'valley' && y >= C.ROW && y <= C.END_ROW) continue;
    d[(i % MAP_W) + ',' + y] = map[i];
  }
  return d;
}
/* 把 diff 叠回地图（读档时用） */
function applyMapDiff(diff){
  if(!diff || typeof diff !== 'object') return 0;
  const C = CONFIG.TOWN;
  let n = 0;
  for(const k in diff){
    const p = k.split(',');
    const x = +p[0], y = +p[1];
    if(!(x >= 0 && y >= 0 && x < MAP_W && y < MAP_H)) continue;
    if(typeof currentMap !== 'undefined' && currentMap === 'valley' && y >= C.ROW && y <= C.END_ROW) continue;    /* 城镇带：只认静态结构 */
    setTile(y*MAP_W+x, diff[k] | 0);
    n++;
  }
  return n;
}
/* 背包面板里"拎在手上"的物品先放回背包，免得存档时丢东西 */
function stowHeld(){
  if(!held) return;
  const h = held; held = null;
  if(typeof h.from === 'number' && h.from >= 0 && h.from < inv.length && !inv[h.from])
    inv[h.from] = {id:h.id, n:h.n};
  else addItem(h.id, h.n);
}
/* 生成一份存档数据（纯 JSON 对象） */
function serializeState(){
  stowHeld();
  const _worldMap = (typeof currentMap !== 'undefined') ? currentMap : 'farm';
  if(_worldMap !== 'farm' && typeof worldUseArrays === 'function') worldUseArrays('farm');
  const cs = [];
  for(let i=0;i<crops.length;i++){
    const c = crops[i];
    if(!c) continue;
    const c0 = {x:(i % MAP_W), y:((i / MAP_W) | 0), type:c.type, stage:c.stage|0,
             grown:c.grown|0, watered:!!c.watered, mature:!!c.mature, dead:!!c.dead};
    if(c.fastDay) c0.fast = c.fastDay | 0;      /* 第 17 轮：播种祭的加速标记（只有非 0 才写） */
    if(c.irr) c0.irr = 1;                       /* 第 20 轮：铱质洒水器加速标记（只有 true 才写） */
    if(c.fert) c0.f = c.fert | 0;                /* 肥料等级 */
    if(c.a) c0.a = c.a | 0;                     /* 第 23 轮：经过天数（用来算浇水完整度） */
    if(c.rc) c0.rc = 1;                         /* 第 23 轮：第几轮结果（番茄可再收） */
    cs.push(c0);
  }
  const rs = [];
  for(let i=0;i<roads.length;i++) if(roads[i]) rs.push((i % MAP_W) + ',' + ((i / MAP_W) | 0));
  const out = {
    v: CONFIG.SAVE.VERSION,
    at: Date.now(),
    seed: CONFIG.SEED,
    farm: farmType,                 /* 第 37 轮：农场类型（旧存档没有 → 标准农场） */
    split: 1,                       /* 第 40 轮：农场 / 小镇已经是两张独立地图 */
    world: { map: _worldMap, player: { x: player.x, y: player.y } },
    player: (window.farmhouseActive && typeof farmhouseSavePos === 'function' && farmhouseSavePos())
      ? farmhouseSavePos() : {x: player.x, y: player.y},
    gold: gold,
    stamina: stamina,
    staminaMax: staminaMax,
    sb: staminaBonus | 0,          /* 永久体力上限加成（古老雕像奖励） */
    mb: (typeof mineSave === 'function') ? mineSave() : 1,   /* 矿井最深纪录（电梯楼层解锁） */
    mc: (typeof mineClaimedSerialize === 'function') ? mineClaimedSerialize() : [],   /* 已领取的矿工宝箱层数 */
    sk: (typeof skillSerialize === 'function') ? skillSerialize() : null,             /* 五项技能经验 / 职业 */
    tl: (typeof toolLevelSerialize === 'function') ? toolLevelSerialize() : null,     /* 工具等级（铜 / 钢 / 金） */
    rom: (typeof marriageSerialize === 'function') ? marriageSerialize() : null,      /* 恋爱 / 求婚 / 婚姻 */
    eq: (typeof equipSerialize === 'function') ? equipSerialize() : null,              /* 戒指 / 靴子装备 */
    joja: (typeof jojaSerialize === 'function') ? jojaSerialize() : null,              /* Joja 会员 */
    bus: (typeof travelSerialize === 'function') ? travelSerialize() : null,            /* 巴士修理状态 */
    casino: (typeof casinoSerialize === 'function') ? casinoSerialize() : null,         /* 赌场：俱乐部卡 / 齐币 / 任务 */
    jojaDev: (typeof jojaDevSerialize === 'function') ? jojaDevSerialize() : null,      /* Joja 社区发展项目 */
    canWater: canWater,
    canLevel: canLevel,
    hotSel: hotSel,
    time: {day: clock.day, min: clock.min, hold: clock.hold},
    weather: weather.id,
    map: mapDiff(),
    crops: cs,
    buildings: buildings.filter(b => !b.preset).map(b => {     /* 第 25 轮：镇上的家具是静态配置，不存档 */
      const o = {type:b.type, x:b.tx, y:b.ty,
        slots: b.slots ? b.slots.map(s => s ? {id:s.id, n:s.n} : null) : null};
      const fw = (typeof footW === 'function') ? footW(b) : 1;
      const fh = (typeof footH === 'function') ? footH(b) : 1;
      if(fw > 1 || fh > 1){ o.w = fw; o.h = fh; }   /* 第 38 轮：保存多格占地 */
      if(b.type === 'maker' || b.type === 'stove' || (typeof isMachineType === 'function' && isMachineType(b.type))){                 /* 加工设备：剩余时间 + 产出槽 */
        if(b.job) o.j = {r:b.job.rid, t:Math.max(0, Math.round(b.job.left))};
        if(b.out && b.out.length) o.o = b.out.map(s => ({id:s.id, n:s.n}));
      }
      if(b.pond && b.pond.fish) o.p = {f:b.pond.fish, d:b.pond.day | 0};
      if(b.mill && b.mill.out) o.m = {r:b.mill.ready | 0, o:b.mill.out};
      return o;
    }),
    roads: rs,
    inv: inv.map((s,i)=> s ? {slot:i, id:s.id, n:s.n} : null).filter(Boolean),
    /* 第 12 轮新增（可选字段，老存档没有也能读）：新手引导进度 + 静音状态 */
    tut: {step:tut.step|0, moved:Math.round(tut.moved), tilled:tut.tilled|0,
          sown:tut.sown|0, slept:!!tut.slept},
    snd: audioMuted ? 1 : 0,
    ih: interactHintsOn ? 1 : 0,   /* 第 22 轮：交互按键提示开关 */
    vol: volLevel | 0,             /* 第 28 轮：音量档位 0~100（默认 100） */
    fc: fcQueue.join(','),         /* 第 28 轮：未来天气预报队列（紧凑字符串，~40 字节） */
    opt: optionsToSave(),          /* 第 29 轮：界面缩放 / 减少动画 / FPS / 网格 / 调试日志 */
    /* 第 13 轮新增：居民好感度 / 当日已送礼标记 / 解锁状态（紧凑结构） */
    npc: npcSerialize(),
    /* 第 14 轮新增：图鉴（两个位掩码，8 位鱼 + 3 位采集物，固定 30 字节左右） */
    dex: {f: dexState.f.slice(), g: dexState.g >>> 0, m: dexState.m.slice(),
          c: dexState.c.slice(), a: dexState.a.slice(), mo: dexState.mo.slice(), eq: dexState.eq.slice()},
    /* 第 15 轮新增：动物（类型 / 棚舍归属 / 好感 / 喂食 / 产出 / 成长 / 位置） */
    animals: animalSerialize(),
    pet: (typeof petSerialize === 'function') ? petSerialize() : null,
    bundle: (typeof bundleSerialize === 'function') ? bundleSerialize() : null,
    outfit: (typeof wardrobeSerialize === 'function') ? wardrobeSerialize() : null,
    room: (typeof roomSerialize === 'function') ? roomSerialize() : null,
    /* 第 16 轮新增：委托板（信誉 / 当日委托 / 进行中）+ 紧凑数组 */
    quest: questSerialize(),
    /* 第 17 轮新增：节日（渔获赛积分 / 当天日期 / 已领奖标记 / 横幅已弹标记） */
    fest: festivalSerialize(),
    /* 第 18 轮新增：统计（16 个数字的紧凑数组）+ 成就（一个 32 位掩码） */
    st: statsSerialize(),
    ach: achSerialize(),
    /* 第 19 轮新增：成品食用次数（每天限 3 次） */
    eat: makerEatSerialize(),
    /* 第 20 轮新增：雇工 / 采集箱累计 / 乌鸦事件记录 / 结算标记（紧凑结构） */
    end: endgameSerialize(),
    /* 第 21 轮新增：一次性教学提示的已读位掩码（最多 5 位） */
    tp: tipsSerialize(),
    /* 第 23 轮新增：土壤肥力 + NPC 来访状态（来访人 / 已评分 / 已提示） */
    soil: Math.round(soilFert),
    vs: visitSerialize(),
    museum: (typeof museumSerialize === 'function') ? museumSerialize() : [],
    hm: (typeof worldDailySerialize === 'function') ? worldDailySerialize() : [],
    sec: (typeof worldSecretSerialize === 'function') ? worldSecretSerialize() : null,
    /* P0：信箱 / 电视 / 食谱学习 + 发货箱隔夜队列 */
    mail: (typeof mailSerialize === 'function') ? mailSerialize() : null,
    ship: (typeof shippingSerialize === 'function') ? shippingSerialize() : null,
    /* P1：农舍改建 / 孩子 / 冰箱 / 地窖 */
    house: (typeof houseSerialize === 'function') ? houseSerialize() : null
  };
  if(_worldMap !== 'valley' && typeof worldUseArrays === 'function') worldUseArrays(_worldMap);
  return out;
}
/* 读入一份存档数据（覆盖当前状态） */
function deserializeState(d){
  if(!d || typeof d !== 'object') return false;
  try{
    if(typeof currentMap !== 'undefined' && currentMap !== 'farm' && window.MAP_WORLD && MAP_WORLD.farm)
      worldUseArrays('farm');
    /* 地图：按存档里的种子 + 农场类型重新生成农场底图，再叠加 diff */
    const seed = (typeof d.seed === 'number') ? d.seed : CONFIG.SEED;
    const ft = (typeof d.farm === 'string' && CONFIG.GEN.FARM_TYPES.LIST[d.farm]) ? d.farm : CONFIG.GEN.FARM_DEFAULT;
    const oldCombined = d.split !== 1;
    let savedMap = (d.world && d.world.map) ? d.world.map : 'farm';
    if(oldCombined){
      /* 旧档：农场 + 小镇在同一张 valley 地图。只有存档确实停在 valley 时，
       * 才按玩家位置判断是新农场还是小镇；其它探索地图尊重原地图 id。 */
      if(!d.world || !d.world.map || d.world.map === 'valley'){
        const py = d.player ? d.player.y : 0;
        savedMap = (py >= CONFIG.TOWN.ROW * TILE) ? 'valley' : 'farm';
      }
    }
    if(window.MAP_WORLD){
      delete MAP_WORLD.farm;
      delete MAP_WORLD.valley;
    }
    const farmCell = (x, y) => !oldCombined || y < CONFIG.TOWN.ROW;
    genMap(seed, ft);
    currentMap = 'farm';
    mapDisplayName = MAP_DEFS.farm ? MAP_DEFS.farm.name : '农场';
    snapshotBaseMap();
    let mapDiffData = d.map;
    if(oldCombined && mapDiffData && typeof mapDiffData === 'object'){
      const f = {};
      for(const k in mapDiffData){
        const y = +String(k).split(',')[1];
        if(y >= 0 && y < CONFIG.TOWN.ROW) f[k] = mapDiffData[k];
      }
      mapDiffData = f;
    }
    applyMapDiff(mapDiffData);
    /* 作物 */
    crops.fill(null);
    if(Array.isArray(d.crops))
      for(const c of d.crops){
        if(!c) continue;
        const x = c.x|0, y = c.y|0;
        if(x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
        if(!farmCell(x, y)) continue;
        if(!cropDef(c.type)) continue;
        const nc = {type:c.type, stage:c.stage|0, grown:c.grown|0,
                            watered:!!c.watered, mature:!!c.mature, dead:!!c.dead};
        if(c.fast) nc.fastDay = Math.max(0, c.fast | 0);   /* 第 17 轮：播种祭加速标记 */
        if(c.irr) nc.irr = 1;                              /* 第 20 轮：铱质洒水器加速标记 */
        if(c.f) nc.fert = c.f | 0;                         /* 肥料等级 */
        if(c.a) nc.a = c.a | 0;                            /* 第 23 轮：经过天数 */
        if(c.rc) nc.rc = 1;                                /* 第 23 轮：第几轮结果 */
        crops[y*MAP_W+x] = nc;
      }
    /* 建造物 + 石板路 */
    buildings = [];
    buildIndex.fill(-1);
    roads = new Uint8Array(MAP_W*MAP_H);
    if(Array.isArray(d.buildings))
      for(const b of d.buildings){
        if(!b || (!buildRecipe(b.type) && b.type.indexOf('furn_') !== 0)) continue;
        const x = b.x|0, y = b.y|0;
        if(x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
        if(!farmCell(x, y)) continue;
        const r = buildRecipe(b.type);
        /* 第 38 轮：新档直接读占地；旧档按配方默认占地扩张，
         * 扩不开（周边有树 / 作物 / 别的建筑）就退回 1×1，保证旧档一定能读。 */
        let fw = 1, fh = 1;
        if(b.type.indexOf('furn_') !== 0 && r){
          const def = (typeof recipeFootprint === 'function') ? recipeFootprint(r) : [1,1];
          const wantW = (b.w|0) > 0 ? Math.min(6, b.w|0) : def[0];
          const wantH = (b.h|0) > 0 ? Math.min(6, b.h|0) : def[1];
          if(wantW > 1 || wantH > 1){
            const ok = (typeof buildFootprintOK === 'function') &&
                       !buildFootprintOK(x, y, wantW, wantH, r);
            if(ok){ fw = wantW; fh = wantH; }
          }
        }
        const nb = {type:b.type, tx:x, ty:y, w:fw, h:fh};
        if(b.type === 'chest' || b.type === 'autobox'){   /* 第 20 轮：自动采集箱复用同一套格子 */
          const cap = (b.type === 'autobox') ? CONFIG.ENDGAME.AUTOBOX.SLOTS : CONFIG.BUILD.CHEST_SLOTS;
          nb.slots = new Array(cap).fill(null);
          if(Array.isArray(b.slots))
            for(let k=0;k<nb.slots.length && k<b.slots.length;k++){
              const s = b.slots[k];
              if(s && CONFIG.ITEMS[s.id]) nb.slots[k] = {id:s.id, n:s.n|0};
            }
        }
        if(b.type === 'maker' || b.type === 'stove' || (typeof isMachineType === 'function' && isMachineType(b.type))){                 /* 恢复剩余时间与产出槽 */
          nb.job = null; nb.out = [];
          if(b.j && typeof b.j === 'object'){
            const rd = recipeDef(b.j.r);
            if(rd){
              const total = rd.hours * 60;
              nb.job = {rid:rd.id, left:clamp(Number(b.j.t) || 0, 0, total), total:total};
            }
          }
          if(Array.isArray(b.o))
            for(const s of b.o){
              if(!s || !CONFIG.ITEMS[s.id]) continue;
              if(nb.out.length >= CONFIG.RECIPE.OUT_SLOTS) break;
              const n = s.n | 0;
              if(n > 0) nb.out.push({id:s.id, n:n});
            }
          if(nb.job && nb.job.left <= 0) makerFinish(nb, true);   /* 存档时刚好做完 → 读档即完成 */
        }
        if(b.p && typeof b.p === 'object' && CONFIG.ITEMS[b.p.f]) {
          nb.pond = { fish: b.p.f, day: Math.max(0, b.p.d | 0) };
        }
        if(b.m && typeof b.m === 'object' && CONFIG.ITEMS[b.m.o]) {
          nb.mill = { ready: Math.max(0, b.m.r | 0), out: b.m.o };
        }
        buildings.push(nb);
        if(typeof indexOneBuilding === 'function') indexOneBuilding(nb, buildings.length - 1);
        else if(nb.type.indexOf('furn_') !== 0) buildIndex[y*MAP_W+x] = buildings.length - 1;
      }
    if(typeof rebuildBuildIndex === 'function') rebuildBuildIndex();   /* 第 38 轮：整块占地重建索引 */
    /* 第 40 轮：先登记农场状态，再单独生成小镇（镇上的家具是静态配置，不进存档） */
    if(typeof worldRegisterFarmState === 'function') worldRegisterFarmState();
    if(typeof worldCreateTownState === 'function') worldCreateTownState(seed);
    if(Array.isArray(d.roads))
      for(const k of d.roads){
        const p = String(k).split(',');
        const x = +p[0], y = +p[1];
        if(x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && farmCell(x, y)) roads[y*MAP_W+x] = 1;
      }
    /* 切到存档所在的地图（农场 / 小镇 / 其它探索地图） */
    if(savedMap === 'valley'){
      worldUseArrays('valley');
      currentMap = 'valley';
      mapDisplayName = MAP_DEFS.valley.name;
    }else if(savedMap === 'farm' || !MAP_WORLD[savedMap]){
      worldUseArrays('farm');
      currentMap = 'farm';
      mapDisplayName = MAP_DEFS.farm.name;
    }else{
      const wp = (d.world && d.world.player) || d.player || { x: SPAWN.x*TILE, y: SPAWN.y*TILE };
      worldActivate(savedMap, Math.floor(wp.x / TILE), Math.floor(wp.y / TILE), true);
    }
    /* 玩家 / 背包 / 时间 / 天气 */
    if(d.player){ player.x = d.player.x; player.y = d.player.y; }
    if(typeof farmhouseForceExit === 'function') farmhouseForceExit();
    /* 第 25 轮：存档正好停在门格上 → 挪到门另一头（不然会卡在门里） */
    {
      const dtx = Math.floor(player.x/TILE), dty = Math.floor(player.y/TILE);
      const dr = townDoorAt(dtx, dty);
      if(dr){ player.x = (dr.to.x + 0.5)*TILE; player.y = (dr.to.y + 0.5)*TILE; }
    }
    /* 第 26 轮：城镇的墙变薄了 → 老存档里玩家可能正好停在新墙里 → 挪到街上 */
    if(typeof currentMap !== 'undefined' && currentMap === 'valley'){
      const ptx = Math.floor(player.x/TILE), pty = Math.floor(player.y/TILE);
      const mt = map[pty*MAP_W+ptx];
      if(mt === T.WALL_FRONT || mt === T.WALL_BACK){
        const bb = townBuildingAt(ptx, pty);
        const dx = bb ? bb.x + CONFIG.TOWN.DOOR_DX : CONFIG.TOWN.LIST[0].x + CONFIG.TOWN.DOOR_DX;
        player.x = (dx + 0.5)*TILE;
        player.y = ((bb ? ((bb.row || CONFIG.TOWN.ROOM_ROW) - 1) : CONFIG.TOWN.STREET_ROW) + 0.5)*TILE;
      }
    }
    /* 第 42 轮：旧档 / 异常存档的玩家坐标可能落在水里 / 墙里 / 地图外
     * （例如农场扩建后原来的某个边缘点变成了水塘）。这种情况直接回到农舍门口。 */
    {
      const ptx = Math.floor(player.x / TILE), pty = Math.floor(player.y / TILE);
      const bad = ptx < 0 || pty < 0 || ptx >= MAP_W || pty >= MAP_H || isSolid(ptx, pty);
      if(bad){
        let sx = SPAWN.x, sy = SPAWN.y;
        if(currentMap === 'farm'){
          sx = HOUSE_POS.x + 1;
          sy = HOUSE_POS.y + HOUSE_POS.h;       /* 农舍门口地垫 */
        }else{
          const st = (window.MAP_WORLD && MAP_WORLD[currentMap]) || null;
          if(st && st.spawn){ sx = st.spawn.x; sy = st.spawn.y; }
        }
        /* 门口也被堵住时退回农场中央出生点 */
        if(isSolid(sx, sy)){ sx = SPAWN.x; sy = SPAWN.y; }
        player.x = (sx + 0.5) * TILE;
        player.y = (sy + 0.5) * TILE;
        player.vx = player.vy = 0;
        if(typeof toast === 'function') toast('存档位置无法站立，已回到农舍门口');
      }
    }
    if(typeof d.gold === 'number') gold = d.gold;
    if(typeof d.sb === 'number') staminaBonus = clamp(d.sb|0, 0, 100);   /* 永久体力上限加成 */
    if(typeof mineLoad === 'function') mineLoad(d.mb);                    /* 矿井最深纪录 / 电梯楼层 */
    if(typeof mineClaimedDeserialize === 'function') mineClaimedDeserialize(d.mc);   /* 已领取宝箱层 */
    if(typeof skillDeserialize === 'function') skillDeserialize(d.sk);              /* 技能经验 / 职业 */
    if(typeof toolLevelDeserialize === 'function') toolLevelDeserialize(d.tl);      /* 工具等级 */
    if(typeof marriageDeserialize === 'function') marriageDeserialize(d.rom);       /* 恋爱 / 婚姻 */
    if(typeof equipDeserialize === 'function') equipDeserialize(d.eq);              /* 戒指 / 靴子 */
    if(typeof jojaDeserialize === 'function') jojaDeserialize(d.joja);              /* Joja 会员 */
    if(typeof travelDeserialize === 'function') travelDeserialize(d.bus);           /* 巴士修理状态 */
    if(typeof casinoDeserialize === 'function') casinoDeserialize(d.casino);        /* 赌场状态 */
    if(typeof jojaDevDeserialize === 'function') jojaDevDeserialize(d.jojaDev);     /* Joja 社区发展 */
    if(typeof d.staminaMax === 'number')
      staminaMax = clamp(d.staminaMax, 1, CONFIG.STAMINA.MAX + staminaBonus);
    if(typeof d.stamina === 'number') stamina = clamp(d.stamina, 0, staminaMax);
    if(typeof d.canLevel === 'number') canLevel = clamp(d.canLevel|0, 0, CONFIG.SHOP.CAN_MAX_LEVEL);
    if(typeof d.canWater === 'number') canWater = clamp(d.canWater, 0, canCapacity());
    if(typeof d.hotSel === 'number') hotSel = clamp(d.hotSel, 0, CONFIG.INVENTORY.HOTBAR - 1);
    if(Array.isArray(d.inv)){
      inv = new Array(CONFIG.INVENTORY.SLOTS).fill(null);
      for(const e of d.inv){
        if(!e || !CONFIG.ITEMS[e.id]) continue;
        const i = (typeof e.slot === 'number') ? e.slot : inv.findIndex(s=>!s);
        if(i < 0 || i >= inv.length) continue;
        inv[i] = {id:e.id, n:e.n|0};
      }
    }
    if(d.time){
      clock.day = Math.max(1, d.time.day|0);
      clock.min = Math.max(0, d.time.min|0);
      clock.hold = Math.max(0, d.time.hold|0);
    }
    if(d.weather) weather = CONFIG.WEATHER.find(w=>w.id===d.weather) || weather;
    /* 新手引导进度（老存档没这个字段 → 回到第 1 步重来） */
    if(d.tut && typeof d.tut === 'object'){
      tut.step   = clamp(d.tut.step|0, 0, TUT_STEPS.length);
      tut.moved  = Math.max(0, d.tut.moved|0);
      tut.tilled = Math.max(0, d.tut.tilled|0);
      tut.sown   = Math.max(0, d.tut.sown|0);
      tut.slept  = !!d.tut.slept;
    }else{
      tut.step = 0; tut.moved = 0; tut.tilled = 0; tut.sown = 0; tut.slept = false;
    }
    /* 静音状态（老存档没这个字段 → 保持当前设置） */
    if(typeof d.snd === 'number') setMuted(d.snd ? true : false, true);
    /* 第 28 轮：音量档位（老档没有 → 保持当前设置，通常 100） */
    if(typeof d.vol === 'number') setVolLevel(clamp(Math.round(d.vol), 0, 100), true);
    /* 第 29 轮：设置项（老档没有 → 保持当前设置 / 默认值） */
    if(d.opt && typeof d.opt === 'object') optionsFromSave(d.opt);
    else applyOptions();
    /* 第 28 轮：天气预报队列（老档没有 → 按当前权重补一队；今天的真实天气来自 d.weather，不受影响） */
    fcQueue = [];
    if(typeof d.fc === 'string' && d.fc){
      for(const id of d.fc.split(','))
        if(CONFIG.WEATHER.some(w => w.id === id)) fcQueue.push(id);
    }
    fillForecast();
    /* 交互按键提示开关（迁移后的旧档会补齐；直接读当前档时按字段恢复） */
    setInteractHints(d.ih === undefined ? true : !!d.ih, true);
    /* 居民状态（老存档没这个字段 → 当作"刚认识"，其余进度不受影响） */
    npcDeserialize(d.npc);
    /* 图鉴（老存档没这个字段 → 图鉴为空；旧版鱼图鉴是位掩码，按前 8 种鱼还原） */
    dexResetState();
    if(d.dex && typeof d.dex === 'object'){
      const gMax = (1 << CONFIG.GATHER.TYPES.length) - 1;
      const fishIds = new Set(CONFIG.FISHING.LIST.map(f => f.id));
      if(Array.isArray(d.dex.f)){
        dexState.f = [...new Set(d.dex.f.filter(id => fishIds.has(id)))];
      }else if(typeof d.dex.f === 'number'){
        const mask = d.dex.f | 0;
        dexState.f = CONFIG.FISHING.LIST
          .filter((f, i) => i < 32 && (mask & (1 << i)))
          .map(f => f.id);
      }
      dexState.g = ((d.dex.g | 0) & gMax) >>> 0;
      if(Array.isArray(d.dex.m)){
        const valid = new Set(MINERALS.map(m => m.id));
        dexState.m = [...new Set(d.dex.m.filter(id => valid.has(id)))];
      }
      if(Array.isArray(d.dex.c)){
        const valid = new Set(CONFIG.CROPS.map(c => c.id));
        dexState.c = [...new Set(d.dex.c.filter(id => valid.has(id)))];
      }
      if(Array.isArray(d.dex.a)){
        const valid = new Set(CONFIG.ANIMALS.TYPES.map(a => a.id));
        dexState.a = [...new Set(d.dex.a.filter(id => valid.has(id)))];
      }
      if(Array.isArray(d.dex.mo)){
        const valid = new Set(MONSTERS.map(m => m.id));
        dexState.mo = [...new Set(d.dex.mo.filter(id => valid.has(id)))];
      }
      if(Array.isArray(d.dex.eq)){
        const valid = new Set(EQUIPMENT.map(e => e.id));
        dexState.eq = [...new Set(d.dex.eq.filter(id => valid.has(id)))];
      }
    }
    /* 动物（老存档没这个字段 → 没有动物；棚舍没了的动物会被丢弃） */
    animalDeserialize(d.animals);
    if(typeof petDeserialize === 'function') petDeserialize(d.pet);
    if(typeof bundleDeserialize === 'function') bundleDeserialize(d.bundle);
    if(typeof wardrobeDeserialize === 'function') wardrobeDeserialize(d.outfit);
    if(typeof roomDeserialize === 'function') roomDeserialize(d.room);
    /* 委托板（老存档没这个字段 → 按当天重新生成，信誉归零） */
    questDeserialize(d.quest);
    /* 节日（老存档没这个字段 → 节日状态归零；若今天正是节日，效果 / 装饰立即续上） */
    festivalDeserialize(d.fest);
    /* 统计 / 成就（老存档没这两个字段 → 统计从 0 开始、成就未解锁；不报错） */
    statsDeserialize(d.st);
    achDeserialize(d.ach);
    makerEatDeserialize(d.eat);        /* 第 19 轮：成品食用次数 */
    endgameDeserialize(d.end);         /* 第 20 轮：雇工 / 采集箱统计 / 乌鸦记录 / 结算标记 */
    tipsDeserialize(d.tp);             /* 第 21 轮：一次性教学提示（老档 → 全部未读） */
    /* 第 23 轮：土壤肥力 + NPC 来访状态（老存档没这两个字段 → 默认值） */
    soilFert = (typeof d.soil === 'number') ? clamp(d.soil, CONFIG.QUALITY.SOIL.MIN, CONFIG.QUALITY.SOIL.MAX)
                                            : CONFIG.QUALITY.SOIL.START;
    visitDeserialize(d.vs);
    if(typeof museumDeserialize === 'function') museumDeserialize(d.museum);
    /* P0：信箱 / 电视 / 发货箱（老存档没这些字段 → 空状态） */
    if(typeof mailDeserialize === 'function') mailDeserialize(d.mail);
    if(typeof shippingDeserialize === 'function') shippingDeserialize(d.ship);
    if(typeof houseDeserialize === 'function') houseDeserialize(d.house);
    if(typeof mailDayStart === 'function') mailDayStart(true);
    held = null;
    cancelFishing(true);                       /* 读档时先收竿，不从旧状态接着钓 */
    /* 第 21 轮：图鉴只在背包打开且正停在图鉴页时重建（懒渲染）；
     * 打开背包时 togglePack / applyPackTabView 会自己刷新。 */
    refreshDexIfVisible();
    /* 老存档（v2 及以前）地图上没有采集物：如果今天是刷新日，补一批（不弹提示） */
    if(!map.some(isGatherTile)){
      const sd = ((clock.day - 1) % CONFIG.DAYS_PER_SEASON) + 1;
      if(sd % Math.max(1, CONFIG.GATHER.EVERY_DAYS) === 1) spawnGather(true);
    }
    /* 地图已经在上面切好；这里只同步摄像机 / 天色 / 天气 */
    if(typeof worldDailyDeserialize === 'function') worldDailyDeserialize(d.hm);   /* 树桩 / 采石场矿脉当天采集记录 */
    if(typeof worldSecretDeserialize === 'function') worldSecretDeserialize(d.sec);
    cam.x = clamp(player.x - VIEW_W/2, 0, MAP_W*TILE - VIEW_W);
    cam.y = clamp(player.y - VIEW_H/2, 0, MAP_H*TILE - VIEW_H);
    const sky0 = skyAt(skyHour());
    sky.cur = {r:sky0.r, g:sky0.g, b:sky0.b, a:sky0.a, v:sky0.v};
    spawnParticles();
    refreshPackGrid();
    updateStats();
    updateTut();
    npcRuntimeClear();                     /* 第 27 轮：清空物理坐标缓存（强制 NPC 在下一次 tick 时
                                             直接出现在床上或街上 —— 防止从地图左上角跑过来） */
    /* 评级用农场数据算，读档时玩家可能正好在小镇 */
    {
      const _cm = currentMap;
      if(_cm !== 'farm' && typeof worldUseArrays === 'function' && MAP_WORLD.farm) worldUseArrays('farm');
      ratingCheck();                             /* 第 20 轮：读档后重新评估星级 */
      if(_cm !== 'farm' && typeof worldUseArrays === 'function' && MAP_WORLD[_cm]) worldUseArrays(_cm);
    }
    if(typeof dayBaseCapture === 'function') dayBaseCapture();   /* 读档后重置当日摘要基线 */
    if(typeof daySumClosePanel === 'function') daySumClosePanel();
    return true;
  }catch(e){
    console.warn('[save] 读档失败：', e);
    return false;
  }
}

/* --- localStorage 读写（隐私模式 / 禁用存储时会抛错，全部包 try） ---
 * 第 28 轮：多存档槽位。槽 1 仍用 CONFIG.SAVE.KEY（farm_save_v1，不能改名），
 * 槽 2/3 用 KEY + '_s2' / '_s3'。默认操作槽 curSlot（0 起）。 */
window.curSlot = 0;
window.lastWriteError = '';                 /* '' / 'size' / 'storage' */
window.lastWriteConflict = false;           /* 本次写入前发现另一个标签页的较新存档 */
const lastSeenAt = {};                   /* 槽位 → 本页最后见到的存档时间戳（多标签页冲突检测） */
function slotKey(i){
  i = i | 0;
  if(i <= 0) return CONFIG.SAVE.KEY;
  return CONFIG.SAVE.KEY + '_s' + (i + 1);
}
function readSave(slot){
  const i = slot === undefined ? curSlot : slot;
  try{
    const raw = window.localStorage.getItem(slotKey(i));
    if(!raw) return null;
    const d = JSON.parse(raw);
    if(d && typeof d === 'object'){
      if(typeof d.at === 'number') lastSeenAt[i] = d.at;
      return d;
    }
    return null;
  }catch(e){
    console.warn('[save] 存档读取失败：', e);
    return null;
  }
}
/* UTF-8 字节数（用于 MAX_BYTES 上限；vm 沙箱没有 TextEncoder 时退回字符数） */
function utf8Bytes(s){
  try{ if(typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length; }catch(e){}
  return String(s).length;
}
function writeSave(d, slot, force){
  const i = slot === undefined ? curSlot : slot;
  lastWriteError = '';
  lastWriteConflict = false;
  try{
    const raw = JSON.stringify(d);
    if(utf8Bytes(raw) > CONFIG.SAVE.MAX_BYTES){
      lastWriteError = 'size';
      console.warn('[save] 存档超过体积上限，已拒绝写入');
      return false;
    }
    /* 多标签页防覆盖：磁盘上的存档比本页见过的新 → 先把对方备份到 _bak 再写，双方都不丢 */
    try{
      const oldRaw = window.localStorage.getItem(slotKey(i));
      if(oldRaw && !force){
        const old = JSON.parse(oldRaw);
        if(old && typeof old.at === 'number' && old.at > (lastSeenAt[i] || 0) && old.at !== d.at){
          window.localStorage.setItem(slotKey(i) + '_bak', oldRaw);
          lastWriteConflict = true;
        }
      }
    }catch(e){}
    window.localStorage.setItem(slotKey(i), raw);
    lastSeenAt[i] = (d && typeof d.at === 'number') ? d.at : Date.now();
    return true;
  }catch(e){
    lastWriteError = 'storage';
    console.warn('[save] 存档写入失败：', e);
    return false;
  }
}
function deleteSave(slot){
  try{
    const key = slotKey(slot === undefined ? curSlot : slot);
    window.localStorage.removeItem(key);
    window.localStorage.removeItem(key + '_bak');
  }catch(e){}
}
/* 有没有存档 */
function hasSave(slot){ return !!readSave(slot); }
/* 第 42 轮：存档不再固定 3 个，扫描 localStorage 列出全部存档 */
function listSaves(){
  const out = [];
  const max = CONFIG.SAVE.MAX_SAVES || 999;
  for(let i=0;i<max;i++){
    const d = readSave(i);
    if(d) out.push({slot:i, data:d});
  }
  out.sort((a,b)=>(b.data.at||0)-(a.data.at||0));
  return out;
}
/* 下一个空存档编号（删除中间存档后会复用空号） */
function nextSaveSlot(){
  const max = CONFIG.SAVE.MAX_SAVES || 999;
  for(let i=0;i<max;i++) if(!readSave(i)) return i;
  return -1;
}
/* 存档显示名 */
function saveDisplayName(slot, d){
  if(!d) d = readSave(slot);
  if(!d) return '存档 ' + ((slot|0)+1);
  const ft = (CONFIG.GEN.FARM_TYPES.LIST[d.farm] || CONFIG.GEN.FARM_TYPES.LIST[CONFIG.GEN.FARM_DEFAULT]);
  return '存档 ' + ((slot|0)+1) + (ft ? ' · ' + ft.name : '');
}
/* 存档列表单行摘要 */
function saveRowSummary(d){
  if(!d) return '';
  const days = (d.time && d.time.day) ? d.time.day : 1;
  const season = CONFIG.SEASONS[Math.floor((days-1) / CONFIG.DAYS_PER_SEASON) % CONFIG.SEASONS.length];
  const ft = (CONFIG.GEN.FARM_TYPES.LIST[d.farm] || CONFIG.GEN.FARM_TYPES.LIST[CONFIG.GEN.FARM_DEFAULT]);
  return '第 ' + days + ' 天 · ' + season + '季 · ' + (ft ? ft.name : '标准农场') +
         ' · 金币 ' + (d.gold||0) + ' · ' + fmtStamp(d.at);
}
/* 第 42 轮：系统菜单只显示当前存档；完整列表在标题界面「读取存档」里 */
function renderSysSlots(){
  const box = document.getElementById('sysSlots');
  if(!box) return;
  box.innerHTML = '';
  const d = readSave();
  const el = document.createElement('div');
  el.className = 'slot on';
  el.textContent = d
    ? (saveDisplayName(curSlot, d) + ' · 第 ' + saveDay(d) + ' 天')
    : '当前还没有存档';
  box.appendChild(el);
}
/* 存档版本对不对得上：旧版本会先 migrate() 升级，所以 ≤ 当前版本都算 OK；只有"更新版本"才不兼容 */
function saveVersionOK(d){ return !!d && (d.v|0) <= CONFIG.SAVE.VERSION; }
/* 存档里存的是第几天 */
function saveDay(d){ return (d && d.time) ? (d.time.day|0) : 1; }

/* 存档（手动 / 自动都走这里） */
function saveGame(reason, silent){
  const data = serializeState();
  const raw = JSON.stringify(data);
  lastSaveBytes = raw.length;
  if(writeSave(data)){
    dlog('[save] 已保存：第 ' + data.time.day + ' 天 · ' + (lastSaveBytes/1024).toFixed(1) + ' KB');
    if(reason && !silent) toast('已保存（' + saveDisplayName(curSlot, data) + ' · ' + reason + '）');
    if(lastWriteConflict && !silent)
      toast('另一个标签页的存档较新，已备份为「' + saveDisplayName(curSlot, data) + '」备份后写入');
    return true;
  }
  if(!silent) toast(lastWriteError === 'size'
    ? ('保存失败：存档超过 ' + Math.round(CONFIG.SAVE.MAX_BYTES / 1024) + ' KB 上限')
    : '保存失败：浏览器可能禁用了本地存储');
  return false;
}
/* 读档 */
function loadGame(){
  const raw = readSave();
  if(!raw){ toast(saveDisplayName(curSlot, null) + ' 没有存档'); return false; }
  const r = migrateSave(raw);           /* 旧版本先迁移；迁移失败只降级，不清空进度 */
  const ok = deserializeState(r.save);
  if(r.degraded) toast('存档升级失败，已按旧版本读取（居民数据可能缺失）');
  else toast(ok ? '已读取存档（第 ' + clock.day + ' 天）' : '存档读取失败');
  return ok;
}
/* 删档 */
function wipeSave(){
  const name = saveDisplayName(curSlot, readSave());
  deleteSave();
  toast(name + ' 已删除');
}
/* 全新一局：不删除旧存档，由标题界面分配一个空存档编号；farmId 为农场类型 */
function newGame(farmId){
  /* 第 42 轮：新游戏不再覆盖旧存档；curSlot 由标题界面选一个空存档编号。 */
  if(typeof currentMap !== 'undefined' && currentMap !== 'farm' && window.MAP_WORLD && MAP_WORLD.farm)
    worldUseArrays('farm');
  genMap(CONFIG.SEED, farmId || CONFIG.GEN.FARM_DEFAULT);
  snapshotBaseMap();
  initInventory();
  buildings = []; buildIndex.fill(-1); roads = new Uint8Array(MAP_W*MAP_H);
  /* 新游戏：清掉上一局探索过的地图缓存（树桩 / 室内箱子等状态），重新登记农场和城镇 */
  if(window.MAP_WORLD && typeof MAP_WORLD === 'object'){
    for(const k in MAP_WORLD) delete MAP_WORLD[k];
  }
  if(typeof worldSecretReset === 'function') worldSecretReset();
  if(typeof worldRegisterFarmState === 'function') worldRegisterFarmState();
  if(typeof worldCreateTownState === 'function') worldCreateTownState(CONFIG.SEED);
  dropFx = [];
  clock.day = 1; clock.min = 0; clock.hold = 0;
  staminaMax = CONFIG.STAMINA.MAX; stamina = CONFIG.STAMINA.MAX;
  staminaBonus = 0;                          /* 新游戏：永久体力加成清零 */
  if(typeof mineReset === 'function') mineReset();   /* 新游戏：矿井最深纪录重置为 B1 */
  if(typeof skillReset === 'function') skillReset(); /* 新游戏：技能与职业清空 */
  if(typeof toolLevelReset === 'function') toolLevelReset();   /* 新游戏：工具等级归零 */
  if(typeof marriageReset === 'function') marriageReset();     /* 新游戏：恋爱 / 婚姻清空 */
  if(typeof equipReset === 'function') equipReset();           /* 新游戏：装备清空 */
  if(typeof jojaReset === 'function') jojaReset();             /* 新游戏：Joja 会员清空 */
  if(typeof travelReset === 'function') travelReset();         /* 新游戏：巴士回到未修理状态 */
  if(typeof casinoReset === 'function') casinoReset();         /* 新游戏：赌场 / 齐币清空 */
  if(typeof jojaDevReset === 'function') jojaDevReset();       /* 新游戏：Joja 社区项目清空 */
  canLevel = 0; canWater = CONFIG.WATER_CAN.CAPACITY;
  gold = CONFIG.INIT_GOLD; hotSel = 0;
  sleepFx.phase = 'none'; sleepFx.t = 0; sleepFx.faint = false; dayRolled = false;
  paused = false;
  tut.step = 0; tut.moved = 0; tut.tilled = 0; tut.sown = 0; tut.slept = false;   /* 新游戏重置引导 */
  npcResetState();                              /* 新游戏：三位居民都当"刚认识" */
  npcRuntimeClear();                            /* 第 27 轮：清空 NPC 物理坐标（下次 tick 直接落在落脚点上） */
  dexResetState();                              /* 新游戏：图鉴清空 */
  if(typeof museumResetState === 'function') museumResetState();   /* 新游戏：博物馆收藏清空 */
  /* 初始武器也计入装备图鉴 */
  if (typeof dexState !== 'undefined') {
    for (const s of inv) {
      if (!s) continue;
      const d = itemDef(s.id);
      if (!d || (d.kind !== 'weapon' && d.kind !== 'ring' && d.kind !== 'boots')) continue;
      if (EQUIPMENT.some(e => e.id === s.id) && dexState.eq.indexOf(s.id) < 0) dexState.eq.push(s.id);
    }
  }
  animalResetState();                           /* 新游戏：清空动物 */
  if(typeof petResetState === 'function') petResetState();   /* 新游戏：清空宠物 */
  if(typeof bundleResetState === 'function') bundleResetState();   /* 新游戏：清空收集包 */
  if(typeof wardrobeResetState === 'function') wardrobeResetState();   /* 新游戏：清空换装 */
  if(typeof roomResetState === 'function') roomResetState();   /* 新游戏：清空装修 */
  questResetState();                            /* 新游戏：清空委托 / 信誉 */
  festivalResetState();                         /* 新游戏：清空节日状态 / 横幅 / 环境音 */
  statsResetState();                            /* 第 18 轮：统计从 0 开始（第 1 天算 1 天） */
  achResetState();                              /* 第 18 轮：成就全部重新解锁 */
  if(typeof mailResetState === 'function') mailResetState();       /* P0：信箱 / 电视 / 食谱 */
  if(typeof shippingResetState === 'function') shippingResetState(); /* P0：发货箱队列 */
  if(typeof houseResetState === 'function') houseResetState();     /* P1：农舍改建 / 孩子 */
  makerResetState();                            /* 第 19 轮：关闭加工台面板 / 清空食用次数 */
  endgameResetState();                          /* 第 20 轮：重置雇工 / 乌鸦记录 / 评级面板 / 结算标记 */
  tipsResetState();                             /* 第 21 轮：教学提示重新变成"未读" */
  setInteractHints(CONFIG.INTERACT_HINT.ENABLED, true);   /* 第 22 轮：交互提示恢复默认 */
  soilFert = CONFIG.QUALITY.SOIL.START;           /* 第 23 轮：土壤肥力归位 */
  visitState = {day:-1, id:'', done:0, ann:0};    /* 第 23 轮：来访居民重新抽 */
  cancelFishing(true);
  player.x = SPAWN.x*TILE + TILE/2;
  player.y = SPAWN.y*TILE + TILE/2;
  spawnGather(true);                            /* 新地图：先刷一季的采集物（不弹提示） */
  cam.x = clamp(player.x - VIEW_W/2, 0, MAP_W*TILE - VIEW_W);
  cam.y = clamp(player.y - VIEW_H/2, 0, MAP_H*TILE - VIEW_H);
  fcQueue = [];                    /* 第 28 轮：新游戏的预报队列清空，rollWeather 重抽 */
  rollWeather();
  const sky0 = skyAt(skyHour());
  sky.cur = {r:sky0.r, g:sky0.g, b:sky0.b, a:sky0.a, v:sky0.v};
  refreshPackGrid();
  updateStats();
  updateTut();
  if(typeof dayBaseCapture === 'function') dayBaseCapture();   /* 新游戏：摘要基线 */
  if(typeof daySumClosePanel === 'function') daySumClosePanel();
}



/* --- 过渡期模块桥：其他文件仍可用这些全局名；以后可逐步改成 import --- */
Object.assign(window, { lastSeenAt, snapshotBaseMap, mapDiff, applyMapDiff, stowHeld, serializeState, deserializeState, slotKey, readSave, utf8Bytes, writeSave, deleteSave, hasSave, listSaves, nextSaveSlot, saveDisplayName, saveRowSummary, renderSysSlots, saveVersionOK, saveDay, saveGame, loadGame, wipeSave, newGame });
export { lastSeenAt, snapshotBaseMap, mapDiff, applyMapDiff, stowHeld, serializeState, deserializeState, slotKey, readSave, utf8Bytes, writeSave, deleteSave, hasSave, listSaves, nextSaveSlot, saveDisplayName, saveRowSummary, renderSysSlots, saveVersionOK, saveDay, saveGame, loadGame, wipeSave, newGame };
