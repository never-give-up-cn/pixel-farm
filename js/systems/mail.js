/* js/systems/mail.js — P0：信箱 + 电视 + 食谱学习
 * - 农场农舍旁有信箱，镇长的欢迎信、妈妈的包裹、食谱信会按天送到。
 * - 农舍里有一台电视：天气预报 / 离地生活 / 酱料女王（教做菜）。
 * - 少数料理改成必须通过信件或电视学会，和原版一样有“学食谱”的过程。
 * 状态全部进存档，读档 / 新游戏都会恢复。 */

'use strict';

/* ---------------- 信件数据 ---------------- */

/* day = 从第几天开始会送到（读旧档时会把已经错过的补投） */
const MAIL_LETTERS = [
  {
    id: 'welcome', day: 2, from: '镇长刘易斯', subject: '欢迎来到农场',
    body: '欢迎来到鹈鹕镇！\n\n这片农场是你爷爷留下的，别让它荒着。\n随信附上一点启动资金和一包防风草种子。\n\n——刘易斯',
    gold: 500, items: [{ id: 'seed_parsnip', n: 15 }]
  },
  {
    id: 'mom', day: 5, from: '妈妈', subject: '别忘了吃饭',
    body: '亲爱的：\n\n听说你最近一直在农场忙到很晚。\n给你寄了点钱，记得买些吃的，别总啃防风草。\n\n——妈妈',
    gold: 500
  },
  {
    id: 'robin', day: 8, from: '罗宾', subject: '木匠店的问候',
    body: '嗨！\n\n听说你在自己搭东西？我让学徒给你送了点木材。\n想盖鸡舍或牛棚的话，来山地的木匠店找我。\n\n——罗宾',
    items: [{ id: 'wood', n: 50 }]
  },
  {
    id: 'willy', day: 12, from: '威利', subject: '钓鱼小贴士',
    body: '小伙子：\n\n海边和河边都有鱼。雨天鱼更活跃，别怕淋雨。\n这几条鲫鱼给你练手，钓上来记得先给我看看。\n\n——威利',
    items: [{ id: 'fish_crucian', n: 3 }]
  },
  {
    id: 'gunther', day: 16, from: '冈瑟', subject: '博物馆的邀请',
    body: '朋友：\n\n如果你在矿洞里挖到好看的石头，欢迎捐给博物馆。\n凑齐展品会有特别奖励。\n\n随信附上两块石英做样品。\n\n——冈瑟',
    items: [{ id: 'quartz', n: 2 }]
  },
  {
    id: 'pierre', day: 20, from: '皮埃尔', subject: '新到的种子',
    body: '农场主：\n\n新一季的花椰菜种子到了，给你留了几包。\n杂货店每天都有新货，路过记得来看看。\n\n——皮埃尔',
    items: [{ id: 'seed_cauliflower', n: 5 }]
  },
  {
    id: 'recipe_pizza', day: 3, from: '妈妈', subject: '披萨食谱',
    body: '亲爱的：\n\n你小时候最爱吃我做的披萨。\n把配方抄给你：小麦粉 + 番茄 + 奶酪。\n\n记得趁热吃。\n\n——妈妈',
    recipe: 'pizza'
  },
  {
    id: 'recipe_cookies', day: 10, from: '艾芙琳', subject: '曲奇食谱',
    body: '孩子：\n\n烤箱空着的时候可以做点曲奇。\n小麦粉 + 糖 + 鸡蛋，烤到边缘金黄就好。\n\n做好了给镇上的孩子们分一点。\n\n——艾芙琳',
    recipe: 'cookies'
  },
  {
    id: 'recipe_pumpkin_pie', day: 21, from: '艾芙琳', subject: '南瓜派食谱',
    body: '孩子：\n\n秋天到了，南瓜派是这时候最合适的点心。\n南瓜 ×2 + 鸡蛋，慢慢烤。\n\n——艾芙琳',
    recipe: 'pumpkin_pie'
  }
];

/* 电视「酱料女王」教的菜（每周日 / 周三播出） */
const TV_RECIPES = ['pancakes', 'ice_cream', 'cheese_cauliflower'];

const MAIL_STATE_VERSION = 1;
const mailBox = {
  pending: [],      /* 已送达、未读的信件 id */
  read: [],         /* 已读信件 id */
  recipes: [],      /* 通过信件 / 电视学会的食谱 id */
  tvDay: 0          /* 最近一次从电视学菜的日子，防止同一天重复学 */
};
window.mailBox = mailBox;
window.mailOpen = false;
window.tvOpen = false;
window.mailLastRead = '';

