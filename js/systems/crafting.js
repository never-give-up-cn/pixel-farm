/* js/systems/crafting.js — P1：熔炉 / 金属锭 / 晶洞 / 种子生产器
 * - 熔炉：铜 / 铁 / 金矿石 + 煤 → 金属锭（可出售，也是后续高阶建造材料）
 * - 种子生产器：任意收获物 → 2 包对应种子
 * - 晶洞：矿井岩石概率掉落；拿在手里对铁匠铺铁砧按 E 敲开，随机获得晶洞矿物
 * 全部接入现有加工台 / 建造 / 背包系统，状态随存档保存。 */

'use strict';

import { MINERALS } from '../anim/minerals.js';

/* ---------------- 物品 ---------------- */
(function addCraftingItems(){
  const DEFS = [
    ['copper_bar', '铜锭', '🟠', 70, 'material'],
    ['iron_bar',   '铁锭', '⚙️', 150, 'material'],
    ['gold_bar',   '金锭', '🟡', 300, 'material'],
    ['geode',      '晶洞', '🪨', 25, 'material']
  ];
  for(const [id, name, icon, price, kind] of DEFS){
    if(CONFIG.ITEMS[id]) continue;
    CONFIG.ITEMS[id] = { id, name, icon, stack: true, max: 99, kind, price };
  }
})();

/* ---------------- 建造配方 ---------------- */
(function addCraftingBuildings(){
  const extra = [
    { id: 'furnace',    name: '熔炉',       cost: { stone: 20, wood: 20 }, solid: true },
    { id: 'seed_maker', name: '种子生产器', cost: { wood: 25, stone: 10 }, solid: true }
  ];
  for(const r of extra){
    if(CONFIG.BUILD.RECIPES.some(x => x.id === r.id)) continue;
    CONFIG.BUILD.RECIPES.push(r);
  }
})();

/* ---------------- 加工设备 + 配方 ---------------- */
(function addCraftingMachines(){
  const M = CONFIG.RECIPE.MACHINES;
  const fuel = CONFIG.ITEMS.coal ? 'coal' : 'charcoal';
  const BAR_DEFS = [
    ['copper_bar', '铜锭', 'copper_ore', 2],
    ['iron_bar',   '铁锭', 'iron_ore',   3],
    ['gold_bar',   '金锭', 'gold_ore',   5]
  ];
  M.furnace = {
    name: '熔炉', icon: '🔥',
    outputs: BAR_DEFS.map(x => x[0])
  };
  for(const [bar, name, ore, hours] of BAR_DEFS){
    const rid = 'smelt_' + bar;
    if(CONFIG.RECIPE.LIST.some(r => r.id === rid)) continue;
    CONFIG.RECIPE.LIST.push({
      id: rid, name: '熔炼' + name, icon: '🔥',
      inputs: { [ore]: 5, [fuel]: 1 },
      out: { id: bar, n: 1 },
      hours: hours,
      unlock: null
    });
  }

  /* 种子生产器：每种有种子物品的作物都能还原成 2 包种子 */
  const seedIds = [];
  for(const id in CONFIG.ITEMS){
    const d = CONFIG.ITEMS[id];
    if(!d || id.indexOf('seed_') !== 0 || !d.crop) continue;
    seedIds.push(id);
  }
  M.seed_maker = { name: '种子生产器', icon: '🌱', outputs: seedIds };
  for(const seedId of seedIds){
    const seedDef = CONFIG.ITEMS[seedId];
    const cropId = seedDef.crop;
    if(!CONFIG.ITEMS[cropId]) continue;
    const rid = 'seedmake_' + cropId;
    if(CONFIG.RECIPE.LIST.some(r => r.id === rid)) continue;
    CONFIG.RECIPE.LIST.push({
      id: rid, name: '提取' + (CONFIG.ITEMS[cropId].name || cropId) + '种子',
      icon: '🌱',
      inputs: { [cropId]: 1 },
      out: { id: seedId, n: 2 },
      hours: 4,
      unlock: null
    });
  }
})();

/* ---------------- 晶洞 ---------------- */
function craftingGeodePool(){
  return MINERALS.filter(m => m && m.type === 'geode');
}
/* 矿井岩石掉落：由 mine.js 调用，按概率把晶洞放到地上 */
function craftingMaybeGeode(chance){
  if(Math.random() >= (typeof chance === 'number' ? chance : 0.08)) return false;
  if(typeof dropItem === 'function' && dropItem('geode', 1)) return true;
  if(typeof addItem === 'function' && addItem('geode', 1)) return true;
  return false;
}
/* 铁砧：手里拿着晶洞就敲开，否则交回工具升级 */
function craftingAnvilInteract(){
  const slot = (typeof selectedSlot === 'function') ? selectedSlot() : null;
  if(!slot || slot.id !== 'geode') return false;
  if(typeof countItem !== 'function' || countItem('geode') <= 0) return false;
  if(typeof removeItem !== 'function' || !removeItem('geode', 1)) return false;
  const pool = craftingGeodePool();
  if(!pool.length) return true;
  const m = pool[Math.floor(Math.random() * pool.length)];
  if(typeof canFit === 'function' && !canFit(m.id, 1)){
    if(typeof addItem === 'function') addItem('geode', 1);   /* 放不下就退回晶洞 */
    if(typeof toast === 'function') toast('背包放不下敲出来的矿物');
    return true;
  }
  if(typeof addItem === 'function') addItem(m.id, 1);
  const idx = MINERALS.indexOf(m);
  if(idx >= 0 && typeof dexUnlock === 'function') dexUnlock('mineral', idx);
  if(typeof playSfx === 'function') playSfx(520, 'square', 0.1, 0.5);
  if(typeof toast === 'function') toast('🔨 敲开晶洞：' + (m.name || m.id) + ' ×1');
  return true;
}

Object.assign(window, {
  craftingGeodePool, craftingMaybeGeode, craftingAnvilInteract
});
export { craftingGeodePool, craftingMaybeGeode, craftingAnvilInteract };
