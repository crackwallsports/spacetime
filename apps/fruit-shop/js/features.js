'use strict';

// ---------- Render ----------
function render(){
  const q = searchInput.value.trim().toLowerCase();
  const list = items.filter(it=>{
    // search filter
    if(q){
      const nameMatch = (it.name||'').toLowerCase().includes(q);
      const latinMatch = (it.latin||'').toLowerCase().includes(q);
      const noteMatch = (it.note||'').toLowerCase().includes(q);
      if(!nameMatch && !latinMatch && !noteMatch) return false;
    }
    // warn filter
    if(activeWarnFilter === 'low'){
      if(!isLowStock(it) || (Number(it.stock)||0) <= 0) return false;
    } else if(activeWarnFilter === 'expired'){
      const exp = itemWorstExpiry(it);
      if(!exp || exp.totalExpired <= 0) return false;
    } else if(activeWarnFilter === 'soon'){
      const exp = itemWorstExpiry(it);
      // soon: 临期 = 有≤2天批次 but 没有已经过期(归入expired筛选)
      if(!exp || (exp.totalAtRisk <= 0 && exp.totalExpired <= 0)) return false;
      if(exp.totalExpired > 0 && exp.totalAtRisk <= 0) return false;
    }
    return true;
  });

  grid.innerHTML = '';

  if(list.length === 0){
    const empty = document.createElement('div');
    empty.className = 'empty';
    const hasItems = items.length > 0;
    empty.innerHTML = `
      <span class="big-fruit">${hasItems ? '～' : '◆'}</span>
      <h3>${hasItems ? '货架上没有匹配的水果' : '今日货架尚空'}</h3>
      <p>${hasItems ? '换个关键词试试，或新增一种鲜果。' : '点击右上方「新增」录入第一种水果，或使用「AI 批量导入」一键粘贴清单。'}</p>
      <div>
        <button class="btn btn-primary" onclick="document.getElementById('btnAdd').click()">新增水果</button>
        ${!hasItems ? '<button class="btn btn-ghost" onclick="document.getElementById(\'btnAi\').click()" style="margin-left:8px">AI 批量导入</button>' : ''}
      </div>`;
    grid.appendChild(empty);
    updateStats();
    secCount.textContent = `— 0 件 —`;
    return;
  }

  list.forEach((it, idx)=>{
    const card = document.createElement('article');
    const low = isLowStock(it);
    const exp = itemWorstExpiry(it);
    const expLevel = exp ? (exp.minDays < 0 ? 'expired' : (exp.minDays <= 2 ? 'soon' : (exp.minDays <= 5 ? 'watch' : 'ok'))) : 'none';
    let warnBadges = '';
    let cardRibbon = '';
    const stockBadge = it.stock <= 0
      ? `<span class="card-low" title="当前库存为 0，建议尽快补货">售罄</span>`
      : (low ? `<span class="card-low" title="库存低于或等于阈值 ${Number(it.threshold)||10}，建议补货">低库存</span>`
             : `<span class="card-low ok" title="正常在售，库存充足">在售</span>`);
    // expiry visuals:
    //   ribbon (capsule on card top-left): 仅 expired(最严重) 与 soon(临期≤2天) 出 ribbon；watch(3-5天) 只出徽章不抢占视觉
    //   warnBadges chips: 所有等级 + 详细 tooltip
    if(expLevel === 'expired'){
      const days = Math.abs(exp.minDays);
      cardRibbon = `<div class="card-ribbon expired" title="存在已过期批次 · 已过期 ${days} 天 · 共 ${exp.totalExpired} 件，建议下架或报损">⚠ 已过期 · ${days} 天</div>`;
      warnBadges += `<span class="card-warn expired" title="有 ${exp.totalExpired} 件的批次已经超过保质期（过期 ${days} 天），建议立即下架报损">⚠ 已过期 ${exp.totalExpired} 件</span>`;
    } else if(expLevel === 'soon'){
      cardRibbon = `<div class="card-ribbon soon" title="存在 ${exp.totalAtRisk} 件在 2 天内到期（最早还有 ${exp.minDays} 天），建议优先售卖">⏰ 临期 · ${exp.minDays} 天</div>`;
      warnBadges += `<span class="card-warn soon" title="${exp.totalAtRisk} 件会在 2 天内到期（最早一批还有 ${exp.minDays} 天），建议优先/折价售卖">⏰ ${exp.totalAtRisk} 件 2 天内到期</span>`;
    } else if(expLevel === 'watch' && exp){
      // 原"5天内 5天" → 改为清晰语义："还有 N 天到期"
      warnBadges += `<span class="card-warn watch" title="最早一批还有 ${exp.minDays} 天到期，属于 3–5 天区间，注意关注">还有 ${exp.minDays} 天到期</span>`;
    }
    if(low && it.stock > 0){
      const thr = Number(it.threshold)||10;
      warnBadges += `<span class="card-warn low" title="当前库存 ${it.stock} 低于预警阈值 ${thr}，建议尽快进货补货">库存低于阈值 (${thr})</span>`;
    }
    const stockClass = it.stock <= 0 ? 'zero' : (low ? 'low' : '');
    card.className = 'card' + (it.img ? '' : ' no-img') + (expLevel==='expired' ? ' has-expired' : (expLevel==='soon' ? ' has-soon' : (expLevel==='watch' ? ' has-watch' : ''))) + (low ? ' has-low' : '');
    card.style.animationDelay = Math.min(idx*0.04, 0.4) + 's';
    const noteHtml = it.note
      ? `<div class="card-note" title="备注信息 · ${escapeAttr(it.note)}">${escapeHtml(it.note)}</div>`
      : '';

    ensureCost(it);
    const c = avgCostOf(it);
    const gm = grossMarginPct(it);
    const ml = marginLevel(gm);
    const marginChip = it.price > 0
      ? `<span class="card-margin m-${ml}" title="毛利率 = (售价 ¥${(Number(it.price)||0).toFixed(2)} − 成本 ¥${(c||0).toFixed(2)}) ÷ 售价 · 分档：≥40% 优 / 20~40% 良 / &lt;20% 低">
           <b>${gm.toFixed(1)}%</b>
           <span>${ml==='high'?'优':(ml==='mid'?'良':'低')}</span>
         </span>`
      : '';
    const costLine = c > 0
      ? `<div class="card-cost-line" title="单位成本 = 批次加权平均进货价 · 毛利/件 = 售价 − 单位成本">
           <span class="cc-lbl">成本</span><span class="cc-val">¥${c.toFixed(2)}</span>
           <span class="cc-sep"></span>
           <span class="cc-lbl">毛利/件</span><span class="cc-val cc-pro">¥${((Number(it.price)||0) - c).toFixed(2)}</span>
         </div>`
      : '';

    card.innerHTML = `
      <div class="card-head">
        <span class="card-no" title="列表序号">No. ${String(idx+1).padStart(2,'0')}</span>
        ${stockBadge}
        ${marginChip}
      </div>
      <div class="card-img">
        ${cardRibbon}
        ${it.img
          ? `<img src="${it.img}" alt="${escapeAttr(it.name)}" onerror="this.onerror=null;this.style.display='none';this.parentElement.querySelector('.card-img-empty').style.display='flex'" /><div class="card-img-empty" style="display:none">${escapeHtml((it.name||'果').charAt(0))}</div><span class="card-img-tag" title="${it.img.startsWith('data:') ? '图片已编码保存在浏览器本地（不引用本地文件夹）' : '引用本地 images/ 文件夹下的图片文件'}">${it.img.startsWith('data:') ? '本地' : '图'}</span>`
          : `<div class="card-img-empty">${escapeHtml((it.name||'果').charAt(0))}</div>`}
      </div>
      <div class="card-name" title="${escapeAttr(it.name||'未命名')}${it.latin ? ' · '+escapeAttr(it.latin):''}">
        ${escapeHtml(it.name||'未命名')}
        ${it.latin ? `<span class="latin" title="学名 / 别称">${escapeHtml(it.latin)}</span>` : ''}
      </div>
      <div class="card-price" title="售价 · ${formatPrice(it.price)} 元 / ${escapeHtml(it.unit||'份')}">
        <span class="cur">¥</span><span class="num">${formatPrice(it.price)}</span><span class="unit">/ ${escapeHtml(it.unit||'份')}</span>
      </div>
      ${costLine}
      ${warnBadges ? `<div class="card-warns" title="预警信息 · 点击顶部「低库存/临期/过期」标签可筛选">${warnBadges}</div>` : ''}
      ${noteHtml}
      <div class="card-stock-row" title="当前库存量（含全部批次合计）">
        <span class="stock-label">Stock</span>
        <span class="stock-num ${stockClass}" title="当前库存 ${it.stock}${low? '（低于阈值，建议补货）':''}">${it.stock}</span>
        <div class="stock-controls">
          <button class="stock-btn minus" data-act="minus" data-id="${it.id}" title="售卖 / 扣减 1 件 · 按先进先出扣减批次、平均成本">−</button>
          <button class="stock-btn plus" data-act="plus" data-id="${it.id}" title="进货 / 补货 +1 件 · 自动生成新批次、移动加权平均成本">+</button>
        </div>
      </div>
      <div class="card-actions">
        <button class="btn btn-sm btn-citrus" data-act="sell" data-id="${it.id}" title="快速售卖结算：输入数量看应收/毛利，确认后出小票">收银</button>
        <button class="btn btn-sm btn-citrus" data-act="qty" data-id="${it.id}" title="进货/售卖/损耗/盘亏：大数量录入、填本次进价、加备注">批量调整</button>
        <button class="btn btn-sm btn-ghost" data-act="edit" data-id="${it.id}" title="编辑名称/价格/库存/成本/保质期/批次、上传图片">编辑</button>
        <button class="btn btn-sm btn-ghost" data-act="del" data-id="${it.id}" title="删除该水果档案（不可恢复，会保留流水记录）">删除</button>
      </div>
    `;
    grid.appendChild(card);
  });

  secCount.textContent = `— ${list.length}件 —`;
  updateStats();
  updateWarnings();
  updateTabBadge();
}

function fmtMoney(n){
  if(!isFinite(n)) return '0';
  const opts = {maximumFractionDigits:2};
  if(n>0 && n<100) opts.minimumFractionDigits = 2;
  return n.toLocaleString('zh-CN', opts);
}
function updateStats(){
  statCount.textContent = items.length;
  let totalStock = 0, totalValue = 0, totalCost = 0;
  for(const it of items){
    ensureCost(it);
    const s = Number(it.stock)||0;
    const p = Number(it.price)||0;
    totalStock += s;
    totalValue += s * p;
    totalCost += Number(it.costTotal)||0;
  }
  statStock.textContent = totalStock;
  statValue.textContent = fmtMoney(totalValue);
  statCost.textContent = fmtMoney(totalCost);
  const profit = totalValue - totalCost;
  statProfit.textContent = fmtMoney(profit);
  const gmPct = totalValue > 0 ? (profit / totalValue) * 100 : 0;
  statGM.textContent = gmPct ? gmPct.toFixed(1) + '%' : '';
  if(typeof updateBackupIndicator === 'function') updateBackupIndicator();
}

// ---------- Warning dashboard ----------
var activeWarnFilter = null; // 'low' | 'soon' | 'expired' | null
function computeWarningCounts(){
  let low=0, soon=0, expired=0;
  for(const it of items){
    if(isLowStock(it) && (Number(it.stock)||0) > 0) low++;
    const exp = itemWorstExpiry(it);
    if(exp){
      if(exp.totalExpired > 0) expired++;
      else if(exp.totalAtRisk > 0) soon++;
    }
  }
  return {low, soon, expired};
}
function updateWarnings(){
  const c = computeWarningCounts();
  $('#wcLow').textContent = c.low;
  $('#wcSoon').textContent = c.soon;
  $('#wcExpired').textContent = c.expired;
  document.querySelectorAll('.warn-chip[data-warn]').forEach(chip=>{
    const w = chip.dataset.warn;
    chip.classList.toggle('active', activeWarnFilter === w);
  });
  const reset = $('#warnReset');
  reset.classList.toggle('hidden', !activeWarnFilter);
  const hint = $('#warnHint');
  const labels = {low:'低库存', soon:'临期 (≤2天)', expired:'已过期批次'};
  if(activeWarnFilter){
    hint.textContent = '筛选中：' + labels[activeWarnFilter];
  }else{
    hint.textContent = c.low + c.soon + c.expired > 0 ? '点击标签快速聚焦问题商品' : '无预警 · 库存健康';
  }
  // also integrate with render(): need to re-filter based on activeWarnFilter
}
document.querySelectorAll('.warn-chip[data-warn]').forEach(chip=>{
  chip.addEventListener('click', ()=>{
    const w = chip.dataset.warn;
    activeWarnFilter = (activeWarnFilter === w) ? null : w;
    updateWarnings();
    render();
  });
});
$('#warnReset').addEventListener('click', ()=>{
  activeWarnFilter = null;
  updateWarnings();
  render();
});

function formatPrice(p){
  const n = Number(p)||0;
  return n.toLocaleString('zh-CN', {minimumFractionDigits: n>0 && n<100 ? 2 : (Number.isInteger(n)?0:2), maximumFractionDigits:2});
}