/* ---------------- DOM ---------------- */
const mailEl       = document.getElementById('mail');
const mailMaskEl   = document.getElementById('mailMask');
const mailListEl   = document.getElementById('mailList');
const mailFromEl   = document.getElementById('mailFrom');
const mailSubjectEl= document.getElementById('mailSubject');
const mailTextEl   = document.getElementById('mailText');
const mailGiftEl   = document.getElementById('mailGift');
const mailCountEl  = document.getElementById('mailCount');
const mailCloseEl  = document.getElementById('mailClose');

const tvEl        = document.getElementById('tv');
const tvMaskEl    = document.getElementById('tvMask');
const tvTabsEl    = document.getElementById('tvTabs');
const tvBodyEl    = document.getElementById('tvBody');
const tvCloseEl   = document.getElementById('tvClose');

/* ---------------- 状态 ---------------- */

function mailLetterDef(id){
  return MAIL_LETTERS.find(l => l.id === id) || null;
}
function mailHasUnread(){ return !!(mailBox.pending && mailBox.pending.length); }
function mailRecipeKnown(id){ return !!(mailBox.recipes && mailBox.recipes.indexOf(id) >= 0); }

function mailLearnRecipe(id){
  if(!id) return false;
  if(mailRecipeKnown(id)) return false;
  const r = (typeof CONFIG !== 'undefined' && CONFIG.RECIPE && CONFIG.RECIPE.LIST)
    ? CONFIG.RECIPE.LIST.find(x => x.id === id) : null;
  if(!r) return false;
  mailBox.recipes.push(id);
  if(typeof toast === 'function') toast('📖 学会新食谱：' + r.name);
  if(typeof playSfx === 'function') playSfx(880, 'triangle', 0.12, 0.55);
  return true;
}

/* 每天早晨投递：已经到日子的信如果没有读过 / 没在信箱里，就补进去 */
function mailDayStart(silent){
  const day = (typeof clock !== 'undefined' && clock) ? (clock.day | 0) : 1;
  let added = 0;
  for(const L of MAIL_LETTERS){
    if(!L || !L.day || day < L.day) continue;
    if(mailBox.read.indexOf(L.id) >= 0) continue;
    if(mailBox.pending.indexOf(L.id) >= 0) continue;
    mailBox.pending.push(L.id);
    added++;
  }
  if(added > 0 && !silent && typeof toast === 'function')
    toast('📬 信箱里有 ' + added + ' 封新信件');
  return added;
}

/* 读信：领附件 / 学食谱 */
function mailReadLetter(id){
  const L = mailLetterDef(id);
  if(!L) return false;
  const i = mailBox.pending.indexOf(id);
  if(i >= 0) mailBox.pending.splice(i, 1);
  if(mailBox.read.indexOf(id) < 0) mailBox.read.push(id);
  window.mailLastRead = id;

  const gifts = [];
  if(L.gold > 0 && typeof changeGold === 'function'){
    changeGold(L.gold);
    gifts.push('+' + L.gold + ' 金');
  }
  if(Array.isArray(L.items)){
    for(const it of L.items){
      if(!it || !it.id || !(it.n > 0)) continue;
      if(typeof addItem === 'function' && addItem(it.id, it.n)){
        const d = (typeof itemDef === 'function') ? itemDef(it.id) : null;
        gifts.push((d ? d.name : it.id) + '×' + it.n);
      }
    }
  }
  let learned = false;
  if(L.recipe && mailLearnRecipe(L.recipe)) learned = true;

  if(mailGiftEl) mailGiftEl.textContent =
    gifts.length ? ('附件：' + gifts.join(' · ')) : (learned ? '附件：新食谱' : '');
  mailRender();
  if(typeof playSfx === 'function') playSfx(520, 'triangle', 0.08, 0.45);
  return true;
}

/* ---------------- 信箱 UI ---------------- */

