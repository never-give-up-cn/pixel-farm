/* js/systems/shipping.js — 发货箱：放进箱子的东西不在当天卖，
 * 睡一觉后统一结算，并把逐项明细交给跨夜总结页。
 * 参考星露谷：发货箱是隔夜到账，而不是当场给钱。 */

'use strict';

window.shipQueue = [];        /* 待结算：[{id, n, unit}] */
window.lastShipment = null;   /* 最近一次结算：{day, total, items:[{id, n, total}]} */

function shippingResetState(){
  window.shipQueue = [];
  window.lastShipment = null;
}

/* 取卖价：和商店卖货同样的价格系数，但发货箱不吃老板娘的当日收购加成 */
function shippingUnitPrice(id){
  const d = (typeof itemDef === 'function') ? itemDef(id) : null;
  if(!d) return 0;
  let unit = (typeof priceOf === 'function') ? priceOf(id) : 0;
  if(typeof skillSellMult === 'function') unit *= skillSellMult(d);
  if(typeof festivalSellMult === 'function') unit *= festivalSellMult(id);
  return Math.max(1, Math.round(unit));
}

/* 把当前手里的东西放进发货箱（移除背包物品，明早结算） */
function shippingAdd(id, n){
  if(!(n > 0)) return false;
  const d = (typeof itemDef === 'function') ? itemDef(id) : null;
  if(!d) return false;
  if(typeof isSellable === 'function' && !isSellable(id)){
    if(typeof toast === 'function') toast('发货箱：' + d.name + ' 不能卖');
    return false;
  }
  if(typeof countItem !== 'function' || countItem(id) < n){
    if(typeof toast === 'function') toast('发货箱：背包里的数量不够');
    return false;
  }
  if(typeof removeItem !== 'function' || !removeItem(id, n)) return false;

  const unit = shippingUnitPrice(id);
  const same = shipQueue.find(it => it.id === id && it.unit === unit);
  if(same) same.n += n;
  else shipQueue.push({ id, n, unit });

  if(typeof refreshPackGrid === 'function') refreshPackGrid();
  if(typeof playSfx === 'function') playSfx(420, 'triangle', 0.08, 0.45);
  if(typeof toast === 'function')
    toast('📦 放进发货箱：' + d.name + ' ×' + n + '（明早结算）');
  return true;
}

/* 跨夜结算：把队列里的东西折成金币，记录明细给总结页 */
function shippingSettle(){
  if(!shipQueue.length) return null;
  const day = (typeof clock !== 'undefined' && clock) ? (clock.day | 0) : 1;
  let total = 0;
  const items = [];
  for(const it of shipQueue){
    const d = (typeof itemDef === 'function') ? itemDef(it.id) : null;
    const value = Math.max(0, it.unit | 0) * Math.max(0, it.n | 0);
    total += value;
    items.push({ id: it.id, n: it.n | 0, total: value, name: d ? d.name : it.id });
  }
  if(total > 0 && typeof changeGold === 'function'){
    changeGold(total);                    /* 内部会算进“今日收入” */
    if(typeof statsSell === 'function')
      for(const it of items) statsSell();  /* 每一条算一次卖出统计 */
  }
  window.lastShipment = { day, total, items };
  window.shipQueue = [];
  return window.lastShipment;
}

function shippingQueueCount(){
  let n = 0;
  for(const it of shipQueue) n += it.n | 0;
  return n;
}
function shippingQueueText(){
  if(!shipQueue.length) return '发货箱是空的';
  return shipQueue.map(it => {
    const d = (typeof itemDef === 'function') ? itemDef(it.id) : null;
    return (d ? d.name : it.id) + '×' + it.n;
  }).join(' · ');
}
function shippingSerialize(){
  return {
    q: shipQueue.map(it => ({ i: it.id, n: it.n | 0, u: it.unit | 0 })),
    l: lastShipment
      ? { d: lastShipment.day | 0, t: lastShipment.total | 0,
          it: (lastShipment.items || []).map(x => ({ i: x.id, n: x.n | 0, v: x.total | 0 })) }
      : null
  };
}
function shippingDeserialize(o){
  window.shipQueue = [];
  window.lastShipment = null;
  if(!o || typeof o !== 'object') return;
  if(Array.isArray(o.q)){
    for(const it of o.q){
      if(!it || !it.i || !(it.n > 0)) continue;
      if(typeof CONFIG === 'undefined' || !CONFIG.ITEMS[it.i]) continue;
      shipQueue.push({ id: it.i, n: Math.min(999, it.n | 0), unit: Math.max(1, it.u | 0) });
    }
  }
  if(o.l && typeof o.l === 'object'){
    const items = [];
    if(Array.isArray(o.l.it)){
      for(const x of o.l.it){
        if(!x || !x.i) continue;
        const d = CONFIG.ITEMS[x.i];
        items.push({ id: x.i, n: Math.max(0, x.n | 0), total: Math.max(0, x.v | 0),
                     name: d ? d.name : x.i });
      }
    }
    window.lastShipment = { day: Math.max(1, o.l.d | 0), total: Math.max(0, o.l.t | 0), items };
  }
}

Object.assign(window, {
  shippingResetState, shippingUnitPrice, shippingAdd, shippingSettle,
  shippingQueueCount, shippingQueueText, shippingSerialize, shippingDeserialize
});
export {
  shippingResetState, shippingUnitPrice, shippingAdd, shippingSettle,
  shippingQueueCount, shippingQueueText, shippingSerialize, shippingDeserialize
};
