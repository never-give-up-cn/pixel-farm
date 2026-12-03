/* js/systems/house.js — P1：农舍升级 + 孩子 + 地窖陈酿
 * 在农舍桌边按 E 打开「农舍改建」：
 *   1. 厨房扩建：新增冰箱（24 格食材存储）
 *   2. 育儿室：婚后可以领养孩子；孩子 14 天后长大，每天可以陪玩回体力
 *   3. 地窖：3 个木桶，把葡萄酒 / 果汁 / 奶酪陈酿 7 天，变成更值钱的陈酿
 * 状态全部进存档，新游戏重置。 */

'use strict';

const HOUSE_UPGRADES = [
  { level: 1, id: 'kitchen', name: '厨房扩建', gold: 10000, items: [['wood', 450]],
    desc: '新增一台冰箱，可存放 24 组食材。' },
  { level: 2, id: 'nursery', name: '育儿室', gold: 65000, items: [['wood', 200], ['stone', 100]],
    desc: '婚后可以领养孩子；孩子 14 天后长大。' },
  { level: 3, id: 'cellar', name: '地窖', gold: 100000, items: [['stone', 300]],
    desc: '新增 3 个木桶：葡萄酒 / 果汁 / 奶酪陈酿 7 天后更值钱。' }
];

const HOUSE_FRIDGE = { x: 14, y: 5, w: 1, h: 1 };
const HOUSE_CRIB   = { x: 5, y: 6, w: 2, h: 1 };
const HOUSE_CELLAR = { x: 13, y: 7, w: 2, h: 1 };
const HOUSE_TABLE  = { x: 7, y: 3, w: 2, h: 1 };
const HOUSE_CHILD_POS = { x: 9.5, y: 5.8 };
const HOUSE_FRIDGE_SLOTS = 24;
const CELLAR_DAYS = 7;
const CELLAR_INPUTS = ['wine', 'juice', 'cheese'];
const CELLAR_AGED = { wine: 'aged_wine', juice: 'aged_juice', cheese: 'aged_cheese' };
const CHILD_NAMES = ['小雨', '小星', '小满'];

/* 陈酿物品：第一次加载时补进物品表 */
(function houseEnsureItems(){
  const defs = [
    ['aged_wine', '陈酿葡萄酒', '🍷', 520],
    ['aged_juice', '陈酿果汁', '🧃', 430],
    ['aged_cheese', '陈年奶酪', '🧀', 480]
  ];
  for(const [id, name, icon, price] of defs){
    if(CONFIG.ITEMS[id]) continue;
    CONFIG.ITEMS[id] = { id, name, icon, stack: true, max: 99, kind: 'food', price };
  }
})();

const houseState = {
  level: 0,
  child: null,           /* {n:名字, b:出生天} */
  playDay: 0,            /* 最近一次陪孩子玩的日子 */
  fridge: new Array(HOUSE_FRIDGE_SLOTS).fill(null),
  cellar: [null, null, null]
};
window.houseState = houseState;
window.houseOpen = false;

/* ---------------- DOM ---------------- */
const houseEl    = document.getElementById('house');
const houseMask  = document.getElementById('houseMask');
const houseSubEl = document.getElementById('houseSub');
const houseBody  = document.getElementById('houseBody');
const houseClose = document.getElementById('houseClose');

/* ---------------- 小工具 ---------------- */
function houseItemName(id){
  const d = (typeof itemDef === 'function') ? itemDef(id) : null;
  return d ? d.name : id;
}
function houseInside(x, y, r){
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}
function houseNearRect(r, pad){
  if(typeof player === 'undefined') return false;
  const cx = (r.x + r.w / 2) * 32;
  const cy = (r.y + r.h / 2) * 32;
  return Math.hypot(player.x - cx, player.y - cy) <= (pad || 46);
}
function houseChildDays(){
  if(!houseState.child) return 0;
  return Math.max(0, (clock.day | 0) - (houseState.child.b | 0));
}
function houseChildStage(){ return houseChildDays() >= 14 ? 1 : 0; }