function mailRender(){
  if(mailCountEl) mailCountEl.textContent = mailBox.pending.length ? ('未读 ' + mailBox.pending.length + ' 封') : '';
  if(mailListEl){
    mailListEl.innerHTML = '';
    if(!mailBox.pending.length){
      const empty = document.createElement('div');
      empty.className = 'mailEmpty';
      empty.textContent = '信箱是空的';
      mailListEl.appendChild(empty);
    }else{
      for(const id of mailBox.pending){
        const L = mailLetterDef(id);
        if(!L) continue;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mailItem';
        const from = document.createElement('span'); from.className = 'mailFromTag'; from.textContent = L.from || '匿名';
        const sub = document.createElement('span'); sub.className = 'mailSub'; sub.textContent = L.subject || '无题';
        b.appendChild(from); b.appendChild(sub);
        b.addEventListener('click', ()=>mailReadLetter(id));
        mailListEl.appendChild(b);
      }
    }
  }
  const cur = window.mailLastRead ? mailLetterDef(window.mailLastRead) : null;
  if(mailFromEl) mailFromEl.textContent = cur ? ('—— ' + (cur.from || '匿名')) : '';
  if(mailSubjectEl) mailSubjectEl.textContent = cur ? (cur.subject || '') : '选择一封信';
  if(mailTextEl) mailTextEl.textContent = cur ? (cur.body || '') : '信箱里还没有未读的信件。\n\n每天睡醒后可以来看看，镇长和镇民会寄来礼物和食谱。';
  if(mailGiftEl){
    if(!cur){
      mailGiftEl.textContent = '';
    }else if(!mailGiftEl.textContent){
      const g = [];
      if(cur.gold > 0) g.push('+' + cur.gold + ' 金');
      if(Array.isArray(cur.items)) for(const it of cur.items) g.push(((typeof itemDef === 'function' && itemDef(it.id)) || {}).name || it.id);
      if(cur.recipe) g.push('新食谱');
      mailGiftEl.textContent = g.length ? ('附件：' + g.join(' · ')) : '';
    }
  }
}

function mailOpenPanel(){
  if(mailOpen || !mailEl) return false;
  mailOpen = true;
  if(typeof packOpen !== 'undefined' && packOpen && typeof togglePack === 'function') togglePack(false);
  mailRender();
  if(typeof setPanelOpen === 'function') setPanelOpen(mailEl, true);
  else mailEl.classList.add('open');
  if(typeof playSfx === 'function') playSfx(660, 'triangle', 0.1, 0.45);
  return true;
}
function mailClosePanel(){
  if(!mailOpen) return false;
  mailOpen = false;
  if(typeof setPanelOpen === 'function') setPanelOpen(mailEl, false);
  else mailEl.classList.remove('open');
  return true;
}
function mailboxInteract(){
  return mailOpenPanel();
}
function toggleMailPanel(v){
  if(v === undefined) v = !mailOpen;
  return v ? mailOpenPanel() : mailClosePanel();
}

/* ---------------- 电视 ---------------- */

const TV_TIPS = [
  '雨天不用浇水，作物照样会长。',
  '居民生日当天送他喜欢的东西，好感加得更多。',
  '下矿前带点吃的；生命低于 30 就别再往下走了。',
  '水壶升级后按住左键，可以一次浇一大片地。',
  '把作物放进小桶加工，通常比直接卖更值钱。',
  '每天和居民说说话，也会慢慢涨好感。',
  '钓鱼时让指针停在绿区正中间，成功率最高。',
  '温室里的作物全年生长，而且不用每天浇水。'
];

function tvWeatherBody(){
  const rows = [];
  const w = (typeof weather !== 'undefined' && weather) ? weather : null;
  rows.push('今天：' + (w && w.name ? w.name : '晴'));
  const days = (CONFIG.FORECAST && CONFIG.FORECAST.DAYS) || 7;
  for(let off = 1; off <= Math.min(7, days); off++){
    const fw = (typeof fcOf === 'function') ? fcOf(off) : null;
    if(fw) rows.push('第 ' + (((clock.day - 1 + off) % 112) + 1) + ' 天：' + fw.name);
  }
  rows.push('');
  rows.push('（睡醒后天气才会真正变化）');
  return rows.join('\n');
}
function tvLifeBody(){
  const tip = TV_TIPS[Math.floor((clock.day - 1) % TV_TIPS.length)];
  return '《离地生活》\n\n今天的建议：\n' + tip + '\n\n明天下矿前记得看天气预报。';
}
function tvQueenBody(){
  const weekday = ((clock.day - 1) % 7) + 1;   /* 1 = 周日，4 = 周三 */
  if(weekday !== 1 && weekday !== 4){
    return '《酱料女王》\n\n今天没有新菜，节目在周日和周三播出。\n\n（已经学会的食谱随时可以在灶台做）';
  }
  const week = Math.floor((clock.day - 1) / 7);
  const rid = TV_RECIPES[week % TV_RECIPES.length];
  const r = (typeof recipeDef === 'function') ? recipeDef(rid) : null;
  if(!r) return '《酱料女王》\n\n今天的节目信号不太好……';
  if(mailRecipeKnown(rid)){
    return '《酱料女王》\n\n今天重播：' + r.name + '\n\n你已经学会这道菜了，可以直接在灶台制作。';
  }
  if(mailBox.tvDay !== clock.day){
    mailBox.tvDay = clock.day;
    mailLearnRecipe(rid);
  }
  const inputs = (typeof recipeInputText === 'function') ? recipeInputText(r) : '';
  return '《酱料女王》\n\n今天教你做：' + r.name + '\n' +
         (inputs ? ('配料：' + inputs + '\n') : '') +
         '\n📖 已把食谱记进灶台。';
}
function tvShow(channel){
  if(!tvBodyEl) return;
  if(channel === 'weather') tvBodyEl.textContent = tvWeatherBody();
  else if(channel === 'life') tvBodyEl.textContent = tvLifeBody();
  else if(channel === 'queen') tvBodyEl.textContent = tvQueenBody();
  if(tvTabsEl){
    for(const b of tvTabsEl.children)
      b.className = 'tab' + (b.dataset && b.dataset.ch === channel ? ' on' : '');
  }
}
function tvOpenPanel(channel){
  if(tvOpen || !tvEl) return false;
  tvOpen = true;
  if(typeof setPanelOpen === 'function') setPanelOpen(tvEl, true);
  else tvEl.classList.add('open');
  tvShow(channel || 'weather');
  if(typeof playSfx === 'function') playSfx(560, 'triangle', 0.1, 0.45);
  return true;
}
function tvClosePanel(){
  if(!tvOpen) return false;
  tvOpen = false;
  if(typeof setPanelOpen === 'function') setPanelOpen(tvEl, false);
  else tvEl.classList.remove('open');
  return true;
}
function tvInteract(){
  return tvOpenPanel('weather');
}