function escapeHtml(s){ return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function escapeAttr(s){ return escapeHtml(s).replace(/`/g,'&#96;'); }

// ---------- Stock actions ----------
grid.addEventListener('click', (e)=>{
  const btn = e.target.closest('[data-act]');
  if(!btn) return;
  const id = btn.dataset.id;
  const act = btn.dataset.act;
  const it = items.find(x=>x.id===id);
  if(!it) return;

  if(act==='plus'){
    // 若商品没有保质期，提示用户去编辑里填，避免创建 expiry=0 的"永久过期"批次
    if(!(Number(it.shelfLife) > 0) && !(it.batches && it.batches.some(b => Number(b.expiry) > 0))){
      toast(`${it.name} 未设置保质期，请先在「编辑」里填写`, 'warn');
      openEdit(it);
      return;
    }
    it.stock = (Number(it.stock)||0) + 1;
    ensureCost(it);
    const uc = avgCostOf(it) || defaultCostForPrice(it.price);
    const expDays = Number(it.shelfLife) || (it.batches ? Math.max(...it.batches.map(b=>Number(b.expiry)||0)) : 0) || 0;
    addBatch(it, 1, todayStr(), expDays, '快速 +1');
    // 同步成本到刚建的批次
    if(it.batches && it.batches.length>0){
      const nb = it.batches[it.batches.length-1];
      if(!nb.cost) nb.cost = uc;
    }
    applyStockInCost(it, 1, uc);
    save(); recordTxn(it.id, it.name, +1, 'in', '快速 +1', it.stock); render(); toast(`+1 ${it.name}（进货）`, 'ok');
  } else if(act==='minus'){
    if(it.stock<=0){ toast(`${it.name} 已售罄`, 'err'); return; }
    it.stock = (Number(it.stock)||0) - 1;
    fifoConsume(it, 1);
    applyStockOutCost(it, 1);
    save(); recordTxn(it.id, it.name, -1, 'out', '快速 −1', it.stock); render();
    toast(`−1 ${it.name}（售卖）`, 'ok');
  } else if(act==='qty'){
    openQty(it);
  } else if(act==='sell'){
    openSell(it);
  } else if(act==='edit'){
    openEdit(it);
  } else if(act==='del'){
    // 二次点击确认，替代原生 confirm()，避免预览环境弹窗被拦截
    const delBtn = btn;
    if(!delBtn.dataset.armed){
      delBtn.dataset.armed = '1';
      delBtn.dataset.origText = delBtn.textContent;
      delBtn.textContent = '⚠ 再点确认';
      delBtn.style.background = 'var(--berry)';
      delBtn.style.color = '#fff';
      delBtn.style.borderColor = 'var(--berry)';
      toast(`将删除「${it.name}」· 再点一次确认`, 'warn');
      setTimeout(()=>{ if(delBtn.dataset.armed){ delBtn.dataset.armed=''; delBtn.textContent = delBtn.dataset.origText; delBtn.style.background=''; delBtn.style.color=''; delBtn.style.borderColor=''; } }, 3500);
      return;
    }
    delBtn.dataset.armed = '';
    delBtn.textContent = delBtn.dataset.origText;
    delBtn.style.background = '';
    delBtn.style.color = '';
    delBtn.style.borderColor = '';
    items = items.filter(x=>x.id!==id);
    save(); render();
    toast(`已删除：${it.name}`, 'ok');
  }
});

// ---------- Search ----------
var searchTimer;
searchInput.addEventListener('input', ()=>{
  clearTimeout(searchTimer);
  searchTimer = setTimeout(render, 120);
});

// ---------- Edit modal ----------
var editModal = $('#editModal');
var aiModal = $('#aiModal');
var qtyModal = $('#qtyModal');

$('#btnAdd').addEventListener('click', ()=> openEdit(null));

function openEdit(item){
  editingId = item ? item.id : null;
  // image: data URI → preview; path 'images/xxx' → filename field; path 'data:' → preview
  const imgVal = item ? (item.img || '') : '';
  if(imgVal.startsWith('data:')){
    pendingImage = imgVal;
    $('#fImgName').value = '';
  }else if(imgVal.startsWith('images/')){
    pendingImage = null;
    $('#fImgName').value = imgVal.slice('images/'.length);
  }else{
    pendingImage = null;
    $('#fImgName').value = imgVal;
  }
  $('#editEyebrow').textContent = item ? '编辑条目 · Edit Entry' : '新条目 · New Entry';
  $('#editTitle').innerHTML = item ? '编辑<span class="accent">鲜果</span>' : '录入<span class="accent">鲜果</span>';
  $('#fName').value = item ? (item.name||'') : '';
  $('#fPrice').value = item ? (item.price||'') : '';
  $('#fUnit').value = item ? (item.unit||'') : '';
  $('#fStock').value = item ? (item.stock||'') : '';
  $('#fThreshold').value = item ? (item.threshold != null ? item.threshold : '') : '';
  $('#fShelfLife').value = item ? (item.shelfLife != null ? item.shelfLife : '') : '';
  // cost: prefer item cost, else estimate from price
  let costPrefill = '';
  if(item){
    if(isFinite(Number(item.cost)) && Number(item.cost) > 0) costPrefill = Number(item.cost);
    else if(isFinite(Number(item.price))) costPrefill = defaultCostForPrice(item.price);
  }
  $('#fCost').value = costPrefill;
  $('#fNote').value = item ? (item.note||'') : '';
  renderBatchesForm(item ? (item.batches || []) : []);
  refreshEditMargin();
  syncImgPreview();
  openModal(editModal);
  setTimeout(()=>$('#fName').focus(), 80);
}
function refreshEditMargin(){
  const price = parseFloat($('#fPrice').value);
  let cost = parseFloat($('#fCost').value);
  if(!isFinite(cost) || cost <= 0){
    if(isFinite(price) && price > 0) cost = defaultCostForPrice(price);
    else { $('#fMargin').value = '—'; return; }
  }
  if(!isFinite(price) || price <= 0){ $('#fMargin').value = '—'; return; }
  const pct = ((price - cost) / price) * 100;
  const ml = marginLevel(pct);
  const lab = ml==='high' ? '优' : (ml==='mid' ? '中' : '低');
  $('#fMargin').value = pct.toFixed(1) + '%  ' + lab;
  $('#fMargin').style.color = ml==='high' ? 'var(--leaf-deep)' : (ml==='mid' ? 'var(--forest-deep)' : 'var(--berry)');
}
$('#fPrice').addEventListener('input', ()=>{
  // if cost is empty, auto fill an estimate
  if(!$('#fCost').value){
    const p = parseFloat($('#fPrice').value);
    if(isFinite(p) && p > 0) $('#fCost').value = defaultCostForPrice(p);
  }
  refreshEditMargin();
});
$('#fCost').addEventListener('input', refreshEditMargin);

// ---------- Batches form ----------
var editingBatches = [];
function renderBatchesForm(batches){
  editingBatches = batches.map(b => Object.assign({}, b));
  const list = $('#batchesList');
  if(editingBatches.length === 0){
    list.innerHTML = '<div class="batch-empty">暂无批次 · 保存后进货会自动生成</div>';
    refreshEditMargin();
    return;
  }
  const rows = editingBatches.map((b,i)=>{
    const left = batchDaysLeft(b);
    const cls = left < 0 ? 'exp' : (left <= 2 ? 'warn' : 'ok');
    return `<div class="batch-row" data-i="${i}">
      <input type="number" min="1" step="1" class="b-qty" placeholder="数量" value="${b.qty||0}" />
      <input type="date" class="b-date" value="${b.date||todayStr()}" />
      <input type="number" min="0" step="1" class="b-exp" placeholder="保(天)" value="${b.expiry||0}" />
      <input type="number" min="0" step="0.01" class="b-cost" placeholder="进价" value="${(b.cost!=null&&b.cost!=='')?b.cost:''}" />
      <span class="b-days ${cls}" title="剩余天数">${left>=0?left+'天':'已过期'}</span>
      <button type="button" class="b-del" data-i="${i}" title="删除批次">×</button>
    </div>`;
  }).join('');
  list.innerHTML = rows;
  list.querySelectorAll('.b-qty, .b-date, .b-exp, .b-cost').forEach(inp=>{
    inp.addEventListener('input', ()=>{
      const row = inp.closest('.batch-row');
      const i = +row.dataset.i;
      const b = editingBatches[i]; if(!b) return;
      b.qty = parseInt(row.querySelector('.b-qty').value,10)||0;
      b.date = row.querySelector('.b-date').value || todayStr();
      b.expiry = parseInt(row.querySelector('.b-exp').value,10)||0;
      const cv = row.querySelector('.b-cost').value;
      b.cost = (cv && cv !== '') ? parseFloat(cv)||0 : '';
      const left = batchDaysLeft(b);
      const span = row.querySelector('.b-days');
      span.className = 'b-days ' + (left < 0 ? 'exp' : (left <= 2 ? 'warn' : 'ok'));
      span.textContent = left>=0?left+'天':'已过期';
      // refresh unit cost (fCost) if batches have costs
      syncCostFromBatches();
      refreshEditMargin();
    });
  });
  list.querySelectorAll('.b-del').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const i = +btn.dataset.i;
      editingBatches.splice(i,1);
      renderBatchesForm(editingBatches);
    });
  });
  syncCostFromBatches();
  refreshEditMargin();
}
function syncCostFromBatches(){
  const costs = editingBatches.filter(b => isFinite(Number(b.cost)) && Number(b.cost) > 0 && (Number(b.qty)||0) > 0);
  if(costs.length === 0) return;
  let tc = 0, tq = 0;
  costs.forEach(b => { tc += (Number(b.qty)||0) * Number(b.cost); tq += Number(b.qty)||0; });
  if(tq <= 0) return;
  const avg = tc / tq;
  // only overwrite if user hasn't manually typed something different by >1% tolerance
  const cur = parseFloat($('#fCost').value);
  const prefer = !isFinite(cur) || cur <= 0 || Math.abs(cur - avg)/avg > 0.01;
  if(prefer){ $('#fCost').value = Math.round(avg*100)/100; }
}
$('#btnAddBatch').addEventListener('click', ()=>{
  const shelfLife = parseInt($('#fShelfLife').value,10)||7;
  const costPref = parseFloat($('#fCost').value) || defaultCostForPrice(parseFloat($('#fPrice').value)||0);
  editingBatches.push({
    id:uid(),
    qty:Math.max(1, parseInt($('#fStock').value,10)||0) || 1,
    date: todayStr(),
    expiry:shelfLife,
    cost: costPref || 0,
    note:''
  });
  renderBatchesForm(editingBatches);
});

function syncImgPreview(){
  const wrap = $('#imgPreview');
  if(pendingImage){
    $('#imgPreviewImg').src = pendingImage;
    wrap.classList.remove('hidden');
    $('#imgUploader').classList.add('hidden');
  }else{
    wrap.classList.add('hidden');
    $('#imgUploader').classList.remove('hidden');
  }
}

// image upload
var uploader = $('#imgUploader');
var imgFile = $('#imgFile');
var imgPick = $('#imgPick');
uploader.addEventListener('click', ()=> imgFile.click());
var onPick = (e)=>{ const f = e.target.files[0]; if(f) readImage(f); e.target.value=''; };
imgFile.addEventListener('change', onPick);
imgPick.addEventListener('change', onPick);
['dragover','dragenter'].forEach(ev=> uploader.addEventListener(ev, e=>{e.preventDefault();uploader.classList.add('dragover');}));
['dragleave','drop'].forEach(ev=> uploader.addEventListener(ev, e=>{e.preventDefault();uploader.classList.remove('dragover');}));
uploader.addEventListener('drop', (e)=>{
  const f = e.dataTransfer.files[0];
  if(f && f.type.startsWith('image/')) readImage(f);
});
// paste image
document.addEventListener('paste', (e)=>{
  if(!editModal.classList.contains('open')) return;
  const items = (e.clipboardData||{}).items || [];
  for(const it of items){
    if(it.type && it.type.startsWith('image/')){
      const f = it.getAsFile();
      if(f){ readImage(f); e.preventDefault(); return; }
    }
  }
});
$('#imgClear').addEventListener('click', (e)=>{ e.stopPropagation(); pendingImage=null; syncImgPreview(); });

// ---------- File System Access API: connect images/ folder & auto-save uploads ----------
async function idbGet(){
  return new Promise((res)=>{
    const req = indexedDB.open(FOLDER_DB, 1);
    req.onupgradeneeded = ()=>{ req.result.createObjectStore('handles'); };
    req.onsuccess = async ()=>{
      const db = req.result;
      if(!db.objectStoreNames.contains('handles')){ db.close(); res(null); return; }
      const tx = db.transaction('handles','readonly');
      const g = tx.objectStore('handles').get(FOLDER_KEY);
      g.onsuccess = ()=> res(g.result || null);
      g.onerror = ()=> res(null);
    };
    req.onerror = ()=> res(null);
  });
}
async function idbPut(handle){
  return new Promise((res)=>{
    const req = indexedDB.open(FOLDER_DB, 1);
    req.onupgradeneeded = ()=>{ req.result.createObjectStore('handles'); };
    req.onsuccess = ()=>{
      const db = req.result;
      const tx = db.transaction('handles','readwrite');
      tx.objectStore('handles').put(handle, FOLDER_KEY);
      tx.oncomplete = ()=>{ db.close(); res(true); };
      tx.onerror = ()=> res(false);
    };
    req.onerror = ()=> res(false);
  });
}
async function idbDel(){
  return new Promise((res)=>{
    const req = indexedDB.open(FOLDER_DB, 1);
    req.onupgradeneeded = ()=>{ req.result.createObjectStore('handles'); };
    req.onsuccess = ()=>{
      const db = req.result;
      const tx = db.transaction('handles','readwrite');
      tx.objectStore('handles').delete(FOLDER_KEY);
      tx.oncomplete = ()=>{ db.close(); res(true); };
      tx.onerror = ()=> res(false);
    };
    req.onerror = ()=> res(false);
  });
}
async function verifyPermission(handle){
  if(!handle) return false;
  const opts = { mode:'readwrite' };
  if(await handle.queryPermission(opts) === 'granted') return true;
  if(await handle.requestPermission(opts) === 'granted') return true;
  return false;
}
function updateFolderUI(){
  const label = $('#folderLabel');
  const btn = $('#btnConnectFolder');
  if(!fsSupported){
    label.textContent = '本地文件夹模式不可用';
    btn.style.opacity = '0.6';
    btn.title = '当前浏览器不支持 File System Access API（仅 Chrome/Edge 可用）。上传图片将内嵌为 base64。';
    return;
  }
  if(folderHandle){
    label.textContent = '已连接：' + folderHandle.name;
    btn.title = '点击断开文件夹';
  }else{
    label.textContent = '连接 images 文件夹';
    btn.title = '连接本地 images 文件夹后，上传的图片会自动保存为文件并按路径引用';
  }
}
$('#btnConnectFolder').addEventListener('click', async ()=>{
  if(!fsSupported){ toast('当前浏览器不支持文件夹连接（建议用 Chrome / Edge）', 'err'); return; }
  if(folderHandle){
    // disconnect
    folderHandle = null;
    await idbDel();
    updateFolderUI();
    toast('已断开图片文件夹（之后上传将回退为 base64 内嵌）', 'ok');
    return;
  }
  try{
    const handle = await window.showDirectoryPicker({ id:'images', mode:'readwrite', startIn:'pictures' });
    const ok = await verifyPermission(handle);
    if(!ok){ toast('未授予文件夹读写权限', 'err'); return; }
    folderHandle = handle;
    await idbPut(handle);
    updateFolderUI();
    toast('已连接「' + handle.name + '」，上传图片将自动保存到此文件夹', 'ok');
  }catch(err){
    if(err && err.name !== 'AbortError') toast('连接文件夹失败：' + (err.message||err), 'err');
  }
});
// try restore on load
(async ()=>{
  if(!fsSupported){ updateFolderUI(); return; }
  const stored = await idbGet();
  if(stored){
    const ok = await verifyPermission(stored);
    folderHandle = ok ? stored : null;
  }
  updateFolderUI();
})();

// sanitize filename: ascii + safe; for non-ascii (e.g. Chinese) use timestamp prefix to avoid surprises
function makeImageName(file){
  const ext = (file.name.match(/\.([a-zA-Z0-9]+)$/) || [, file.type.split('/')[1] || 'jpg'])[1].toLowerCase();
  const safe = file.name.replace(/[^\w.\-\u4e00-\u9fff]+/g,'_').replace(/^\.+/,'');
  const base = safe.replace(/\.[a-zA-Z0-9]+$/, '');
  if(base && /^[\w\u4e00-\u9fff\-_.]+$/.test(base)) return base + '.' + ext;
  return 'fruit_' + Date.now().toString(36) + '.' + ext;
}
async function saveImageToFolder(file){
  if(!folderHandle) return null;
  let name = makeImageName(file);
  // avoid overwrite: append _2, _3 if exists
  let final = name, i = 1;
  while(true){
    try{
      // probe existence: getFileHandle with create:false
      await folderHandle.getFileHandle(final, { create:false });
      const dot = name.lastIndexOf('.');
      final = (dot>0 ? name.slice(0,dot) : name) + '_' + (++i) + (dot>0 ? name.slice(dot) : '');
    }catch(err){
      if(err && err.name === 'NotFoundError') break; // not present → use final
      // other errors (TypeMismatchError for missing extension, etc.) → just use final
      break;
    }
  }
  const fh = await folderHandle.getFileHandle(final, { create:true });
  const w = await fh.createWritable();
  await w.write(file);
  await w.close();
  return 'images/' + final;
}

async function readImage(file){
  if(file.size > 10*1024*1024){
    toast('图片超过 10MB，请压缩后再试', 'err');
    return;
  }
  // if folder connected, save file there and store path (no base64 bloat)
  if(folderHandle){
    try{
      const path = await saveImageToFolder(file);
      if(path){
        pendingImage = path;
        $('#fImgName').value = path.slice('images/'.length);
        syncImgPreview();
        toast('已保存到「' + folderHandle.name + '」：' + path, 'ok');
        return;
      }
    }catch(err){
      toast('保存到文件夹失败，回退为内嵌：' + (err.message||err), 'err');
    }
  }
  // fallback: base64 data URI
  const r = new FileReader();
  r.onload = ()=>{ pendingImage = r.result; syncImgPreview(); };
  r.onerror = ()=> toast('读取图片失败', 'err');
  r.readAsDataURL(file);
}

// live preview when typing filename
$('#fImgName').addEventListener('input', ()=>{
  const v = $('#fImgName').value.trim();
  if(!v){ pendingImage = null; syncImgPreview(); return; }
  // if value still a full data URI from earlier upload, keep preview; else clear preview (path can't be base64-previewed reliably without fetch)
  if(pendingImage && pendingImage.startsWith('data:')){
    // user is typing a filename while a base64 was staged → treat filename as intent, drop base64
    pendingImage = null;
  }
  syncImgPreview();
});

$('#saveBtn').addEventListener('click', ()=>{
  const name = $('#fName').value.trim();
  const price = parseFloat($('#fPrice').value);
  const stock = parseInt($('#fStock').value, 10);
  const rawCost = parseFloat($('#fCost').value);
  if(!name){ toast('请填写水果名称', 'err'); $('#fName').focus(); return; }
  if(isNaN(price) || price<0){ toast('请填写有效单价', 'err'); $('#fPrice').focus(); return; }
  if(isNaN(stock) || stock<0){ toast('请填写有效库存', 'err'); $('#fStock').focus(); return; }
  const userUnitCost = isFinite(rawCost) && rawCost >= 0 ? rawCost : defaultCostForPrice(price);

  const unit = $('#fUnit').value.trim() || '份';
  const note = $('#fNote').value.trim();
  const latin = deriveLatin(name);
  // resolve image:
  let rawImg = $('#fImgName').value.trim() || pendingImage || '';
  let img;
  if(!rawImg) img = '';
  else if(rawImg.startsWith('data:')) img = rawImg;
  else if(rawImg.startsWith('images/') || rawImg.startsWith('/') || /^[a-z]+:\/\//i.test(rawImg)) img = rawImg;
  else img = 'images/' + rawImg;

  if(editingId){
    const it = items.find(x=>x.id===editingId);
    const oldStock = Number(it.stock)||0;
    const newStock = stock;
    const nameChanged = it.name !== name;
    const threshold = parseInt($('#fThreshold').value,10);
    const shelfLife = parseInt($('#fShelfLife').value,10);
    // carry forward batch cost (if set)
    const batches = editingBatches.filter(b => (Number(b.qty)||0) > 0).map(b => ({
      id: b.id || uid(),
      qty: Math.round(Number(b.qty)||0),
      date: b.date || todayStr(),
      expiry: Number(b.expiry)||0,
      cost: (isFinite(Number(b.cost)) && Number(b.cost)>=0) ? Number(b.cost) : (userUnitCost || 0),
      note: b.note||''
    }));
    Object.assign(it, { name, latin, price, unit, stock, note, img,
      threshold: isFinite(threshold) ? threshold : null,
      shelfLife: isFinite(shelfLife) ? shelfLife : null,
      batches });
    // costs: rebuild from batches first; if no batch costs, use userUnitCost × stock as costTotal
    rebuildCostFromBatches(it);
    if((!it.batches || it.batches.length===0) || (Number(it.costTotal)||0) <= 0){
      it.costTotal = Math.max(0, (userUnitCost || defaultCostForPrice(price)) * Math.max(0, stock));
      it.cost = stock > 0 ? it.costTotal / stock : (userUnitCost || defaultCostForPrice(price));
    }
    reconcileBatchStock(it);
    // cost adjustments for stock delta (编辑调整按比例随 stock 变化)
    if(newStock !== oldStock){
      applyAdjustCost(it, oldStock, newStock, userUnitCost);
      recordTxn(it.id, it.name, newStock - oldStock, 'adj', nameChanged ? `编辑调整（含改名：${it.name}→${name}）` : '编辑调整', newStock);
    }
    toast(`已更新：${name}`, 'ok');
  }else{
    const threshold = parseInt($('#fThreshold').value,10);
    const shelfLife = parseInt($('#fShelfLife').value,10);
    let batches = editingBatches.filter(b => (Number(b.qty)||0) > 0).map(b => ({
      id: b.id || uid(),
      qty: Math.round(Number(b.qty)||0),
      date: b.date || todayStr(),
      expiry: Number(b.expiry)||0,
      cost: (isFinite(Number(b.cost)) && Number(b.cost)>=0) ? Number(b.cost) : (userUnitCost || 0),
      note: b.note||''
    }));
    if(batches.length === 0 && stock > 0){
      batches = [{ id:uid(), qty:stock, date: todayStr(), expiry: (isFinite(shelfLife)?shelfLife:0),
        cost: userUnitCost || defaultCostForPrice(price), note:'初始录入批次' }];
    }
    const it = { id:uid(), name, latin, price, unit, stock, note, img,
      threshold: isFinite(threshold) ? threshold : null,
      shelfLife: isFinite(shelfLife) ? shelfLife : null,
      cost: userUnitCost || defaultCostForPrice(price),
      costTotal: 0,
      batches };
    rebuildCostFromBatches(it);
    if((Number(it.costTotal)||0) <= 0){
      it.costTotal = Math.max(0, (userUnitCost || defaultCostForPrice(price)) * Math.max(0, stock));
    }
    reconcileBatchStock(it);
    items.unshift(it);
    if(stock > 0) recordTxn(it.id, it.name, stock, 'in', '新增录入初始库存', stock);
    toast(`已新增：${name}`, 'ok');
  }
  save();
  closeModal(editModal);
  render();
});

function deriveLatin(name){
  // simple: leave latin field empty unless user supplied one in note like (Latin)
  const m = (name||'').match(/\(([A-Za-z][A-Za-z\s']+)\)/);
  return m ? m[1].trim() : '';
}

// ---------- AI Batch ----------
$('#btnAi').addEventListener('click', ()=>{
  pendingBatch = [];
  $('#aiText').value = '';
  $('#previewWrap').classList.add('hidden');
  $('#previewList').innerHTML = '';
  $('#parseStatus').classList.add('hidden');
  openModal(aiModal);
});

$('#parseBtn').addEventListener('click', ()=>{
  const text = $('#aiText').value;
  pendingBatch = parseBatch(text);
  const status = $('#parseStatus');
  status.classList.remove('hidden','err');
  if(pendingBatch.length === 0){
    status.classList.add('err');
    $('#parseMsg').textContent = '未能解析任何条目 — 请检查格式';
    $('#previewWrap').classList.add('hidden');
    return;
  }
  $('#parseMsg').textContent = `已解析 ${pendingBatch.length} 条 · 可预览`;
  renderPreview();
});

function parseBatch(text){
  if(!text || !text.trim()) return [];
  const lines = text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  const out = [];
  for(let line of lines){
    // skip separators / headers
    if(/^[-_=*]{3,}$/.test(line)) continue;
    if(/^(名称|品名|name|水果)/i.test(line) && /(价格|price|单价)/i.test(line)) continue;

    // Try to extract: name, price, stock, note (in flexible order)
    // Strategy: split by common separators first, then identify fields
    let parts;
    // try: "name, price, stock, note"
    if(line.includes(',') || line.includes('，')){
      parts = line.split(/[,，]/).map(p=>p.trim()).filter(Boolean);
    }else if(line.includes('\t')){
      parts = line.split(/\t/).map(p=>p.trim()).filter(Boolean);
    }else{
      // space-separated: try to find numeric tokens
      parts = splitSpaceSmart(line);
    }

    const item = parseParts(parts);
    if(item && item.name) out.push(item);
  }
  return out;
}

function splitSpaceSmart(line){
  // Extract price like "3.5" or "3.5元/500g"
  // Heuristic: split into tokens by spaces, then identify numeric-leading tokens as price/stock
  const tokens = line.split(/\s+/).filter(Boolean);
  if(tokens.length === 0) return [];
  // If only 1 token, treat as name
  if(tokens.length === 1) return [tokens[0]];
  return tokens;
}

function parseParts(parts){
  if(!parts || parts.length === 0) return null;
  if(parts.length === 1){
    const n = (parts[0]||'').trim();
    if(!n) return null;
    return { name:n, latin:'', price:0, unit:'份', stock:0, note:'', img:'' };
  }

  let name='', latin='', price=0, unit='份', stock=0, note='';
  const others = [];
  let foundPrice=false, foundStock=false;

  for(let p of parts){
    p = (p||'').trim();
    if(!p) continue;

    // 1. price with unit: "3.5/500g", "3.5元/500g", "8元/个", "¥8.8/个"
    let m = p.match(/^(?:¥|￥)?\s*(\d+(?:\.\d+)?)\s*元?\s*[\/／]\s*((?:500)?g|kg|个|斤|筐|箱|盒|份|条|粒)$/i);
    if(m && !foundPrice){ price = parseFloat(m[1]); unit = m[2].toLowerCase(); foundPrice = true; continue; }

    // 2. price with ¥ prefix or 元 suffix: "¥3.5", "3.5元"
    m = p.match(/^(?:¥|￥)\s*(\d+(?:\.\d+)?)$/) || p.match(/^(\d+(?:\.\d+)?)\s*元$/);
    if(m && !foundPrice){ price = parseFloat(m[1]); foundPrice = true; continue; }

    // 3. explicit stock: "库存20", "20个", "20件"
    m = p.match(/^库存\s*(\d+)$/);
    if(m && !foundStock){ stock = parseInt(m[1],10); foundStock = true; continue; }
    m = p.match(/^(\d+)\s*(?:个|件|斤|箱|筐|盒|粒|条)$/);
    if(m && !foundStock){ stock = parseInt(m[1],10); foundStock = true; continue; }

    // 4. decimal-only → price
    m = p.match(/^(\d+\.\d+)$/);
    if(m && !foundPrice){ price = parseFloat(m[1]); foundPrice = true; continue; }

    // 5. plain integer → first to price, second to stock
    m = p.match(/^(\d+)$/);
    if(m){
      const n = parseInt(m[1],10);
      if(!foundPrice){ price = n; foundPrice = true; continue; }
      if(!foundStock){ stock = n; foundStock = true; continue; }
    }

    // 6. otherwise → text (first = name, rest = note)
    others.push(p);
  }

  if(others.length){
    name = others[0];
    latin = deriveLatin(name);
    if(others.length > 1) note = others.slice(1).join(' · ');
  }

  // fallback: try to peel a trailing price off the name ("苹果3.5")
  if(!foundPrice && name){
    const m = name.match(/^(.+?)(\d+(?:\.\d+)?)\s*元?$/);
    if(m && m[1].length >= 1){
      name = m[1];
      price = parseFloat(m[2]);
      latin = deriveLatin(name);
    }
  }

  if(!name) return null;
  return { name, latin, price, unit, stock, note, img:'' };
}

function renderPreview(){
  const list = $('#previewList');
  list.innerHTML = '';
  pendingBatch.forEach((it, i)=>{
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;align-items:center;padding:8px 10px;background:var(--paper-2);border:1px solid var(--border);border-radius:8px;font-size:13px';
    row.innerHTML = `
      <span style="font-family:var(--mono);font-size:10px;color:var(--forest);min-width:24px">${String(i+1).padStart(2,'0')}</span>
      <span style="font-family:var(--serif);font-weight:500;flex:1">${escapeHtml(it.name)}</span>
      <span style="font-family:var(--mono);color:var(--ink)">¥${formatPrice(it.price)} / ${escapeHtml(it.unit||'份')}</span>
      <span style="font-family:var(--mono);color:${it.stock<=0?'var(--berry)':'var(--ink)'};min-width:36px;text-align:right">×${it.stock}</span>
      ${it.note ? `<span style="font-family:var(--serif);font-style:italic;font-size:12px;color:var(--forest);max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(it.note)}</span>` : ''}
    `;
    list.appendChild(row);
  });
  $('#previewCount').textContent = `· ${pendingBatch.length} 条`;
  $('#previewWrap').classList.remove('hidden');
}

$('#aiSaveBtn').addEventListener('click', ()=>{
  if(pendingBatch.length === 0){
    // try parse first
    pendingBatch = parseBatch($('#aiText').value);
    if(pendingBatch.length === 0){
      toast('无可写入的条目，请先解析', 'err');
      return;
    }
  }
  pendingBatch.forEach(src=>{
    const it = Object.assign({ id:uid() }, src);
    items.unshift(it);
    if((Number(it.stock)||0) > 0) recordTxn(it.id, it.name, Number(it.stock), 'in', 'AI 批量导入', it.stock);
  });
  save();
  closeModal(aiModal);
  render();
  toast(`已写入 ${pendingBatch.length} 条鲜果`, 'ok');
  pendingBatch = [];
});

// ---------- Export / Import ----------
$('#btnExport').addEventListener('click', ()=>{
  const data = JSON.stringify({ version:1, exportedAt:new Date().toISOString(), items, txns }, null, 2);
  const blob = new Blob([data], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `fresh-fruit-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  // 记录本次备份时间（用于每日备份提醒）
  try{ localStorage.setItem(BACKUP_KEY, new Date().toISOString()); }catch(e){}
  if(typeof updateBackupIndicator === 'function') updateBackupIndicator();
  toast(`已导出 ${items.length} 条品项 + ${txns.length} 条流水至 JSON`, 'ok');
});

// ---------- Import: 双模式（合并 / 覆盖） ----------
// 导入流程：选文件 → 解析校验 → 弹「合并 / 覆盖」选择弹窗
//   合并：按名称匹配，同名累加库存+新增批次+补流水；新名直接新增
//   覆盖：清空当前全部数据替换为导入数据（二次红色确认）
var pendingImport = null; // { cleaned, importedTxns }

$('#importFile').addEventListener('change', (e)=>{
  const f = e.target.files[0];
  if(!f) return;
  const r = new FileReader();
  r.onload = ()=>{
    try{
      const data = JSON.parse(r.result);
      const arr = Array.isArray(data) ? data : data.items;
      if(!Array.isArray(arr)) throw new Error('格式无效');
      const cleaned = arr.map(normalize).filter(Boolean);
      if(cleaned.length === 0) throw new Error('未找到有效条目');
      const importedTxns = Array.isArray(data.txns) ? data.txns.filter(t => t && t.id && t.ts) : [];
      // 预计算合并预览：多少同名、多少新品
      let matchCount = 0, newCount = 0;
      const lowerNames = new Set(items.map(it => (it.name||'').trim().toLowerCase()));
      cleaned.forEach(it => {
        if(lowerNames.has((it.name||'').trim().toLowerCase())) matchCount++;
        else newCount++;
      });
      pendingImport = { cleaned, importedTxns };
      const curItems = items.length;
      const curTxns = txns.length;
      const txnsStr = importedTxns.length ? ` + ${importedTxns.length} 条流水` : '';
      $('#importModeSummary').innerHTML =
        `文件包含 <b>${cleaned.length}</b> 条品项${txnsStr}。<br>` +
        `当前库存：<b>${curItems}</b> 条品项 / ${curTxns} 条流水。<br>` +
        `合并预览：<b style="color:var(--leaf)">${matchCount}</b> 条同名将合并 · ` +
        `<b style="color:var(--gold)">${newCount}</b> 条将新增`;
      openModal(importModeModal);
    }catch(err){
      toast('导入失败：' + err.message, 'err');
    }
    e.target.value = '';
  };
  r.readAsText(f);
});

// 合并模式：按名称匹配，同名累加库存+新增批次+补流水，新品直接添加
$('#importMergeBtn').addEventListener('click', ()=>{
  if(!pendingImport) return;
  const { cleaned, importedTxns } = pendingImport;
  pendingImport = null;
  closeModal(importModeModal);
  let added = 0, merged = 0;
  cleaned.forEach(src => {
    const existing = items.find(it =>
      (it.name||'').trim().toLowerCase() === (src.name||'').trim().toLowerCase()
    );
    if(existing){
      // 合并：追加批次（重新生成 ID 避免冲突），重算库存与成本
      const addQty = (src.batches||[]).reduce((s,b)=> s + (Number(b.qty)||0), 0);
      const newBatches = (src.batches||[]).filter(b => (Number(b.qty)||0) > 0).map(b => ({
        id: uid(),
        qty: Math.round(Number(b.qty)||0),
        date: b.date || todayStr(),
        expiry: Number(b.expiry)||0,
        cost: (isFinite(Number(b.cost)) && Number(b.cost) >= 0) ? Number(b.cost) : Number(src.cost)||defaultCostForPrice(src.price),
        note: b.note || '导入合并批次'
      }));
      existing.batches = (existing.batches||[]).concat(newBatches);
      existing.stock = existing.batches.reduce((s,b)=> s + (Number(b.qty)||0), 0);
      rebuildCostFromBatches(existing);
      // 补充空字段（不覆盖用户已有值）
      if(!existing.latin && src.latin) existing.latin = src.latin;
      if(!existing.img && src.img) existing.img = src.img;
      if(!existing.note && src.note) existing.note = src.note;
      if((existing.threshold == null) && src.threshold != null) existing.threshold = src.threshold;
      if((existing.shelfLife == null) && src.shelfLife != null) existing.shelfLife = src.shelfLife;
      if(addQty > 0){
        recordTxn(existing.id, existing.name, addQty, 'in', '导入合并：追加库存', existing.stock);
      }
      merged++;
    } else {
      // 新品：直接添加（normalize 已分配 id/batches）
      const newItem = { ...src, id: uid() };
      items.push(newItem);
      if((Number(newItem.stock)||0) > 0){
        recordTxn(newItem.id, newItem.name, Number(newItem.stock), 'in', '导入新增', newItem.stock);
      }
      added++;
    }
  });
  // 合并流水：导入的放前面，按 id|ts 去重，截断 2000
  if(importedTxns.length){
    txns = importedTxns.concat(txns);
    const seen = new Set();
    txns = txns.filter(t => {
      const k = t.id + '|' + t.ts;
      if(seen.has(k)) return false;
      seen.add(k); return true;
    });
    if(txns.length > 2000) txns = txns.slice(0, 2000);
    saveTxns();
  }
  save(); render(); renderBatches(); renderLedger();
  toast(`合并完成：新增 ${added} 条，同名合并 ${merged} 条`, 'ok');
});

// 覆盖模式：二次红色确认 → 清空替换
$('#importOverwriteBtn').addEventListener('click', ()=>{
  if(!pendingImport) return;
  const { cleaned, importedTxns } = pendingImport;
  // 二次确认（不关模式弹窗，取消后可改选合并）
  customConfirm({
    title: '⚠ 确认覆盖',
    eyebrow: '危险操作',
    body: `将清空当前 ${items.length} 条品项 + ${txns.length} 条流水，替换为导入的 ${cleaned.length} 条品项。此操作不可撤销，确定覆盖吗？`,
    onOk: () => {
      pendingImport = null;
      closeModal(importModeModal);
      items = cleaned;
      txns = importedTxns.slice();
      if(txns.length > 2000) txns = txns.slice(0, 2000);
      save(); saveTxns();
      render(); renderBatches(); renderLedger();
      toast(`已覆盖：${items.length} 条品项 + ${txns.length} 条流水`, 'ok');
    }
  });
});

// ---------- Demo Scenes Loader ----------
// 示例数据不再硬编码在 JS 里，改为从 data/*.json 读入。
// 由于 file:// 下 fetch() 会被浏览器 CORS 拦截，我们走「用户手动选文件」的路径。
// 但如果用户用本地静态服务器打开 (http://)，则 fetch 可以直接成功，自动无感加载。
//
// 公共入口：加载一个场景 JSON（meta + items），生成商品 + 批次 + 流水，然后保存/渲染/弹今日提醒。
function loadSceneJson(sceneObj, sceneLabel){
  if(!sceneObj || !Array.isArray(sceneObj.items)) throw new Error('场景 JSON 缺少 items 数组');
  const newItems = buildDemoItemsFromRaw(sceneObj.items);
  const newTxns = buildDemoTxns(newItems);
  items = newItems;
  txns = newTxns;
  save(); saveTxns();
  // 切到「今日货架」Tab
  activeView = 'shelf';
  document.querySelectorAll('.tab').forEach(t=>{
    const on = t.dataset.tab === 'shelf';
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.querySelectorAll('.view').forEach(v=> v.classList.remove('active'));
  $('#view-shelf').classList.add('active');
  render(); renderBatches(); renderLedger();
  const label = (sceneObj.meta && sceneObj.meta.name) || sceneLabel || '场景';
  toast(`已加载「${label}」：${items.length} 种商品 + ${txns.length} 条流水`, 'ok');
  // 自动弹出今日提醒（展示临期/过期清单）
  closeModal(dailyBriefModal);
  setTimeout(() => openDailyBrief(), 180);
}

// 按钮：每个场景卡片的「浏览 JSON 文件」触发隐藏 input[type=file]
document.querySelectorAll('.btn-scene-file').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    const key = btn.closest('.scene-card').dataset.scene;
    const path = btn.dataset.sceneFile;
    // 尝试自动 fetch（仅在 http(s):// 环境生效）
    fetchSceneJson(path).then(data => {
      try{
        loadSceneJson(data, path);
        closeModal(scenesModal);
      }catch(err){ toast('加载失败：' + err.message, 'err'); }
    }).catch(()=>{
      // file:// 或跨域失败：走用户手动选文件
      const input = document.querySelector(`input[data-scene-input="${key}"]`);
      if(input) input.click();
    });
  });
});