/* ---------------- 升级 ---------------- */
function houseNextUpgrade(){
  return HOUSE_UPGRADES.find(u => u.level === houseState.level + 1) || null;
}
function houseUpgradeBlocked(u){
  if(!u) return '已经全部完成';
  if(houseState.level !== u.level - 1) return '需要先完成上一阶段';
  if((typeof gold === 'number' ? gold : 0) < u.gold) return '金币不足';
  for(const [id, n] of u.items) if((typeof countItem === 'function' ? countItem(id) : 0) < n) return houseItemName(id) + '不足';
  return '';
}
function houseBuyUpgrade(){
  const u = houseNextUpgrade();
  if(!u) return false;
  const block = houseUpgradeBlocked(u);
  if(block){ if(typeof toast === 'function') toast('无法升级：' + block); return false; }
  if(typeof changeGold === 'function') changeGold(-u.gold);
  if(typeof removeItem === 'function')
    for(const [id, n] of u.items) removeItem(id, n);
  houseState.level = u.level;
  if(u.level === 1 && !houseState.fridge) houseState.fridge = new Array(HOUSE_FRIDGE_SLOTS).fill(null);
  if(typeof refreshPackGrid === 'function') refreshPackGrid();
  if(typeof playSfx === 'function') playSfx(880, 'triangle', 0.14, 0.55);
  if(typeof toast === 'function') toast('🏠 农舍升级完成：' + u.name);
  houseRender();
  return true;
}

/* ---------------- 孩子 ---------------- */
function houseAdopt(name){
  if(houseState.level < 2){ if(typeof toast === 'function') toast('先建好育儿室'); return false; }
  if(typeof marriageSpouseId !== 'function' || !marriageSpouseId()){
    if(typeof toast === 'function') toast('需要先结婚，才能领养孩子');
    return false;
  }
  if(houseState.child) return false;
  const n = (typeof name === 'string' && name) ? name : CHILD_NAMES[0];
  houseState.child = { n: n, b: clock.day | 0 };
  houseState.playDay = 0;
  if(typeof toast === 'function') toast('👶 ' + n + ' 来到了农舍');
  if(typeof playSfx === 'function') playSfx(660, 'triangle', 0.14, 0.5);
  houseRender();
  return true;
}
function houseChildPlay(){
  if(!houseState.child) return false;
  if(houseState.playDay === clock.day){
    if(typeof toast === 'function') toast(houseState.child.n + ' 今天已经玩累了，明天再来吧');
    return true;
  }
  houseState.playDay = clock.day | 0;
  if(typeof stamina === 'number' && typeof staminaMax === 'number')
    stamina = Math.min(staminaMax, stamina + 15);
  if(typeof toast === 'function') toast('🧸 陪 ' + houseState.child.n + ' 玩了一会儿，体力 +15');
  if(typeof playSfx === 'function') playSfx(784, 'triangle', 0.1, 0.45);
  houseRender();
  return true;
}
function houseChildInteract(){
  if(!houseState.child) return false;
  const cx = HOUSE_CHILD_POS.x * 32, cy = HOUSE_CHILD_POS.y * 32;
  if(Math.hypot(player.x - cx, player.y - cy) <= 52) return houseChildPlay();
  return false;
}

/* ---------------- 冰箱 ---------------- */
function houseEnsureFridge(){
  if(!Array.isArray(houseState.fridge) || houseState.fridge.length !== HOUSE_FRIDGE_SLOTS)
    houseState.fridge = new Array(HOUSE_FRIDGE_SLOTS).fill(null);
  return houseState.fridge;
}
function houseOpenFridge(){
  houseEnsureFridge();
  if(typeof toggleChest !== 'function') return false;
  window.openChest = { type: 'fridge', slots: houseState.fridge };
  toggleChest(true);
  if(typeof playSfx === 'function') playSfx(520, 'triangle', 0.08, 0.45);
  return true;
}