/* ---------------- 信箱位置 / 绘制 ---------------- */

function mailboxPos(){
  if(typeof HOUSE_POS === 'undefined' || typeof MAP_W === 'undefined') return { x: 0, y: 0 };
  let x = HOUSE_POS.x + HOUSE_POS.w;       /* 农舍右前方，和门口错开一格 */
  let y = HOUSE_POS.y + HOUSE_POS.h;
  const solid = (tx, ty) => (typeof isSolid === 'function') ? isSolid(tx, ty) : false;
  if(solid(x, y)){
    const tries = [[x - 1, y], [x, y - 1], [x + 1, y], [x, y + 1], [x - 2, y]];
    for(const [tx, ty] of tries){
      if(tx >= 0 && ty >= 0 && tx < MAP_W && ty < MAP_H && !solid(tx, ty)){ x = tx; y = ty; break; }
    }
  }
  return { x, y };
}
function mailboxNear(){
  if(typeof player === 'undefined') return false;
  const onFarm = (typeof isFarmMap === 'function') ? isFarmMap(currentMap) : (currentMap === 'farm');
  if(!onFarm || window.farmhouseActive) return false;
  const p = mailboxPos();
  const cx = (p.x + 0.5) * TILE, cy = (p.y + 0.55) * TILE;
  return Math.hypot(player.x - cx, player.y - cy) <= TILE * 1.25;
}
/* 由 render/entities.js 调用：画一个小信箱，有未读信时红旗竖起 */
function drawMailbox(g, px, py){
  const ts = (typeof TILE === 'number') ? TILE : 40;
  const cx = px + ts * 0.5;
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.fillRect(px + ts * 0.22, py + ts * 0.82, ts * 0.56, ts * 0.1);
  /* 支柱 */
  g.fillStyle = '#6a4a2a';
  g.fillRect(Math.round(cx) - 2, py + ts * 0.52, 4, ts * 0.3);
  /* 箱体 */
  g.fillStyle = '#3e5a78';
  g.fillRect(px + ts * 0.18, py + ts * 0.3, ts * 0.64, ts * 0.3);
  g.fillStyle = '#5e86ad';
  g.fillRect(px + ts * 0.2, py + ts * 0.32, ts * 0.6, ts * 0.12);
  g.fillStyle = '#1a2430';
  g.fillRect(px + ts * 0.24, py + ts * 0.44, ts * 0.34, ts * 0.1);
  g.fillStyle = '#8a6238';
  g.fillRect(px + ts * 0.34, py + ts * 0.28, ts * 0.34, 2);
  /* 红旗：有未读信时竖起，否则放下 */
  const unread = mailHasUnread();
  g.fillStyle = '#8a6238';
  g.fillRect(Math.round(cx) + ts * 0.22, py + ts * 0.3, 2, ts * 0.18);
  g.fillStyle = unread ? '#e05050' : '#6a6a6a';
  if(unread) g.fillRect(Math.round(cx) + ts * 0.16, py + ts * 0.28, ts * 0.12, ts * 0.1);
  else g.fillRect(Math.round(cx) + ts * 0.22, py + ts * 0.42, ts * 0.12, ts * 0.08);
  if(unread){
    g.globalAlpha = 0.35 + Math.sin((typeof animTime !== 'undefined' ? animTime : 0) * 3) * 0.2;
    g.fillStyle = '#ffd76a';
    g.fillRect(Math.round(cx) + ts * 0.17, py + ts * 0.27, ts * 0.1, 2);
    g.globalAlpha = 1;
  }
}

