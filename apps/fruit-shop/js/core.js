'use strict';

var KEY = 'fresh_fruit_inventory_v1';
var items = load();
var editingId = null;
var pendingImage = null; // base64 data URI OR 'images/filename' path reference (when auto-saved)
var pendingBatch = [];
var folderHandle = null; // FileSystemDirectoryHandle for images/, null when not connected
var FOLDER_DB = 'fruit_shop_fs';
var FOLDER_KEY = 'images_dir_handle';
var fsSupported = ('showDirectoryPicker' in window) && ('indexedDB' in window);
var TXN_KEY = 'fresh_fruit_transactions_v1';
var BACKUP_KEY = 'fresh_fruit_last_backup_at';      // 上次导出备份的 ISO 时间
var BRIEF_KEY = 'fresh_fruit_daily_brief_shown';      // 今日提醒上次自动弹出的日期 (YYYY-MM-DD)
var BRIEF_SKIP_KEY = 'fresh_fruit_daily_brief_skip';  // 用户点了「今天不再提醒」的日期
var BACKUP_REMIND_DAYS = 3;                            // 超过 N 天未备份即提醒
var BACKUP_AUTO_KEY = 'fresh_fruit_autobackup_v1';      // 自动备份开关（'1' 开启）
var BACKUP_AUTO_DAYS = 1;                               // 开启后超过 N 天未备份则打开时自动下载
var UNDO_KEY = 'fresh_fruit_undo_v1';                   // 撤销/重做快照栈

// ---------- Undo / Redo ----------
// 设计：trailing snapshot + 防抖 flush
//   _undoShadow 始终保存「下一次操作前」的状态（即上次操作完成后的状态）。
//   save()/saveTxns() 仅做持久化 + 调度延迟 flush；_flushUndo() 在下一事件循环执行：
//   若当前状态 ≠ shadow（说明发生了修改），就把 shadow（修改前状态）推入 undoStack，
//   再捕获新 shadow（修改后状态）。无需改动任何 action handler，且正确捕获修改前快照。
var undoStack = [];
var redoStack = [];
var UNDO_MAX = 20;
var _undoShadow = null;   // { items, txns, itemsStr, txnsStr } —— 修改前快照
var _undoTimer = null;    // 防抖定时器句柄

function loadUndoStack(){
  try{
    const raw = localStorage.getItem(UNDO_KEY);
    if(!raw) return;
    const obj = JSON.parse(raw);
    undoStack = Array.isArray(obj.undo) ? obj.undo : [];
    redoStack = Array.isArray(obj.redo) ? obj.redo : [];
  }catch(e){ undoStack = []; redoStack = []; }
}

function saveUndoStack(){
  try{ localStorage.setItem(UNDO_KEY, JSON.stringify({ undo: undoStack, redo: redoStack })); }catch(e){}
}

function _captureShadow(){
  const itemsStr = JSON.stringify(items);
  const txnsStr = JSON.stringify(txns);
  _undoShadow = { items: JSON.parse(itemsStr), txns: JSON.parse(txnsStr), itemsStr, txnsStr };
}

function _flushUndo(){
  _undoTimer = null;
  if(!_undoShadow){ _captureShadow(); return; }
  const curItemsStr = JSON.stringify(items);
  const curTxnsStr = JSON.stringify(txns);
  // 状态未变化则跳过（避免无意义快照）
  if(curItemsStr === _undoShadow.itemsStr && curTxnsStr === _undoShadow.txnsStr) return;
  // 推入「修改前」快照
  undoStack.push({ items: _undoShadow.items, txns: _undoShadow.txns });
  if(undoStack.length > UNDO_MAX) undoStack.shift();
  redoStack = [];
  saveUndoStack();
  if(typeof updateUndoRedoUI === 'function') updateUndoRedoUI();
  // 捕获新 shadow（修改后状态 = 下次操作的修改前状态）
  _captureShadow();
}

// 显式触发快照（供需要立即落盘的场景使用）
function pushUndo(){
  if(_undoTimer){ clearTimeout(_undoTimer); _undoTimer = null; }
  _flushUndo();
}