/* ---------------- 地窖陈酿 ---------------- */
function houseCellarPut(i){
  const idx = Math.max(0, Math.min(2, i | 0));
  if(houseState.level < 3) return false;
  if(houseState.cellar[idx]) return false;
  let pick = null;
  for(const id of CELLAR_INPUTS){
    if((typeof countItem === 'function' ? countItem(id) : 0) > 0){ pick = id; break; }
  }
  if(!pick){ if(typeof toast === 'function') toast('背包里没有可陈酿的葡萄酒 / 果汁 / 奶酪'); return false; }
  if(typeof removeItem === 'function' && !removeItem(pick, 1)) return false;
  houseState.cellar[idx] = { id: pick, start: clock.day | 0 };
  if(typeof toast === 'function') toast('🍷 已放入木桶：' + houseItemName(pick) + '（' + CELLAR_DAYS + ' 天后可取）');
  houseRender();
  return true;
}
function houseCellarReady(slot){
  return !!(slot && (clock.day - (slot.start | 0)) >= CELLAR_DAYS);
}
function houseCellarTake(i){
  const idx = Math.max(0, Math.min(2, i | 0));
  const slot = houseState.cellar[idx];
  if(!slot) return false;
  if(!houseCellarReady(slot)){
    if(typeof toast === 'function') toast('还要再陈酿 ' + (CELLAR_DAYS - (clock.day - slot.start)) + ' 天');
    return false;
  }
  const out = CELLAR_AGED[slot.id] || null;
  if(!out){ houseState.cellar[idx] = null; return false; }
  if(typeof canFit === 'function' && !canFit(out, 1)){
    if(typeof toast === 'function') toast('背包放不下' + houseItemName(out));
    return false;
  }
  if(typeof addItem === 'function') addItem(out, 1);
  houseState.cellar[idx] = null;
  if(typeof toast === 'function') toast('🍾 取出陈酿：' + houseItemName(out));
  if(typeof playSfx === 'function') playSfx(880, 'triangle', 0.12, 0.5);
  houseRender();
  return true;
}