// input[type=file]: 用户选好 JSON → 读入 → 解析 → loadSceneJson
document.querySelectorAll('input[data-scene-input]').forEach(inp=>{
  inp.addEventListener('change', (e)=>{
    const f = e.target.files && e.target.files[0];
    if(!f) return;
    const r = new FileReader();
    r.onload = () => {
      try{
        const data = JSON.parse(r.result);
        loadSceneJson(data, f.name);
        closeModal(scenesModal);
      }catch(err){
        toast('JSON 解析失败：' + err.message, 'err');
      }
    };
    r.onerror = () => toast('读取文件失败', 'err');
    r.readAsText(f);
    e.target.value = '';
  });
});

// 原来的「示例数据」按钮：直接打开场景选择模态框
$('#btnDemo').addEventListener('click', ()=>{
  openModal(scenesModal);
});

// normalize() 已移至 core.js（load() 在 core.js 解析期执行，需保证 normalize 可用）

// ---------- Modal helpers ----------
function openModal(m){
  m.classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeModal(m){
  m.classList.remove('open');
  document.body.style.overflow = '';
}
var batchEditModal = $('#batchEditModal');
var batchLossModal = $('#batchLossModal');
var batchExtendModal = $('#batchExtendModal');
var confirmModal = $('#confirmModal');
var importModeModal = $('#importModeModal');
var sellModal = $('#sellModal');
var receiptModal = $('#receiptModal');
var dailyModal = $('#dailyModal');
var stocktakeModal = $('#stocktakeModal');
var replenishModal = $('#replenishModal');
var dailyBriefModal = $('#dailyBriefModal');
var scenesModal = $('#scenesModal');
document.querySelectorAll('[data-close]').forEach(b=> b.addEventListener('click', ()=>{ closeModal(editModal); closeModal(aiModal); closeModal(qtyModal); closeModal(batchEditModal); closeModal(batchLossModal); closeModal(batchExtendModal); closeModal(confirmModal); closeModal(importModeModal); closeModal(sellModal); closeModal(dailyModal); closeModal(stocktakeModal); closeModal(replenishModal); closeModal(dailyBriefModal); closeModal(scenesModal); }));
[editModal, aiModal, qtyModal, batchEditModal, batchLossModal, batchExtendModal, confirmModal, importModeModal, sellModal, receiptModal, dailyModal, stocktakeModal, replenishModal, dailyBriefModal, scenesModal].forEach(m=>{
  m.addEventListener('click', (e)=>{ if(e.target === m) closeModal(m); });
});
// 自定义确认弹窗（替代原生 confirm()，避免预览 iframe 拦截）
var confirmCallback = null;
function customConfirm({ title, body, eyebrow, onOk }){
  $('#confirmTitle').textContent = title || '确认操作';
  $('#confirmBody').textContent = body || '';
  $('#confirmEyebrow').textContent = eyebrow || '请确认';
  confirmCallback = onOk || null;
  openModal(confirmModal);
}
$('#confirmOk').addEventListener('click', ()=>{
  const cb = confirmCallback;
  confirmCallback = null;
  closeModal(confirmModal);
  if(typeof cb === 'function') cb();
});
document.addEventListener('keydown', (e)=>{
  if(e.key === 'Escape'){ closeModal(editModal); closeModal(aiModal); closeModal(qtyModal); closeModal(batchEditModal); closeModal(batchLossModal); closeModal(batchExtendModal); closeModal(confirmModal); closeModal(importModeModal); closeModal(sellModal); closeModal(receiptModal); closeModal(dailyModal); closeModal(stocktakeModal); closeModal(replenishModal); closeModal(dailyBriefModal); closeModal(scenesModal); }
  if((e.ctrlKey||e.metaKey) && e.key === 'k'){ e.preventDefault(); searchInput.focus(); searchInput.select(); }
});

// ---------- Stocktake Modal (库存盘点表) ----------
function openStocktake(){
  const list = items.slice().sort((a,b)=> (a.name||'').localeCompare(b.name||''));
  $('#stocktakeEyebrow').textContent = '库存盘点表 · ' + todayStr() + ' · 共 ' + list.length + ' 种';
  const tbl = $('#stocktakeTable');
  if(list.length === 0){
    tbl.innerHTML = '<tr><td style="text-align:center;padding:40px;color:var(--muted)">暂无商品</td></tr>';
  } else {
    tbl.innerHTML =
      '<thead style="position:sticky;top:0;background:var(--surface-muted);z-index:1"><tr>' +
        '<th style="text-align:left;padding:8px 10px;font-size:11px;color:var(--muted)">商品</th>' +
        '<th style="text-align:right;padding:8px 8px;font-size:11px;color:var(--muted)">单位</th>' +
        '<th style="text-align:right;padding:8px 8px;font-size:11px;color:var(--muted)">系统库存</th>' +
        '<th style="text-align:right;padding:8px 10px;font-size:11px;color:var(--muted)">实盘数</th>' +
      '</tr></thead><tbody>' +
      list.map((it,idx) => {
        return '<tr style="border-bottom:1px solid var(--border)">' +
          '<td style="padding:10px"><span style="font-weight:600">' + escapeHtml(it.name||'未命名') + '</span>' +
            (it.note ? '<div style="font-size:11px;color:var(--muted);margin-top:1px">' + escapeHtml(it.note) + '</div>' : '') + '</td>' +
          '<td style="text-align:right;padding:10px 8px;color:var(--muted);font-size:12px">' + escapeHtml(it.unit||'份') + '</td>' +
          '<td style="text-align:right;padding:10px 8px;font-weight:600">' + (Number(it.stock)||0) + '</td>' +
          '<td style="text-align:right;padding:6px 10px"><input type="number" min="0" placeholder="—" data-st-id="' + it.id + '" style="width:64px;text-align:right;padding:4px 6px;border:1px solid var(--border);border-radius:4px;background:var(--surface)" /></td>' +
        '</tr>';
      }).join('') +
      '</tbody>';
  }
  openModal(stocktakeModal);
}

// 打印盘点表：打开一个新窗口，只放表格内容，触发打印
$('#stocktakePrint').addEventListener('click', ()=>{
  const list = items.slice().sort((a,b)=> (a.name||'').localeCompare(b.name||''));
  const today = todayStr();
  const w = window.open('', '_blank', 'width=700,height=800');
  if(!w){ toast('请允许弹窗以打印盘点表', 'err'); return; }
  w.document.write(
    '<!DOCTYPE html><html><head><meta charset="utf-8"><title>库存盘点表 · ' + today + '</title>' +
    '<style>' +
    'body{font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif;padding:24px 32px;color:#222}' +
    'h1{font-size:18px;margin:0 0 4px} .meta{font-size:12px;color:#666;margin-bottom:16px}' +
    'table{width:100%;border-collapse:collapse;font-size:13px}' +
    'th{text-align:left;padding:8px;border-bottom:2px solid #333;font-size:11px;color:#666}' +
    'td{padding:10px 8px;border-bottom:1px solid #ddd}' +
    '.blank{height:28px;border-bottom:1px dashed #ccc}' +
    '.right{text-align:right} .num{width:80px}' +
    '@media print{body{padding:0}}' +
    '</style></head><body>' +
    '<h1>鲜果铺 · 库存盘点表</h1>' +
    '<div class="meta">日期：' + today + ' · 共 ' + list.length + ' 种 · 盘点人：__________</div>' +
    '<table><thead><tr>' +
      '<th style="width:30px">#</th>' +
      '<th>商品</th>' +
      '<th class="right">单位</th>' +
      '<th class="right">系统库存</th>' +
      '<th class="right">实盘数</th>' +
      '<th class="right">差异</th>' +
      '<th>备注</th>' +
    '</tr></thead><tbody>' +
    list.map((it,idx) => {
      return '<tr>' +
        '<td>' + (idx+1) + '</td>' +
        '<td>' + escapeHtml(it.name||'未命名') + '</td>' +
        '<td class="right">' + escapeHtml(it.unit||'份') + '</td>' +
        '<td class="right">' + (Number(it.stock)||0) + '</td>' +
        '<td class="right blank"></td>' +
        '<td class="right blank"></td>' +
        '<td class="blank"></td>' +
      '</tr>';
    }).join('') +
    '</tbody></table>' +
    '<div style="margin-top:24px;font-size:12px;color:#666">说明：实盘数 = 实际清点数量；差异 = 实盘数 − 系统库存。差异不为 0 时回系统用「批量调整 → 盘亏/盘盈」校准。</div>' +
    '</body></html>'
  );
  w.document.close();
  w.focus();
  setTimeout(()=>{ w.print(); }, 300);
});

$('#btnStocktake').addEventListener('click', openStocktake);

// ---------- Replenish Modal (进货建议) ----------
function openReplenish(){
  const today = new Date(); today.setHours(0,0,0,0);
  const sevenAgo = new Date(today); sevenAgo.setDate(sevenAgo.getDate() - 6); // 含今天共7天
  const sevenStr = sevenAgo.toISOString().slice(0,10);

  const rows = items.map(it => {
    // 最近7天 out 流水数量
    const outTxns = txns.filter(t => t.itemId === it.id && t.type === 'out' && (t.ts||'').slice(0,10) >= sevenStr);
    const soldQty = outTxns.reduce((s,t)=> s + Math.abs(Number(t.delta)||0), 0);
    const days = 7;
    const dailyAvg = soldQty / days;
    const stock = Number(it.stock) || 0;
    const daysLeft = dailyAvg > 0 ? Math.round(stock / dailyAvg) : Infinity;
    // 建议补货量：按日均 × 7 天（一周量）减去当前库存，至少 0
    const suggestQty = dailyAvg > 0 ? Math.max(0, Math.round(dailyAvg * 7 - stock)) : 0;
    return { it, soldQty, dailyAvg, stock, daysLeft, suggestQty };
  });

  // 排序：可售天数少的在前（最该补货的排最前）
  rows.sort((a,b)=>{
    if(a.daysLeft === Infinity && b.daysLeft === Infinity) return b.soldQty - a.soldQty;
    if(a.daysLeft === Infinity) return 1;
    if(b.daysLeft === Infinity) return -1;
    return a.daysLeft - b.daysLeft;
  });

  $('#replenishEyebrow').textContent = '进货建议 · 最近 7 天数据 · ' + items.length + ' 种';
  const tbl = $('#replenishTable');
  if(items.length === 0){
    tbl.innerHTML = '<tr><td style="text-align:center;padding:40px;color:var(--muted)">暂无商品</td></tr>';
  } else {
    tbl.innerHTML =
      '<thead style="position:sticky;top:0;background:var(--surface-muted);z-index:1"><tr>' +
        '<th style="text-align:left;padding:8px 10px;font-size:11px;color:var(--muted)">商品</th>' +
        '<th style="text-align:right;padding:8px 6px;font-size:11px;color:var(--muted)">7天销量</th>' +
        '<th style="text-align:right;padding:8px 6px;font-size:11px;color:var(--muted)">日均</th>' +
        '<th style="text-align:right;padding:8px 6px;font-size:11px;color:var(--muted)">库存</th>' +
        '<th style="text-align:right;padding:8px 6px;font-size:11px;color:var(--muted)">可售天数</th>' +
        '<th style="text-align:right;padding:8px 10px;font-size:11px;color:var(--muted)">建议</th>' +
      '</tr></thead><tbody>' +
      rows.map(r => {
        const dl = r.daysLeft;
        // 状态：≤3 紧急补货(berry)、4-7 建议补货(amber)、8-13 正常、>14 滞销(text-muted)、Infinity 无数据
        let level, label, color;
        if(!isFinite(dl)){ level='none'; label='无销量'; color='var(--muted)'; }
        else if(dl <= 3){ level='urgent'; label='紧急补货'; color='var(--berry)'; }
        else if(dl <= 7){ level='soon'; label='建议补货'; color='var(--amber)'; }
        else if(dl <= 13){ level='ok'; label='正常'; color='var(--leaf)'; }
        else { level='slow'; label='滞销'; color='var(--muted)'; }
        const dlText = isFinite(dl) ? dl + ' 天' : '∞';
        const suggestText = r.suggestQty > 0 ? ('+' + r.suggestQty) : '—';
        return '<tr style="border-bottom:1px solid var(--border)">' +
          '<td style="padding:9px 10px"><span style="font-weight:600">' + escapeHtml(r.it.name||'未命名') + '</span>' +
            '<span style="display:inline-block;margin-left:6px;font-size:10px;padding:1px 6px;border-radius:4px;background:' + color + '22;color:' + color + '">' + label + '</span></td>' +
          '<td style="text-align:right;padding:9px 6px">' + r.soldQty + '</td>' +
          '<td style="text-align:right;padding:9px 6px;color:var(--muted)">' + (r.dailyAvg > 0 ? r.dailyAvg.toFixed(1) : '0') + '</td>' +
          '<td style="text-align:right;padding:9px 6px;font-weight:600">' + r.stock + '</td>' +
          '<td style="text-align:right;padding:9px 6px;color:' + color + ';font-weight:600">' + dlText + '</td>' +
          '<td style="text-align:right;padding:9px 10px;' + (r.suggestQty > 0 ? 'font-weight:600;color:' + color : 'color:var(--muted)') + '">' + suggestText + '</td>' +
        '</tr>';
      }).join('') +
      '</tbody>';
  }
  openModal(replenishModal);
}

$('#btnReplenish').addEventListener('click', openReplenish);

// ---------- Quick Sell Modal ----------
var sellTargetItem = null;
var lastReceiptText = '';
// P1-3：当前选中的促销标签（'morning' | 'member' | 'clearance' | ''）
var currentPromoTag = '';

function openSell(item){
  if(item.stock <= 0){ toast(`${item.name} 已售罄`, 'err'); return; }
  sellTargetItem = item;
  currentPromoTag = '';
  $('#sellEyebrow').textContent = '快速售卖 · ' + item.name;
  $('#sellTitle').innerHTML = '售卖<span class="accent">' + escapeHtml(item.name) + '</span>';
  $('#sellName').textContent = item.name;
  $('#sellPrice').textContent = '¥' + formatPrice(item.price) + '/' + (item.unit || '份');
  $('#sellStock').textContent = item.stock + ' 件';
  // 图片占位
  const imgBox = $('#sellImg');
  if(item.img){ imgBox.innerHTML = '<img src="' + escapeAttr(item.img) + '" style="width:100%;height:100%;object-fit:cover;border-radius:8px" />'; }
  else { imgBox.innerHTML = escapeHtml((item.name || '果').charAt(0)); }
  $('#sellNum').value = 1;
  $('#sellNum').max = item.stock;
  $('#sellDiscount').value = '';            // 折扣默认留空（= 100% 原价），便于 chip 直接写入
  $('#sellAmount').value = '';
  $('#sellAmount').removeAttribute('data-amount-manual');   // 清"手填标记"：该属性仅在用户手动敲入金额时设置
  document.querySelectorAll('.promo-chip').forEach(b => b.classList.remove('is-active'));
  $('#sellPromoHint').textContent = '';
  updateSellPreview();
  openModal(sellModal);
  setTimeout(()=>{ $('#sellNum').focus(); $('#sellNum').select(); }, 80);
}

// 解析当前弹窗的 origin / discount / finalPrice / promoTag 四件套（preview 与确认共用）
// 规则：
//   · originPrice（标签单价） = it.price
//   · 优先级：手填实收 > 折扣推导 > 原价
//     1) 用户在「实收金额」框里**真的手动敲入字符**（sellAmount[data-amount-manual=1]）→ 锁定总价，倒推折扣率
//     2) 否则「折扣」框有值 → 按折扣率算总价，回写实收金额（不打手填标记）
//     3) 都空 → 原价 / discount=100 / promoTag=''
function computeSellLine(){
  if(!sellTargetItem) return null;
  const it = sellTargetItem;
  const num = Math.max(0, Math.min(it.stock, parseInt($('#sellNum').value, 10) || 0));
  const originUnit = Number(it.price) || 0;
  const originTotal = num * originUnit;
  const rawAmt = parseFloat($('#sellAmount').value);
  const amtManual = $('#sellAmount').getAttribute('data-amount-manual') === '1';
  const hasAmt = isFinite(rawAmt) && rawAmt >= 0 && amtManual;   // 仅"真手填"才锁定金额
  const rawDisc = parseFloat($('#sellDiscount').value);
  const hasDisc = isFinite(rawDisc) && rawDisc >= 0 && rawDisc <= 100;
  let finalTotal, discount, tag;
  if(hasAmt){
    finalTotal = rawAmt;
    discount = originTotal > 0 ? Math.min(100, finalTotal / originTotal * 100) : 100;
    discount = Math.round(discount * 10) / 10;
    tag = currentPromoTag || '';
  }else if(hasDisc){
    discount = rawDisc;
    finalTotal = Math.round(originTotal * discount / 100 * 100) / 100;
    tag = currentPromoTag || '';
  }else{
    discount = 100;
    finalTotal = originTotal;
    tag = '';
  }
  return { num, originUnit, originTotal, discount, finalTotal, tag };
}

function updateSellPreview(){
  const line = computeSellLine();
  if(!line) return;
  const it = sellTargetItem;
  ensureCost(it);
  const uc = avgCostOf(it);
  const cost = line.num * uc;
  const profit = line.finalTotal - cost;
  const gmPct = line.finalTotal > 0 ? (profit / line.finalTotal * 100) : 0;
  const saveAmt = line.originTotal - line.finalTotal;
  $('#sellDueDefault').textContent = '¥ ' + line.originTotal.toFixed(2);
  $('#sellDue').textContent = '¥ ' + line.finalTotal.toFixed(2);
  $('#sellCost').textContent = '¥ ' + cost.toFixed(2);
  $('#sellProfit').textContent = '¥ ' + (isFinite(profit) ? profit.toFixed(2) : '0.00');
  $('#sellProfit').style.color = profit >= 0 ? 'var(--leaf)' : 'var(--berry)';
  $('#sellProfitPct').textContent = (gmPct >= 0 ? 'GM ' : 'GM −') + Math.abs(gmPct).toFixed(1) + '%';
  $('#sellProfitPct').style.color = gmPct >= 0 ? 'var(--muted)' : 'var(--berry)';
  if(saveAmt > 0.005){
    $('#sellDiscountLabel').textContent = (line.discount < 100 ? '折扣 ' + line.discount.toFixed(line.discount % 1 === 0 ? 0 : 1) + '%' : '优惠');
    $('#sellDiscountAmt').textContent = '− ¥ ' + saveAmt.toFixed(2);
    $('#sellDiscountAmt').style.color = 'var(--berry)';
  }else{
    $('#sellDiscountLabel').textContent = '折扣';
    $('#sellDiscountAmt').textContent = '无';
    $('#sellDiscountAmt').style.color = 'var(--muted)';
  }
  // 促销提示
  const tagNames = { morning:'🌅 早市价 9 折', member:'🪪 会员价 8.8 折', clearance:'🧹 尾货清仓 7 折' };
  const tagText = line.tag ? tagNames[line.tag] || ('自定义标签：' + line.tag) : '';
  const handHint = (!line.tag && (line.discount < 99.95 || saveAmt > 0.005)) ? '手动折扣' : '';
  $('#sellPromoHint').textContent = [tagText, handHint].filter(Boolean).join(' · ') || '无促销 · 按标签价结算';
}

// ===== 折扣 / 金额 双向联动 事件 =====
// 规则：
//   · 用户改折扣（输入框 / chip）→ 自动回写实收金额，且不打"手填标记"
//   · 用户真的在「实收金额」框里敲字符 → 打手填标记，锁定总价倒推折扣率
//   · 用户改数量 → 如果未手填锁定，则用折扣重新推导实收；手填了就保持总价（折扣率自动变）
$('#sellNum').addEventListener('input', ()=>{
  // 若金额是自动填入（非手填），让 computeSellLine 用折扣重算，这里不操作
  updateSellPreview();
  // 非手填模式：同步 amount 到新的值（compute 本身不会改 input，我们在这里手动回写一次）
  const amtManual = $('#sellAmount').getAttribute('data-amount-manual') === '1';
  if(!amtManual){
    const line = computeSellLine();
    if(line){ $('#sellAmount').value = line.finalTotal > 0 ? line.finalTotal.toFixed(2) : ''; }
  }
});
$('#sellDiscount').addEventListener('input', ()=>{
  const line = computeSellLine();
  if(line){ $('#sellAmount').value = line.finalTotal > 0 ? line.finalTotal.toFixed(2) : ''; }
  updateSellPreview();
});
$('#sellAmount').addEventListener('input', ()=>{
  // 用户在实收框里输入字符 → 打手填标记
  $('#sellAmount').setAttribute('data-amount-manual', '1');
  updateSellPreview();
});
// 3 个快捷促销 chip：点 → 写入对应折扣 → 高亮当前 chip → 清空则回到原价
document.querySelectorAll('.promo-chip').forEach(chip=>{
  chip.addEventListener('click', ()=>{
    const tag = chip.getAttribute('data-promo') || '';
    const disc = parseFloat(chip.getAttribute('data-discount') || '100');
    const active = chip.classList.contains('is-active');
    document.querySelectorAll('.promo-chip').forEach(b => b.classList.remove('is-active'));
    if(active){
      currentPromoTag = '';
      $('#sellDiscount').value = '';
    }else{
      chip.classList.add('is-active');
      currentPromoTag = tag;
      $('#sellDiscount').value = String(disc);
    }
    // chip 点出来的金额 → 自动填，不打手填标记
    $('#sellAmount').removeAttribute('data-amount-manual');
    const line = computeSellLine();
    if(line){ $('#sellAmount').value = line.finalTotal > 0 ? line.finalTotal.toFixed(2) : ''; }
    updateSellPreview();
  });
});

$('#sellMinus').addEventListener('click', ()=>{
  const n = parseInt($('#sellNum').value, 10) || 1;
  if(n > 1){ $('#sellNum').value = n - 1; }
  const amtManual = $('#sellAmount').getAttribute('data-amount-manual') === '1';
  if(!amtManual){
    const line = computeSellLine();
    if(line){ $('#sellAmount').value = line.finalTotal > 0 ? line.finalTotal.toFixed(2) : ''; }
  }
  updateSellPreview();
});
$('#sellPlus').addEventListener('click', ()=>{
  const n = parseInt($('#sellNum').value, 10) || 0;
  if(n < (sellTargetItem ? sellTargetItem.stock : 999)){ $('#sellNum').value = n + 1; }
  const amtManual = $('#sellAmount').getAttribute('data-amount-manual') === '1';
  if(!amtManual){
    const line = computeSellLine();
    if(line){ $('#sellAmount').value = line.finalTotal > 0 ? line.finalTotal.toFixed(2) : ''; }
  }
  updateSellPreview();
});

$('#sellOk').addEventListener('click', ()=>{
  const it = sellTargetItem;
  if(!it){ closeModal(sellModal); return; }
  const line = computeSellLine();
  if(!line){ closeModal(sellModal); return; }
  if(line.num <= 0){ toast('售卖数量必须大于 0', 'err'); return; }
  if(line.num > it.stock){ toast('售卖数量超过库存（' + it.stock + '）', 'err'); return; }
  if(line.finalTotal < 0){ toast('实收金额不能为负', 'err'); return; }
  ensureCost(it);
  const uc = avgCostOf(it);
  const cost = line.num * uc;
  const profit = line.finalTotal - cost;

  // 扣库存 + 批次 + 成本
  it.stock = (Number(it.stock) || 0) - line.num;
  fifoConsume(it, line.num);
  applyStockOutCost(it, line.num);
  save();

  // 生成 note（简明说明促销）
  const promoName = { morning:'早市', member:'会员', clearance:'尾货' };
  let note;
  if(line.tag){
    note = '快速售卖 · ' + (promoName[line.tag] || line.tag);
    if(line.discount < 99.95) note += ' ' + (Math.round(line.discount*10)/10) + '%';
    if(Math.abs(line.finalTotal - line.originTotal) > 0.005) note += ' · 实收 ¥' + line.finalTotal.toFixed(2);
  }else if(line.discount < 99.95 || Math.abs(line.finalTotal - line.originTotal) > 0.005){
    note = '快速售卖 · 实收 ¥' + line.finalTotal.toFixed(2) + ' (原价 ¥' + line.originTotal.toFixed(2) + ')';
  }else{
    note = '快速售卖';
  }
  // 记录流水（带促销 4 元信息）
  recordTxn(it.id, it.name, -line.num, 'out', note, it.stock, {
    originPrice: line.originUnit,     // 标签单价（元）
    discount:    line.discount,       // 折扣率（%，100 = 原价）
    finalPrice:  line.num > 0 ? line.finalTotal / line.num : 0,  // 成交单价（元/件）
    promoTag:    line.tag || ''       // 促销标签（'morning'|'member'|'clearance'|''）
  });
  render();

  // 生成小票（含促销四列，对齐流水扩展字段）
  const now = new Date();
  const ts = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0') + '-' + String(now.getDate()).padStart(2,'0')
           + ' ' + String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
  const saveAmt = line.originTotal - line.finalTotal;
  const tagLabel = { morning:'早市价', member:'会员价', clearance:'尾货清仓' };
  lastReceiptText =
    '鲜果铺 · 售卖小票\n' +
    '──────────────\n' +
    '时间  ' + ts + '\n' +
    '商品  ' + it.name + '\n' +
    '单价  ¥' + line.originUnit.toFixed(2) + '/' + (it.unit || '份') + '\n' +
    '数量  ' + line.num + '\n' +
    (line.tag ? '促销  ' + (tagLabel[line.tag] || line.tag) + ' · ' + line.discount.toFixed(line.discount%1===0?0:1) + '%\n'
             : (line.discount < 99.95 ? '折扣  ' + line.discount.toFixed(line.discount%1===0?0:1) + '%\n' : '')) +
    '──────────────\n' +
    '应收  ¥' + line.originTotal.toFixed(2) + '\n' +
    (saveAmt > 0.005 ? '优惠  −¥' + saveAmt.toFixed(2) + '\n' : '') +
    '实收  ¥' + line.finalTotal.toFixed(2) + '\n' +
    '成本  ¥' + cost.toFixed(2) + '\n' +
    '毛利  ¥' + profit.toFixed(2) + (line.finalTotal>0 ? ' · GM ' + (profit/line.finalTotal*100).toFixed(1) + '%' : '') + '\n' +
    '──────────────\n' +
    '剩余库存  ' + it.stock + ' 件\n' +
    '谢谢惠顾 🍎';
  $('#receiptBody').textContent = lastReceiptText;

  closeModal(sellModal);
  setTimeout(()=>{ openModal(receiptModal); }, 200);
  toast(`已售卖 ${line.num} ${it.unit || '份'} ${it.name} · 实收 ¥${line.finalTotal.toFixed(2)}${line.tag ? ' · ' + (tagLabel[line.tag]||line.tag) : ''}`, 'ok');
});

$('#receiptCopy').addEventListener('click', ()=>{
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(lastReceiptText).then(()=> toast('小票已复制', 'ok')).catch(()=> fallbackCopy());
  } else { fallbackCopy(); }
  function fallbackCopy(){
    const ta = document.createElement('textarea');
    ta.value = lastReceiptText;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('小票已复制', 'ok'); }
    catch(e){ toast('复制失败，请手动选取', 'err'); }
    document.body.removeChild(ta);
  }
});
$('#receiptClose').addEventListener('click', ()=> closeModal(receiptModal));