function undo(){
  // 先落盘任何待提交的修改，保证撤销的是最近一次操作
  if(_undoTimer){ clearTimeout(_undoTimer); _undoTimer = null; _flushUndo(); }
  if(undoStack.length === 0){ toast('没有可撤销的操作', 'err'); return; }
  redoStack.push({ items: JSON.parse(JSON.stringify(items)), txns: JSON.parse(JSON.stringify(txns)) });
  const snap = undoStack.pop();
  items = snap.items;
  txns = snap.txns;
  localStorage.setItem(KEY, JSON.stringify(items));
  localStorage.setItem(TXN_KEY, JSON.stringify(txns));
  saveUndoStack();
  if(typeof updateUndoRedoUI === 'function') updateUndoRedoUI();
  _captureShadow();   // shadow = 还原后的状态
  render(); renderBatches(); renderLedger();
  toast('已撤销 ↶（剩余 ' + undoStack.length + ' 步）', 'ok');
}

function redo(){
  if(_undoTimer){ clearTimeout(_undoTimer); _undoTimer = null; _flushUndo(); }
  if(redoStack.length === 0){ toast('没有可重做的操作', 'err'); return; }
  undoStack.push({ items: JSON.parse(JSON.stringify(items)), txns: JSON.parse(JSON.stringify(txns)) });
  const snap = redoStack.pop();
  items = snap.items;
  txns = snap.txns;
  localStorage.setItem(KEY, JSON.stringify(items));
  localStorage.setItem(TXN_KEY, JSON.stringify(txns));
  saveUndoStack();
  if(typeof updateUndoRedoUI === 'function') updateUndoRedoUI();
  _captureShadow();
  render(); renderBatches(); renderLedger();
  toast('已重做 ↷（剩余 ' + redoStack.length + ' 步）', 'ok');
}

// normalize: 把任意来源（localStorage / 导入 JSON）的水果对象归一化为标准结构。
// 注意：必须定义在 load() 之前——load() 在 core.js 解析期即执行（var items = load()），
// 此时 features.js 尚未加载。此处依赖的 defaultCostForPrice/uid/todayStr 均为本文件内
// 函数声明，会被提升，可安全调用。
function normalize(it){
  if(!it || typeof it !== 'object') return null;
  const name = (it.name||'').toString().trim();
  if(!name) return null;
  const price = parseFloat(it.price)||0;
  const stock = parseInt(it.stock,10)||0;
  const threshold = parseInt(it.threshold,10);
  const shelfLife = parseInt(it.shelfLife,10);
  // cost handling
  const explicitCost = parseFloat(it.cost);
  const df = defaultCostForPrice(price);
  const unitCost = isFinite(explicitCost) && explicitCost >= 0 ? explicitCost : df;
  const explicitBatchCosts = Array.isArray(it.batches) && it.batches.filter(b=>b && (Number(b.qty)||0)>0).every(b=> isFinite(Number(b.cost)) && Number(b.cost) > 0);
  const batches = Array.isArray(it.batches)
    ? it.batches.filter(b=>b && (Number(b.qty)||0)>0).map(b=>({
        id: b.id || uid(),
        qty: Math.round(Number(b.qty)||0),
        date: (b.date||'').toString().slice(0,10) || todayStr(),
        expiry: Number(b.expiry)||0,
        cost: (isFinite(Number(b.cost)) && Number(b.cost) >= 0) ? Number(b.cost) : unitCost,
        note: (b.note||'').toString()
      }))
    : (stock > 0 ? [{ id:uid(), qty:stock, date:todayStr(), expiry: isFinite(shelfLife)?shelfLife:0, cost:unitCost, note:'导入初始批次' }] : []);
  // costTotal: if batch costs exist and cover all qty, sum them; otherwise unitCost × stock
  let costTotal;
  if(explicitBatchCosts || batches.every(b=>isFinite(Number(b.cost)) && Number(b.cost)>0)){
    costTotal = batches.reduce((s,b)=> s + (Number(b.qty)||0) * Number(b.cost), 0);
  }else{
    costTotal = unitCost * stock;
  }
  const obj = {
    id: it.id || uid(),
    name,
    latin: (it.latin||'').toString().trim(),
    price,
    unit: (it.unit||'份').toString().trim(),
    stock,
    threshold: isFinite(threshold) ? threshold : null,
    shelfLife: isFinite(shelfLife) ? shelfLife : null,
    cost: unitCost,
    costTotal,
    batches,
    note: (it.note||'').toString().trim(),
    img: (it.img||'').toString()
  };
  return obj;
}