/* ---------------- 面板 ---------------- */
function houseRender(){
  if(houseSubEl){
    houseSubEl.textContent = '当前等级 ' + houseState.level + '/3' +
      (houseState.level >= 3 ? ' · 农舍已经完全扩建' : '');
  }
  if(!houseBody) return;
  houseBody.innerHTML = '';

  const line = (label, value, btnText, fn, disabled) => {
    const row = document.createElement('div');
    row.className = 'arline houseRow';
    const k = document.createElement('span'); k.className = 'houseKey'; k.textContent = label;
    const v = document.createElement('span'); v.className = 'houseVal'; v.textContent = value;
    row.appendChild(k); row.appendChild(v);
    if(btnText){
      const b = document.createElement('button');
      b.className = 'mbtn houseBtn';
      b.textContent = btnText;
      b.disabled = !!disabled;
      if(disabled) b.classList.add('off');
      b.addEventListener('click', ()=>{ fn(); });
      row.appendChild(b);
    }
    houseBody.appendChild(row);
    return row;
  };

  /* 1. 升级 */
  for(const u of HOUSE_UPGRADES){
    const done = houseState.level >= u.level;
    const cost = u.gold + ' 金' +
      u.items.map(([id, n]) => ' + ' + houseItemName(id) + '×' + n).join('');
    if(done){
      line('🏠 ' + u.name, '已完成 · ' + u.desc);
    }else{
      const block = houseUpgradeBlocked(u);
      line('🏠 ' + u.name, cost + ' · ' + u.desc,
        block ? '未满足' : '升级', houseBuyUpgrade, !!block);
    }
  }

  /* 2. 孩子 */
  if(houseState.level >= 2){
    if(houseState.child){
      const stage = houseChildStage() ? '幼儿' : '婴儿';
      const played = houseState.playDay === clock.day;
      line('👶 ' + houseState.child.n + '（' + stage + '）',
        '出生第 ' + Math.max(1, houseChildDays() + 1) + ' 天 · 再 ' +
        Math.max(0, 14 - houseChildDays()) + ' 天长大',
        played ? '今天已陪玩' : '陪玩（+15 体力）', houseChildPlay, played);
    }else if(typeof marriageSpouseId === 'function' && marriageSpouseId()){
      for(const nm of CHILD_NAMES){
        line('👶 领养孩子', '给新家庭成员起名「' + nm + '」', '领养', ()=>houseAdopt(nm), false);
      }
    }else{
      line('👶 育儿室', '结婚后可以领养孩子');
    }
  }

  /* 3. 地窖 */
  if(houseState.level >= 3){
    for(let i = 0; i < 3; i++){
      const slot = houseState.cellar[i];
      if(!slot){
        line('🍷 木桶 ' + (i + 1), '空 · 可放入葡萄酒 / 果汁 / 奶酪', '放入', ()=>houseCellarPut(i), false);
      }else if(houseCellarReady(slot)){
        line('🍾 木桶 ' + (i + 1),
          houseItemName(slot.id) + ' → ' + houseItemName(CELLAR_AGED[slot.id] || slot.id) + ' · 已陈酿完成',
          '取出', ()=>houseCellarTake(i), false);
      }else{
        const left = CELLAR_DAYS - (clock.day - slot.start);
        line('⏳ 木桶 ' + (i + 1), houseItemName(slot.id) + ' · 还需 ' + left + ' 天', '陈酿中', ()=>{}, true);
      }
    }
  }

  if(!houseBody.children.length){
    const e = document.createElement('div');
    e.className = 'houseEmpty';
    e.textContent = '还没有可用的改建项目。';
    houseBody.appendChild(e);
  }
}
function houseOpenPanel(){
  if(houseOpen || !houseEl) return false;
  houseOpen = true;
  houseRender();
  if(typeof setPanelOpen === 'function') setPanelOpen(houseEl, true);
  else houseEl.classList.add('open');
  if(typeof playSfx === 'function') playSfx(620, 'triangle', 0.1, 0.45);
  return true;
}
function houseClosePanel(){
  if(!houseOpen) return false;
  houseOpen = false;
  if(typeof setPanelOpen === 'function') setPanelOpen(houseEl, false);
  else houseEl.classList.remove('open');
  return true;
}

/* ---------------- 农舍内交互 ---------------- */
function houseFarmhouseInteract(){
  if(!window.farmhouseActive) return false;
  if(houseState.level >= 1 && houseNearRect(HOUSE_FRIDGE, 46)) return houseOpenFridge();
  if(houseState.level >= 2 && houseNearRect(HOUSE_CRIB, 50)){
    if(houseState.child) return houseChildPlay();
    houseOpenPanel();
    return true;
  }
  if(houseState.level >= 3 && houseNearRect(HOUSE_CELLAR, 50)){
    houseOpenPanel();
    return true;
  }
  if(houseChildInteract()) return true;
  if(houseNearRect(HOUSE_TABLE, 48)){
    houseOpenPanel();
    return true;
  }
  return false;
}