// ---------- Daily Summary Modal (今日日结) ----------
var lastDailyText = '';

function openDaily(){
  const todayPrefix = todayStr();
  const todayOut = txns.filter(t => t.type === 'out' && (t.ts || '').slice(0,10) === todayPrefix);
  // 按商品聚合
  const byItem = {};
  for(const t of todayOut){
    const key = t.itemId || ('__' + t.itemName);
    if(!byItem[key]) byItem[key] = { name: t.itemName, qty: 0, revenue: 0, cost: 0, price: 0, saved: 0, promoHits: {} };
    const qty = Math.abs(Number(t.delta) || 0);
    byItem[key].qty += qty;
    const it = items.find(x => x.id === t.itemId);
    // P1-3 优先使用流水里的 finalPrice（成交价）；缺省时回退 note 解析/标签价
    let unitPrice = Number(t.finalPrice);
    const origin = Number(t.originPrice) || (it ? (Number(it.price) || 0) : 0);
    if(!(unitPrice > 0)){
      const m = /实收\s*¥([\d.]+)/.exec(t.note || '');
      if(m){
        const total = parseFloat(m[1]) || 0;
        unitPrice = qty > 0 ? total / qty : origin;
      }else{
        unitPrice = origin;
      }
    }
    const revenue = unitPrice * qty;
    byItem[key].revenue += revenue;
    byItem[key].price = Math.max(byItem[key].price, unitPrice);
    byItem[key].saved += Math.max(0, origin - unitPrice) * qty;
    if(t.promoTag){ byItem[key].promoHits[t.promoTag] = (byItem[key].promoHits[t.promoTag]||0) + qty; }
    // 成本：用当前平均成本估算（近似，足以给店主参考）
    if(it){ ensureCost(it); byItem[key].cost += avgCostOf(it) * qty; }
  }
  const rows = Object.values(byItem).sort((a,b)=> b.revenue - a.revenue);
  const totalQty = rows.reduce((s,r)=> s + r.qty, 0);
  const totalRevenue = rows.reduce((s,r)=> s + r.revenue, 0);
  const totalCost = rows.reduce((s,r)=> s + r.cost, 0);
  const totalProfit = totalRevenue - totalCost;
  const totalSaved = rows.reduce((s,r)=> s + r.saved, 0);

  // 更新汇总卡（按成交价口径）
  $('#dsCount').textContent = totalQty;
  $('#dsRevenue').textContent = '¥' + totalRevenue.toFixed(2);
  $('#dsCost').textContent = '¥' + totalCost.toFixed(2);
  $('#dsProfit').textContent = '¥' + totalProfit.toFixed(2);
  $('#dsProfit').style.color = totalProfit >= 0 ? 'var(--leaf)' : 'var(--berry)';
  const dsSavedEl = $('#dsSaved');
  if(dsSavedEl){
    dsSavedEl.textContent = '¥' + totalSaved.toFixed(2);
    dsSavedEl.closest && dsSavedEl.closest('.stat-block') && (dsSavedEl.closest('.stat-block').style.display = totalSaved > 0.005 ? '' : 'none');
  }

  // 更新明细
  const tbody = $('#dailyList');
  if(rows.length === 0){
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:40px 16px;color:var(--muted);font-size:13px">今日尚无售卖记录</td></tr>';
  } else {
    tbody.innerHTML = rows.map(r => {
      const profit = r.revenue - r.cost;
      return '<tr style="border-bottom:1px solid var(--border)">' +
        '<td style="padding:9px 12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:160px">' + escapeHtml(r.name) + '</td>' +
        '<td style="text-align:right;padding:9px 6px">' + r.qty + '</td>' +
        '<td style="text-align:right;padding:9px 6px;font-weight:600">¥' + r.revenue.toFixed(2) + '</td>' +
        '<td style="text-align:right;padding:9px 12px;color:' + (profit >= 0 ? 'var(--leaf)' : 'var(--berry)') + '">¥' + profit.toFixed(2) + '</td>' +
      '</tr>';
    }).join('');
  }

  // 生成可复制文本
  const now = new Date();
  const ts = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0') + '-' + String(now.getDate()).padStart(2,'0')
           + ' ' + String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
  lastDailyText =
    '鲜果铺 · 今日日结\n' +
    '日期  ' + todayPrefix + '（生成于 ' + ts + '）\n' +
    '══════════════════\n' +
    '售出件数  ' + totalQty + '\n' +
    '销售金额  ¥' + totalRevenue.toFixed(2) + '\n' +
    '售出成本  ¥' + totalCost.toFixed(2) + '\n' +
    '毛  利    ¥' + totalProfit.toFixed(2) + '\n' +
    '毛利率    ' + (totalRevenue > 0 ? (totalProfit / totalRevenue * 100).toFixed(1) : '0') + '%\n' +
    '══════════════════\n' +
    '明细：\n' +
    (rows.length === 0 ? '（今日尚无售卖）' :
      rows.map(r => {
        const profit = r.revenue - r.cost;
        return '· ' + r.name + '  ×' + r.qty + '  ¥' + r.revenue.toFixed(2) + '（毛利 ¥' + profit.toFixed(2) + ')';
      }).join('\n'));

  $('#dailyEyebrow').textContent = '今日售卖清单 · ' + todayPrefix;
  openModal(dailyModal);
}