function load(){
  try{
    const raw = localStorage.getItem(KEY);
    if(!raw) return seed();
    const arr = JSON.parse(raw);
    if(!Array.isArray(arr)) return seed();
    // migrate legacy entries (pre-cost fields, pre-batches) through normalize
    return arr.map(normalize).filter(x=>x);
  }catch(e){ return seed(); }
}
function save(){
  localStorage.setItem(KEY, JSON.stringify(items));
  if(!_undoTimer){ _undoTimer = setTimeout(_flushUndo, 0); }
}
function loadTxns(){
  try{
    const raw = localStorage.getItem(TXN_KEY);
    if(!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  }catch(e){ return []; }
}
function saveTxns(){
  localStorage.setItem(TXN_KEY, JSON.stringify(txns));
  if(!_undoTimer){ _undoTimer = setTimeout(_flushUndo, 0); }
}
var txns = loadTxns();
loadUndoStack();
_captureShadow();   // 捕获初始状态作为下次操作的「修改前」快照

// Record a transaction. type: 'in'|'out'|'loss'|'adj'. delta is signed (negative for out/loss).
// For 'adj', delta is the signed difference (new - old).
function recordTxn(itemId, itemName, delta, type, note, balanceAfter, meta){
  meta = meta || {};
  const t = {
    id: 't_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,6),
    ts: new Date().toISOString(),
    itemId, itemName, delta: Math.round(delta), type, note: note||'',
    balanceAfter: Math.round(balanceAfter),
    // P1-3 促销价扩展：仅在 type === 'out' 时有意义；其它类型保持 undefined（不占体积）
    originPrice: meta.originPrice !== undefined ? Number(meta.originPrice)||0 : undefined,
    discount:    meta.discount    !== undefined ? Number(meta.discount)||0 : undefined,
    finalPrice:  meta.finalPrice  !== undefined ? Number(meta.finalPrice)||0 : undefined,
    promoTag:    meta.promoTag    !== undefined ? (meta.promoTag||'') : undefined
  };
  txns.unshift(t);
  // cap to 2000 entries to avoid unbounded growth
  if(txns.length > 2000) txns = txns.slice(0, 2000);
  saveTxns();
}

function seed(){
  const today = new Date().toISOString().slice(0,10);
  const d = (offset) => {
    const t = new Date(); t.setDate(t.getDate()+offset);
    return t.toISOString().slice(0,10);
  };
  const seedData = [
    { id:uid(), name:'烟台红富士', latin:'Fuji Apple', price:3.5, unit:'500g', stock:80, threshold:15, shelfLife:30,
      note:'山东烟台 · 脆甜多汁，易磕碰', img:'',
      cost:2.2, // 单位参考成本
      batches:[{id:uid(), date:d(-5), expiry:25, qty:50, cost:2.0},{id:uid(), date:d(-1), expiry:30, qty:30, cost:2.5}] },
    { id:uid(), name:'海南金煌芒', latin:'Jin Huang Mango', price:8.8, unit:'个', stock:24, threshold:8, shelfLife:5,
      note:'海南三亚 · 现熟，损耗提示：忌冷藏', img:'',
      cost:5.5,
      batches:[{id:uid(), date:d(-3), expiry:5, qty:14, cost:5.0},{id:uid(), date:d(-1), expiry:7, qty:10, cost:6.2}] },
    { id:uid(), name:'新疆哈密瓜', latin:'Hami Melon', price:6.5, unit:'500g', stock:0, threshold:10, shelfLife:14,
      note:'吐鲁番 · 清甜蜜瓜，已售罄待补', img:'', cost:4.0, batches:[] },
    { id:uid(), name:'云南小香蕉', latin:'Banana', price:2.8, unit:'500g', stock:6, threshold:12, shelfLife:4,
      note:'云南河口 · 熟度高，尽快售卖', img:'',
      cost:1.8,
      batches:[{id:uid(), date:d(-6), expiry:4, qty:6, cost:1.8}] }
  ];
  // 预计算 costTotal = sum(batch.qty * batch.cost)，并同步 item.cost = costTotal/stock
  seedData.forEach(it => {
    let ct = 0;
    (it.batches||[]).forEach(b => { ct += (Number(b.qty)||0) * (Number(b.cost)||0); });
    it.costTotal = ct;
    it.cost = (Number(it.stock)||0) > 0 ? ct / it.stock : (Number(it.cost)||0);
  });
  return seedData;
}

// ---------- Demo Mode (示例数据) ----------
// 数据来源：data/*.json（外部场景文件，用户手动选择后读入）
//   JSON 结构：{ meta: {...}, items: [ {name, price, unit, shelfLife, threshold, note,
//                                        batches: [{dateOff, expiry, qty, cost}] } ] }
//   其中 dateOff 是相对今天的天数（负数=过去，正数=未来），加载时会转成真实日期，
//   这样 JSON 文件不会"过期"，任何时间打开都有真实的临期/过期效果。
function buildDemoItemsFromRaw(rawArray){
  const d = (offset) => { const t = new Date(); t.setDate(t.getDate()+offset); return t.toISOString().slice(0,10); };
  if(!Array.isArray(rawArray)) throw new Error('JSON 缺少 items 数组');
  const items = rawArray.map(r => {
    const batchRaw = Array.isArray(r.batches) ? r.batches : [];
    const batches = batchRaw.map(b => ({
      id: uid(),
      date: d( Number(b.dateOff) || 0 ),
      expiry: Number(b.expiry) || 0,
      qty: Math.round( Number(b.qty) || 0 ),
      cost: Number(b.cost) || 0
    })).filter(b => b.qty > 0);
    const stock = batches.reduce((s,x)=> s + x.qty, 0);
    const costTotal = batches.reduce((s,x)=> s + x.qty * x.cost, 0);
    const cost = stock > 0 ? costTotal / stock : defaultCostForPrice(Number(r.price)||0);
    return {
      id: uid(),
      name: String(r.name||'').trim(),
      latin: String(r.latin||'').trim(),
      price: Number(r.price) || 0,
      unit: String(r.unit||'份').trim(),
      stock,
      threshold: parseInt(r.threshold,10) || 0,
      shelfLife: parseInt(r.shelfLife,10) || 0,
      note: String(r.note||'').trim(),
      img: '',
      cost,
      costTotal,
      batches
    };
  }).filter(x => x.name);
  return items;
}
// 对已有 JSON 文件，先尝试 fetch；file:// 下 fetch 会失败，交给上层 fallback 到 <input type=file>
async function fetchSceneJson(relativePath){
  const r = await fetch(relativePath, { cache: 'no-store' });
  if(!r.ok) throw new Error('HTTP ' + r.status);
  return await r.json();
}

// 基于商品当前状态倒推流水：每批一条进货 + 拆分售卖/损耗，最后用「盘点校准」收口到当前库存
function buildDemoTxns(demoItems){
  const txns = [];
  let seq = 0;
  const d = (offset) => { const t = new Date(); t.setDate(t.getDate()+offset); return t.toISOString().slice(0,10); };
  const pad2 = n => String(n).padStart(2,'0');
  const pad3 = n => String(n).padStart(3,'0');
  const makeTs = (dateStr, hour) => dateStr + 'T' + pad2(hour) + ':' + pad2(Math.floor(Math.random()*60)) + ':' + pad2(Math.floor(Math.random()*60)) + '.' + pad3(Math.floor(Math.random()*1000)) + 'Z';
  const rand = (a, b) => Math.round(a + Math.random() * (b - a));
  const newId = () => 't_demo_' + (seq++) + '_' + Math.random().toString(36).slice(2,6);
  const batchShort = (bb) => (bb.id || '').replace(/^f_/,'').slice(0,5);

  for(const it of demoItems){
    const target = Number(it.stock) || 0;
    const batches = it.batches || [];
    const events = []; // {ts, delta, type, note}

    if(batches.length === 0){
      // 售罄品：早期进货 + 多次售卖直到 0
      const inflow = rand(18, 32);
      const inDay = -rand(6, 10);
      events.push({ ts: makeTs(d(inDay), rand(8, 11)), delta: +inflow, type: 'in', note: '历史进货' });
      let remain = inflow;
      const times = rand(3, 5);
      for(let k=0;k<times && remain>0;k++){
        const q = (k === times-1) ? remain : Math.max(1, Math.round(remain * (0.3 + Math.random()*0.4)));
        remain -= q;
        events.push({ ts: makeTs(d(Math.min(0, inDay + 1 + k)), rand(9, 18)), delta: -q, type: 'out', note: '日常售卖' });
      }
    } else {
      // 有批次：每批一条进货 + 拆分消耗（含少量损耗）
      for(const bb of batches){
        const bqty = Number(bb.qty) || 0;
        const extra = Math.max(2, Math.round(bqty * (0.3 + Math.random()*0.5)));
        const inflow = bqty + extra;
        const inDay = -daysBetween(bb.date.slice(0,10), todayStr());
        events.push({ ts: makeTs(d(inDay), rand(7, 12)), delta: +inflow, type: 'in', note: '进货 · 批次 ' + batchShort(bb) });
        // 拆 extra：约 8% 已报损耗 + 其余售卖（其中可能含少量未记录损耗，最后由「盘点校准」收口）
        const lossPart = Math.max(0, Math.round(extra * 0.08));
        let soldPart = extra - lossPart;
        if(Math.random() < 0.4 && soldPart > 3){
          // 模拟漏记/未报损耗，留给盘点环节发现
          soldPart -= rand(1, 3);
        }
        if(soldPart > 0){
          const times = soldPart > 8 ? 2 : 1;
          let r = soldPart;
          for(let k=0;k<times && r>0;k++){
            const q = (k === times-1) ? r : Math.max(1, Math.round(r * (0.4 + Math.random()*0.3)));
            r -= q;
            events.push({ ts: makeTs(d(Math.min(0, inDay + 1 + k*2)), rand(9, 19)), delta: -q, type: 'out', note: '日常售卖' });
          }
        }
        if(lossPart > 0){
          events.push({ ts: makeTs(d(Math.min(0, inDay + 2)), rand(13, 17)), delta: -lossPart, type: 'loss', note: '磕碰变质报损' });
        }
      }
    }

    // 按时间正序回放，算 balanceAfter
    events.sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
    let running = 0;
    for(const e of events){
      running += e.delta;
      e.balanceAfter = running;
    }
    // 收口：盘点校准（保证最终余额 == 当前库存，时间设为当天最晚，确保是最后一条）
    if(running !== target){
      const adj = target - running;
      events.push({ ts: makeTs(d(0), 23), delta: adj, type: 'adj', note: '盘点校准', balanceAfter: target });
    }

    // 转 txn 对象
    for(const e of events){
      txns.push({
        id: newId(), ts: e.ts, itemId: it.id, itemName: it.name,
        delta: e.delta, type: e.type, note: e.note, balanceAfter: e.balanceAfter
      });
    }
  }

  // 倒序（最新在前）
  txns.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
  return txns;
}

function uid(){ return 'f_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,7); }

// ---------- Cost & Margin helpers ----------
function defaultCostForPrice(price){
  // 水果行业惯例：进价约为售价 55%~70%，取中间 60% 作为默认估计
  const p = Number(price)||0;
  return Math.round(p * 0.6 * 100) / 100;
}
function avgCostOf(it){
  // 单位平均成本 = costTotal / stock；若 costTotal 缺失则用 item.cost 估算重建
  const s = Number(it.stock)||0;
  let ct = Number(it.costTotal);
  if(!isFinite(ct) || ct < 0){
    const ac = Number(it.cost);
    if(isFinite(ac) && ac >= 0){ ct = s * ac; it.costTotal = ct; }
    else {
      const df = defaultCostForPrice(it.price);
      ct = s * df; it.costTotal = ct; it.cost = df;
    }
  }
  return s > 0 ? ct / s : 0;
}
function rebuildCostFromBatches(it){
  // 以批次 sum(qty * cost) 重算 costTotal 与 cost
  let ct = 0;
  (it.batches||[]).forEach(b => {
    const c = Number(b.cost); if(isFinite(c) && c > 0) ct += (Number(b.qty)||0) * c;
  });
  it.costTotal = ct;
  const s = Number(it.stock)||0;
  it.cost = s > 0 ? ct / s : (Number(it.cost)||defaultCostForPrice(it.price));
}
function ensureCost(it){
  // 入口：保证 it.cost/it.costTotal 至少有合理默认
  if(!it.costTotal || !isFinite(it.costTotal) || it.costTotal < 0){
    const s = Number(it.stock)||0;
    const c = Number(it.cost);
    if(isFinite(c) && c > 0 && s > 0){
      it.costTotal = s * c;
    }else{
      const df = defaultCostForPrice(it.price);
      it.cost = df;
      it.costTotal = s * df;
      // 同步已有批次 cost（如果没填）
      (it.batches||[]).forEach(b => { if(!isFinite(Number(b.cost)) || Number(b.cost)<=0) b.cost = df; });
    }
  }
  if(!isFinite(Number(it.cost)) || Number(it.cost) <= 0){
    it.cost = avgCostOf(it) || defaultCostForPrice(it.price);
  }
  return it;
}
// 进货：移动加权平均
function applyStockInCost(it, qty, unitCost){
  ensureCost(it);
  const s0 = Number(it.stock)||0;
  const q = Number(qty)||0;
  const uc = (isFinite(Number(unitCost)) && Number(unitCost) > 0) ? Number(unitCost) : avgCostOf(it) || defaultCostForPrice(it.price);
  // 新成本总额 = 旧总额 + 本次数量 × 本次进价；新库存 = s0+q；新平均 = 新总额/新库存
  it.costTotal = (Number(it.costTotal)||0) + q * uc;
  const s1 = s0 + q;
  it.cost = s1 > 0 ? it.costTotal / s1 : uc;
}
// 出货(售卖/损耗)：成本按平均带走；costTotal 按 qty/stock 比例减少（≈ 平均单位成本）
function applyStockOutCost(it, qty){
  ensureCost(it);
  const s0 = Number(it.stock)||0;
  const q = Math.min(Number(qty)||0, s0);
  if(s0 <= 0 || q <= 0) return 0;
  const avg = avgCostOf(it);
  const takeCost = avg * q;
  // 实际扣除：按比例（等价于移动平均逐个扣）
  it.costTotal = Math.max(0, (Number(it.costTotal)||0) - takeCost);
  const s1 = s0 - q;
  it.cost = s1 > 0 ? it.costTotal / s1 : (Number(it.cost)||0);
  return takeCost; // 返回本次扣减的成本额
}
// 调整（盘盈/盘亏）：costTotal 跟随 stock 变化同比例，或按用户给的 unitCost 增/减
function applyAdjustCost(it, oldStock, newStock, unitCost){
  ensureCost(it);
  const delta = newStock - oldStock;
  if(delta === 0) return;
  if(delta > 0){
    // 盘盈：视作 0 元或按单位成本估值增入
    const uc = (isFinite(Number(unitCost)) && Number(unitCost) > 0) ? Number(unitCost) : avgCostOf(it) || defaultCostForPrice(it.price);
    it.costTotal = (Number(it.costTotal)||0) + delta * uc;
  }else{
    // 盘亏：按比例减 costTotal
    applyStockOutCost(it, -delta);
  }
  it.cost = newStock > 0 ? (Number(it.costTotal)||0) / newStock : (Number(it.cost)||0);
}
function grossMarginPct(it){
  // 毛利率 = (price - avgCost) / price * 100；返回百分比数，可能负数
  const p = Number(it.price)||0;
  if(p <= 0) return 0;
  const c = avgCostOf(it);
  return ((p - c) / p) * 100;
}
function marginLevel(gm){
  if(!isFinite(gm)) return 'low';
  if(gm >= 40) return 'high';
  if(gm >= 20) return 'mid';
  return 'low';
}

// ---------- Batch & Expiry helpers ----------
var DAY_MS = 86400000;
function todayStr(){ return new Date().toISOString().slice(0,10); }
function daysBetween(aISO, bISO){
  const a = new Date(aISO.slice(0,10));
  const b = new Date(bISO.slice(0,10));
  return Math.round((b - a) / DAY_MS);
}
function batchDaysLeft(b){
  const t = new Date(); t.setHours(0,0,0,0);
  const dateStr = (b.date || '').toString().slice(0,10) || todayStr();
  const exp = new Date(dateStr);
  if(isNaN(exp.getTime())) return NaN; // 非法日期，由调用方判断
  exp.setDate(exp.getDate() + Number(b.expiry||0));
  return Math.round((exp - t) / DAY_MS);
}
function itemWorstExpiry(it){
  // returns {minDays, totalAtRisk, totalExpired, bestBatchDays} or null if no batches
  if(!it.batches || it.batches.length === 0) return null;
  let min = Infinity, totalAtRisk = 0, totalExpired = 0;
  for(const b of it.batches){
    if(b.qty <= 0) continue;
    const d = batchDaysLeft(b);
    const dd = isFinite(d) ? d : -1; // 非法日期按已过期处理（保守触发预警）
    if(dd < min) min = dd;
    if(dd <= 2) totalAtRisk += b.qty;
    if(dd < 0) totalExpired += b.qty;
  }
  if(min === Infinity) return null;
  return { minDays:min, totalAtRisk, totalExpired };
}
function isLowStock(it){
  const t = Number(it.threshold);
  return isFinite(t) ? (Number(it.stock)||0) <= t : (Number(it.stock)||0) <= 10;
}
// 批次状态分级：expired 过期(days<0) / soon 临期(0-2天含) / watch 关注(3-5天) / ok 正常(>5天) / empty 零库存
function batchStatusLevel(daysLeft, qty){
  if(qty <= 0) return 'empty';
  if(!isFinite(daysLeft) || daysLeft < 0) return 'expired';
  if(daysLeft <= 2) return 'soon';
  if(daysLeft <= 5) return 'watch';
  return 'ok';
}
function batchStatusText(level, daysLeft){
  const d = isFinite(daysLeft) ? daysLeft : 0;
  switch(level){
    case 'empty':   return '已售罄';
    case 'expired': return '已过期 · ' + Math.abs(d) + ' 天';
    case 'soon':    return '临期 · 剩 ' + d + ' 天';
    case 'watch':   return '还有 ' + d + ' 天到期';
    default:        return '正常 · 剩 ' + d + ' 天';
  }
}
function batchExpDate(b){
  // YYYY-MM-DD + expiry days → YYYY-MM-DD
  const d = new Date((b.date || todayStr()).slice(0,10));
  d.setDate(d.getDate() + Number(b.expiry||0));
  const pad = n => String(n).padStart(2,'0');
  return d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate());
}
// 聚合所有商品的所有批次 → 返回扁平数组，便于排序、筛选、报表。
// 每项含：itemId/itemName/unit/price/unitCost + batch 原始字段 + daysLeft/expDate/level/statusText
function aggregateAllBatches(){
  const out = [];
  const today = todayStr();
  for(const it of items){
    ensureCost(it);
    if(!it.batches || it.batches.length === 0) continue;
    const uc = avgCostOf(it);
    for(const b of it.batches){
      const daysLeft = batchDaysLeft(b);
      const qty = Math.max(0, Math.round(Number(b.qty)||0));
      const level = batchStatusLevel(daysLeft, qty);
      const costPerUnit = (Number(b.cost) > 0) ? Number(b.cost) : uc;
      out.push({
        // reference keys
        _key: (it.id||'') + '::' + (b.id||Math.random()),
        itemId: it.id,
        batchId: b.id,
        itemName: it.name || '（未命名）',
        latin: it.latin || '',
        unit: it.unit || '份',
        price: Number(it.price)||0,
        // batch
        qty,
        dateIn: b.date || today,
        shelfDays: Number(b.expiry||0),
        note: b.note || '',
        unitCost: costPerUnit,
        // derived
        daysLeft,
        expDate: batchExpDate(b),
        level,                              // expired/soon/watch/ok/empty
        statusText: batchStatusText(level, daysLeft),
        value: qty * (Number(it.price)||0),   // 售价估值
        costTotal: qty * costPerUnit,         // 成本总额
        profitPotential: qty * ((Number(it.price)||0) - costPerUnit) // 潜在毛利
      });
    }
  }
  // 默认排序：先按紧急度 (expired > soon > watch > ok > empty) 再按剩余天数升序
  const rank = { expired:0, soon:1, watch:2, ok:3, empty:4 };
  out.sort((a,b)=>{
    const r = (rank[a.level] ?? 5) - (rank[b.level] ?? 5);
    if(r !== 0) return r;
    if(a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
    if(a.qty !== b.qty) return b.qty - a.qty;
    return (a.itemName||'').localeCompare(b.itemName||'');
  });
  return out;
}
// 批次汇总统计
function summarizeBatches(all){
  const s = { total:0, active:0, totalQty:0, expiredQty:0, soonQty:0, watchQty:0, okQty:0, emptyQty:0,
              value:0, cost:0, profit:0,
              expiredLoss:0,  // 过期批次总成本（潜在损失额）
              soonRisk:0 };   // 临期批次总成本
  for(const b of all){
    s.total++;
    if(b.level !== 'empty') s.active++;
    s.totalQty += b.qty;
    s.value += b.value; s.cost += b.costTotal; s.profit += b.profitPotential;
    if(b.level === 'expired'){ s.expiredQty += b.qty; s.expiredLoss += b.costTotal; }
    else if(b.level === 'soon'){ s.soonQty += b.qty; s.soonRisk += b.costTotal; }
    else if(b.level === 'watch') s.watchQty += b.qty;
    else if(b.level === 'ok') s.okQty += b.qty;
    else s.emptyQty += b.qty;
  }
  return s;
}
function addBatch(item, qty, date, expiry, note){
  if(!Array.isArray(item.batches)) item.batches = [];
  item.batches.push({ id:uid(), qty:Math.round(qty), date: date || todayStr(), expiry: Number(expiry)||0, note: note||'' });
}
function sortBatchesAsc(item){
  if(!Array.isArray(item.batches)) return;
  // FIFO: sort by (date, expiry) ascending so oldest / soonest-expiry first
  item.batches.sort((a,b)=>{
    const da = new Date(a.date).getTime() + Number(a.expiry||0)*DAY_MS;
    const db = new Date(b.date).getTime() + Number(b.expiry||0)*DAY_MS;
    return da - db;
  });
}
function fifoConsume(item, qty){
  // returns the actual qty consumed (should == qty); also consumes from item.batches in-place
  if(!Array.isArray(item.batches) || item.batches.length === 0) return qty;
  sortBatchesAsc(item);
  let remain = qty;
  for(const b of item.batches){
    if(remain <= 0) break;
    if(b.qty <= 0) continue;
    const take = Math.min(b.qty, remain);
    b.qty -= take;
    remain -= take;
  }
  // cleanup zero-qty batches
  item.batches = item.batches.filter(b => b.qty > 0);
  return qty - remain;
}
function batchStock(item){
  if(!Array.isArray(item.batches)) return 0;
  return item.batches.reduce((s,b)=> s + (Number(b.qty)||0), 0);
}
function reconcileBatchStock(item){
  // ensure stock equals sum(batches.qty) when batches exist & user hasn't manually adjusted
  if(!Array.isArray(item.batches) || item.batches.length === 0) return;
  const sum = batchStock(item);
  if((Number(item.stock)||0) !== sum){
    // trust stock field: adjust the newest batch to make up the diff
    const diff = (Number(item.stock)||0) - sum;
    sortBatchesAsc(item);
    const nb = [...item.batches].sort((a,b)=>{
      const da = new Date(a.date).getTime() + Number(a.expiry||0)*DAY_MS;
      const db = new Date(b.date).getTime() + Number(b.expiry||0)*DAY_MS;
      return db - da;
    })[0];
    if(nb){ nb.qty = Math.max(0, nb.qty + diff); if(nb.qty === 0) item.batches = item.batches.filter(b=> b.id !== nb.id); }
  }
}

// ---------- DOM ----------
var $ = (s)=>document.querySelector(s);
var grid = $('#grid');
var searchInput = $('#searchInput');
var secCount = $('#secCount');
var statCount = $('#statCount');
var statStock = $('#statStock');
var statValue = $('#statValue');
var statCost = $('#statCost');
var statProfit = $('#statProfit');
var statGM = $('#statGM');