/* ---------------- 碰撞 / 绘制 ---------------- */
function houseSolidAt(tx, ty){
  if(houseState.level >= 1 && houseInside(tx, ty, HOUSE_FRIDGE)) return true;
  if(houseState.level >= 2 && houseInside(tx, ty, HOUSE_CRIB)) return true;
  if(houseState.level >= 3 && houseInside(tx, ty, HOUSE_CELLAR)) return true;
  return false;
}
function houseDrawChild(g, x, y){
  if(!houseState.child) return;
  const grown = houseChildStage() === 1;
  const bob = Math.sin((typeof animTime !== 'undefined' ? animTime : 0) * 2.2) * 1.5;
  const w = grown ? 18 : 14, h = grown ? 26 : 20;
  g.save();
  g.translate(Math.round(x), Math.round(y + bob));
  /* 影子 */
  g.fillStyle = 'rgba(0,0,0,.25)';
  g.fillRect(-w / 2, h - 3, w, 4);
  /* 身体 */
  g.fillStyle = '#6a8ac0';
  g.fillRect(-w / 2, h - 14, w, 12);
  /* 头 */
  g.fillStyle = '#f0c8a0';
  g.fillRect(-7, h - 24, 14, 12);
  /* 头发 */
  g.fillStyle = '#6a4a2a';
  g.fillRect(-7, h - 26, 14, 5);
  /* 眼睛 */
  g.fillStyle = '#1a1a1a';
  g.fillRect(-4, h - 20, 2, 2);
  g.fillRect(2, h - 20, 2, 2);
  g.restore();
}
function drawHouseUpgrades(g, ox, oy){
  const L = houseState.level;
  if(L >= 1){
    const x = ox + HOUSE_FRIDGE.x * 32, y = oy + HOUSE_FRIDGE.y * 32;
    g.fillStyle = '#c8d0d8'; g.fillRect(x + 4, y + 8, 24, 26);
    g.fillStyle = '#e8eef4'; g.fillRect(x + 6, y + 10, 20, 8);
    g.fillStyle = '#8a949e'; g.fillRect(x + 6, y + 22, 20, 2);
    g.fillStyle = '#6a747e'; g.fillRect(x + 17, y + 16, 2, 6);
    g.fillStyle = '#5a646e'; g.fillRect(x + 18, y + 16, 1, 6);
  }
  if(L >= 2){
    const x = ox + HOUSE_CRIB.x * 32, y = oy + HOUSE_CRIB.y * 32;
    g.fillStyle = '#8a6238'; g.fillRect(x + 4, y + 8, 56, 24);
    g.fillStyle = '#c8a050'; g.fillRect(x + 6, y + 10, 52, 4);
    g.fillStyle = '#f0e8d0'; g.fillRect(x + 8, y + 16, 48, 8);
    for(let i = 0; i < 5; i++) g.fillStyle = '#a87a42', g.fillRect(x + 8 + i * 10, y + 12, 2, 16);
    g.fillStyle = '#e0d8c0'; g.fillRect(x + 10, y + 14, 12, 6);
  }
  if(L >= 3){
    const x = ox + HOUSE_CELLAR.x * 32, y = oy + HOUSE_CELLAR.y * 32;
    g.fillStyle = '#3a2a1a'; g.fillRect(x + 2, y + 8, 60, 24);
    g.fillStyle = '#5a3a22'; g.fillRect(x + 6, y + 12, 52, 16);
    for(let i = 0; i < 4; i++){
      g.fillStyle = '#2a1a0e'; g.fillRect(x + 10 + i * 12, y + 14, 8, 3);
    }
    g.fillStyle = '#c8a050'; g.fillRect(x + 30, y + 26, 4, 4);
  }
  if(houseState.child){
    const x = ox + HOUSE_CHILD_POS.x * 32;
    const y = oy + HOUSE_CHILD_POS.y * 32;
    houseDrawChild(g, x, y);
  }
}