$('#dailyBtn').addEventListener('click', openDaily);
$('#dailyCopy').addEventListener('click', ()=>{
  const text = lastDailyText;
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(()=> toast('日结已复制，可粘贴到微信/记账', 'ok')).catch(()=> fc());
  } else { fc(); }
  function fc(){
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('日结已复制', 'ok'); }
    catch(e){ toast('复制失败，请手动选取', 'err'); }
    document.body.removeChild(ta);
  }
});

var qtyTargetItem = null;
var qtySelectedType = 'in';

function openQty(item){
  qtyTargetItem = item;
  qtySelectedType = 'in';
  $('#qtyTitle').innerHTML = '调整<span class="accent">' + escapeHtml(item.name) + '</span>';
  $('#qtyEyebrow').textContent = '库存调整 · ' + escapeHtml(item.name) + ' · 当前 ' + item.stock;
  // reset type chips
  document.querySelectorAll('.qty-type').forEach(c=> c.classList.toggle('sel', c.dataset.t === 'in'));
  $('#qtyNum').value = 1;
  $('#qtyNote').value = '';
  // default purchase cost: 60% of price (first-time estimate); overridden to avgCostOf(item) if item has existing cost
  ensureCost(item);
  const est = avgCostOf(item) || defaultCostForPrice(item.price);
  $('#qtyCost').value = est ? (Math.round(est*100)/100) : '';
  // default shelf life: inherit from item default (shelfLife); if missing -> try latest batch expiry
  const fallbackExp = (item.batches && item.batches.length) ? Math.max(...item.batches.map(b=>Number(b.expiry)||0)) : 0;
  const defaultExp = Number(item.shelfLife) || fallbackExp || 0;
  $('#qtyExpiry').value = defaultExp > 0 ? defaultExp : '';
  // default date in = today
  $('#qtyDate').value = todayStr();
  refreshQtyBatchState();
  updateQtyPreview();
  openModal(qtyModal);
  setTimeout(()=>$('#qtyNum').focus(), 80);
}
function refreshQtyCostState(){
  const fld = $('#qtyCostField');
  const inp = $('#qtyCost');
  const hint = $('#qtyCostHint');
  if(!qtyTargetItem){ return; }
  // 成本字段仅在有"新增库存"时可用：in / (adj 且方向为+)
  const num = Math.max(0, parseInt($('#qtyNum').value, 10) || 0);
  const oldStock = Number(qtyTargetItem.stock)||0;
  let adding = false, relevant = true;
  if(qtySelectedType === 'in'){ adding = true; }
  else if(qtySelectedType === 'adj'){
    adding = num > oldStock;
    relevant = adding; // 如果方向是减少，与成本无关（按平均扣减）
  }
  else { relevant = false; } // out/loss: 成本按平均扣减，不接受输入
  fld.style.opacity = relevant ? '1' : '0.55';
  inp.disabled = !relevant;
  hint.textContent = qtySelectedType === 'in'
    ? (adding ? '本次购入单位成本' : '默认 60% 售价估计')
    : (qtySelectedType === 'adj'
        ? (adding ? '盘盈增量单位估值 · 可选' : '盘亏按平均成本扣减，无需填')
        : '售卖/损耗按平均成本扣减，无需填');
  updateAmountPreview();
}
function refreshQtyBatchState(){
  // 保质期 / 入库日期：仅进货(in) / 盘盈增量(adj且+)时可用
  const expFld = $('#qtyExpiryField');
  const expInp = $('#qtyExpiry');
  const expHint = $('#qtyExpiryHint');
  const dateFld = $('#qtyDateField');
  const dateInp = $('#qtyDate');
  if(!qtyTargetItem){ return; }
  const num = Math.max(0, parseInt($('#qtyNum').value, 10) || 0);
  const oldStock = Number(qtyTargetItem.stock)||0;
  let adding = false;
  if(qtySelectedType === 'in') adding = true;
  else if(qtySelectedType === 'adj') adding = num > oldStock;

  const relevant = adding; // 非增加库存时，批次保质期不启用
  [expFld, dateFld].forEach(f=> f.style.opacity = relevant ? '1' : '0.55');
  expInp.disabled = !relevant;
  dateInp.disabled = !relevant;
  // hint / 视觉提示：当是进货但是用户没填保质期时，给个弱提示
  const defExp = Number(qtyTargetItem.shelfLife)||0;
  if(qtySelectedType === 'in'){
    expHint.textContent = defExp ? `商品默认 ${defExp} 天，可修改` : '请输入本批次保质期（天）';
    expHint.style.color = (defExp || expInp.value) ? '' : 'var(--berry)';
  } else if(qtySelectedType === 'adj' && adding){
    expHint.textContent = '盘盈新入部分：按实际入库填';
    expHint.style.color = '';
  } else {
    expHint.textContent = '售卖/损耗/盘亏不产生新批次';
    expHint.style.color = '';
  }
  // 成本也同步刷新
  refreshQtyCostState();
}
function updateAmountPreview(){
  if(!qtyTargetItem){ $('#qtyAmount').textContent = '¥ 0.00'; return; }
  const num = Math.max(0, parseInt($('#qtyNum').value, 10) || 0);
  const oldStock = Number(qtyTargetItem.stock)||0;
  let qty = 0;
  if(qtySelectedType === 'in') qty = num;
  else if(qtySelectedType === 'adj'){ if(num > oldStock) qty = num - oldStock; }
  const rawCost = parseFloat($('#qtyCost').value);
  const uc = isFinite(rawCost) && rawCost > 0 ? rawCost : (avgCostOf(qtyTargetItem) || defaultCostForPrice(qtyTargetItem.price));
  const amt = qty * uc;
  $('#qtyAmount').textContent = '¥ ' + amt.toFixed(2);
}
function updateQtyPreview(){
  if(!qtyTargetItem) return;
  const num = Math.max(0, parseInt($('#qtyNum').value, 10) || 0);
  let delta = 0;
  if(qtySelectedType === 'in') delta = +num;
  else if(qtySelectedType === 'out' || qtySelectedType === 'loss') delta = -num;
  else delta = 0; // 'adj': preview handled differently below
  let after;
  if(qtySelectedType === 'adj'){
    after = num;
    $('#qtyPreview').firstElementChild.textContent = '目标余量';
  }else{
    after = (Number(qtyTargetItem.stock)||0) + delta;
    $('#qtyPreview').firstElementChild.textContent = '调整后余量';
  }
  const balEl = $('#qtyAfter');
  balEl.textContent = after;
  balEl.style.color = after < 0 ? 'var(--berry)' : 'var(--ink)';
  refreshQtyBatchState();  // 刷新批次/保质期/成本字段的显隐
}

document.querySelectorAll('.qty-type').forEach(c=>{
  c.addEventListener('click', ()=>{
    qtySelectedType = c.dataset.t;
    document.querySelectorAll('.qty-type').forEach(o=> o.classList.toggle('sel', o === c));
    // adjust input label/min for adj mode
    const numInput = $('#qtyNum');
    const isAdj = qtySelectedType === 'adj';
    numInput.min = isAdj ? '0' : '1';
    numInput.placeholder = isAdj ? '输入新的库存数量' : '数量';
    updateQtyPreview();
  });
});
$('#qtyNum').addEventListener('input', updateQtyPreview);
$('#qtyCost').addEventListener('input', updateAmountPreview);
$('#qtyExpiry').addEventListener('input', ()=>{ refreshQtyBatchState(); });
$('#qtyDate').addEventListener('change', ()=>{ refreshQtyBatchState(); });

$('#qtySave').addEventListener('click', ()=>{
  if(!qtyTargetItem){ closeModal(qtyModal); return; }
  const it = qtyTargetItem;
  const num = Math.max(0, parseInt($('#qtyNum').value, 10) || 0);
  if(num <= 0 && qtySelectedType !== 'adj'){
    toast('数量必须大于 0', 'err'); return;
  }
  if(qtySelectedType === 'adj' && num < 0){
    toast('目标库存不能为负', 'err'); return;
  }
  const note = $('#qtyNote').value.trim();
  const rawCost = parseFloat($('#qtyCost').value);
  const userUnitCost = (isFinite(rawCost) && rawCost > 0) ? rawCost : null;
  // 批次保质期 / 入库日期（用户输入优先，否则取商品默认 shelfLife + 今天）
  const rawExp = parseInt($('#qtyExpiry').value, 10);
  const userExpiry = (isFinite(rawExp) && rawExp > 0) ? rawExp : 0;
  const userDateIn = ($('#qtyDate').value || '').trim();
  const dateIn = userDateIn || todayStr();
  // 进货模式下：如果既没填保质期也没有默认 shelfLife，提醒必须填
  if(qtySelectedType === 'in' && userExpiry <= 0 && !(Number(it.shelfLife) > 0)){
    toast('请填写本批次保质期（天）· 草莓 4 天 / 苹果 30 天', 'err');
    $('#qtyExpiry').focus();
    return;
  }
  const oldStock = Number(it.stock)||0;
  let newStock, delta;
  if(qtySelectedType === 'in'){
    ensureCost(it);
    const uc = userUnitCost || avgCostOf(it) || defaultCostForPrice(it.price);
    newStock = oldStock + num; delta = +num;
    const expDays = userExpiry > 0 ? userExpiry : (Number(it.shelfLife)||0);
    addBatch(it, num, dateIn, expDays, note || '批量进货');
    if(it.batches && it.batches.length>0){
      const nb = it.batches[it.batches.length-1];
      // 兼容旧批次结构，同步 cost/unitCost/shelfDays
      nb.cost = uc;
      if(!nb.unitCost) nb.unitCost = uc;
      if(!nb.shelfDays) nb.shelfDays = expDays;
      if(!nb.dateIn) nb.dateIn = dateIn;
    }
    applyStockInCost(it, num, uc);
  }else if(qtySelectedType === 'out'){
    if(num > oldStock){ toast('售卖数量超过当前库存（' + oldStock + '）', 'err'); return; }
    newStock = oldStock - num; delta = -num;
    fifoConsume(it, num);
    applyStockOutCost(it, num);
  }else if(qtySelectedType === 'loss'){
    if(num > oldStock){ toast('损耗数量超过当前库存（' + oldStock + '）', 'err'); return; }
    newStock = oldStock - num; delta = -num;
    fifoConsume(it, num);
    applyStockOutCost(it, num);
  }else{ // adj
    newStock = num; delta = newStock - oldStock;
    ensureCost(it);
    if(delta > 0){
      const uc = userUnitCost || avgCostOf(it) || defaultCostForPrice(it.price);
      const expDays = userExpiry > 0 ? userExpiry : (Number(it.shelfLife)||0);
      addBatch(it, delta, dateIn, expDays, note || '盘盈');
      if(it.batches && it.batches.length>0){
        const nb = it.batches[it.batches.length-1];
        nb.cost = uc;
        if(!nb.unitCost) nb.unitCost = uc;
        if(!nb.shelfDays) nb.shelfDays = expDays;
        if(!nb.dateIn) nb.dateIn = dateIn;
      }
      applyAdjustCost(it, oldStock, newStock, uc);
    }else if(delta < 0){
      fifoConsume(it, -delta);
      applyAdjustCost(it, oldStock, newStock);
    }
  }
  it.stock = newStock;
  // 回填到商品默认保质期：若用户填了更合理的保质期，写回 shelfLife（方便下次进货默认带出来）
  if(qtySelectedType === 'in' && userExpiry > 0 && !(Number(it.shelfLife) > 0)){
    it.shelfLife = userExpiry;
  }
  save();
  const typeLabel = { in:'进货', out:'售卖', loss:'损耗', adj:'调整' }[qtySelectedType];
  if(delta !== 0){
    recordTxn(it.id, it.name, delta, qtySelectedType, note || typeLabel, newStock);
  }
  closeModal(qtyModal);
  render();
  toast(`${typeLabel} ${it.name}：${delta>=0?'+':''}${delta}（余 ${newStock}）`, 'ok');
});