/* ---------------- 序列化 / 重置 ---------------- */

function mailSerialize(){
  return {
    v: MAIL_STATE_VERSION,
    p: (mailBox.pending || []).slice(),
    r: (mailBox.read || []).slice(),
    rc: (mailBox.recipes || []).slice(),
    t: mailBox.tvDay | 0
  };
}
function mailDeserialize(o){
  mailBox.pending = [];
  mailBox.read = [];
  mailBox.recipes = [];
  mailBox.tvDay = 0;
  if(o && typeof o === 'object'){
    if(Array.isArray(o.p)) for(const id of o.p) if(mailLetterDef(id) && mailBox.pending.indexOf(id) < 0) mailBox.pending.push(id);
    if(Array.isArray(o.r)) for(const id of o.r) if(mailLetterDef(id) && mailBox.read.indexOf(id) < 0) mailBox.read.push(id);
    if(Array.isArray(o.rc)) for(const id of o.rc) if(mailBox.recipes.indexOf(id) < 0) mailBox.recipes.push(id);
    mailBox.tvDay = Math.max(0, o.t | 0);
  }
  window.mailLastRead = '';
  if(mailOpen) mailClosePanel();
  if(tvOpen) tvClosePanel();
  return mailBox;
}
function mailResetState(){
  mailBox.pending = [];
  mailBox.read = [];
  mailBox.recipes = [];
  mailBox.tvDay = 0;
  window.mailLastRead = '';
  if(mailOpen) mailClosePanel();
  if(tvOpen) tvClosePanel();
}

/* ---------------- 事件 ---------------- */

if(mailCloseEl) mailCloseEl.addEventListener('click', ()=>mailClosePanel());
if(mailMaskEl) mailMaskEl.addEventListener('mousedown', e=>{ e.preventDefault(); mailClosePanel(); });
if(tvCloseEl) tvCloseEl.addEventListener('click', ()=>tvClosePanel());
if(tvMaskEl) tvMaskEl.addEventListener('mousedown', e=>{ e.preventDefault(); tvClosePanel(); });
if(tvTabsEl){
  tvTabsEl.innerHTML = '';
  const tabs = [['weather', '☀ 天气预报'], ['life', '🌱 离地生活'], ['queen', '🍳 酱料女王']];
  for(const [ch, label] of tabs){
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab';
    b.dataset.ch = ch;
    b.textContent = label;
    b.addEventListener('click', ()=>tvShow(ch));
    tvTabsEl.appendChild(b);
  }
}
window.addEventListener('keydown', e=>{
  if(mailOpen && (e.code === 'Escape' || e.code === 'KeyE')){
    e.preventDefault();
    e.stopImmediatePropagation();   /* 不要让 input.js 再把 Esc 当成系统菜单 */
    mailClosePanel();
  }else if(tvOpen && (e.code === 'Escape' || e.code === 'KeyE')){
    e.preventDefault();
    e.stopImmediatePropagation();
    tvClosePanel();
  }
});

Object.assign(window, {
  MAIL_LETTERS, TV_RECIPES, mailBox, mailLetterDef, mailHasUnread, mailRecipeKnown,
  mailLearnRecipe, mailDayStart, mailReadLetter, mailRender,
  mailOpenPanel, mailClosePanel, toggleMailPanel, mailboxInteract,
  tvWeatherBody, tvLifeBody, tvQueenBody, tvShow, tvOpenPanel, tvClosePanel, tvInteract,
  mailboxPos, mailboxNear, drawMailbox,
  mailSerialize, mailDeserialize, mailResetState
});
export {
  MAIL_LETTERS, TV_RECIPES, mailBox, mailLetterDef, mailHasUnread, mailRecipeKnown,
  mailLearnRecipe, mailDayStart, mailReadLetter, mailRender,
  mailOpenPanel, mailClosePanel, toggleMailPanel, mailboxInteract,
  tvWeatherBody, tvLifeBody, tvQueenBody, tvShow, tvOpenPanel, tvClosePanel, tvInteract,
  mailboxPos, mailboxNear, drawMailbox,
  mailSerialize, mailDeserialize, mailResetState
};