/* ---------------- 存档 ---------------- */
function houseSerialize(){
  const fridge = (houseState.fridge || []).map(s => s ? { i: s.id, n: s.n | 0 } : null);
  const cellar = (houseState.cellar || []).map(s => s ? { i: s.id, s: s.start | 0 } : null);
  return {
    lv: houseState.level | 0,
    ch: houseState.child ? { n: houseState.child.n, b: houseState.child.b | 0 } : null,
    pd: houseState.playDay | 0,
    fr: fridge,
    cl: cellar
  };
}
function houseDeserialize(o){
  houseState.level = 0;
  houseState.child = null;
  houseState.playDay = 0;
  houseState.fridge = new Array(HOUSE_FRIDGE_SLOTS).fill(null);
  houseState.cellar = [null, null, null];
  if(!o || typeof o !== 'object') return houseState;
  houseState.level = Math.max(0, Math.min(3, o.lv | 0));
  if(o.ch && typeof o.ch === 'object' && typeof o.ch.n === 'string')
    houseState.child = { n: o.ch.n.slice(0, 8), b: Math.max(1, o.ch.b | 0) };
  houseState.playDay = Math.max(0, o.pd | 0);
  if(Array.isArray(o.fr))
    for(let i = 0; i < HOUSE_FRIDGE_SLOTS && i < o.fr.length; i++){
      const s = o.fr[i];
      if(s && s.i && CONFIG.ITEMS[s.i] && (s.n | 0) > 0) houseState.fridge[i] = { id: s.i, n: s.n | 0 };
    }
  if(Array.isArray(o.cl))
    for(let i = 0; i < 3 && i < o.cl.length; i++){
      const s = o.cl[i];
      if(s && s.i && CELLAR_INPUTS.indexOf(s.i) >= 0)
        houseState.cellar[i] = { id: s.i, start: Math.max(0, s.s | 0) };
    }
  if(houseOpen) houseClosePanel();
  return houseState;
}
function houseResetState(){
  houseState.level = 0;
  houseState.child = null;
  houseState.playDay = 0;
  houseState.fridge = new Array(HOUSE_FRIDGE_SLOTS).fill(null);
  houseState.cellar = [null, null, null];
  if(houseOpen) houseClosePanel();
}
/* 跨天：孩子长大提示 / 面板刷新（陈酿按日期计算，不需要额外推进） */
function houseDayStart(){
  if(houseState.child && houseChildDays() === 14 && typeof toast === 'function')
    toast('🎂 ' + houseState.child.n + ' 长大了一点！');
  if(houseOpen) houseRender();
}

/* ---------------- 事件 ---------------- */
if(houseClose) houseClose.addEventListener('click', ()=>houseClosePanel());
if(houseMask) houseMask.addEventListener('mousedown', e=>{ e.preventDefault(); houseClosePanel(); });
window.addEventListener('keydown', e=>{
  if(!houseOpen) return;
  if(e.code === 'Escape'){
    e.preventDefault();
    e.stopImmediatePropagation();
    houseClosePanel();
  }
});

Object.assign(window, {
  HOUSE_UPGRADES, houseState, HOUSE_FRIDGE, HOUSE_CRIB, HOUSE_CELLAR,
  houseNextUpgrade, houseUpgradeBlocked, houseBuyUpgrade, houseAdopt, houseChildPlay, houseChildInteract,
  houseChildDays, houseChildStage, houseCellarReady,
  houseOpenFridge, houseCellarPut, houseCellarTake,
  houseRender, houseOpenPanel, houseClosePanel, houseFarmhouseInteract,
  houseSolidAt, drawHouseUpgrades, houseSerialize, houseDeserialize, houseResetState,
  houseDayStart
});
export {
  HOUSE_UPGRADES, houseState, HOUSE_FRIDGE, HOUSE_CRIB, HOUSE_CELLAR,
  houseNextUpgrade, houseUpgradeBlocked, houseBuyUpgrade, houseAdopt, houseChildPlay, houseChildInteract,
  houseChildDays, houseChildStage, houseCellarReady,
  houseOpenFridge, houseCellarPut, houseCellarTake,
  houseRender, houseOpenPanel, houseClosePanel, houseFarmhouseInteract,
  houseSolidAt, drawHouseUpgrades, houseSerialize, houseDeserialize, houseResetState,
  houseDayStart
};