// ---------- Tabs ----------
var tabs = $('#tabs');
var activeView = 'shelf';
tabs.addEventListener('click', (e)=>{
  const btn = e.target.closest('.tab');
  if(!btn) return;
  const tab = btn.dataset.tab;
  if(tab === activeView) return;
  activeView = tab;
  document.querySelectorAll('.tab').forEach(t=>{
    const on = t === btn;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.querySelectorAll('.view').forEach(v=> v.classList.remove('active'));
  const view = $('#view-' + tab);
  if(view){ view.classList.add('active'); }
  if(tab === 'ledger') renderLedger();
  if(tab === 'batches') renderBatches();
});

// ---------- Batches Tab (P1-1) ----------
var batchFilter = 'active';   // all/active/expired/soon/watch
var batchSearchKw = '';
var tabBadgeBatches = $('#tabBadgeBatches');
var batchCount = $('#batchCount');
var batchTbody = $('#batchTbody');
var batchTable = $('#batchTable');
var batchEmpty = $('#batchEmpty');
var batchSummary = $('#batchSummary');

function updateTabBadgeBatches(){
  // Tab badge: 显示临期+过期总件数（用户一眼看出有多少需要处理）
  try{
    const all = aggregateAllBatches();
    const s = summarizeBatches(all);
    const n = s.expiredQty + s.soonQty;
    tabBadgeBatches.textContent = n;
    tabBadgeBatches.title = '待处理：过期 ' + s.expiredQty + ' 件 + 临期 ' + s.soonQty + ' 件';
    tabBadgeBatches.classList.toggle('hidden', n === 0);
  }catch(e){}
}

function renderBatchSummary(s, all){
  // 7 张统计卡：批次数 / 在库件数 / 过期件数+损失 / 临期件数+风险 / 关注件数 / 正常件数 / 库存总值+成本+毛利
  const fmt = n => '¥' + (Number(n)||0).toFixed(0);
  const cards = [
    { label:'批次总数 · Batches', val: s.total, sub: '在库 '+s.active+' 批', color:'ink', tip:'所有商品录入的批次总数（含已售罄）' },
    { label:'在库件数 · Stock', val: s.totalQty, sub: '总件数', color:'leaf', tip:'批次剩余数量合计（≠ 商品库存，因为商品可能无批次）' },
    { label:'⚠ 已过期 · Expired', val: s.expiredQty + ' 件', sub: '潜在损失 '+fmt(s.expiredLoss), color:'danger', tip:'建议对这些批次立即报损' },
    { label:'⏰ 临期 · ≤2天', val: s.soonQty + ' 件', sub: '占用成本 '+fmt(s.soonRisk), color:'amber', tip:'建议优先售卖或折价活动' },
    { label:'👁 关注 · 3-5天', val: s.watchQty + ' 件', sub: '3-5 天内到期', color:'watch', tip:'开始安排售卖档期' },
    { label:'✓ 正常 · >5天', val: s.okQty + ' 件', sub: '库存健康', color:'leaf', tip:'' },
    { label:'💰 批次估值 · Value', val: fmt(s.value), sub: '成本 '+fmt(s.cost)+' · 毛利 '+fmt(s.profit), color:'citrus', tip:'按售价×在库件数估算；实际看成交' },
  ];
  const cc = { ink:'var(--ink)', leaf:'var(--leaf)', danger:'var(--danger)', amber:'var(--amber)', watch:'var(--amber)', citrus:'var(--citrus)' };
  const html = cards.map(c => {
    const accent = cc[c.color] || 'var(--ink)';
    const danger = c.color === 'danger' ? 'var(--danger)' : accent;
    return `<div class="sum-card" title="${escapeAttr(c.tip || c.label)}" style="${danger ? '--acc:'+danger+';' : ''}">
      <div class="sum-label" style="${accent ? 'color:'+accent+';' : ''}"><span class="dot"></span>${escapeHtml(c.label)}</div>
      <div class="sum-val">${escapeHtml(String(c.val))}</div>
      <div class="sum-sub">${escapeHtml(c.sub)}</div>
    </div>`;
  }).join('');
  batchSummary.innerHTML = html;
  // 筛选 bar 计数
  const counts = { all: s.total, active: s.active,
    expired: all.filter(b=>b.level==='expired').length,
    soon:    all.filter(b=>b.level==='soon').length,
    watch:   all.filter(b=>b.level==='watch').length };
  $('#bfAll').textContent     = counts.all;
  $('#bfActive').textContent  = counts.active;
  $('#bfExpired').textContent = counts.expired;
  $('#bfSoon').textContent    = counts.soon;
  $('#bfWatch').textContent   = counts.watch;
}

function applyBatchFilter(list){
  let arr = list.slice();
  // 状态筛选
  if(batchFilter !== 'all'){
    if(batchFilter === 'active') arr = arr.filter(b => b.level !== 'empty');
    else                         arr = arr.filter(b => b.level === batchFilter);
  }
  // 关键词搜索
  const kw = batchSearchKw.trim().toLowerCase();
  if(kw){
    arr = arr.filter(b =>
      (b.itemName||'').toLowerCase().includes(kw) ||
      (b.latin||'').toLowerCase().includes(kw) ||
      (b.note||'').toLowerCase().includes(kw)
    );
  }
  return arr;
}

function renderBatches(){
  const all = aggregateAllBatches();
  const s   = summarizeBatches(all);
  renderBatchSummary(s, all);
  updateTabBadgeBatches();
  // 应用筛选/搜索
  const list = applyBatchFilter(all);

  batchCount.textContent = `— ${list.length} 条 —`;
  $('#batchFilterReset').classList.toggle('hidden', batchFilter==='active' && !batchSearchKw);

  if(list.length === 0){
    batchTable.classList.add('hidden');
    batchEmpty.classList.remove('hidden');
    // 空状态：如果只是筛选/搜索导致空，提示更具体
    if(batchFilter !== 'active' || batchSearchKw){
      batchEmpty.querySelector('h4').textContent = '没有符合条件的批次';
      batchEmpty.querySelector('p').innerHTML  = '换个筛选条件，或清空搜索试试。点左上角 <b>✕ 取消筛选</b> 可恢复。';
    } else {
      batchEmpty.querySelector('h4').textContent = '还没有批次记录';
      batchEmpty.querySelector('p').innerHTML    = '在「今日货架」对水果点 <b>批量调整 → 进货</b>，填保质期后会自动生成批次。';
    }
    batchTbody.innerHTML = '';
    return;
  }
  batchTable.classList.remove('hidden');
  batchEmpty.classList.add('hidden');

  // 生成行
  const rows = list.map(b=>{
    const qtyClass = b.qty === 0 ? 'zero' : (b.qty <= 3 ? 'low' : '');
    const overdueCls = b.level === 'expired' ? 'overdue' : '';
    const statusTitle = b.level === 'expired' ? '该批次已超过保质期，建议下架报损'
                      : b.level === 'soon'    ? '该批次将在 2 天内过期，建议优先售卖或折价'
                      : b.level === 'watch'   ? '该批次将在 3–5 天内过期，注意关注'
                      : b.level === 'ok'      ? '库存正常，按 FIFO 售卖即可'
                      : '该批次已售罄但保留历史记录';
    // 操作按钮：售罄批次只显示「查看商品」；在库批次 报损/延长/查看
    const actions = (b.level === 'empty')
      ? `<button class="b-btn see" data-act="see" data-item="${escapeAttr(b.itemId)}" title="跳转到该商品的编辑页/详情">查看商品</button>`
      : `<button class="b-btn edit" data-act="edit" data-item="${escapeAttr(b.itemId)}" data-batch="${escapeAttr(b.batchId)}" title="编辑本批次：数量/保质期/入库日期/进价/备注">编辑</button>
         <button class="b-btn loss" data-act="loss" data-item="${escapeAttr(b.itemId)}" data-batch="${escapeAttr(b.batchId)}" title="本批次报损：全部 ${b.qty} ${escapeHtml(b.unit)} 作为损耗处理">报损</button>
         <button class="b-btn extend" data-act="extend" data-item="${escapeAttr(b.itemId)}" data-batch="${escapeAttr(b.batchId)}" title="延长本批次的保质期（如冷藏/特殊保存）">延长</button>
         <button class="b-btn see" data-act="see" data-item="${escapeAttr(b.itemId)}" title="定位到该商品在货架视图">查看</button>`;

    const unitPrice = `<span class="b-price" title="售价：${escapeHtml(String(b.price))} 元 / ${escapeHtml(b.unit)}">¥${(Number(b.price)||0).toFixed(2)}</span>`;
    const unitCost = `<span class="b-price" style="color:var(--berry);opacity:.85" title="单位成本：本批次平均进货价">¥${b.unitCost.toFixed(2)}</span>`;

    return `<tr class="level-${b.level}">
      <td>
        <div class="b-item">
          <span class="name" title="${escapeAttr(b.itemName)}${b.latin ? ' · '+escapeAttr(b.latin):''}">${escapeHtml(b.itemName)}</span>
          ${b.latin ? `<span class="latin">${escapeHtml(b.latin)}</span>` : ''}
          ${b.note ? `<span class="note" title="批次备注">📝 ${escapeHtml(b.note)}</span>` : ''}
        </div>
      </td>
      <td style="text-align:right"><span class="b-qty ${qtyClass}" title="剩余 ${b.qty} ${escapeHtml(b.unit)}">${b.qty}</span> <span style="font-size:11px;color:var(--forest);opacity:.8">${escapeHtml(b.unit)}</span></td>
      <td style="text-align:right">${unitCost}</td>
      <td style="text-align:right">${unitPrice}</td>
      <td style="text-align:center"><span class="b-date" title="入库日期（生成批次时填写）">${escapeHtml(b.dateIn)}</span></td>
      <td style="text-align:center"><span class="b-shelf" title="本批次保质期：${escapeHtml(String(b.shelfDays))} 天">${b.shelfDays} 天</span></td>
      <td style="text-align:center"><span class="b-exp ${overdueCls}" title="过期日期 = 入库日期 + 保质期">${escapeHtml(b.expDate)}</span></td>
      <td style="text-align:center"><span class="b-status ${b.level}" title="${escapeAttr(statusTitle)}">${escapeHtml(b.statusText)}</span></td>
      <td><div class="b-actions">${actions}</div></td>
    </tr>`;
  }).join('');
  batchTbody.innerHTML = rows;
}

// 筛选 chips
document.querySelectorAll('[data-batch-filter]').forEach(chip=>{
  chip.addEventListener('click', ()=>{
    batchFilter = chip.dataset.batchFilter;
    document.querySelectorAll('[data-batch-filter]').forEach(c=> c.classList.toggle('active', c === chip));
    renderBatches();
  });
});
$('#batchFilterReset').addEventListener('click', ()=>{
  batchFilter = 'active'; batchSearchKw = '';
  $('#batchSearch').value = '';
  document.querySelectorAll('[data-batch-filter]').forEach(c=> c.classList.toggle('active', c.dataset.batchFilter === 'active'));
  renderBatches();
});
$('#batchSearch').addEventListener('input', (e)=>{
  batchSearchKw = e.target.value || '';
  // 输入时简单防抖（120ms）
  clearTimeout(window.__batchSearchTimer);
  window.__batchSearchTimer = setTimeout(renderBatches, 120);
});

// 行内操作：报损 / 延长 / 查看
batchTbody.addEventListener('click', (e)=>{
  const btn = e.target.closest('.b-btn');
  if(!btn) return;
  const act   = btn.dataset.act;
  const iid   = btn.dataset.item;
  const bid   = btn.dataset.batch;
  const it    = items.find(x=> x.id === iid);
  if(!it){ toast('该商品已被删除', 'err'); renderBatches(); return; }

  if(act === 'edit'){
    openBatchEdit('edit', iid, bid);
    return;
  }

  if(act === 'see'){
    // 切回货架视图 → 对应卡片进入视口（简单做法：scroll + 临时高亮）
    activeView = 'shelf';
    document.querySelectorAll('.tab').forEach(t=>{
      const on = t.dataset.tab === 'shelf';
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.view').forEach(v=> v.classList.remove('active'));
    $('#view-shelf').classList.add('active');
    render();
    // 滚动 + 临时高亮
    setTimeout(()=>{
      const card = document.querySelector(`.card [data-id="${escapeCss(iid)}"]`);
      if(card){
        const c = card.closest('.card') || card;
        c.scrollIntoView({behavior:'smooth', block:'center'});
        c.animate([{boxShadow:'0 0 0 3px var(--citrus)'}, {boxShadow:'0 0 0 0 rgba(0,0,0,0)'}], {duration:1400, easing:'ease-out'});
      }
    }, 100);
    return;
  }

  if(!bid){ return; }
  const batch = (it.batches||[]).find(x=> x.id === bid);
  if(!batch){ toast('未找到该批次，可能已售罄或删除', 'err'); renderBatches(); return; }

  if(act === 'loss'){
    openBatchLoss(it, batch);
    return;
  }

  if(act === 'extend'){
    openBatchExtend(it, batch);
    return;
  }
});

// ---------- Batch Loss Modal (P1-2) ----------
var blItemId = null;
var blBatchId = null;

function openBatchLoss(item, batch){
  if(!item || !batch){ return; }
  const avail = Math.max(0, Math.round(Number(batch.qty)||0));
  if(avail <= 0){ toast('本批次剩余 0，无需报损', 'err'); return; }
  blItemId = item.id;
  blBatchId = batch.id;
  $('#blItemName').value = item.name + (item.unit ? ' / ' + item.unit : '');
  $('#blAvail').value = avail + ' ' + (item.unit || '份');
  $('#blQty').value = avail;          // 默认全部报损
  $('#blQty').max = String(avail);
  $('#blQty').min = '1';
  $('#blNote').value = '';
  updateBlPreview();
  openModal(batchLossModal);
  setTimeout(()=> $('#blQty').focus(), 80);
}

function updateBlPreview(){
  const it = items.find(x=> x.id === blItemId);
  if(!it) return;
  const batch = (it.batches||[]).find(b=> b.id === blBatchId);
  if(!batch) return;
  const avail = Math.max(0, Math.round(Number(batch.qty)||0));
  const raw = parseInt($('#blQty').value, 10);
  const qty = isFinite(raw) ? Math.min(Math.max(1, raw), avail) : 0;
  // 损失金额 = 报损数量 × 本批次单位成本（优先用 batch.cost，缺失则用商品平均成本）
  const uc = (isFinite(Number(batch.cost)) && Number(batch.cost) > 0)
    ? Number(batch.cost)
    : (avgCostOf(it) || defaultCostForPrice(it.price));
  const loss = qty * uc;
  $('#blLossAmt').textContent = '¥ ' + loss.toFixed(2);
  const after = Math.max(0, avail - qty);
  $('#blAfter').textContent = after + ' ' + (it.unit || '份') + (after === 0 ? '（本批清零）' : '');
}

$('#blQty').addEventListener('input', updateBlPreview);

$('#blSave').addEventListener('click', ()=>{
  const it = items.find(x=> x.id === blItemId);
  if(!it){ toast('商品不存在', 'err'); return; }
  const batch = (it.batches||[]).find(b=> b.id === blBatchId);
  if(!batch){ toast('批次不存在', 'err'); return; }
  const avail = Math.max(0, Math.round(Number(batch.qty)||0));
  const raw = parseInt($('#blQty').value, 10);
  if(!isFinite(raw) || raw <= 0){ toast('请输入大于 0 的报损数量', 'err'); $('#blQty').focus(); return; }
  if(raw > avail){ toast('报损数量不能超过本批剩余 ' + avail, 'err'); $('#blQty').focus(); return; }
  const unit = Math.min(raw, avail);
  const note = $('#blNote').value.trim();
  // 1) 扣减本批次数量（部分报损或全部报损）
  batch.qty = Math.max(0, avail - unit);
  // 2) 清理 0 量批次
  if(batch.qty <= 0){
    it.batches = (it.batches||[]).filter(b => b.id !== batch.id);
  }
  // 3) 同步商品库存（直接扣减，不走 fifoConsume，避免误吃其它批次）
  const oldStock = Number(it.stock)||0;
  it.stock = Math.max(0, oldStock - unit);
  // 4) 同步成本（按平均成本带走）
  applyStockOutCost(it, unit);
  // 5) 记录流水
  const noteText = note
    ? `批次 ${batch.id.slice(0,6)} 报损 · ${note}`
    : `批次 ${batch.id.slice(0,6)} 报损`;
  recordTxn(it.id, it.name, -unit, 'loss', noteText, it.stock);
  save();
  toast(`已报损 ${it.name} ${unit} ${it.unit||'份'}` + (batch.qty <= 0 ? '（批次清零）' : ''), 'ok');
  closeModal(batchLossModal);
  renderBatches();
  render();
});

// ---------- Batch Extend Modal (P1-2) ----------
var bxItemId = null;
var bxBatchId = null;

function openBatchExtend(item, batch){
  if(!item || !batch){ return; }
  const curDays = Number(batch.expiry)||0;
  bxItemId = item.id;
  bxBatchId = batch.id;
  $('#bxItemName').value = item.name + (item.unit ? ' / ' + item.unit : '');
  $('#bxCurExp').value = curDays + ' 天';
  $('#bxNewExp').value = curDays > 0 ? curDays : '';
  $('#bxNewExp').min = '1';
  $('#bxDate').value = (batch.date || todayStr()).slice(0,10);
  $('#bxNote').value = batch.note || '';
  updateBxPreview();
  openModal(batchExtendModal);
  setTimeout(()=> $('#bxNewExp').focus(), 80);
}

function updateBxPreview(){
  const it = items.find(x=> x.id === bxItemId);
  if(!it) return;
  const batch = (it.batches||[]).find(b=> b.id === bxBatchId);
  if(!batch) return;
  const pad = n => String(n).padStart(2,'0');
  const fmtDate = d => d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate());
  const today = new Date(); today.setHours(0,0,0,0);
  // 原过期日期
  const oldDate = new Date((batch.date || todayStr()).slice(0,10));
  oldDate.setDate(oldDate.getDate() + (Number(batch.expiry)||0));
  const oldLeft = Math.round((oldDate - today) / DAY_MS);
  $('#bxOldExp').textContent = fmtDate(oldDate) + (oldLeft < 0 ? `（已过期 ${Math.abs(oldLeft)} 天）` : `（剩 ${oldLeft} 天）`);
  $('#bxOldExp').style.color = oldLeft < 0 ? 'var(--berry)' : (oldLeft <= 2 ? 'var(--amber)' : 'var(--ink)');
  // 新过期日期
  const newExp = parseInt($('#bxNewExp').value, 10);
  const newDateIn = ($('#bxDate').value || batch.date || todayStr()).slice(0,10);
  if(!isFinite(newExp) || newExp <= 0){
    $('#bxNewExpDate').textContent = '请填新保质期';
    $('#bxNewExpDate').style.color = 'var(--berry)';
    return;
  }
  const newDate = new Date(newDateIn);
  newDate.setDate(newDate.getDate() + newExp);
  const newLeft = Math.round((newDate - today) / DAY_MS);
  $('#bxNewExpDate').textContent = fmtDate(newDate) + (newLeft < 0 ? `（已过期 ${Math.abs(newLeft)} 天）` : `（剩 ${newLeft} 天）`);
  // 颜色提示：新日期比原日期更晚为绿色，更早为琥珀
  const deltaDays = Math.round((newDate - oldDate) / DAY_MS);
  $('#bxNewExpDate').style.color = newLeft < 0 ? 'var(--berry)' : (deltaDays >= 0 ? 'var(--leaf-deep)' : 'var(--amber)');
}

['#bxNewExp','#bxDate'].forEach(sel=>{
  document.querySelector(sel).addEventListener('input', updateBxPreview);
});

$('#bxSave').addEventListener('click', ()=>{
  const it = items.find(x=> x.id === bxItemId);
  if(!it){ toast('商品不存在', 'err'); return; }
  const batch = (it.batches||[]).find(b=> b.id === bxBatchId);
  if(!batch){ toast('批次不存在', 'err'); return; }
  const curDays = Number(batch.expiry)||0;
  const newExp = parseInt($('#bxNewExp').value, 10);
  if(!isFinite(newExp) || newExp <= 0){ toast('请输入大于 0 的正整数天数', 'err'); $('#bxNewExp').focus(); return; }
  const newDateIn = ($('#bxDate').value || batch.date || todayStr()).trim().slice(0,10);
  const note = $('#bxNote').value.trim();
  // 同步字段
  batch.expiry = newExp;
  if(batch.shelfDays) batch.shelfDays = newExp;
  if(newDateIn) batch.date = newDateIn;
  if(note) batch.note = note;
  save();
  const tag = newExp > curDays ? '延长' : (newExp < curDays ? '缩短' : '更新');
  toast(`${it.name} 批次保质期${tag}：${curDays} → ${newExp} 天`, 'ok');
  closeModal(batchExtendModal);
  renderBatches();
  render();
});

// 工具：escape CSS id selector (for data-id matches)
function escapeCss(s){ return String(s||'').replace(/"/g,'\\"'); }

// ---------- Batch Edit / Add Modal (P1-2) ----------
var beMode = 'add';      // 'add' | 'edit'
var beItemId = null;     // 当前编辑的商品 ID
var beBatchId = null;    // 编辑模式下的批次 ID

function openBatchEdit(mode, itemId, batchId){
  beMode = mode;
  beItemId = itemId || null;
  beBatchId = batchId || null;

  // 填充商品下拉
  const sel = $('#beItem');
  sel.innerHTML = items.map(it =>
    `<option value="${escapeAttr(it.id)}">${escapeHtml(it.name)}${it.stock!=null ? ' (库存 '+it.stock+')' : ''}</option>`
  ).join('');

  if(mode === 'edit'){
    const it = items.find(x=> x.id === itemId);
    if(!it){ toast('商品不存在', 'err'); return; }
    const batch = (it.batches||[]).find(b=> b.id === batchId);
    if(!batch){ toast('批次不存在', 'err'); return; }

    $('#beTitle').innerHTML = '编辑<span class="accent">批次</span>';
    $('#beEyebrow').textContent = '编辑批次 · ' + it.name;
    // 编辑模式：商品只读
    $('#beItemField').style.display = 'none';
    $('#beItemReadonly').style.display = '';
    $('#beItemName').value = it.name + (it.unit ? ' / ' + it.unit : '');

    $('#beQty').value = batch.qty || 0;
    $('#beExpiry').value = batch.expiry || '';
    $('#beDate').value = (batch.date || todayStr()).slice(0,10);
    const rawCost = (batch.cost != null && batch.cost !== '') ? batch.cost : '';
    $('#beCost').value = rawCost;
    $('#beNote').value = batch.note || '';
    $('#bePreviewLabel').textContent = '过期日期';
  } else {
    // 新增模式
    $('#beTitle').innerHTML = '新增<span class="accent">批次</span>';
    $('#beEyebrow').textContent = '新增批次';
    $('#beItemField').style.display = '';
    $('#beItemReadonly').style.display = 'none';
    // 默认选第一个商品
    if(items.length === 0){
      toast('请先在「今日货架」新增水果档案', 'err');
      return;
    }
    sel.value = itemId || items[0].id;
    const it = items.find(x=> x.id === sel.value);
    const defExp = it ? (Number(it.shelfLife) || 0) : 0;
    $('#beQty').value = 1;
    $('#beExpiry').value = defExp > 0 ? defExp : '';
    $('#beDate').value = todayStr();
    const est = it ? (avgCostOf(it) || defaultCostForPrice(it.price)) : '';
    $('#beCost').value = est ? (Math.round(est*100)/100) : '';
    $('#beNote').value = '';
    $('#bePreviewLabel').textContent = '过期日期';
  }

  updateBePreview();
  openModal(batchEditModal);
  setTimeout(()=>{
    (mode === 'edit' ? $('#beQty') : $('#beItem')).focus();
  }, 80);
}

function updateBePreview(){
  const dateStr = $('#beDate').value || todayStr();
  const exp = parseInt($('#beExpiry').value, 10);
  if(!isFinite(exp) || exp <= 0){
    $('#bePreviewDate').textContent = '请填保质期';
    $('#bePreviewDate').style.color = 'var(--berry)';
    return;
  }
  const d = new Date(dateStr.slice(0,10));
  d.setDate(d.getDate() + exp);
  const pad = n => String(n).padStart(2,'0');
  const expDate = d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate());
  // 计算剩余天数
  const today = new Date(); today.setHours(0,0,0,0);
  const daysLeft = Math.round((d - today) / 86400000);
  const leftText = daysLeft < 0 ? '（已过期 ' + Math.abs(daysLeft) + ' 天）' : '（剩 ' + daysLeft + ' 天）';
  $('#bePreviewDate').textContent = expDate + ' ' + leftText;
  $('#bePreviewDate').style.color = daysLeft < 0 ? 'var(--berry)' : (daysLeft <= 2 ? 'var(--amber)' : 'var(--ink)');
}

// 输入实时刷新预览
['#beDate','#beExpiry'].forEach(sel=>{
  document.querySelector(sel).addEventListener('input', updateBePreview);
});
// 商品切换时自动带出默认保质期和进价
$('#beItem').addEventListener('change', ()=>{
  if(beMode !== 'add') return;
  const it = items.find(x=> x.id === $('#beItem').value);
  if(!it) return;
  const defExp = Number(it.shelfLife) || 0;
  if(defExp > 0 && !$('#beExpiry').value) $('#beExpiry').value = defExp;
  const est = avgCostOf(it) || defaultCostForPrice(it.price);
  if(est && !$('#beCost').value) $('#beCost').value = Math.round(est*100)/100;
  updateBePreview();
});

$('#beSave').addEventListener('click', ()=>{
  const qty = Math.max(0, parseInt($('#beQty').value, 10) || 0);
  const exp = parseInt($('#beExpiry').value, 10);
  const dateIn = ($('#beDate').value || '').trim() || todayStr();
  const note = $('#beNote').value.trim();
  const rawCost = parseFloat($('#beCost').value);
  const uc = (isFinite(rawCost) && rawCost > 0) ? rawCost : null;

  // 校验
  if(qty <= 0){ toast('数量必须大于 0', 'err'); $('#beQty').focus(); return; }
  if(!isFinite(exp) || exp <= 0){ toast('请填写保质期（天）', 'err'); $('#beExpiry').focus(); return; }

  if(beMode === 'add'){
    const it = items.find(x=> x.id === $('#beItem').value);
    if(!it){ toast('请选择商品', 'err'); return; }
    const oldStock = Number(it.stock)||0;
    const realCost = uc || avgCostOf(it) || defaultCostForPrice(it.price);
    addBatch(it, qty, dateIn, exp, note || '批次管理-新增');
    // 写入成本到新批次
    if(it.batches && it.batches.length > 0){
      const nb = it.batches[it.batches.length-1];
      nb.cost = realCost;
      if(!nb.unitCost) nb.unitCost = realCost;
      if(!nb.shelfDays) nb.shelfDays = exp;
      if(!nb.dateIn) nb.dateIn = dateIn;
    }
    it.stock = oldStock + qty;
    applyStockInCost(it, qty, realCost);
    // 回填商品默认保质期
    if(exp > 0 && !(Number(it.shelfLife) > 0)) it.shelfLife = exp;
    recordTxn(it.id, it.name, +qty, 'in', note || '批次管理-新增', it.stock);
    save();
    toast(`新增批次：${it.name} +${qty} ${it.unit||'份'}（余 ${it.stock}）`, 'ok');
  } else {
    // 编辑模式
    const it = items.find(x=> x.id === beItemId);
    if(!it){ toast('商品不存在', 'err'); return; }
    const batch = (it.batches||[]).find(b=> b.id === beBatchId);
    if(!batch){ toast('批次不存在', 'err'); return; }
    const oldQty = Math.max(0, Math.round(Number(batch.qty)||0));
    const delta = qty - oldQty;
    // 更新批次字段
    batch.qty = qty;
    batch.date = dateIn;
    batch.expiry = exp;
    if(uc !== null) batch.cost = uc;
    if(!batch.shelfDays) batch.shelfDays = exp;
    if(!batch.dateIn) batch.dateIn = dateIn;
    batch.note = note;
    // 如果数量变化，同步商品库存和成本
    if(delta !== 0){
      const oldStock = Number(it.stock)||0;
      if(delta > 0){
        const realCost = uc || avgCostOf(it) || defaultCostForPrice(it.price);
        applyStockInCost(it, delta, realCost);
        it.stock = oldStock + delta;
      } else {
        fifoConsume(it, -delta);
        applyStockOutCost(it, -delta);
        it.stock = Math.max(0, oldStock + delta);
      }
      recordTxn(it.id, it.name, delta, delta > 0 ? 'in' : 'loss', '批次编辑调整', it.stock);
    } else if(uc !== null) {
      // 数量没变但改了成本 → 只更新成本
      ensureCost(it);
    }
    save();
    toast(`批次已更新：${it.name} ${qty} ${it.unit||'份'}`, 'ok');
  }

  closeModal(batchEditModal);
  renderBatches();
  render();
});

// 「新增批次」按钮
$('#btnNewBatch').addEventListener('click', ()=>{
  openBatchEdit('add');
});

// ---------- Ledger ----------
var ledgerList = $('#ledgerList');
var ledgerCount = $('#ledgerCount');
var ledgerSummary = $('#ledgerSummary');
var ledgerSubtotal = $('#ledgerSubtotal');
var ledgerItemFilter = $('#ledgerItemFilter');
var ledgerTypeFilter = $('#ledgerTypeFilter');
var ledgerDateFilter = $('#ledgerDateFilter');
var ledgerSearch = $('#ledgerSearch');
var ledgerCustomDate = $('#ledgerCustomDate');
var ledgerDateFrom = $('#ledgerDateFrom');
var ledgerDateTo = $('#ledgerDateTo');
var tabBadgeLedger = $('#tabBadgeLedger');

function updateTabBadge(){
  const today = new Date();
  const todayStr = today.toISOString().slice(0,10);
  const todayCount = txns.filter(t => t.ts.slice(0,10) === todayStr).length;
  tabBadgeLedger.textContent = todayCount;
  tabBadgeLedger.title = '今日 ' + todayCount + ' 条流水';
  try{
    updateTabBadgeBatches && updateTabBadgeBatches();
  }catch(e){}
}

function refreshItemFilter(){
  const cur = ledgerItemFilter.value;
  // Build options from items + txns.itemId (covers deleted items)
  const seen = new Map();
  items.forEach(it=> seen.set(it.id, it.name));
  txns.forEach(t=>{ if(!seen.has(t.itemId)) seen.set(t.itemId, t.itemName); });
  const opts = ['<option value="">全部商品</option>'];
  seen.forEach((name, id)=> opts.push('<option value="' + escapeAttr(id) + '">' + escapeHtml(name) + '</option>'));
  ledgerItemFilter.innerHTML = opts.join('');
  if(cur) ledgerItemFilter.value = cur;
}

function fmtTime(iso){
  const d = new Date(iso);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth()+1).padStart(2,'0');
  const dd = String(d.getDate()).padStart(2,'0');
  const hh = String(d.getHours()).padStart(2,'0');
  const mi = String(d.getMinutes()).padStart(2,'0');
  return yyyy + '-' + mm + '-' + dd + ' ' + hh + ':' + mi;
}
function fmtDay(iso){
  const d = new Date(iso);
  const today = new Date();
  const dd = d.toDateString() === today.toDateString() ? '今天' :
             (today.getTime() - d.getTime() < 86400000 * 2 ? '昨天' : null);
  if(dd) return dd;
  return (d.getMonth()+1) + '月' + d.getDate() + '日';
}

function renderLedger(){
  refreshItemFilter();
  // Toggle custom date inputs visibility
  ledgerCustomDate.style.display = (ledgerDateFilter.value === 'custom') ? '' : 'none';
  // Apply filters
  const itemF = ledgerItemFilter.value;
  const typeF = ledgerTypeFilter.value;
  const dateF = ledgerDateFilter.value;
  const searchQ = (ledgerSearch.value || '').trim().toLowerCase();
  const now = Date.now();
  // Precompute custom date range boundaries
  let customFrom = null, customTo = null;
  if(dateF === 'custom'){
    if(ledgerDateFrom.value) customFrom = new Date(ledgerDateFrom.value + 'T00:00:00').getTime();
    if(ledgerDateTo.value) customTo = new Date(ledgerDateTo.value + 'T23:59:59').getTime();
  }
  const list = txns.filter(t=>{
    if(itemF && t.itemId !== itemF) return false;
    if(typeF && t.type !== typeF) return false;
    if(searchQ){
      const nameMatch = (t.itemName||'').toLowerCase().includes(searchQ);
      const noteMatch = (t.note||'').toLowerCase().includes(searchQ);
      if(!nameMatch && !noteMatch) return false;
    }
    if(dateF){
      const tTime = new Date(t.ts).getTime();
      if(dateF === 'today'){
        const d = new Date(); d.setHours(0,0,0,0);
        if(tTime < d.getTime()) return false;
      }else if(dateF === '7d'){
        if(tTime < now - 7*86400000) return false;
      }else if(dateF === '30d'){
        if(tTime < now - 30*86400000) return false;
      }else if(dateF === 'custom'){
        if(customFrom !== null && tTime < customFrom) return false;
        if(customTo !== null && tTime > customTo) return false;
      }
    }
    return true;
  });

  ledgerCount.textContent = '— ' + list.length + ' 条 —';

  // Daily summary over filtered set
  const sums = { in:0, out:0, loss:0, adj:0 };
  const counts = { in:0, out:0, loss:0, adj:0 };
  list.forEach(t=>{
    if(sums[t.type] !== undefined){
      sums[t.type] += t.delta;
      counts[t.type] += 1;
    }
  });
  const labels = { in:['进货', '进货量'], out:['售卖', '售卖量'], loss:['损耗', '损耗量'], adj:['调整', '调整净额'] };
  let html = '';
  ['in','out','loss','adj'].forEach(k=>{
    const val = sums[k];
    const sub = counts[k] + ' 条';
    const cls = val > 0 ? 'pos' : (val < 0 ? 'neg' : '');
    html += '<div class="sum-card ' + k + '"><div class="sum-label"><span class="dot"></span>' + labels[k][0] + ' · ' + labels[k][1] + '</div><div class="sum-val ' + cls + '">' + (val>0?'+':'') + val + '</div><div class="sum-sub">' + sub + '</div></div>';
  });
  ledgerSummary.innerHTML = html;

  // Subtotal: 金额 & 毛利
  // 商品查找：先按 itemId 匹配，匹配不上则按名称 fallback（处理重新加载场景后 ID 变化的情况）
  function findItemByTxn(t){
    let it = items.find(i => i.id === t.itemId);
    if(!it && t.itemName){
      it = items.find(i => (i.name||'').trim() === (t.itemName||'').trim());
    }
    return it;
  }
  // 成本取值：批次加权平均 > item.cost > 默认估值
  function txnUnitCost(t){
    const it = findItemByTxn(t);
    if(!it) return 0;
    const batches = (it.batches||[]).filter(b => (Number(b.qty)||0) > 0);
    if(batches.length > 0){
      const tot = batches.reduce((s,b)=> s + (Number(b.qty)||0) * (Number(b.cost)||0), 0);
      const qty = batches.reduce((s,b)=> s + (Number(b.qty)||0), 0);
      if(qty > 0) return tot / qty;
    }
    const c = Number(it.cost);
    return isFinite(c) && c >= 0 ? c : defaultCostForPrice(it.price);
  }
  let sellAmt = 0, sellCost = 0, sellQty = 0;
  let inAmt = 0, inQty = 0;
  let lossAmt = 0, lossQty = 0;
  let savedAmt = 0;  // P1-3：相对标签价的让利合计（原价-成交价）
  list.forEach(t => {
    const it = findItemByTxn(t);
    const qty = Math.abs(t.delta);
    const unitCost = txnUnitCost(t);
    if(t.type === 'out'){
      sellQty += qty;
      // P1-3：优先按流水成交价 × 数量；缺省回退标签价 × 数量 / note 实收
      let unitPrice = Number(t.finalPrice);
      const origin = Number(t.originPrice) || (it ? Number(it.price)||0 : 0);
      if(!(unitPrice > 0)){
        const m = /实收\s*¥([\d.]+)/.exec(t.note || '');
        if(m){
          const total = parseFloat(m[1]) || 0;
          unitPrice = qty > 0 ? total / qty : origin;
        }else{
          unitPrice = origin;
        }
      }
      sellAmt += unitPrice * qty;
      savedAmt += Math.max(0, origin - unitPrice) * qty;
      sellCost += unitCost * qty;
    } else if(t.type === 'in'){
      inQty += qty;
      inAmt += unitCost * qty;
    } else if(t.type === 'loss'){
      lossQty += qty;
      lossAmt += unitCost * qty;
    }
  });
  const sellProfit = sellAmt - sellCost;
  const sellGM = sellAmt > 0 ? (sellProfit / sellAmt * 100) : 0;
  const fmtMoney = v => '¥' + (Math.round(v * 100) / 100).toFixed(2);
  let stHtml = '';
  if(list.length > 0){
    stHtml =
      '<div class="st-item"><div class="st-label">售卖金额 <span style="font-weight:400;color:var(--muted)">(实收)</span></div><div class="st-val pos">' + fmtMoney(sellAmt) + '</div><div class="st-sub">' + sellQty + ' 件</div></div>' +
      '<div class="st-item"><div class="st-label">售卖毛利</div><div class="st-val ' + (sellProfit >= 0 ? 'pos' : 'neg') + '">' + fmtMoney(sellProfit) + '</div><div class="st-sub">GM ' + sellGM.toFixed(1) + '%</div></div>' +
      (savedAmt > 0.005 ? '<div class="st-item"><div class="st-label">促销让利</div><div class="st-val neg">' + fmtMoney(savedAmt) + '</div><div class="st-sub">较标签价</div></div>' : '') +
      '<div class="st-item"><div class="st-label">进货成本</div><div class="st-val">' + fmtMoney(inAmt) + '</div><div class="st-sub">' + inQty + ' 件</div></div>' +
      '<div class="st-item"><div class="st-label">损耗成本</div><div class="st-val neg">' + fmtMoney(lossAmt) + '</div><div class="st-sub">' + lossQty + ' 件</div></div>';
  }
  ledgerSubtotal.innerHTML = stHtml;

  // Ledger rows（P1-3 新增：成交价 / 折扣 / 促销标签 3 列，仅 out 流水有意义）
  if(list.length === 0){
    ledgerList.innerHTML = '<div class="ledger-empty"><div class="big">◇</div>暂无流水记录。<br />在「今日货架」调整库存后，会在此自动留痕。</div>';
    return;
  }
  const promoNames = { morning:'🌅 早市', member:'🪪 会员', clearance:'🧹 尾货' };
  const rows = ['<div class="ledger-row head">',
    '<div>时间</div><div>商品</div><div>类型</div><div style="text-align:right">成交价</div><div style="text-align:right">折扣</div><div>促销</div><div style="text-align:right">数量</div><div style="text-align:right">余量</div><div>备注</div>',
    '</div>'];
  let lastDay = null;
  list.forEach((t, i)=>{
    const day = fmtDay(t.ts);
    const showDay = day !== lastDay ? day : '';
    lastDay = day;
    const delta = t.delta;
    const deltaCls = delta > 0 ? 'pos' : (delta < 0 ? 'neg' : '');
    const typeLabel = { in:'进货', out:'售卖', loss:'损耗', adj:'调整' }[t.type] || t.type;
    const hasPromo = t.type === 'out' && (Number(t.finalPrice) > 0 || t.promoTag);
    const finalP = Number(t.finalPrice) || 0;
    const originP = Number(t.originPrice) || 0;
    const disc = Number(t.discount);
    const finalText = hasPromo ? (finalP > 0 ? '¥' + finalP.toFixed(2) : '') : '';
    let discText = '';
    if(hasPromo){
      if(disc > 0 && disc < 99.95){
        discText = disc.toFixed(disc % 1 === 0 ? 0 : 1) + '%';
      }else if(originP > 0 && finalP > 0 && finalP < originP){
        const d = Math.min(100, finalP / originP * 100);
        discText = d.toFixed(d % 1 === 0 ? 0 : 1) + '%';
      }else{
        discText = '原价';
      }
    }
    const promoText = hasPromo && t.promoTag
      ? '<span class="l-promo ' + t.promoTag + '">' + (promoNames[t.promoTag] || t.promoTag) + '</span>'
      : '';
    rows.push(
      '<div class="ledger-row">',
        '<div class="l-time">' + showDay + '<br /><span style="opacity:.7">' + fmtTime(t.ts).slice(11) + '</span></div>',
        '<div class="l-item">' + escapeHtml(t.itemName) + (t.itemId && !items.some(it=>it.id===t.itemId) ? ' <span style="font-family:var(--mono);font-size:9px;color:var(--berry);letter-spacing:.1em">已删</span>' : '') + '</div>',
        '<div><span class="l-type ' + t.type + '"><span class="dot"></span>' + typeLabel + '</span></div>',
        '<div style="text-align:right;font-family:var(--mono);font-size:12px">' + finalText + '</div>',
        '<div style="text-align:right;font-family:var(--mono);font-size:12px;color:' + (discText && discText !== '原价' ? 'var(--berry)' : 'var(--muted)') + '">' + discText + '</div>',
        '<div style="min-width:84px">' + promoText + '</div>',
        '<div class="l-delta ' + deltaCls + '">' + (delta>0?'+':'') + delta + '</div>',
        '<div class="l-bal">' + t.balanceAfter + '</div>',
        '<div class="l-note">' + escapeHtml(t.note || '—') + '</div>',
      '</div>'
    );
  });
  ledgerList.innerHTML = rows.join('');
  updateTabBadge();
}

[ledgerItemFilter, ledgerTypeFilter, ledgerDateFilter, ledgerDateFrom, ledgerDateTo].forEach(el=>{
  el.addEventListener('change', renderLedger);
});
// 搜索框：防抖
var ledgerSearchTimer = null;
ledgerSearch.addEventListener('input', ()=>{
  clearTimeout(ledgerSearchTimer);
  ledgerSearchTimer = setTimeout(renderLedger, 200);
});

$('#ledgerExport').addEventListener('click', ()=>{
  const data = JSON.stringify({ version:1, exportedAt:new Date().toISOString(), txns, items:txns.map(t=>({id:t.itemId, name:t.itemName})).filter((v,i,a)=>v.id && a.findIndex(x=>x.id===v.id)===i) }, null, 2);
  const blob = new Blob([data], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'fruit-ledger-' + new Date().toISOString().slice(0,10) + '.json';
  a.click();
  URL.revokeObjectURL(url);
  toast('已导出 ' + txns.length + ' 条流水至 JSON', 'ok');
});

var ledgerClearArmed = false;
var ledgerClearTimer = null;
$('#ledgerClear').addEventListener('click', ()=>{
  if(txns.length === 0){ toast('流水已为空', 'ok'); return; }
  const btn = $('#ledgerClear');
  if(!ledgerClearArmed){
    ledgerClearArmed = true;
    btn.dataset.origLabel = btn.innerHTML;
    btn.innerHTML = '⚠ 再点一次确认';
    btn.style.background = 'var(--berry)';
    btn.style.color = '#fff';
    toast(`将清空 ${txns.length} 条流水 · 再点一次确认`, 'warn');
    ledgerClearTimer = setTimeout(()=>{
      ledgerClearArmed = false;
      btn.innerHTML = btn.dataset.origLabel;
      btn.style.background = '';
      btn.style.color = '';
    }, 4000);
    return;
  }
  clearTimeout(ledgerClearTimer);
  ledgerClearArmed = false;
  btn.innerHTML = btn.dataset.origLabel;
  btn.style.background = '';
  btn.style.color = '';
  txns = [];
  saveTxns();
  renderLedger();
  toast('已清空流水记录', 'ok');
});

// ---------- Toast ----------
function toast(msg, kind){
  const wrap = $('#toasts');
  const t = document.createElement('div');
  t.className = 'toast' + (kind ? ' ' + kind : '');
  t.textContent = msg;
  wrap.appendChild(t);
  setTimeout(()=>{
    t.classList.add('out');
    setTimeout(()=> t.remove(), 300);
  }, 2400);
}

// ---------- Undo / Redo UI ----------
var btnUndo = $('#btnUndo');
var btnRedo = $('#btnRedo');

function updateUndoRedoUI(){
  btnUndo.disabled = undoStack.length === 0;
  btnRedo.disabled = redoStack.length === 0;
}

btnUndo.addEventListener('click', undo);
btnRedo.addEventListener('click', redo);

// 键盘快捷键：Ctrl+Z 撤销，Ctrl+Y / Ctrl+Shift+Z 重做
document.addEventListener('keydown', (e)=>{
  if(!(e.ctrlKey || e.metaKey)) return;
  const k = e.key.toLowerCase();
  if(k === 'z' && !e.shiftKey){
    e.preventDefault();
    undo();
  }else if(k === 'y' || (k === 'z' && e.shiftKey)){
    e.preventDefault();
    redo();
  }
});

// 初始化按钮状态
updateUndoRedoUI();

// （备份状态指示器：方案 1 已并入 #btnExport，updateBackupIndicator() 操作其内部子节点。
//  兼容：若 DOM 中仍有旧的独立胶囊按钮 #backupIndicator，则代理其点击 → 导出，
//  没有就跳过，避免空引用报错。）
(function _bindLegacyBackupPill(){
  var el = document.getElementById && document.getElementById('backupIndicator');
  if(!el) return;
  el.addEventListener('click', function(){
    var be = document.getElementById('btnExport');
    if(be) be.click();
    setTimeout(function(){ updateBackupIndicator(); }, 100);
  });
})();

// ---------- Daily Briefing Modal (今日提醒：批次到期清单 + 备份提醒) ----------
// 功能5：批次到期提醒 · 每日清单
// 功能6：数据自动备份提醒（按天提醒）
function getLastBackupISO(){
  try{ return localStorage.getItem(BACKUP_KEY) || ''; }catch(e){ return ''; }
}
function daysSince(iso){
  if(!iso) return Infinity;
  const d = new Date(iso);
  if(isNaN(d.getTime())) return Infinity;
  const t = new Date(); t.setHours(0,0,0,0);
  const b = new Date(d.toISOString().slice(0,10));
  return Math.round((t - b) / DAY_MS);
}

// 备份状态指示器（方案 1）：状态内嵌到「导出」按钮（.btn-export）
//   · 备份及时：不做额外装饰（去打扰原则）
//   · 从未备份 / 超 BACKUP_REMIND_DAYS 天未备份：
//      → 给 #btnExport 加 .is-backup-stale（berry 红边框+字色+背景）
//      → 右上角显示脉冲红点角标 (.export-badge)
//      → 按钮内小字显示"从未备份" / "N 天" (.export-state)
// 兼容：如果 DOM 中还存在老的 #backupIndicator 胶囊，顺便更新（避免用户旧自定义模板报错）
function updateBackupIndicator(){
  const btn = $('#btnExport');
  if(!btn){ return; }
  const stateEl = btn.querySelector('.export-state');
  const badgeEl = btn.querySelector('.export-badge');

  const days = daysSince(getLastBackupISO());
  let stale = false;
  let text = '';
  if(!isFinite(days)){
    stale = true;
    text = '从未备份';
  }else if(days > BACKUP_REMIND_DAYS){
    stale = true;
    text = days + ' 天未备';
  }

  if(stale){
    btn.classList.add('is-backup-stale');
    if(stateEl) stateEl.textContent = text;
    if(badgeEl) badgeEl.hidden = false;
    btn.title = '⚠️ ' + text + ' · 点击立即导出 JSON 备份（水果档案 + 流水 + 批次）';
  }else{
    btn.classList.remove('is-backup-stale');
    if(stateEl) stateEl.textContent = '';
    if(badgeEl) badgeEl.hidden = true;
    btn.title = '导出 JSON 备份（水果档案 + 流水 + 批次）· 备份状态良好';
  }

  // 兼容：老的独立备份胶囊（如果其他页面还在用）
  const legacy = document.getElementById && document.getElementById('backupIndicator');
  if(legacy){
    const txt = legacy.querySelector('.bp-text');
    if(!isFinite(days)){
      legacy.hidden = false;
      if(txt) txt.textContent = '从未备份 · 点击立即备份';
    }else if(days > BACKUP_REMIND_DAYS){
      legacy.hidden = false;
      if(txt) txt.textContent = days + ' 天未备份 · 点击立即备份';
    }else{
      legacy.hidden = true;
      if(txt) txt.textContent = '';
    }
  }
}

// 自动备份开关：localStorage BACKUP_AUTO_KEY === '1' 表示开启
function isAutoBackupOn(){
  try{ return localStorage.getItem(BACKUP_AUTO_KEY) === '1'; }catch(e){ return false; }
}
function setAutoBackup(on){
  try{ localStorage.setItem(BACKUP_AUTO_KEY, on ? '1' : '0'); }catch(e){}
}

// 启动时自动备份：若开关开启且超过 BACKUP_AUTO_DAYS 天未备份，自动触发一次 JSON 下载
function maybeAutoBackup(){
  if(!isAutoBackupOn()){ console.log('[auto-backup] skip: switch off'); return; }
  if(items.length === 0){ console.log('[auto-backup] skip: items empty'); return; }
  const days = daysSince(getLastBackupISO());
  console.log('[auto-backup] check: days=' + days + ' threshold=' + BACKUP_AUTO_DAYS);
  if(!isFinite(days) || days > BACKUP_AUTO_DAYS){
    // 延迟触发，避免与首屏渲染/今日提醒弹窗抢焦点
    console.log('[auto-backup] trigger: clicking #btnExport in 800ms');
    setTimeout(()=>{ try{ $('#btnExport').click(); }catch(e){ console.warn('[auto-backup] click failed', e); } }, 800);
  }
}

// 计算今日需处理的批次（过期 + 临期 ≤2 天）
function getTodayExpiryBatches(){
  const all = aggregateAllBatches();
  // 仅保留有过期/临期风险的批次（不含 empty / ok / watch）
  return all.filter(b => b.level === 'expired' || b.level === 'soon');
}

function renderDailyBrief(){
  const today = todayStr();
  $('#briefEyebrow').textContent = '今日提醒 · ' + today;

  // ===== Section 1: 批次到期清单 =====
  const expiring = getTodayExpiryBatches();
  const expiredQty = expiring.filter(b => b.level === 'expired').reduce((s,b)=> s + b.qty, 0);
  const soonQty = expiring.filter(b => b.level === 'soon').reduce((s,b)=> s + b.qty, 0);
  const expiredLoss = expiring.filter(b => b.level === 'expired').reduce((s,b)=> s + b.costTotal, 0);
  const soonRisk = expiring.filter(b => b.level === 'soon').reduce((s,b)=> s + b.costTotal, 0);
  const totalLoss = expiredLoss + soonRisk;

  const expTable = $('#briefExpiryTable');
  const expSummary = $('#briefExpirySummary');
  const expIcon = $('#briefExpiryIcon');
  const expTitle = $('#briefExpiryTitle');
  const expSub = $('#briefExpirySub');
  const goBatchesBtn = $('#briefGoBatches');

  if(expiring.length === 0){
    // 一切正常
    expIcon.textContent = '✅';
    expTitle.textContent = '批次状态良好';
    expSub.textContent = '今日无临期 / 过期批次';
    expSummary.style.display = 'none';
    expTable.innerHTML = '<tr><td style="text-align:center;padding:32px 16px;color:var(--muted);font-size:13px">🎉 今天没有需要紧急处理的批次，一切正常</td></tr>';
    goBatchesBtn.style.display = 'none';
  } else {
    expIcon.textContent = expiredQty > 0 ? '⚠️' : '🔔';
    expTitle.textContent = '批次到期清单';
    expSub.textContent = '今日需处理的临期 / 过期批次 · 共 ' + expiring.length + ' 批';
    expSummary.style.display = '';
    const parts = [];
    if(expiredQty > 0) parts.push('过期 ' + expiredQty + ' 件');
    if(soonQty > 0) parts.push('临期 ' + soonQty + ' 件');
    const lossText = totalLoss > 0 ? ' · 预计损失 ¥' + totalLoss.toFixed(2) : '';
    expSummary.innerHTML = '<b style="color:var(--berry)">' + parts.join(' / ') + '</b>' + lossText
      + '<div style="margin-top:2px;font-size:11px">建议：临期优先折价售卖，过期及时报损下架</div>';
    expTable.innerHTML =
      '<thead style="position:sticky;top:0;background:var(--surface-muted);z-index:1"><tr>' +
        '<th style="text-align:left;padding:8px 10px;font-size:11px;color:var(--muted)">商品</th>' +
        '<th style="text-align:right;padding:8px 6px;font-size:11px;color:var(--muted)">到期</th>' +
        '<th style="text-align:right;padding:8px 6px;font-size:11px;color:var(--muted)">数量</th>' +
        '<th style="text-align:right;padding:8px 10px;font-size:11px;color:var(--muted)">成本</th>' +
      '</tr></thead><tbody>' +
      expiring.map(b => {
        const color = b.level === 'expired' ? 'var(--berry)' : 'var(--amber)';
        const leftText = isFinite(b.daysLeft)
          ? (b.daysLeft < 0 ? '已过期 ' + Math.abs(b.daysLeft) + ' 天' : '剩 ' + b.daysLeft + ' 天')
          : '日期异常';
        return '<tr style="border-bottom:1px solid var(--border)">' +
          '<td style="padding:9px 10px"><span style="font-weight:600">' + escapeHtml(b.itemName) + '</span>' +
            '<div style="font-size:10px;color:var(--muted);margin-top:1px">入库 ' + escapeHtml(b.dateIn) + '</div></td>' +
          '<td style="text-align:right;padding:9px 6px;color:' + color + ';font-weight:600;font-size:12px">' + leftText + '</td>' +
          '<td style="text-align:right;padding:9px 6px;font-weight:600">' + b.qty + ' ' + escapeHtml(b.unit) + '</td>' +
          '<td style="text-align:right;padding:9px 10px;color:' + color + '">¥' + b.costTotal.toFixed(2) + '</td>' +
        '</tr>';
      }).join('') +
      '</tbody>';
    goBatchesBtn.style.display = '';
  }

  // ===== Section 2: 备份提醒 =====
  const lastISO = getLastBackupISO();
  const days = daysSince(lastISO);
  const backupBadge = $('#briefBackupBadge');
  const backupSub = $('#briefBackupSub');
  const backupBody = $('#briefBackupBody');

  let level, badgeText, badgeColor;
  if(!isFinite(days)){
    // 从未备份
    level = 'never';
    badgeText = '从未备份';
    badgeColor = 'var(--berry)';
    backupSub.textContent = '尚无备份记录';
  } else if(days > BACKUP_REMIND_DAYS){
    level = 'overdue';
    badgeText = '超 ' + days + ' 天未备份';
    badgeColor = 'var(--berry)';
    backupSub.textContent = '上次备份 ' + lastISO.slice(0,10) + ' · ' + days + ' 天前';
  } else {
    level = 'ok';
    badgeText = '已备份';
    badgeColor = 'var(--leaf)';
    backupSub.textContent = '上次备份 ' + lastISO.slice(0,10) + ' · ' + (days === 0 ? '今天' : days + ' 天前');
  }
  backupBadge.textContent = badgeText;
  backupBadge.style.background = badgeColor + '22';
  backupBadge.style.color = badgeColor;

  if(level === 'ok'){
    backupBody.innerHTML = '<div style="font-size:12px;color:var(--muted);padding:8px 10px;background:var(--surface-muted);border-radius:6px">✓ 备份及时，数据安全。建议养成「每天打烊前导出一次 JSON」的习惯。</div>';
  } else {
    const reason = level === 'never'
      ? '本应用为单文件 HTML，数据仅存在当前浏览器本地。换电脑、清缓存或浏览器崩溃都会丢失全部库存与流水记录，请尽快备份。'
      : '已超过 ' + BACKUP_REMIND_DAYS + ' 天未备份。单文件 HTML 没有自动云同步，建议每天打烊前导出一份 JSON 存到网盘 / U 盘。';
    backupBody.innerHTML =
      '<div style="font-size:12px;color:var(--berry);padding:8px 10px;background:#fde8e8;border-radius:6px;margin-bottom:8px">' + reason + '</div>' +
      '<button class="btn btn-primary btn-sm" id="briefBackupNow" style="width:100%">💾 立即备份到 JSON 文件</button>';
    $('#briefBackupNow').addEventListener('click', ()=>{
      $('#btnExport').click();
      // 备份完成后刷新本面板状态
      setTimeout(()=>{ renderDailyBrief(); toast('备份已完成，提醒已更新', 'ok'); }, 100);
    });
  }

  // 自动备份开关：开启后每次打开应用，若超过 1 天未备份则自动下载一份 JSON
  const autoOn = isAutoBackupOn();
  const toggle = document.createElement('label');
  toggle.style.cssText = 'display:flex;align-items:center;gap:8px;margin-top:10px;padding:8px 10px;background:var(--surface-muted);border-radius:6px;cursor:pointer;font-size:12px;color:var(--muted)';
  toggle.innerHTML =
    '<input type="checkbox" id="briefAutoBackup" ' + (autoOn ? 'checked' : '') + ' style="cursor:pointer" />' +
    '<span>打开应用时若超过 ' + BACKUP_AUTO_DAYS + ' 天未备份，自动下载一份 JSON 备份</span>';
  backupBody.appendChild(toggle);
  $('#briefAutoBackup').addEventListener('change', (e)=>{
    setAutoBackup(e.target.checked);
    toast(e.target.checked ? '已开启自动备份：下次打开若超 ' + BACKUP_AUTO_DAYS + ' 天未备份将自动下载' : '已关闭自动备份', 'ok');
  });
}

function openDailyBrief(){
  renderDailyBrief();
  openModal(dailyBriefModal);
}

// 跳转到批次管理 Tab
$('#briefGoBatches').addEventListener('click', ()=>{
  closeModal(dailyBriefModal);
  // 切换到 batches tab
  const batchTab = document.querySelector('.tab[data-tab="batches"]');
  if(batchTab){
    activeView = 'batches';
    document.querySelectorAll('.tab').forEach(t=>{
      const on = t.dataset.tab === 'batches';
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.view').forEach(v=> v.classList.remove('active'));
    const view = $('#view-batches');
    if(view){ view.classList.add('active'); }
    renderBatches();
  }
});

// 「今天不再提醒」：记录今天日期，启动时不再自动弹出
$('#briefSkipToday').addEventListener('click', ()=>{
  try{ localStorage.setItem(BRIEF_SKIP_KEY, todayStr()); }catch(e){}
  closeModal(dailyBriefModal);
  toast('今天不再自动弹出提醒（仍可点「今日提醒」手动查看）', 'ok');
});

// 工具栏按钮：手动打开
$('#btnDailyBrief').addEventListener('click', openDailyBrief);

// 启动时自动弹出今日提醒（每日仅一次，且用户未点过「今天不再提醒」）
function maybeAutoOpenDailyBrief(){
  const today = todayStr();
  let skipToday = '', lastShown = '';
  try{ skipToday = localStorage.getItem(BRIEF_SKIP_KEY) || ''; }catch(e){}
  try{ lastShown = localStorage.getItem(BRIEF_KEY) || ''; }catch(e){}
  if(skipToday === today) return;             // 用户今天已选「不再提醒」
  if(lastShown === today) return;             // 今天已自动弹过

  // 空数据状态（新用户没有任何商品）：没什么可提醒/备份的，不打扰
  if(items.length === 0) return;

  // 判断今天是否真的有内容需要提醒：有过期/临期批次，或备份超期/从未备份
  const expiring = getTodayExpiryBatches();
  const needExpiry = expiring.length > 0;
  const days = daysSince(getLastBackupISO());
  const needBackup = !isFinite(days) || days > BACKUP_REMIND_DAYS;

  if(!needExpiry && !needBackup) return;       // 今天一切正常，不打扰

  try{ localStorage.setItem(BRIEF_KEY, today); }catch(e){}
  // 略微延迟，让首屏先渲染完
  setTimeout(()=>{ openDailyBrief(); }, 600);
}
