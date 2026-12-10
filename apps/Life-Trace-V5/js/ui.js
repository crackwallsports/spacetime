"use strict";

const qs=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function linkifiedNoteHtml(value){
  const source=String(value??''),pattern=/(?:https?:\/\/|www\.)[^\s<>"'，。！？；、]+/giu;let html='',last=0,match;
  while((match=pattern.exec(source))){
    let url=match[0],tail='';while(/[.,!?;:，。！？；：、]$/u.test(url)){tail=url.slice(-1)+tail;url=url.slice(0,-1);}
    while(url.endsWith(')')&&(url.match(/\(/g)||[]).length<(url.match(/\)/g)||[]).length){tail=url.slice(-1)+tail;url=url.slice(0,-1);}
    html+=esc(source.slice(last,match.index));
    const href=url.startsWith('www.')?`https://${url}`:url;let safe=false;
    try{const parsed=new URL(href);safe=(parsed.protocol==='http:'||parsed.protocol==='https:')&&!!parsed.hostname;}catch(_){}
    html+=safe?`<a class="note-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>${esc(tail)}`:esc(match[0]);
    last=match.index+match[0].length;
  }
  return html+esc(source.slice(last));
}
let selectedDay=dayStart(now());
let lastTodayKey=dayKey(now());
let futureViewActive=false;
let planConfirmContext=null;
let futureEditorActive=null,futureEditorAnchor=null,futureEditorContext=null,futureEditorMonth=null,futureDraftDate=null,futureDraftTime=null,planHighlightedId=null,planHighlightTimer=null;
let toastTimer=null,noteSearchTimer=null,noteSearchScrollbarTimer=null,quickNoteAt=now(),quickNotePointId=null,quickNoteBefore=null,quickNoteUndoKey=null,quickNoteCommit=null,quickNoteTimer=null,quickPointType='text',boundaryContext=null,suppressBoundaryClick=false,quickNoteNeedsStreamRender=false,outsidePanelPending=null,currencyPickerContext=null;
let timelinePager={active:false,direction:0,delta:0,preview:null,settling:false};let nativePagerDisplacement=0,nativePagerGestureActive=false,nativePagerMoveFrame=0,nativePagerHasPendingMove=false;
const TRANSACTION_MODEL_KEY='life_trace_transaction_model';
const TRANSACTION_MODEL_DEFAULT_KEY='life_trace_transaction_model_default_flow_v1';
let transactionModel=(()=>{try{let saved=localStorage.getItem(TRANSACTION_MODEL_KEY);if(localStorage.getItem(TRANSACTION_MODEL_DEFAULT_KEY)!=='1'){if(saved!=='flow')saved='flow';localStorage.setItem(TRANSACTION_MODEL_KEY,saved);localStorage.setItem(TRANSACTION_MODEL_DEFAULT_KEY,'1');}return saved==='income-expense'?'income-expense':'flow';}catch(_){return'flow';}})();
const RECORD_PRESETS_KEY='life_trace_record_presets';
const DEFAULT_RECORD_PRESETS={accounts:['wallet','card','cash'],categories:['food','transport','shopping','daily','other'],measurements:[{id:'water',name:'water',unit:'ml'},{id:'weight',name:'weight',unit:'kg'},{id:'caffeine',name:'caffeine',unit:'mg'}]};
function loadRecordPresets(){try{const raw=JSON.parse(localStorage.getItem(RECORD_PRESETS_KEY)||'null'),accounts=Array.isArray(raw?.accounts)?raw.accounts.filter(x=>typeof x==='string'&&x.trim()&&x!=='external').slice(0,80):[...DEFAULT_RECORD_PRESETS.accounts];for(const builtIn of [INCOME_ACCOUNT,EXPENSE_ACCOUNT])if(!accounts.includes(builtIn))accounts.push(builtIn);return{accounts,categories:Array.isArray(raw?.categories)?raw.categories.filter(x=>typeof x==='string'&&x.trim()).slice(0,80):[...DEFAULT_RECORD_PRESETS.categories],measurements:Array.isArray(raw?.measurements)?raw.measurements.filter(x=>x&&typeof x.name==='string'&&typeof x.unit==='string').slice(0,80):DEFAULT_RECORD_PRESETS.measurements.map(x=>({...x}))};}catch(_){return{accounts:[...DEFAULT_RECORD_PRESETS.accounts,INCOME_ACCOUNT,EXPENSE_ACCOUNT],categories:[...DEFAULT_RECORD_PRESETS.categories],measurements:DEFAULT_RECORD_PRESETS.measurements.map(x=>({...x}))};}}
let recordPresets=loadRecordPresets();if(!recordPresets.accounts.length)recordPresets.accounts=[...DEFAULT_RECORD_PRESETS.accounts];
function persistRecordPresets(){try{localStorage.setItem(RECORD_PRESETS_KEY,JSON.stringify(recordPresets));return true;}catch(_){toast(t('presetSaveFailed'));return false;}}
function accountLabel(value){return ({wallet:t('wallet'),card:t('bankCard'),cash:t('cash'),external:t('externalAccount'),merchant:t('merchantAccount'),salary:t('salaryAccount'),[INCOME_ACCOUNT]:t('income'),[EXPENSE_ACCOUNT]:t('expense'),[UNKNOWN_ACCOUNT]:t('unknownAccount')})[value]||value;}
function categoryLabel(value){return ({food:t('categoryFood'),transport:t('categoryTransport'),shopping:t('categoryShopping'),daily:t('categoryDaily'),other:t('other')})[value]||value;}
function measurementLabel(preset){return ({water:t('measureWater'),weight:t('measureWeight'),caffeine:t('measureCaffeine')})[preset?.name]||preset?.name||'';}
function measurementPresetForPoint(point){const data=point?.data||{},preset=recordPresets.measurements.find(item=>item.id===data.presetId);if(preset)return preset;const aliases={water:['water','饮水','Water'],weight:['weight','体重','Weight'],caffeine:['caffeine','咖啡因','Caffeine']};return recordPresets.measurements.find(item=>item.unit===data.unit&&(measurementLabel(item)===point?.text||item.name===point?.text||(aliases[item.name]||[]).includes(point?.text)))||null;}
function fitChipInput(input,minSize=5,maxSize=14){if(!input)return;const resize=()=>{const source=input.value||input.placeholder||'';input.size=Math.min(maxSize,Math.max(minSize,Array.from(source).length+1));};resize();if(input.dataset.fitChipWidth!=='true'){input.addEventListener('input',resize);input.dataset.fitChipWidth='true';}}
function fitPresetAddInputs(){[['newAccountPreset',6,15],['newCategoryPreset',6,15],['newMeasurementPreset',6,16],['newMeasurementUnit',4,9]].forEach(([id,min,max])=>fitChipInput(qs(id),min,max));}
function renderCandidateChips(target,values,selected,kind,labelFor=x=>x){const box=typeof target==='string'?qs(target):target;if(!box)return;box.innerHTML='';box.setAttribute('role','group');for(const value of values){const button=document.createElement('button');button.type='button';button.className='candidate-chip'+(value===selected?' selected':'');button.dataset.choiceKind=kind;button.dataset.choiceValue=value;button.textContent=labelFor(value);button.setAttribute('aria-pressed',String(value===selected));box.appendChild(button);}const group=box.closest('[data-candidate-picker]'),summary=group?.querySelector('.candidate-current-value'),toggle=group?.querySelector('.candidate-toggle'),label=labelFor(selected);if(summary)summary.textContent=label;if(toggle){toggle.textContent=label;toggle.setAttribute('aria-label',label);toggle.setAttribute('aria-expanded',String(group.classList.contains('open')));}}
const TRANSACTION_CURRENCIES=[{code:'CNY',zh:'人民币',en:'Chinese yuan'},{code:'USD',zh:'美元',en:'US dollar'},{code:'HKD',zh:'港币',en:'Hong Kong dollar'},{code:'TWD',zh:'新台币',en:'New Taiwan dollar'},{code:'JPY',zh:'日元',en:'Japanese yen'},{code:'EUR',zh:'欧元',en:'Euro'},{code:'GBP',zh:'英镑',en:'British pound'},{code:'SGD',zh:'新加坡元',en:'Singapore dollar'},{code:'CAD',zh:'加元',en:'Canadian dollar'},{code:'AUD',zh:'澳元',en:'Australian dollar'},{code:'KRW',zh:'韩元',en:'South Korean won'},{code:'CHF',zh:'瑞士法郎',en:'Swiss franc'}];
function closeCurrencyPicker(restoreFocus=false){const context=currencyPickerContext;if(!context)return;context.trigger.setAttribute('aria-expanded','false');context.popover.remove();currencyPickerContext=null;if(restoreFocus)context.trigger.focus({preventScroll:true});}
function currencyPickerContains(target){return !!currencyPickerContext&&(currencyPickerContext.popover.contains(target)||currencyPickerContext.trigger.contains(target));}
function positionCurrencyPicker(){const context=currencyPickerContext;if(!context||!context.trigger.isConnected)return;const vv=window.visualViewport,leftEdge=vv?.offsetLeft||0,topEdge=vv?.offsetTop||0,width=vv?.width||innerWidth,height=vv?.height||innerHeight,margin=10,anchor=context.trigger.getBoundingClientRect();context.popover.style.width=`${Math.min(272,width-margin*2)}px`;context.popover.style.maxHeight=`${Math.max(80,Math.min(330,height-margin*2))}px`;const panel=context.popover.getBoundingClientRect(),rightEdge=leftEdge+width-margin,bottom=topEdge+height-margin;let left=anchor.left;if(left+panel.width>rightEdge)left=anchor.right-panel.width;left=Math.max(leftEdge+margin,Math.min(left,rightEdge-panel.width));const below=bottom-anchor.bottom-4,above=anchor.top-(topEdge+margin)-4;let top=panel.height<=below?anchor.bottom+4:panel.height<=above?anchor.top-panel.height-4:below>=above?anchor.bottom+4:anchor.top-panel.height-4;context.popover.style.left=`${left}px`;context.popover.style.top=`${Math.max(topEdge+margin,Math.min(top,bottom-panel.height))}px`;}
function openCurrencyPicker(row,trigger,onChange){if(currencyPickerContext?.trigger===trigger){closeCurrencyPicker();return;}closeCurrencyPicker();const current=normalizeCurrencyCode(row.dataset.currency||'CNY'),popover=document.createElement('div');popover.className='future-editor-popover currency-picker-popover';popover.setAttribute('role','listbox');popover.setAttribute('aria-label',t('selectCurrency'));const currencies=TRANSACTION_CURRENCIES.some(item=>item.code===current)?TRANSACTION_CURRENCIES:[{code:current,zh:'其他货币',en:'Other currency'},...TRANSACTION_CURRENCIES];for(const item of currencies){const option=document.createElement('button');option.type='button';option.className='currency-option'+(item.code===current?' selected':'');option.setAttribute('role','option');option.setAttribute('aria-selected',String(item.code===current));option.innerHTML=`<span class="currency-option-code">${item.code}</span><span class="currency-option-name">${uiLocale==='en'?item.en:item.zh}</span><span class="currency-option-symbol">${esc(currencyNarrowSymbol(item.code))}</span>`;option.onclick=()=>{if(item.code===current){closeCurrencyPicker(true);return;}const amountInput=row.querySelector('input[type="number"]');if(amountInput?.value&&Number(amountInput.value)>0&&moneyToMinor(amountInput.value,item.code)===null){toast(t('currencyPrecision',{digits:currencyDigits(item.code)}));return;}closeCurrencyPicker(true);syncAmountCurrency(row,item.code);row.dispatchEvent(new CustomEvent('currencychange',{bubbles:true,detail:{currency:item.code}}));};popover.appendChild(option);}popover.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();closeCurrencyPicker(true);}});document.body.appendChild(popover);currencyPickerContext={row,trigger,popover};trigger.setAttribute('aria-expanded','true');requestAnimationFrame(()=>{positionCurrencyPicker();popover.querySelector('.currency-option.selected')?.focus({preventScroll:true});});}
function syncAmountCurrency(row,value='CNY'){if(!row)return 'CNY';const code=normalizeCurrencyCode(value),button=row.querySelector('.currency-trigger'),input=row.querySelector('input[type="number"]'),digits=currencyDigits(code),step=String(1/currencyScale(code));row.dataset.currency=code;row.dataset.currencyStep=step;if(button){button.innerHTML=`<span class="currency-glyph">${esc(currencyNarrowSymbol(code))}</span><span class="currency-code">${code}</span>`;button.dataset.currency=code;button.setAttribute('aria-label',`${t('currencyUnit')}: ${code}`);button.setAttribute('aria-expanded','false');}if(input){input.step=step;input.min=step;input.placeholder=digits?`0.${'0'.repeat(digits)}`:'0';}return code;}
function attachCurrencyPicker(row,value='CNY',onChange){if(!row)return;const button=row.querySelector('.currency-trigger');if(!button)return;syncAmountCurrency(row,value);if(row.dataset.currencyPickerReady)return;row.dataset.currencyPickerReady='true';button.type='button';button.setAttribute('aria-haspopup','listbox');button.onclick=event=>{event.preventDefault();event.stopPropagation();openCurrencyPicker(row,button,onChange);};row.addEventListener('currencychange',event=>onChange?.(event.detail?.currency||row.dataset.currency));}
function closeCurrencyPickerOnOutsidePointer(event){if(currencyPickerContext&&!currencyPickerContains(event.target))closeCurrencyPicker();}
function positionCandidatePopover(group,root){const menu=group.querySelector('.candidate-chips'),boundary=root.closest('.quick-tools-panel')||root.closest('.point-inline')||root;if(!menu||!boundary)return;const bounds=boundary.getBoundingClientRect(),anchor=group.getBoundingClientRect(),gap=4,inset=8;if(bounds.width<1||bounds.height<1)return;menu.style.right='auto';menu.style.width='max-content';menu.style.minWidth=`${Math.min(148,Math.max(48,bounds.width-inset*2))}px`;menu.style.maxWidth=`${Math.max(48,bounds.width-inset*2)}px`;menu.style.maxHeight=`${Math.max(48,Math.min(168,bounds.height-inset*2))}px`;const naturalWidth=menu.getBoundingClientRect().width,left=Math.max(bounds.left+inset,Math.min(anchor.left,bounds.right-naturalWidth-inset));menu.style.left=`${left-anchor.left}px`;const below=bounds.bottom-anchor.bottom-gap-inset,above=anchor.top-bounds.top-gap-inset,preferred=Math.min(menu.scrollHeight,168),openAbove=below<preferred&&above>below;menu.style.maxHeight=`${Math.max(48,Math.min(168,openAbove?above:below))}px`;const height=menu.getBoundingClientRect().height,desiredTop=openAbove?anchor.top-height-gap:anchor.bottom+gap,top=Math.max(bounds.top+inset,Math.min(desiredTop,bounds.bottom-height-inset));menu.style.top=`${top-anchor.top}px`;group.classList.toggle('opens-above',openAbove);}
function closeCandidatePickers(root,except=null){root?.querySelectorAll('[data-candidate-picker].open').forEach(group=>{if(group===except)return;group.classList.remove('open','opens-above');group.querySelector('.candidate-toggle')?.setAttribute('aria-expanded','false');});}
function toggleCandidatePicker(toggle,root){const group=toggle?.closest('[data-candidate-picker]');if(!group)return;const open=!group.classList.contains('open');closeCandidatePickers(root,group);group.classList.toggle('open',open);toggle.setAttribute('aria-expanded',String(open));if(open)positionCandidatePopover(group,root);else group.classList.remove('opens-above');}
function walletAccountOptions(...current){return [...new Set([...recordPresets.accounts.filter(x=>x!=='external'&&x!==INCOME_ACCOUNT&&x!==EXPENSE_ACCOUNT),...current.filter(Boolean)])];}
function flowAccountOptions(...current){return [...new Set([...walletAccountOptions(...current),INCOME_ACCOUNT,EXPENSE_ACCOUNT])];}
function renderQuickTransactionChoices(){renderCandidateChips('quickTransactionOutChoices',flowAccountOptions(qs('quickTransactionOut')?.value),qs('quickTransactionOut')?.value,'out',accountLabel);renderCandidateChips('quickTransactionInChoices',flowAccountOptions(qs('quickTransactionIn')?.value),qs('quickTransactionIn')?.value,'in',accountLabel);renderCandidateChips('quickTransactionCategoryChoices',recordPresets.categories,qs('quickTransactionCategory')?.value,'category',categoryLabel);}
function renderMeasurementPresets(selected='water'){const box=qs('quickMeasurementPresets');if(!box)return;box.innerHTML='';recordPresets.measurements.forEach(preset=>{const button=document.createElement('button');button.type='button';button.className='measure-preset'+(preset.id===selected?' active':'');button.dataset.measureId=preset.id;button.textContent=`${measurementLabel(preset)} · ${preset.unit}`;button.setAttribute('aria-pressed',String(preset.id===selected));box.appendChild(button);});}
function setTransactionModel(model){const next=model==='flow'?'flow':'income-expense',changed=transactionModel!==next;transactionModel=next;try{localStorage.setItem(TRANSACTION_MODEL_KEY,transactionModel);}catch(_){}const a=qs('transactionModelIncomeExpense'),b=qs('transactionModelFlow');if(a)a.setAttribute('aria-pressed',String(transactionModel==='income-expense'));if(b)b.setAttribute('aria-pressed',String(transactionModel==='flow'));document.querySelectorAll('.transaction-model-fields').forEach(el=>el.hidden=el.dataset.transactionInput!==transactionModel);renderQuickTransactionChoices();if(changed&&qs('stream'))renderStream(true);}
function setSettingsTab(name){const tab=['states','transactions','measurements'].includes(name)?name:'states';document.querySelectorAll('.settings-tab').forEach(el=>{const active=el.dataset.settingsTab===tab;el.classList.toggle('active',active);el.setAttribute('aria-selected',String(active));});document.querySelectorAll('.settings-tab-panel').forEach(el=>el.hidden=el.dataset.settingsPanel!==tab);try{localStorage.setItem('life_trace_settings_tab',tab);}catch(_){}}
function renderPresetChips(kind){const box=qs({accounts:'accountPresetChips',categories:'categoryPresetChips',measurements:'measurementPresetChips'}[kind]);if(!box)return;box.innerHTML='';const items=recordPresets[kind];items.forEach((item,index)=>{const pill=document.createElement('span');pill.className='preset-pill'+(kind==='accounts'&&[INCOME_ACCOUNT,EXPENSE_ACCOUNT].includes(item)?' preset-locked':'');const label=document.createElement('span');label.textContent=kind==='accounts'?accountLabel(item):kind==='categories'?categoryLabel(item):`${measurementLabel(item)} · ${item.unit}`;pill.append(label);if(!(kind==='accounts'&&[INCOME_ACCOUNT,EXPENSE_ACCOUNT].includes(item))){const remove=document.createElement('button');remove.type='button';remove.className='preset-remove';remove.textContent='×';remove.setAttribute('aria-label',t('removePreset',{name:label.textContent}));remove.dataset.removePreset=kind;remove.dataset.presetIndex=String(index);pill.append(remove);}box.appendChild(pill);});}
function renderPresetSettings(){['accounts','categories','measurements'].forEach(renderPresetChips);fitPresetAddInputs();renderQuickTransactionChoices();renderMeasurementPresets(document.querySelector('.measure-preset.active')?.dataset.measureId||recordPresets.measurements[0]?.id);}
function addRecordPreset(kind,value,unit=''){const text=String(value||'').trim();if(!text)return false;if(kind==='measurements'){if(!unit.trim())return false;if(recordPresets.measurements.some(x=>x.name.toLocaleLowerCase()===text.toLocaleLowerCase()))return false;recordPresets.measurements.push({id:`measure_${Date.now()}_${Math.random().toString(36).slice(2,6)}`,name:text,unit:String(unit).trim().slice(0,16)});}else{if(!['accounts','categories'].includes(kind)||recordPresets[kind].some(x=>x.toLocaleLowerCase()===text.toLocaleLowerCase()))return false;recordPresets[kind].push(text.slice(0,50));}if(!persistRecordPresets())return false;renderPresetSettings();return true;}
function removeRecordPreset(kind,index){const items=recordPresets[kind];if(!Array.isArray(items)||items.length<=1)return false;if(kind==='accounts'&&[INCOME_ACCOUNT,EXPENSE_ACCOUNT].includes(items[Number(index)]))return false;items.splice(Number(index),1);if(!persistRecordPresets())return false;renderPresetSettings();return true;}
function chooseQuickCandidate(kind,value){const fields={out:'quickTransactionOut',in:'quickTransactionIn',category:'quickTransactionCategory'},id=fields[kind],field=id&&qs(id);if(!field)return;field.value=value;renderQuickTransactionChoices();const group=document.getElementById(id)?.closest('[data-candidate-picker]');group?.classList.remove('open','opens-above');group?.querySelector('.candidate-toggle')?.setAttribute('aria-expanded','false');quickNoteCommit?.();}
function chooseMeasurementPreset(id){const preset=recordPresets.measurements.find(x=>x.id===id);if(!preset)return;qs('quickMeasurementTitle').value=measurementLabel(preset);qs('quickMeasurementUnit').value=preset.unit;const unit=qs('quickMeasurementUnitLabel');if(unit)unit.textContent=preset.unit;renderMeasurementPresets(id);quickNoteCommit?.();}
function installNumberAdjustControls(root=document){root.querySelectorAll('input[type="number"]').forEach(input=>{const row=input.parentElement;if(!row?.matches('.record-amount,.measure-value-row')||input.closest('.number-control'))return;row.classList.add('number-control');const value=document.createElement('span');value.className='number-control-value';for(const child of [...row.childNodes])value.appendChild(child);const actions=document.createElement('span');actions.className='number-adjusters';const money=row.classList.contains('record-amount'),step=money?1:(Number(input.step)>0?Number(input.step):1);input.dataset.adjustStep=String(step);for(const [delta,label] of [[1,t('increaseValue')],[-1,t('decreaseValue')]]){const button=document.createElement('button');button.type='button';button.className='number-adjust';button.textContent=delta>0?'+':'−';button.setAttribute('aria-label',label);button.dataset.numberAdjust=String(delta);button.addEventListener('pointerdown',event=>event.preventDefault());button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();const current=input.value===''?0:Number(input.value),minimum=input.min===''?-Infinity:Number(input.min),maximum=input.max===''?Infinity:Number(input.max),precision=Math.min(6,Math.max(String(step).split('.')[1]?.length||0,String(input.value).split('.')[1]?.length||0)),next=Math.min(maximum,Math.max(minimum,Number((current+delta*step).toFixed(precision))));input.value=String(next);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));input.focus({preventScroll:true});});actions.appendChild(button);}row.append(value,actions);});}
const undoStack=[];
const redoStack=[];
const UNDO_STORAGE_KEY='life_trace_v4_undo_history';
const UNDO_STORAGE_LIMIT=1500000;
let undoStorageWarningShown=false;
const scrollHideTimers=new WeakMap();
let quickToolsPositionFrame=0;

function toast(msg){const el=qs('toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),1800);}
function showPersistError(){if(lastPersistError)toast(lastPersistError);}
function undoHistoryPayload(){return {version:2,undo:undoStack.map((item,index)=>({msg:item.msg,key:item.key,before:item.before,...(index===undoStack.length-1?{after:item.after}:{})})),redo:redoStack.map(item=>({msg:item.msg,before:item.before,after:item.after}))};}
function normalizedUndoSnapshot(value){try{return snapshotForUndo(JSON.parse(value));}catch(_){return null;}}
function loadUndoHistory(){try{const raw=localStorage.getItem(UNDO_STORAGE_KEY);if(!raw)return;const saved=JSON.parse(raw),undoItems=Array.isArray(saved)?saved:(Array.isArray(saved?.undo)?saved.undo:[]),redoItems=Array.isArray(saved)?[]:(Array.isArray(saved?.redo)?saved.redo:[]),current=snapshotState(),undoValid=!undoItems.length||normalizedUndoSnapshot(undoItems.at(-1)?.after)===current,redoValid=!redoItems.length||normalizedUndoSnapshot(redoItems.at(-1)?.before)===current;if(!undoValid&&!redoValid){localStorage.removeItem(UNDO_STORAGE_KEY);return;}if(undoValid)undoItems.forEach(item=>{const before=normalizedUndoSnapshot(item.before);if(typeof item.msg==='string'&&before)undoStack.push({msg:item.msg,key:item.key||null,before,after:normalizedUndoSnapshot(item.after)});});if(redoValid)redoItems.forEach(item=>{const before=normalizedUndoSnapshot(item.before),after=normalizedUndoSnapshot(item.after);if(typeof item.msg==='string'&&before&&after)redoStack.push({msg:item.msg,before,after});});}catch(err){console.warn('Could not restore undo history',err);}}
function warnUndoStorage(){if(undoStorageWarningShown)return;undoStorageWarningShown=true;setTimeout(()=>toast(t('undoHistoryNotSaved')),0);}
function persistUndoHistory(){try{while(undoStack.length||redoStack.length){const raw=JSON.stringify(undoHistoryPayload());if(raw.length<=UNDO_STORAGE_LIMIT){localStorage.setItem(UNDO_STORAGE_KEY,raw);return true;}if(undoStack.length>1)undoStack.shift();else if(redoStack.length>1)redoStack.shift();else if(redoStack.length)redoStack.shift();else undoStack.shift();}localStorage.removeItem(UNDO_STORAGE_KEY);warnUndoStorage();return false;}catch(err){while(undoStack.length>1||redoStack.length>1){if(undoStack.length>1)undoStack.shift();else redoStack.shift();try{localStorage.setItem(UNDO_STORAGE_KEY,JSON.stringify(undoHistoryPayload()));return true;}catch(_){}}try{localStorage.removeItem(UNDO_STORAGE_KEY);}catch(_){}warnUndoStorage();console.warn('Could not persist undo history',err);return false;}}
function clearUndoHistory(){undoStack.length=0;redoStack.length=0;try{localStorage.removeItem(UNDO_STORAGE_KEY);}catch(_){}renderUndoHistory();}
function undo(msg,fn,key=null){const before=lastMutationBefore;if(typeof before!=='string')return;redoStack.length=0;let item=key&&undoStack[undoStack.length-1]?.key===key?undoStack[undoStack.length-1]:null;if(item){item.msg=msg;item.after=snapshotState();}else{item={msg,key,before:normalizedUndoSnapshot(before)||before,after:snapshotState()};undoStack.push(item);if(undoStack.length>50)undoStack.shift();}persistUndoHistory();renderUndoHistory();}
function performUndo(index){const item=undoStack[index];if(!item)return false;const removed=undoStack.slice(index);if(!restoreSnapshot(item.before)){showPersistError();return false;}undoStack.splice(index);removed.reverse().forEach(entry=>redoStack.push(entry));if(redoStack.length>50)redoStack.splice(0,redoStack.length-50);if(undoStack.length)undoStack[undoStack.length-1].after=snapshotState();persistUndoHistory();renderUndoHistory();refreshAfterUndo();return true;}
function performRedo(){const item=redoStack.pop();if(!item)return false;if(!restoreSnapshot(item.after)){redoStack.push(item);showPersistError();return false;}item.after=snapshotState();undoStack.push(item);if(undoStack.length>50)undoStack.shift();persistUndoHistory();renderUndoHistory();refreshAfterUndo();return true;}
function refreshAfterUndo(){renderAll();if(!qs('settingsSheet').hidden)renderSettings();}
function renderUndoHistory(){const listTrigger=qs('undoHistoryTrigger'),latestTrigger=qs('undoLatest'),label=qs('undoLatestLabel'),redoRow=qs('undoRedoRow'),redoLabel=qs('undoRedoLabel'),list=qs('undoHistoryList'),hasUndo=!!undoStack.length,hasRedo=!!redoStack.length,hasHistory=hasUndo||hasRedo;if(listTrigger)listTrigger.hidden=!hasHistory;if(latestTrigger)latestTrigger.hidden=!hasUndo;if(label)label.textContent=hasUndo?undoStack[undoStack.length-1].msg:'';if(redoRow)redoRow.hidden=!hasRedo;if(redoLabel)redoLabel.textContent=hasRedo?redoStack[redoStack.length-1].msg:'';if(!list)return;if(!hasHistory)qs('undoHistory').hidden=true;list.innerHTML='';undoStack.slice().reverse().forEach((item,reverseIndex)=>{const index=undoStack.length-1-reverseIndex,row=document.createElement('div');row.className='undo-history-row';const description=document.createElement('span');description.textContent=item.msg;const button=document.createElement('button');button.type='button';button.textContent=index===undoStack.length-1?t('undo'):t('undoToHere');button.onclick=()=>performUndo(index);row.append(description,button);list.appendChild(row);});}
function positionUndoHistory(){requestAnimationFrame(()=>{const panel=qs('undoHistory'),trigger=qs('undoHistoryTrigger');if(!panel||panel.hidden||!trigger)return;const vv=window.visualViewport,viewTop=Math.max(0,vv?.offsetTop||0),triggerRect=trigger.getBoundingClientRect(),rect=panel.getBoundingClientRect(),margin=12,gap=8;panel.style.left=`${Math.max(margin,Math.min(triggerRect.left,innerWidth-rect.width-margin))}px`;panel.style.top=`${Math.max(viewTop+margin,triggerRect.top-rect.height-gap)}px`;});}
function autoSaveMutation(key,msg,before,mutate,onSaved=()=>{}){const ok=mutate();if(!ok){showPersistError();return false;}undo(msg,()=>restoreSnapshot(before),key);onSaved();return true;}
function autosaveField(input,{key,msg,before,save,delay=320}){input.__autosaveDispose?.();let last=input.value,timer=null;const commit=()=>{clearTimeout(timer);timer=null;const value=input.value;if(value===last)return true;const label=typeof msg==='function'?msg(value):msg;const ok=autoSaveMutation(key,label,before,()=>save(value));if(ok)last=value;return ok;};const schedule=()=>{clearTimeout(timer);timer=setTimeout(commit,delay);};const onChange=()=>commit();input.addEventListener('input',schedule);input.addEventListener('change',onChange);input.addEventListener('blur',onChange);input.__flush=commit;input.__autosaveDispose=()=>{clearTimeout(timer);input.removeEventListener('input',schedule);input.removeEventListener('change',onChange);input.removeEventListener('blur',onChange);delete input.__autosaveDispose;};return commit;}
function pulseFeedback(ms=16){if(navigator.vibrate)try{navigator.vibrate(ms);}catch(_){}}
function renderAll(){renderNow();renderStates();renderDays();renderStream(true);}

function findNoteMatches(query){
  const needle=String(query||'').trim().toLocaleLowerCase();if(!needle)return [];
  const ranges=allRanges(),matches=[];
  for(const r of ranges){
    const text=String(state.rangeNotes?.[r.id]??r.note??'').trim();
    if(text.toLocaleLowerCase().includes(needle))matches.push({kind:'range',id:r.id,text,at:r.start,range:r});
  }
  for(const p of state.points||[]){
    const text=String(p.text||'').trim();if(!text||!text.toLocaleLowerCase().includes(needle))continue;
    const range=findRangeAt(ranges,p.at);
    matches.push({kind:'point',id:p.id,text,at:p.at,range});
  }
  return matches.sort((a,b)=>b.at-a.at);
}
function findRangeAt(ranges,at){
  let low=0,high=ranges.length-1;
  while(low<=high){const mid=(low+high)>>1,range=ranges[mid];if(at<range.start)high=mid-1;else if(at>=range.end)low=mid+1;else return range;}
  return null;
}
function scheduleNoteSearchResults(){clearTimeout(noteSearchTimer);noteSearchTimer=setTimeout(renderNoteSearchResults,100);}
function appendHighlightedText(node,text,query){
  const source=String(text||''),needle=String(query||'').trim();if(!needle){node.textContent=source;return;}
  const lower=source.toLocaleLowerCase(),target=needle.toLocaleLowerCase();let from=0,index;
  while((index=lower.indexOf(target,from))!==-1){node.append(document.createTextNode(source.slice(from,index)));const mark=document.createElement('mark');mark.textContent=source.slice(index,index+needle.length);node.append(mark);from=index+needle.length;}
  node.append(document.createTextNode(source.slice(from)));
}
function renderNoteSearchResults(){
  const input=qs('noteSearchInput'),meta=qs('noteSearchMeta'),list=qs('noteSearchResults');if(!input||!list)return;
  const query=input.value.trim();list.replaceChildren();
  if(!query){meta.textContent='';showNoteSearchEmpty(list,t('searchEmpty'));requestAnimationFrame(()=>updateNoteSearchScrollbar());return;}
  const matches=findNoteMatches(query),shown=matches.slice(0,100);
  if(!matches.length){meta.textContent='';showNoteSearchEmpty(list,t('searchNoResults'));requestAnimationFrame(()=>updateNoteSearchScrollbar());return;}
  meta.textContent=t('searchResults',{count:matches.length})+(matches.length>shown.length?` · ${t('searchMore',{count:shown.length})}`:'');
  for(const match of shown){
    const button=document.createElement('button');button.type='button';button.className='note-search-result';
    const head=document.createElement('div');head.className='note-search-result-head';
    const date=document.createElement('span');date.textContent=fullDayLabel(match.at);
    const time=document.createElement('span');time.textContent=fmtTime(match.at);
    const badge=document.createElement('span');badge.className='note-search-badge';badge.textContent=t(match.kind==='range'?'searchTypeRange':'searchTypePoint');
    const context=document.createElement('span');context.className='note-search-context';context.textContent=match.range?`${rangeLabel(match.range)} · ${fmtTime(match.range.start)}–${fmtTime(match.range.end)}`:t('unrecorded');
    head.append(date,time,badge,context);
    const snippet=document.createElement('div');snippet.className='note-search-snippet';appendHighlightedText(snippet,match.text,query);
    button.append(head,snippet);button.title=t('searchJumpHint');button.onclick=()=>jumpToSearchMatch(match);
    list.append(button);
  }
  requestAnimationFrame(()=>updateNoteSearchScrollbar());
}
function showNoteSearchEmpty(list,message){const empty=document.createElement('div');empty.className='note-search-empty';empty.textContent=message;list.append(empty);}
function jumpToSearchMatch(match){
  closeSheet('noteSearchSheet');selectedDay=dayStart(match.at);renderDays();renderStream(true);
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    const node=match.kind==='point'?document.querySelector(`.point-wrap[data-point-id="${CSS.escape(match.id)}"]`):document.querySelector(`.range[data-range-id="${CSS.escape(match.id)}"]`);
    if(!node)return;node.scrollIntoView({block:'center',behavior:'smooth'});node.classList.remove('search-result-highlight');void node.offsetWidth;node.classList.add('search-result-highlight');setTimeout(()=>node.classList.remove('search-result-highlight'),1800);
  }));
}
function openNoteSearch(){
  const sheet=qs('noteSearchSheet');closeOtherPanels(sheet);sheet.hidden=false;applyStaticTranslations(sheet);renderNoteSearchResults();
  setSearchScrollLock(true);
  const input=qs('noteSearchInput');input.focus({preventScroll:true});input.select();
}

let searchScrollY=0;
function setSearchScrollLock(locked){
  if(locked){
    if(document.body.classList.contains('search-scroll-locked'))return;
    searchScrollY=window.scrollY;document.body.dataset.searchScrollY=String(searchScrollY);
    document.body.style.position='fixed';document.body.style.top=`-${searchScrollY}px`;document.body.style.left='0';document.body.style.right='0';document.body.style.width='100%';document.body.classList.add('search-scroll-locked');
  }else{
    if(!document.body.classList.contains('search-scroll-locked'))return;
    const y=Number(document.body.dataset.searchScrollY)||searchScrollY;document.body.classList.remove('search-scroll-locked');delete document.body.dataset.searchScrollY;
    document.body.style.removeProperty('position');document.body.style.removeProperty('top');document.body.style.removeProperty('left');document.body.style.removeProperty('right');document.body.style.removeProperty('width');window.scrollTo(0,y);
  }
}

loadUndoHistory();

function fitQuickToolsLabel(){
  const label=qs('quickToolsLabel');if(!label)return;const text=label.textContent.trim(),width=label.clientWidth||50;if(!text)return;
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),style=getComputedStyle(label),base=11,min=8.5;ctx.font=`${style.fontWeight} ${base}px ${style.fontFamily}`;
  const parts=/[\u3400-\u9fff]/u.test(text)?Array.from(text):text.split(/\s+/);const widest=Math.max(1,...parts.map(part=>ctx.measureText(part).width)),fit=base*width/widest;
  label.style.fontSize=`${Math.max(min,Math.min(base,fit<base?fit*.9:base)).toFixed(1)}px`;
}

function refreshNowClock(){
  const clock=document.querySelector('.now-current-time');
  if(clock){const value=fmtTime(now());if(clock.textContent!==value)clock.textContent=value;}
}

function renderNow(){
  refreshNowClock();
  const r=currentRange(),dot=qs('liveDot'),stateEl=qs('nowState'),meta=qs('nowMeta'),duration=qs('nowDuration'),stop=qs('stopBtn'),toggleLabel=qs('quickToolsLabel');
  const toggle=qs('quickToolsToggle');
  if(r&&r.type==='state'){
    const c=stateColor(r.stateId),dur=now()-r.start;stateEl.textContent=stateName(r.stateId);stateEl.style.color=c;duration.textContent=fmtDur(dur);dot.style.background=c;dot.classList.add('live');stop.hidden=false;document.documentElement.style.setProperty('--current',c);toggleLabel.textContent=stateName(r.stateId);toggle.title=stateName(r.stateId);fitQuickToolsLabel();toggle.classList.add('recording');
    meta.textContent=t('fromStart',{time:dayKey(r.start)===dayKey(now())?fmtTime(r.start):`${fullDayLabel(r.start)} ${fmtTime(r.start)}`});
    meta.classList.toggle('warn',dur>=LONG_RANGE_MS);
  }else{
    stateEl.textContent=t('unrecorded');stateEl.style.color='var(--muted)';duration.textContent='—';dot.style.background=OFF_COLOR;dot.classList.remove('live');stop.hidden=true;meta.textContent=r?t('offFrom',{time:fmtTime(r.start)}):t('noStateStart');meta.classList.remove('warn');document.documentElement.style.setProperty('--current',OFF_COLOR);toggleLabel.textContent=t('sphereUnrecorded');toggle.title=t('unrecorded');fitQuickToolsLabel();toggle.classList.remove('recording');
  }
}

function renderStates(){
  const box=qs('stateStrip'),current=currentStateId();box.innerHTML='';
  visibleStates().forEach((s,i)=>{
    const b=document.createElement('button');b.type='button';b.className='state-chip'+(current===s.id?' current':'');b.style.setProperty('--state-color',s.color);b.innerHTML=`<span class="state-dot"></span><span>${esc(stateName(s.id))}</span>`;b.title=i<9?t('stateShortcut',{number:i+1}):t('switchState');
    b.onclick=()=>performSwitch(s.id);
    box.appendChild(b);
  });
}

function dayNavCount(){return window.matchMedia('(max-width:640px)').matches?3:7;}
function renderDays(){
  const box=qs('dayNav'),count=dayNavCount(),recent=recentDayStarts(count),selectedKey=dayKey(selectedDay),recentKeys=new Set(recent.map(dayKey));box.innerHTML='';
  const plans=document.createElement('button');plans.type='button';plans.className='plans-btn'+(futureViewActive?' selected':'');plans.textContent=t('planNav');plans.setAttribute('aria-pressed',String(futureViewActive));plans.onclick=openFutureView;box.appendChild(plans);
  recent.forEach(ts=>{const b=document.createElement('button');b.type='button';b.textContent=dayLabel(ts);b.classList.toggle('selected',!futureViewActive&&dayKey(ts)===selectedKey);b.onclick=()=>{futureViewActive=false;selectedDay=ts;closeHistory();renderDays();renderStream(true);};box.appendChild(b);});
  const history=document.createElement('button');history.type='button';history.className='history-btn'+(!futureViewActive&&!recentKeys.has(selectedKey)?' selected':'');history.textContent=recentKeys.has(selectedKey)?t('history'):t('historySelected',{date:localizedDayNumber(selectedDay)});history.setAttribute('aria-haspopup','dialog');history.setAttribute('aria-expanded',String(sharedDateTimeContext?.input===qs('historyDate')));history.onclick=()=>toggleHistory();box.appendChild(history);
  qs('streamTitle').textContent=futureViewActive?t('planPageTitle'):'STREAM';qs('streamDate').hidden=futureViewActive;qs('streamDate').textContent=futureViewActive?'':fullDayLabel(selectedDay);const hd=qs('historyDate');hd.value=dayKey(selectedDay);hd.max=dayKey(now());hd.removeAttribute('min');hd.__sharedSync?.();if(hd.__sharedPickerOptions)hd.__sharedPickerOptions.max=()=>dayKey(now());
}
function planDateTime(at){const d=new Date(at),date=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'),time=`${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;return {date,time};}
const PLAN_EXPIRY_GRACE_MS=24*60*60*1000;
function planIsExpired(plan,minute=planMinuteFloor()){return !!plan&&!plan.needsReschedule&&minute-Number(plan.at)>=PLAN_EXPIRY_GRACE_MS;}
function planDateKey(year,month,day){return `${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;}
function planDateFloorKey(){return planDateTime(planMinuteFloor()).date;}
function syncPlanCreateLimits(){const date=qs('planDate').value,time=qs('planTime'),floor=planDateTime(planMinuteFloor());time.dataset.min=date===floor.date?floor.time:'';}
function updateFutureDraftLabels(){const date=qs('planDate').value,time=qs('planTime').value,content=qs('planText').value.trim();if(date){const [y,m,d]=date.split('-').map(Number);qs('planDateLabel').textContent=localizedDayNumber(new Date(y,m-1,d,12).getTime());qs('planDateTrigger').title=date;}if(time)qs('planTimeLabel').textContent=time;qs('planContentLabel').textContent=content||'＋';qs('planContentTrigger').title=content||t('planContentLabel');const [hour,minute]=time.split(':');if(qs('planHour'))qs('planHour').value=hour||'00';if(qs('planMinute'))qs('planMinute').value=minute||'00';}
function renderPlanCalendar(){
  const date=qs('planDate').value||planDateFloorKey(),[year,month]=date.split('-').map(Number),selected=date.split('-').map(Number),floor=planDateFloorKey();if(!futureEditorMonth)futureEditorMonth=new Date(year,month-1,1);
  qs('planCalendarMonth').textContent=new Intl.DateTimeFormat(uiLocale,{year:'numeric',month:'long'}).format(futureEditorMonth);
  const weekdays=qs('planCalendarWeekdays');weekdays.replaceChildren();for(let i=0;i<7;i++){const day=new Date(2023,0,1+i),el=document.createElement('span');el.textContent=new Intl.DateTimeFormat(uiLocale,{weekday:'short'}).format(day);weekdays.append(el);}
  const grid=qs('planCalendarGrid'),first=new Date(futureEditorMonth.getFullYear(),futureEditorMonth.getMonth(),1),offset=first.getDay(),days=new Date(futureEditorMonth.getFullYear(),futureEditorMonth.getMonth()+1,0).getDate(),today=planDateFloorKey();grid.replaceChildren();
  for(let i=0;i<42;i++){const number=i-offset+1;if(number<1||number>days){const blank=document.createElement('span');blank.className='plan-calendar-blank';grid.append(blank);continue;}const key=planDateKey(futureEditorMonth.getFullYear(),futureEditorMonth.getMonth(),number),button=document.createElement('button');button.type='button';button.className='plan-calendar-day'+(key===date?' selected':'')+(key===today?' today':'');button.textContent=String(number);button.disabled=key<floor&&key!==date;button.setAttribute('aria-pressed',String(key===date));button.setAttribute('aria-label',new Intl.DateTimeFormat(uiLocale,{dateStyle:'full'}).format(new Date(futureEditorMonth.getFullYear(),futureEditorMonth.getMonth(),number,12)));button.onclick=()=>selectPlanCalendarDate(key);grid.append(button);}
  const currentMonth=new Date(Number(floor.slice(0,4)),Number(floor.slice(5,7))-1,1);qs('planMonthPrev').disabled=futureEditorMonth<=currentMonth;qs('planCalendarToday').disabled=today===date;
}
let sharedDateTimeContext=null;
function sharedPickerBounds(input){const options=input.__sharedPickerOptions||{};return {min:typeof options.min==='function'?options.min():options.min||'',max:typeof options.max==='function'?options.max():options.max||''};}
function sharedPickerContains(target){return !!sharedDateTimeContext&&(sharedDateTimeContext.popover.contains(target)||sharedDateTimeContext.host.contains(target)||sharedDateTimeContext.trigger.contains(target)||sharedPickerExpandedTrigger()?.contains(target));}
function sharedPickerExpandedTrigger(){const context=sharedDateTimeContext;if(!context)return null;const option=context.input.__sharedPickerOptions?.expandedTrigger;return typeof option==='function'?option():option||context.trigger;}
function closeSharedDateTimePicker(){const context=sharedDateTimeContext;if(!context)return;context.popover.querySelector('.plan-time-segment input:focus')?.blur();context.popover.hidden=true;context.trigger.setAttribute('aria-expanded','false');sharedPickerExpandedTrigger()?.setAttribute('aria-expanded','false');sharedDateTimeContext=null;}
function positionSharedDateTimePicker(){const context=sharedDateTimeContext;if(!context)return;const {popover,trigger,input}=context,anchorTarget=typeof context.positionAnchor==='function'?context.positionAnchor():context.positionAnchor,positionAnchor=anchorTarget||trigger;if(popover.hidden||!trigger.isConnected||!positionAnchor?.isConnected)return;const vv=window.visualViewport,leftEdge=vv?.offsetLeft||0,topEdge=vv?.offsetTop||0,width=vv?.width||innerWidth,height=vv?.height||innerHeight,margin=10,anchor=positionAnchor.getBoundingClientRect(),options=input.__sharedPickerOptions,gap=options.gap??8,preferred=options.kind==='date'?294:250;popover.style.width=`${Math.min(preferred,width-margin*2)}px`;const panel=popover.getBoundingClientRect(),rightEdge=leftEdge+width-margin,bottom=topEdge+height-margin;let left;if(options.align==='after'){const after=anchor.right;if(after+panel.width<=rightEdge)left=after;else if(anchor.left-panel.width>=leftEdge+margin)left=anchor.left-panel.width;else left=Math.max(leftEdge+margin,Math.min(after,rightEdge-panel.width));}else if(options.align==='end')left=anchor.right-panel.width;else if(anchor.left+panel.width<=rightEdge)left=anchor.left;else if(anchor.right-panel.width>=leftEdge+margin)left=anchor.right-panel.width;else left=Math.max(leftEdge+margin,Math.min(anchor.left,rightEdge-panel.width));left=Math.max(leftEdge+margin,Math.min(left,rightEdge-panel.width));const below=bottom-anchor.bottom-gap,above=anchor.top-(topEdge+margin)-gap;let top;if(panel.height<=below)top=anchor.bottom+gap;else if(panel.height<=above)top=anchor.top-panel.height-gap;else top=below>=above?anchor.bottom+gap:anchor.top-panel.height-gap;popover.style.left=`${left}px`;popover.style.top=`${Math.max(topEdge+margin,Math.min(top,bottom-panel.height))}px`;}
function emitSharedPickerValue(input,{commit=false}={}){input.__sharedSync?.();input.dispatchEvent(new Event('input',{bubbles:true}));if(commit)input.dispatchEvent(new Event('change',{bubbles:true}));}
function buildSharedCalendar(popover,input){
  const panel=document.createElement('div');panel.className='shared-calendar-panel';const bounds=sharedPickerBounds(input);let current=input.value||dayKey(now());const [y0,m0]=current.split('-').map(Number);let month=new Date(y0,m0-1,1);
  const render=()=>{panel.replaceChildren();const head=document.createElement('div');head.className='plan-calendar-head';const prev=document.createElement('button');prev.type='button';prev.className='plan-calendar-nav';prev.textContent='‹';prev.setAttribute('aria-label',t('previousMonth'));const title=document.createElement('strong');title.textContent=new Intl.DateTimeFormat(uiLocale,{year:'numeric',month:'long'}).format(month);const next=document.createElement('button');next.type='button';next.className='plan-calendar-nav';next.textContent='›';next.setAttribute('aria-label',t('nextMonth'));const monthStart=planDateKey(month.getFullYear(),month.getMonth(),1),previousEnd=new Date(month.getFullYear(),month.getMonth(),0);prev.disabled=!!bounds.min&&planDateKey(previousEnd.getFullYear(),previousEnd.getMonth(),previousEnd.getDate())<bounds.min;next.disabled=!!bounds.max&&monthStart>bounds.max;prev.onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1);render();};next.onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1);render();};head.append(prev,title,next);panel.append(head);
    const weekdays=document.createElement('div');weekdays.className='plan-calendar-weekdays';for(let i=0;i<7;i++){const span=document.createElement('span');span.textContent=new Intl.DateTimeFormat(uiLocale,{weekday:'short'}).format(new Date(2023,0,i+1));weekdays.append(span);}panel.append(weekdays);
    const grid=document.createElement('div');grid.className='plan-calendar-grid';const offset=new Date(month.getFullYear(),month.getMonth(),1).getDay(),count=new Date(month.getFullYear(),month.getMonth()+1,0).getDate(),today=dayKey(now());for(let i=0;i<42;i++){const n=i-offset+1;if(n<1||n>count){const blank=document.createElement('span');blank.className='plan-calendar-blank';grid.append(blank);continue;}const key=planDateKey(month.getFullYear(),month.getMonth(),n),button=document.createElement('button');button.type='button';button.className='plan-calendar-day'+(key===current?' selected':'')+(key===today?' today':'');button.textContent=String(n);button.disabled=!!(bounds.min&&key<bounds.min||bounds.max&&key>bounds.max);button.setAttribute('aria-pressed',String(key===current));button.setAttribute('aria-label',new Intl.DateTimeFormat(uiLocale,{dateStyle:'full'}).format(new Date(month.getFullYear(),month.getMonth(),n,12)));button.onclick=()=>{input.value=key;current=key;emitSharedPickerValue(input,{commit:true});closeSharedDateTimePicker();};grid.append(button);}panel.append(grid);
    const todayButton=document.createElement('button');todayButton.type='button';todayButton.className='plan-calendar-today';todayButton.textContent=t('today');todayButton.disabled=!!(bounds.min&&today<bounds.min||bounds.max&&today>bounds.max);todayButton.onclick=()=>{input.value=today;emitSharedPickerValue(input,{commit:true});closeSharedDateTimePicker();};panel.append(todayButton);
  };render();popover.replaceChildren(panel);
}
function buildSharedTimeEditor(popover,input,step=5){
  const value=input.value||'00:00',[hour,minute]=value.split(':'),control=document.createElement('div');control.className='plan-time-control';
  const makePart=(name,label,earlier,later,partStep)=>{const part=document.createElement('div');part.className='plan-time-part';const caption=document.createElement('span');caption.textContent=label;const segment=document.createElement('div');segment.className='plan-time-segment';const dec=document.createElement('button');dec.type='button';dec.textContent='−';dec.setAttribute('aria-label',t(earlier));const field=document.createElement('input');field.type='text';field.inputMode='numeric';field.maxLength=2;field.value=name==='hour'?hour:minute;field.setAttribute('aria-label',label);const inc=document.createElement('button');inc.type='button';inc.textContent='＋';inc.setAttribute('aria-label',t(later));segment.append(dec,field,inc);part.append(caption,segment);const normalize=()=>{field.value=field.value.replace(/\D/g,'').slice(0,2);};const commit=(finished=false)=>{normalize();if(field.value.length<1)return;let number=Number(field.value),limit=name==='hour'?23:59;if(number>limit){field.setAttribute('aria-invalid','true');return;}field.removeAttribute('aria-invalid');if(finished)field.value=String(number).padStart(2,'0');const fields=control.querySelectorAll('.plan-time-segment input');if(!fields[0].value||!fields[1].value)return;const hh=Number(fields[0].value),mm=Number(fields[1].value);if(hh>23||mm>59)return;input.value=`${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}`;input.__sharedSync?.();emitSharedPickerValue(input,{commit:finished});};field.addEventListener('input',()=>{normalize();if(field.value.length===2)commit(false);});field.addEventListener('change',()=>commit(true));field.addEventListener('blur',()=>commit(true));field.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();commit(true);field.blur();}});const adjust=delta=>{const fields=control.querySelectorAll('.plan-time-segment input'),h=Number(fields[0].value)||0,m=Number(fields[1].value)||0,total=(h*60+m+delta+1440)%1440;fields[0].value=String(Math.floor(total/60)).padStart(2,'0');fields[1].value=String(total%60).padStart(2,'0');commit(true);};dec.onclick=()=>adjust(-partStep);inc.onclick=()=>adjust(partStep);return part;};
  control.append(makePart('hour',t('timeHour'),'hourEarlier','hourLater',60));const colon=document.createElement('span');colon.className='plan-time-colon';colon.textContent=':';control.append(colon,makePart('minute',t('timeMinute'),'minutesEarlier','minutesLater',step));popover.replaceChildren(control);
}
function attachSharedDateTimePicker(input,{kind,min='',max='',step=5,autoOpen=false,positionAnchor=null,expandedTrigger=null,align='start',gap=8}={}){
  if(!input||input.__sharedPickerHost)return input;const value=input.value;input.__sharedPickerOptions={min,max,step,positionAnchor,expandedTrigger,align,gap};input.type='hidden';input.classList.add('shared-picker-source');const host=document.createElement('div');host.className=`shared-picker-field shared-picker-field-${kind}`;if(input.id==='historyDate')host.classList.add('history-picker-source');const trigger=document.createElement('button');trigger.type='button';trigger.className='plan-draft-trigger shared-picker-trigger';trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','false');const caption=document.createElement('span');caption.textContent=t(kind);const strong=document.createElement('strong');trigger.append(caption,strong);host.append(trigger);input.parentElement.insertBefore(host,input);const popover=document.createElement('div');popover.className='future-editor-popover shared-date-time-popover';popover.hidden=true;document.body.append(popover);
  const sync=()=>{const shown=kind==='date'?(input.value?localizedDayNumber(dayStartFromKey(input.value)):t('date')):(input.value||'00:00');strong.textContent=shown;trigger.setAttribute('aria-label',`${t(kind)} ${shown}`);};input.__sharedPickerHost=host;input.__sharedTrigger=trigger;input.__sharedSync=sync;input.__sharedOpen=()=>openSharedDateTimePicker(input);input.__sharedClose=()=>{if(sharedDateTimeContext?.input===input)closeSharedDateTimePicker();};sync();
  trigger.onclick=()=>openSharedDateTimePicker(input);input.__sharedPickerOptions={min,max,step,kind,popover,host,trigger,positionAnchor,expandedTrigger,align,gap};if(value)input.value=value;if(autoOpen)input.__sharedOpen();return input;
}
function openSharedDateTimePicker(input){const options=input.__sharedPickerOptions;if(!options)return;if(sharedDateTimeContext?.input===input){closeSharedDateTimePicker();return;}closeSharedDateTimePicker();const {popover,host,trigger,kind,step}=options;sharedDateTimeContext={input,popover,host,trigger,positionAnchor:options.positionAnchor||trigger};if(kind==='date')buildSharedCalendar(popover,input);else buildSharedTimeEditor(popover,input,step);popover.dataset.kind=kind;popover.hidden=false;trigger.setAttribute('aria-expanded','true');sharedPickerExpandedTrigger()?.setAttribute('aria-expanded','true');requestAnimationFrame(positionSharedDateTimePicker);}
function closeSharedPickerOnOutsidePointer(event){if(sharedDateTimeContext&&!sharedPickerContains(event.target))closeSharedDateTimePicker();}
function updatePlanTimeInputValues(time=qs('planTime').value){const [hour,minute]=(time||'00:00').split(':');qs('planHour').value=hour||'00';qs('planMinute').value=minute||'00';}
function updatePlanTimeAvailability(){const disabled=qs('planDate').value<planDateFloorKey();qs('futureEditorPopover').querySelectorAll('.plan-time-segment button,.plan-time-segment input').forEach(el=>el.disabled=disabled);}
function planTimeValue(){const hourText=qs('planHour').value.trim(),minuteText=qs('planMinute').value.trim();if(!hourText||!minuteText)return null;const hour=Number(hourText),minute=Number(minuteText);if(!Number.isInteger(hour)||hour<0||hour>23||!Number.isInteger(minute)||minute<0||minute>59)return null;return hour*60+minute;}
function commitFuturePlanTime(minutes,{notify=true}={}){if(!Number.isFinite(minutes))return false;const date=qs('planDate').value,floor=planDateTime(planMinuteFloor());if(date<floor.date){updatePlanTimeInputValues();if(notify)toast(t('planTimeCannotBePast'));return false;}let value=Math.max(0,Math.min(1439,Math.round(minutes)));if(date===floor.date&&value<Number(floor.time.slice(0,2))*60+Number(floor.time.slice(3))){value=Number(floor.time.slice(0,2))*60+Number(floor.time.slice(3));if(notify)toast(t('planTimeCannotBePast'));}const time=`${String(Math.floor(value/60)).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;qs('planTime').value=time;updatePlanTimeInputValues(time);if(futureEditorContext?.planId)updatePlanTimeInputValues(time);else{futureDraftTime=time;updateFutureDraftLabels();}saveFuturePlanSchedule();return true;}
function saveFuturePlanSchedule(){const context=futureEditorContext;if(!context?.planId)return;const plan=state.plans.find(item=>item.id===context.planId);if(!plan)return;const at=new Date(`${qs('planDate').value}T${qs('planTime').value}`).getTime();if(!Number.isFinite(at)||at<planMinuteFloor())return;if(at===plan.at&&!plan.needsReschedule)return;const before=snapshotState();if(!updatePlannedPoint(plan.id,{at})){showPersistError();return;}undo(t('planScheduleUpdatedUndo'),()=>restoreSnapshot(before),`plan-schedule:${plan.id}`);context.changed=true;}
function selectPlanCalendarDate(key){const floor=planDateFloorKey();if(key<floor)return;qs('planDate').value=key;const nowFloor=planDateTime(planMinuteFloor());if(key===nowFloor.date&&qs('planTime').value<nowFloor.time){qs('planTime').value=nowFloor.time;updatePlanTimeInputValues();}syncPlanCreateLimits();updatePlanTimeAvailability();if(futureEditorContext?.planId)updatePlanTimeInputValues();else{futureDraftDate=key;futureDraftTime=qs('planTime').value;updateFutureDraftLabels();}const [y,m]=key.split('-').map(Number);futureEditorMonth=new Date(y,m-1,1);renderPlanCalendar();saveFuturePlanSchedule();if(futureEditorContext?.planId)closeFutureDraftEditor();}
function movePlanCalendarMonth(offset){if(!futureEditorMonth)return;const next=new Date(futureEditorMonth.getFullYear(),futureEditorMonth.getMonth()+offset,1),floor=new Date(Number(planDateFloorKey().slice(0,4)),Number(planDateFloorKey().slice(5,7))-1,1);if(next<floor)return;futureEditorMonth=next;renderPlanCalendar();}
function positionFutureDraftEditor(){
  const popover=qs('futureEditorPopover'),field=futureEditorActive,anchor=futureEditorAnchor;if(!popover||popover.hidden||!field||!anchor?.isConnected)return;
  const vv=window.visualViewport,viewLeft=vv?.offsetLeft||0,viewTop=vv?.offsetTop||0,viewWidth=vv?.width||window.innerWidth,viewHeight=vv?.height||window.innerHeight,margin=10,rect=anchor.getBoundingClientRect();
  const preferredWidth=field==='content'?360:field==='date'?294:250,width=Math.min(preferredWidth,viewWidth-margin*2);popover.style.width=`${width}px`;
  const panel=popover.getBoundingClientRect(),panelWidth=panel.width,panelHeight=panel.height,desiredLeft=rect.left,left=Math.max(viewLeft+margin,Math.min(desiredLeft,viewLeft+viewWidth-panelWidth-margin)),bottomLimit=viewTop+viewHeight-margin;let top=rect.bottom+8;
  if(top+panelHeight>bottomLimit){const above=rect.top-panelHeight-8,spaceAbove=rect.top-(viewTop+margin),spaceBelow=bottomLimit-rect.bottom;if(spaceAbove>spaceBelow)top=above;}
  top=Math.max(viewTop+margin,Math.min(top,bottomLimit-panelHeight));popover.style.left=`${left}px`;popover.style.top=`${top}px`;
}
function highlightPlanRow(id,field){const previous=planHighlightedId&&qs('planList').querySelector(`.plan-item[data-plan-id="${CSS.escape(planHighlightedId)}"]`);previous?.classList.remove('recently-edited');planHighlightedId=id;const row=qs('planList').querySelector(`.plan-item[data-plan-id="${CSS.escape(id)}"]`);if(!row)return;row.classList.add('recently-edited');const target=row.querySelector(field==='time'?'.plan-time':field==='content'?'.plan-content':'.plan-date');row.scrollIntoView({block:'nearest',behavior:'smooth'});target?.focus({preventScroll:true});}
function closeFutureDraftEditor(){
  const popover=qs('futureEditorPopover'),context=futureEditorContext,field=futureEditorActive;
  if(context?.planId&&field==='content')qs('planText').__flush?.();
  popover.hidden=true;popover.querySelectorAll('[data-future-editor]').forEach(panel=>panel.hidden=true);['planDateTrigger','planTimeTrigger','planContentTrigger'].forEach(id=>qs(id)?.setAttribute('aria-expanded','false'));
  futureEditorActive=null;futureEditorAnchor=null;futureEditorContext=null;qs('planText').__flush=null;qs('planText').__autosaveDispose?.();
  if(context?.planId){if(futureDraftDate){qs('planDate').value=futureDraftDate;qs('planTime').value=futureDraftTime;updatePlanTimeInputValues();}qs('planText').value=context.draftText??qs('planText').value;updateFutureDraftLabels();if(context.changed){renderPlans();highlightPlanRow(context.planId,field);}}
}
function openFutureDraftEditor(field,{anchor=null,planId=null}={}){
  const popover=qs('futureEditorPopover'),trigger=anchor||(field==='date'?qs('planDateTrigger'):field==='time'?qs('planTimeTrigger'):qs('planContentTrigger'));
  if(futureEditorActive===field&&futureEditorAnchor===trigger){closeFutureDraftEditor();return;}
  if(futureEditorActive)closeFutureDraftEditor();
  closePlanRepeatMenus();
  if(!planId&&futureDraftDate){qs('planDate').value=futureDraftDate;qs('planTime').value=futureDraftTime;}
  if(!futureDraftDate){futureDraftDate=qs('planDate').value;futureDraftTime=qs('planTime').value;}
  const plan=planId?state.plans.find(item=>item.id===planId):null;
  futureEditorActive=field;futureEditorAnchor=trigger;futureEditorContext=plan?{planId:plan.id,changed:false,draftText:qs('planText').value}:null;
  if(plan)highlightPlanRow(plan.id,field);
  if(plan){const parts=planDateTime(plan.at);qs('planDate').value=parts.date;qs('planTime').value=parts.time;if(field==='content')qs('planText').value=plan.text;}
  futureEditorMonth=(()=>{const [y,m]=qs('planDate').value.split('-').map(Number);return new Date(y,m-1,1);})();
  if(field==='date')renderPlanCalendar();if(field==='time'){updatePlanTimeInputValues();updatePlanTimeAvailability();}
  if(field==='content'&&plan){const context=futureEditorContext,before=snapshotState();qs('planText').__flush=autosaveField(qs('planText'),{key:`plan-content:${plan.id}`,msg:t('planContentUpdatedUndo'),before,save:value=>{const ok=updatePlannedPoint(plan.id,{text:value});if(ok)context.changed=true;return ok;}});}
  popover.dataset.anchor=field;popover.querySelectorAll('[data-future-editor]').forEach(panel=>panel.hidden=panel.dataset.futureEditor!==field);popover.hidden=false;
  ['planDateTrigger','planTimeTrigger','planContentTrigger'].forEach(id=>qs(id)?.setAttribute('aria-expanded',String(trigger===qs(id))));
  if(field!=='content')updateFutureDraftLabels();requestAnimationFrame(positionFutureDraftEditor);if(field==='content')qs('planText').focus({preventScroll:true});
}
function openFutureView(){futureViewActive=true;closeHistory();qs('quickToolsPanel').hidden=true;qs('quickToolsToggle').setAttribute('aria-expanded','false');const selected=new Date(`${qs('planDate').value}T${qs('planTime').value}`).getTime();if(!Number.isFinite(selected)||selected<planMinuteFloor()){const d=planDateTime(now()+3600000);qs('planDate').value=d.date;qs('planTime').value=d.time;}futureDraftDate=qs('planDate').value;futureDraftTime=qs('planTime').value;syncPlanCreateLimits();updateFutureDraftLabels();renderDays();renderStream(true);}
const PLAN_REPEAT_OPTIONS=[['none','repeatNone'],['manual','repeatManual'],['daily','repeatDaily'],['weekly','repeatWeekly']];
function closePlanRepeatMenus(except=null){document.querySelectorAll('.plan-repeat-menu:not([hidden])').forEach(menu=>{if(menu===except)return;menu.hidden=true;menu.__trigger?.setAttribute('aria-expanded','false');});}
function createPlanRepeatPicker(host,value,onSelect,{create=false}={}){
  const button=document.createElement('button');button.type='button';button.className='plan-repeat-trigger';button.setAttribute('aria-label',t('planRepeatEdit'));button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');
  const label=document.createElement('span');label.textContent=t(PLAN_REPEAT_OPTIONS.find(([v])=>v===value)?.[1]||'repeatNone');button.append(label);
  const menu=document.createElement('div');menu.className='plan-repeat-menu';menu.dataset.repeatMenuType=create?'create':'row';menu.hidden=true;menu.setAttribute('role','listbox');menu.__trigger=button;
  PLAN_REPEAT_OPTIONS.forEach(([option,key])=>{const choice=document.createElement('button');choice.type='button';choice.className='plan-repeat-option'+(option===value?' selected':'');choice.textContent=t(key);choice.setAttribute('role','option');choice.setAttribute('aria-selected',String(option===value));choice.onclick=()=>{menu.hidden=true;button.setAttribute('aria-expanded','false');if(option===value)return;onSelect(option);};menu.append(choice);});
  button.onclick=()=>{const opening=menu.hidden;if(create)closeFutureDraftEditor();const rect=button.getBoundingClientRect();closePlanRepeatMenus(menu);if(!opening){menu.hidden=true;button.setAttribute('aria-expanded','false');return;}menu.hidden=false;button.setAttribute('aria-expanded','true');const vv=window.visualViewport,viewLeft=vv?.offsetLeft||0,viewTop=vv?.offsetTop||0,viewWidth=vv?.width||innerWidth,viewHeight=vv?.height||innerHeight,width=Math.max(142,menu.offsetWidth),height=menu.offsetHeight,pad=10,minLeft=viewLeft+pad,maxLeft=viewLeft+viewWidth-width-pad;let left=rect.left;if(left>maxLeft&&rect.right-width>=minLeft)left=rect.right-width;left=Math.max(minLeft,Math.min(left,maxLeft));let top=rect.top-height-6;if(top<viewTop+pad)top=rect.bottom+6;menu.style.left=`${left}px`;menu.style.top=`${Math.max(viewTop+pad,Math.min(top,viewTop+viewHeight-height-pad))}px`;};
  host.replaceChildren(button);host.append(menu);document.body.append(menu);host.__repeatMenu=menu;host.__repeatButton=button;host.__setRepeatLabel=next=>{label.textContent=t(PLAN_REPEAT_OPTIONS.find(([v])=>v===next)?.[1]||'repeatNone');menu.querySelectorAll('.plan-repeat-option').forEach((el,i)=>{const selected=PLAN_REPEAT_OPTIONS[i][0]===next;el.classList.toggle('selected',selected);el.setAttribute('aria-selected',String(selected));});};
  return {button,menu};
}
function renderPlans(){
  const list=qs('planList');if(list.querySelector('.plan-edit:focus'))return;const scrollTop=list.scrollTop;closePlanRepeatMenus();document.querySelectorAll('.plan-repeat-menu[data-repeat-menu-type="row"]').forEach(menu=>menu.remove());list.innerHTML='';const plans=(state.plans||[]).slice().sort((a,b)=>Number(!!a.needsReschedule)-Number(!!b.needsReschedule)||a.at-b.at);
  if(!plans.length){list.innerHTML=`<div class="plan-empty">${t('planEmpty')}</div>`;list.scrollTop=scrollTop;return;}
  for(const plan of plans){
    const row=document.createElement('article'),d=planDateTime(plan.at),minute=planMinuteFloor(),needsDate=!!plan.needsReschedule,notDue=!needsDate&&plan.at>minute,expired=!needsDate&&planIsExpired(plan,minute);
    row.className='plan-item'+(expired?' overdue':'')+(needsDate?' needs-reschedule':'')+(plan.id===planHighlightedId?' recently-edited':'');row.dataset.planId=plan.id;
    const dateText=needsDate?t('planNeedsDate'):d.date,actionText=needsDate?t('planNeedsDate'):notDue?t('planNotDue'):expired?t('planExpired'):t('planComplete');
    row.innerHTML=`<div class="plan-schedule"><button type="button" class="plan-date${needsDate?' warning':''}" aria-label="${t('planDateEdit')}: ${esc(dateText)}" title="${t('planDateEdit')}">${esc(dateText)}</button><button type="button" class="plan-time" aria-label="${t('planTimeEdit')}: ${esc(d.time)}" title="${t('planTimeEdit')}">${esc(d.time)}</button></div><button type="button" class="plan-content" aria-label="${t('planContentEdit')}: ${esc(plan.text)}" title="${t('planContentEdit')}"><span>${esc(plan.text)}</span></button><div class="plan-actions"><div class="repeat-picker plan-repeat-picker"></div><button type="button" class="plan-done"${notDue||needsDate?' disabled':''}>${actionText}</button><button type="button" class="plan-delete" aria-label="${t('planDelete')}" title="${t('planDelete')}">×</button></div><div class="plan-status"${needsDate?'':' hidden'}>${t('planNeedsDate')}</div>`;
    const repeatHost=row.querySelector('.plan-repeat-picker');createPlanRepeatPicker(repeatHost,plan.repeat||'none',next=>{const before=snapshotState();if(!updatePlannedPoint(plan.id,{repeat:next})){showPersistError();return;}undo(t('planRepeatUpdatedUndo'),()=>{restoreSnapshot(before);renderAll();},`plan-repeat:${plan.id}`);renderPlans();});
    row.querySelector('.plan-date').onclick=e=>openFutureDraftEditor('date',{anchor:e.currentTarget,planId:plan.id});row.querySelector('.plan-time').onclick=e=>openFutureDraftEditor('time',{anchor:e.currentTarget,planId:plan.id});row.querySelector('.plan-content').onclick=()=>editPlanContent(plan.id,row);
    row.querySelector('.plan-done').onclick=()=>showPlanConfirmation(plan,row,'complete');row.querySelector('.plan-delete').onclick=()=>showPlanConfirmation(plan,row,'delete');list.appendChild(row);
  }
  list.scrollTop=scrollTop;if(futureEditorContext?.planId&&futureEditorActive){const trigger=list.querySelector(`.plan-item[data-plan-id="${CSS.escape(futureEditorContext.planId)}"] .plan-${futureEditorActive}`);if(trigger){futureEditorAnchor=trigger;requestAnimationFrame(positionFutureDraftEditor);}}
}
function editPlanContent(id,row){const trigger=row.querySelector('.plan-content');openFutureDraftEditor('content',{anchor:trigger,planId:id});}
function closePlanConfirmation(restoreFocus=false){const modal=qs('planConfirmModal'),context=planConfirmContext;modal.hidden=true;planConfirmContext=null;if(restoreFocus)context?.trigger?.focus({preventScroll:true});}
function showPlanConfirmation(plan,row,action){
  const modal=qs('planConfirmModal'),trigger=row.querySelector(action==='delete'?'.plan-delete':'.plan-done');closeOtherPanels(modal);planConfirmContext={id:plan.id,action,trigger};qs('planConfirmTitle').textContent=t(action==='delete'?'planDelete':'planComplete');qs('planConfirmMessage').textContent=action==='delete'?t('planConfirmDelete'):(planIsExpired(plan)?t('planConfirmCompleteExpired'):t('planConfirmComplete'));qs('planConfirmCancel').textContent=t('cancel');qs('planConfirmOk').textContent=t('confirm');modal.hidden=false;qs('planConfirmCancel').focus({preventScroll:true});
}
function confirmPlanAction(){const context=planConfirmContext;if(!context)return;const plan=state.plans.find(p=>p.id===context.id);if(!plan){closePlanConfirmation();return;}const before=snapshotState(),ok=context.action==='delete'?deletePlannedPoint(plan.id):completePlannedPoint(plan.id);if(!ok){showPersistError();return;}closePlanConfirmation();renderPlans();undo(t(context.action==='delete'?'planDeletedUndo':'planCompletedUndo'),()=>{restoreSnapshot(before);renderAll();});
}
function addPlanFromForm(){const text=qs('planText').value.trim(),at=new Date(`${qs('planDate').value}T${qs('planTime').value}`).getTime(),repeat=qs('planRepeat').value;if(!text){openFutureDraftEditor('content');return;}if(!Number.isFinite(at)||at<planMinuteFloor()){toast(t('invalidDateTime'));openFutureDraftEditor('date');return;}const before=snapshotState();if(!addPlannedPoint(text,at,repeat)){showPersistError();return;}qs('planText').value='';closeFutureDraftEditor();updateFutureDraftLabels();renderPlans();undo(t('planAddedUndo'),()=>{restoreSnapshot(before);renderAll();});}
function toggleHistory(){const input=qs('historyDate');if(!input)return;if(sharedDateTimeContext?.input===input){closeSharedDateTimePicker();return;}closeOtherPanels(input.__sharedPickerOptions?.popover);input.__sharedOpen?.();}
function closeHistory(){qs('historyDate').__sharedClose?.();}
let lastTimelineSwipeAt=-1000;
function timelineInputBlocked(){return !!document.querySelector('.sheet-backdrop:not([hidden]),.plan-confirm-backdrop:not([hidden]),.future-editor-popover:not([hidden]),.shared-date-time-popover:not([hidden]),.plan-repeat-menu:not([hidden]),.quick-tools-panel:not([hidden]),.note-composer:not([hidden]),.range-inline:not([hidden]),.range-actions-popover:not([hidden]),.point-inline:not([hidden]),.boundary-inline:not([hidden]),.undo-history:not([hidden])');}
function timelineTarget(direction){if(futureViewActive)return direction<0?{future:false,day:dayStart(now())}:null;if(direction>0&&dayKey(selectedDay)===dayKey(now()))return{future:true,day:selectedDay};const next=new Date(dayStart(selectedDay));next.setDate(next.getDate()+direction);return{future:false,day:dayStart(next.getTime())};}
function buildTimelinePreview(direction){const target=timelineTarget(direction),active=qs('timelinePage'),section=qs('streamSection');if(!target||!active||!section)return null;const quick=qs('quickTools'),quickHidden=quick?.hidden,toggle=qs('quickToolsToggle'),expanded=toggle?.getAttribute('aria-expanded'),savedDay=selectedDay,savedFuture=futureViewActive,staging=active.cloneNode(true),parent=active.parentNode,after=quick||null;const fragment=document.createDocumentFragment();fragment.append(active);parent.insertBefore(staging,after);selectedDay=target.day;futureViewActive=target.future;renderDays();renderStream(true);const preview=staging.cloneNode(true);staging.remove();selectedDay=savedDay;futureViewActive=savedFuture;parent.insertBefore(active,after);preview.id='timelineNeighbor';preview.classList.add('timeline-neighbor');preview.dataset.direction=String(direction);preview.setAttribute('aria-hidden','true');preview.inert=true;preview.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));preview.querySelectorAll('button,input,textarea,select,[tabindex]').forEach(node=>{node.tabIndex=-1;node.setAttribute('tabindex','-1');});preview.querySelectorAll('a').forEach(node=>node.removeAttribute('href'));preview.querySelector('.stream')?.scrollTo(0,0);preview.querySelector('.plan-list')?.scrollTo(0,0);parent.insertBefore(preview,after);if(quick){quick.hidden=quickHidden;toggle?.setAttribute('aria-expanded',expanded||'false');}updateQuickToolsPosition();return preview;}
function clearTimelinePreview(){const active=qs('timelinePage');active?.style.removeProperty('transform');active?.style.removeProperty('transition');timelinePager.preview?.remove();timelinePager={active:false,direction:0,delta:0,preview:null,settling:false};updateQuickToolsPosition();}
function timelinePagerStart(){if(timelinePager.settling)return false;if(timelinePager.active)return true;if(timelineInputBlocked())return false;timelinePager={active:true,direction:0,delta:0,preview:null,settling:false};return true;}
function timelinePagerMove(delta){if(!timelinePager.active&&!timelinePagerStart())return false;if(timelinePager.settling)return false;const active=qs('timelinePage'),width=qs('streamSection')?.clientWidth||innerWidth;if(!active||!Number.isFinite(delta))return false;const direction=delta<0?-1:delta>0?1:0;if(!direction)return true;if(direction!==timelinePager.direction){timelinePager.preview?.remove();timelinePager.preview=buildTimelinePreview(direction);timelinePager.direction=direction;}if(!timelinePager.preview){active.style.removeProperty('transform');active.style.removeProperty('transition');return false;}timelinePager.delta=delta;const held=Math.max(-width*.92,Math.min(width*.92,delta));active.style.transition='none';timelinePager.preview.style.transition='none';active.style.transform=`translate3d(${held}px,0,0)`;timelinePager.preview.style.transform=`translate3d(calc(${direction<0?'100%':'-100%'} + ${held}px),0,0)`;return true;}
function finishTimelinePager(commit){const active=qs('timelinePage'),preview=timelinePager.preview,direction=timelinePager.direction;if(!active||!preview){clearTimelinePreview();return;}timelinePager.active=false;timelinePager.settling=true;active.style.transition='transform 230ms cubic-bezier(.22,.72,.2,1)';preview.style.transition='transform 230ms cubic-bezier(.22,.72,.2,1)';if(commit){active.style.transform=`translate3d(${direction<0?'-100%':'100%'},0,0)`;preview.style.transform='translate3d(0,0,0)';}else{active.style.transform='translate3d(0,0,0)';preview.style.transform=`translate3d(${direction<0?'100%':'-100%'},0,0)`;}let finished=false;const done=()=>{if(finished)return;finished=true;active.removeEventListener('transitionend',onEnd);clearTimeout(timer);if(commit)navigateTimelineBySwipe(direction,true);clearTimelinePreview();};const onEnd=event=>{if(event.target===active&&event.propertyName==='transform')done();};active.addEventListener('transitionend',onEnd);const timer=setTimeout(done,320);}
function timelinePagerEnd(){if(!timelinePager.active)return;if(!timelinePager.preview){clearTimelinePreview();return;}const width=qs('streamSection')?.clientWidth||innerWidth;finishTimelinePager(Math.abs(timelinePager.delta)>width*.5);}
function timelinePagerCancel(){if(timelinePager.active&&timelinePager.preview)finishTimelinePager(false);else clearTimelinePreview();}
function flushNativePagerMove(){if(nativePagerMoveFrame){cancelAnimationFrame(nativePagerMoveFrame);nativePagerMoveFrame=0;}if(nativePagerHasPendingMove){nativePagerHasPendingMove=false;timelinePagerMove(nativePagerDisplacement);}}
function timelinePagerNative(scrollDelta,began,ended,cancelled){if(!nativePagerGestureActive){nativePagerGestureActive=true;nativePagerDisplacement=0;timelinePagerStart();}if(Number.isFinite(scrollDelta)&&scrollDelta!==0){nativePagerDisplacement-=scrollDelta;nativePagerHasPendingMove=true;if(!nativePagerMoveFrame)nativePagerMoveFrame=requestAnimationFrame(()=>{nativePagerMoveFrame=0;if(!nativePagerGestureActive||!nativePagerHasPendingMove)return;nativePagerHasPendingMove=false;timelinePagerMove(nativePagerDisplacement);});}if(cancelled){flushNativePagerMove();timelinePagerCancel();}else if(ended){flushNativePagerMove();timelinePagerEnd();}if(ended||cancelled){nativePagerGestureActive=false;nativePagerDisplacement=0;nativePagerHasPendingMove=false;}}
window.timelinePagerStart=timelinePagerStart;window.timelinePagerMove=timelinePagerMove;window.timelinePagerEnd=timelinePagerEnd;window.timelinePagerCancel=timelinePagerCancel;window.timelinePagerNative=timelinePagerNative;
function navigateTimelineBySwipe(direction,force=false){const at=performance.now();if(!force&&at-lastTimelineSwipeAt<420)return;lastTimelineSwipeAt=at;if(timelineInputBlocked())return;const target=timelineTarget(direction);if(!target)return;closeHistory();futureViewActive=target.future;selectedDay=target.day;if(futureViewActive)openFutureView();else{renderDays();renderStream(true);}}

function rangeColor(r){return r.type==='state'?stateColor(r.stateId):OFF_COLOR;}
function rangeLabel(r){return r.type==='state'?stateName(r.stateId):t('unrecorded');}
function fullRangeById(id){return rangeById(id);}
function actualBoundaryAt(r){const full=fullRangeById(r.id);return full&&Math.abs(full.start-r.start)<1000;}

function renderStream(force=false){
  const stream=qs('stream'),future=qs('futureView'),quickTools=qs('quickTools');
  if(futureViewActive){stream.hidden=true;future.hidden=false;if(quickTools)quickTools.hidden=true;syncPlanCreateLimits();renderPlans();return;}
  stream.hidden=false;future.hidden=true;if(quickTools)quickTools.hidden=false;
  // Keep inline editors (and their unsaved text) mounted during the live clock refresh.
  if(!force&&document.querySelector('.range-inline:not([hidden]),.range-actions-popover:not([hidden]),.point-inline:not([hidden]),.boundary-inline:not([hidden])'))return;
  const box=qs('stream'),ranges=dayRanges(selectedDay),points=pointsForDay(selectedDay),items=[];resetPanelRevealPadding(box);box.innerHTML='';
  if(!ranges.length&&!points.length){box.innerHTML=`<div class="stream-empty">${t('emptyDay')}</div>`;updateQuickToolsPosition();return;}
  ranges.forEach(r=>items.push({kind:'range',at:r.start,r}));
  const contained=new Set();for(const p of points){const owner=ranges.find(r=>p.at>=r.start&&p.at<r.end);if(!owner)items.push({kind:'point',at:p.at,p});else contained.add(p.id);}
  items.sort((a,b)=>a.at-b.at);
  let previousRange=null;
  for(const item of items){
    if(item.kind==='point'){box.appendChild(buildLoosePoint(item.p));continue;}
    const r=item.r;
    const mergePrevious=previousRange&&actualBoundaryAt(r)&&Math.abs(previousRange.end-r.start)<1500?previousRange:null;
    if(mergePrevious)box.appendChild(buildBoundary(mergePrevious,r));
    const owned=points.filter(p=>contained.has(p.id)&&p.at>=r.start&&p.at<r.end);box.appendChild(buildRange(r,owned,mergePrevious));previousRange=r;
  }
  const live=ranges.find(r=>r.live);if(live){const a=document.createElement('div');a.className='now-anchor';a.dataset.streamAt=String(now());a.dataset.streamKind='now';a.innerHTML=`<span class="now-pulse"></span><span class="now-current-time">${fmtTime(now())}</span><span class="now-label">NOW</span>`;box.appendChild(a);}updateQuickToolsPosition();
}

function buildRange(r,points,mergePrevious=null){
  const el=document.createElement('article');el.className='range'+(r.live?' live':'')+(r.type==='off'?' off':'');el.dataset.rangeId=r.id;el.dataset.streamAt=String(r.start);el.dataset.streamKind='range';el.style.setProperty('--range-color',rangeColor(r));
  const editableStart=actualBoundaryAt(r);
  el.innerHTML=`<div class="rail"><span class="switch-point"></span><span class="rail-line"></span></div><div class="range-main"><div class="range-top">${editableStart?`<button class="range-start range-start-edit" type="button">${fmtTime(r.start)}</button><div class="range-inline boundary-inline range-start-inline" hidden></div>`:`<span class="range-start">${fmtTime(r.start)}</span>`}<button class="range-state" type="button">${esc(rangeLabel(r))}</button><span class="range-duration">${fmtDur(r.end-r.start)}</span><button class="range-more" type="button" aria-label="${esc(t('more'))}">···</button><div class="range-actions-popover" hidden></div></div><div class="range-state-inline range-inline" hidden></div><div class="range-note ${r.note?'has-note':''}" role="group" tabindex="0" aria-label="${esc(t('noteContent'))}">${r.note?linkifiedNoteHtml(r.note):'+ Note'}</div><div class="range-note-inline range-inline" hidden></div><div class="point-list"></div></div>`;
  const startBtn=el.querySelector('.range-start-edit');if(startBtn){startBtn.title=t('boundaryTitle');startBtn.addEventListener('click',e=>openBoundary(r,e.currentTarget));}
  el.querySelector('.range-state').onclick=()=>openRangeStatePicker(el,r);
  const rangeNote=el.querySelector('.range-note');rangeNote.addEventListener('click',e=>{if(e.target.closest('a'))return;openRangeNoteEditor(el,r);});rangeNote.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target===rangeNote){e.preventDefault();openRangeNoteEditor(el,r);}});
  el.querySelector('.range-more').onclick=()=>openRangeActions(el,r,mergePrevious);
  const plist=el.querySelector('.point-list');points.forEach(p=>plist.appendChild(buildPoint(p)));
  return el;
}

function refreshDeferredQuickNote(){if(quickNoteNeedsStreamRender){quickNoteNeedsStreamRender=false;renderStream(true);}}
function resetPanelRevealPadding(scroller=qs('stream')){
  if(!scroller||!Object.prototype.hasOwnProperty.call(scroller.dataset,'panelRevealPadding'))return;
  scroller.style.paddingBottom=scroller.dataset.panelRevealPadding;delete scroller.dataset.panelRevealPadding;delete scroller.dataset.panelRevealBasePadding;delete scroller.dataset.panelRevealAddedPadding;
}
function addPanelRevealPadding(scroller,extra){
  if(!Object.prototype.hasOwnProperty.call(scroller.dataset,'panelRevealPadding')){scroller.dataset.panelRevealPadding=scroller.style.paddingBottom;scroller.dataset.panelRevealBasePadding=String(parseFloat(getComputedStyle(scroller).paddingBottom)||0);}
  const base=Number(scroller.dataset.panelRevealBasePadding)||0,added=Math.max(Number(scroller.dataset.panelRevealAddedPadding)||0,extra+8);
  scroller.dataset.panelRevealAddedPadding=String(added);scroller.style.paddingBottom=`${Math.ceil(base+added)}px`;
}
function positionMobileTimelinePopover(panel){
  if(!panel||panel.hidden||!window.matchMedia('(max-width:640px)').matches)return false;
  const isPoint=panel.matches('.point-inline'),anchor=isPoint?panel.closest('.point-wrap')?.querySelector('.point-text'):panel.closest('.range')?.querySelector('.range-more');
  if(!anchor)return false;
  const vv=window.visualViewport,viewTop=Math.max(0,vv?.offsetTop||0),viewBottom=viewTop+(vv?.height||window.innerHeight),margin=10,anchorRect=anchor.getBoundingClientRect();
  panel.style.position='fixed';panel.style.top=`${viewTop+margin}px`;panel.style.bottom='auto';panel.style.right='auto';panel.style.maxHeight=`${Math.max(120,Math.floor(viewBottom-viewTop-2*margin))}px`;
  let left,width;
  if(isPoint){left=Math.max(8,anchorRect.left);width=Math.min(320,window.innerWidth-left-12);}
  else{width=Math.min(260,window.innerWidth-24);left=Math.min(window.innerWidth-width-12,Math.max(12,anchorRect.right-width));}
  panel.style.left=`${Math.round(left)}px`;panel.style.width=`${Math.max(160,width)}px`;panel.style.overflowY='auto';
  const height=panel.getBoundingClientRect().height,below=anchorRect.bottom+6,above=anchorRect.top-height-6,spaceBelow=viewBottom-margin-below,spaceAbove=anchorRect.top-viewTop-margin;
  const top=height<=spaceBelow?below:height<=spaceAbove?above:Math.max(viewTop+margin,Math.min(below,viewBottom-height-margin));panel.style.top=`${Math.round(top)}px`;
  return true;
}
function revealPanel(panel){requestAnimationFrame(()=>{
  if(!panel||panel.hidden)return;
  if(panel.closest('#quickTools')){revealFocusedQuickToolControl(panel);return;}
  if((panel.matches('.range-actions-popover,.point-inline'))&&positionMobileTimelinePopover(panel))return;
  const scroller=panel.closest('#stream');if(!scroller)return;
  const vv=window.visualViewport,viewTop=Math.max(0,vv?.offsetTop||0),viewBottom=viewTop+(vv?.height||window.innerHeight),tools=qs('quickTools'),toggle=qs('quickToolsToggle'),sphereDocked=tools?.style.bottom!=='auto'&&qs('quickToolsPanel').hidden,floatReserve=sphereDocked?toggle.getBoundingClientRect().height+16:0,scrollerRect=scroller.getBoundingClientRect(),visibleTop=Math.max(scrollerRect.top+10,viewTop),visibleBottom=Math.min(scrollerRect.bottom,viewBottom-Math.max(10,floatReserve)),margin=12;
  const adjust=behavior=>{const rect=panel.getBoundingClientRect(),available=visibleBottom-visibleTop;let delta=0;if(rect.height>available)delta=rect.top-visibleTop;else if(rect.bottom>visibleBottom)delta=rect.bottom-visibleBottom+margin;else if(rect.top<visibleTop)delta=rect.top-visibleTop-margin;if(Math.abs(delta)<2)return false;let maxTop=Math.max(0,scroller.scrollHeight-scroller.clientHeight);const overflow=scroller.scrollTop+delta-maxTop;if(overflow>0){addPanelRevealPadding(scroller,Math.max(overflow,rect.height+floatReserve+margin));maxTop=Math.max(0,scroller.scrollHeight-scroller.clientHeight);}const next=Math.max(0,Math.min(maxTop,scroller.scrollTop+delta));if(behavior==='instant')scroller.scrollTop=next;else scroller.scrollTo({top:next,behavior});return true;};
  if(!adjust('smooth'))return;setTimeout(()=>{if(panel.hidden)return;for(let attempt=0;attempt<3&&adjust('instant');attempt++){}},360);
});}
function revealFocusedQuickToolControl(panel){
  const quickPanel=panel.matches('.quick-tools-panel')?panel:panel.closest('.quick-tools-panel'),active=document.activeElement;
  if(!quickPanel||!active||!quickPanel.contains(active))return;
  const control=active.getBoundingClientRect(),bounds=quickPanel.getBoundingClientRect();let delta=0;
  if(control.bottom>bounds.bottom-10)delta=control.bottom-bounds.bottom+12;else if(control.top<bounds.top+10)delta=control.top-bounds.top-12;
  if(delta)quickPanel.scrollTop+=delta;
}
function handleVisualViewportChange(){
  const vv=window.visualViewport;if(vv){document.documentElement.style.setProperty('--visual-viewport-height',`${Math.round(vv.height)}px`);document.documentElement.style.setProperty('--visual-viewport-top',`${Math.round(vv.offsetTop)}px`);}
  updateQuickToolsPosition();
  if(futureEditorActive)requestAnimationFrame(positionFutureDraftEditor);
  requestAnimationFrame(()=>{
    const active=document.activeElement,quickPanel=active?.closest?.('.quick-tools-panel');
    if(quickPanel&&!quickPanel.hidden)revealFocusedQuickToolControl(quickPanel);
    const panel=active?.closest?.('.range-inline,.range-actions-popover,.point-inline,.boundary-inline');if(panel&&!panel.hidden)revealPanel(panel);
    const openPopover=document.querySelector('.range-actions-popover:not([hidden]),.point-inline:not([hidden])');if(openPopover)revealPanel(openPopover);
  });
}
function updateQuickToolsPosition(){
  if(quickToolsPositionFrame)return;
  quickToolsPositionFrame=requestAnimationFrame(()=>{
    quickToolsPositionFrame=0;const tools=qs('quickTools'),toggle=qs('quickToolsToggle');if(!tools||!toggle)return;
    const anchor=document.querySelector('.now-anchor'),vv=window.visualViewport,viewTop=vv?.offsetTop||0,viewBottom=viewTop+(vv?.height||window.innerHeight),safeBottom=14;
    const expanded=!qs('quickToolsPanel').hidden,anchorBottom=anchor?.getBoundingClientRect().bottom,quickPanel=qs('quickToolsPanel');
    const fits=anchor&&anchorBottom+12+toggle.getBoundingClientRect().height<=viewBottom-safeBottom&&anchorBottom>=viewTop;
    if(!expanded&&fits){tools.style.top=`${Math.round(anchorBottom+10)}px`;tools.style.bottom='auto';}
    else{tools.style.top='auto';tools.style.bottom=expanded?`${Math.max(12,Math.round(window.innerHeight-viewBottom+safeBottom))}px`:'calc(env(safe-area-inset-bottom, 0px) + 14px)';}
    if(expanded){quickPanel.style.maxHeight=`${Math.max(140,Math.floor(viewBottom-viewTop-toggle.getBoundingClientRect().height-32))}px`;requestAnimationFrame(()=>revealFocusedQuickToolControl(quickPanel));}
    else quickPanel.style.removeProperty('max-height');
  });
}
function closeTimelinePanel(panel,{refresh=true}={}){
  if(currencyPickerContext&&panel.contains(currencyPickerContext.trigger))closeCurrencyPicker();
  panel.__flush?.();panel.querySelectorAll('input,textarea').forEach(input=>input.__flush?.());
  if(panel.id==='noteComposer'){closeQuickNote({refresh});return;}
  if(panel.id==='quickToolsPanel'){if(!qs('noteComposer').hidden)closeQuickNote({refresh});panel.hidden=true;qs('quickToolsToggle').setAttribute('aria-expanded','false');updateQuickToolsPosition();refreshDeferredQuickNote();return;}
  if(panel.id==='noteSearchSheet'){closeSheet('noteSearchSheet');refreshDeferredQuickNote();return;}
  if(panel.id==='historyPicker'){closeHistory();refreshDeferredQuickNote();return;}
  if(panel.id==='undoHistory'){panel.hidden=true;refreshDeferredQuickNote();return;}
  if(panel.id==='settingsSheet'){panel.hidden=true;finishNewStateDraft();refreshDeferredQuickNote();return;}
  if(panel.matches('.boundary-inline')){closeBoundary();refreshDeferredQuickNote();return;}
  panel.hidden=true;
  panel.closest('.range,.point-wrap,.boundary-wrap')?.classList.remove('panel-on-top');
  panel.closest('.point-wrap')?.closest('.range')?.classList.remove('panel-on-top');
  if(panel.matches('.range-inline,.range-actions-popover,.point-inline,.boundary-inline'))panel.innerHTML='';
  if(!document.querySelector('#stream .range-inline:not([hidden]),#stream .range-actions-popover:not([hidden]),#stream .point-inline:not([hidden]),#stream .boundary-inline:not([hidden])'))resetPanelRevealPadding();
  refreshDeferredQuickNote();
}
function closeOtherPanels(active){
  if(currencyPickerContext&&!active?.contains(currencyPickerContext.trigger))closeCurrencyPicker();
  if(sharedDateTimeContext&&!active?.contains(sharedDateTimeContext.host))closeSharedDateTimePicker();
  if(boundaryContext?.box&&boundaryContext.box!==active)closeBoundary();
  document.querySelectorAll('.sheet-backdrop:not([hidden]),.quick-tools-panel:not([hidden]),.note-composer:not([hidden]),.history-picker:not([hidden]),.range-inline:not([hidden]),.range-actions-popover:not([hidden]),.point-inline:not([hidden]),.boundary-inline:not([hidden]),.undo-history:not([hidden])').forEach(panel=>{
    if(active?.id==='undoHistory'&&panel.id==='quickToolsPanel')return;
    if(panel===active||panel.contains(active))return;
    closeTimelinePanel(panel,{refresh:false});
  });
}
function rememberOutsidePanelPointer(e){
  outsidePanelPending=null;
  const undoPanel=document.querySelector('.undo-history:not([hidden])');
  const active=undoPanel||document.querySelector('.quick-tools-panel:not([hidden]),.note-composer:not([hidden]),.history-picker:not([hidden]),.range-inline:not([hidden]),.range-actions-popover:not([hidden]),.point-inline:not([hidden]),.boundary-inline:not([hidden])');
  if(active&&!active.contains(e.target)&&!sharedPickerContains(e.target)&&!currencyPickerContains(e.target))outsidePanelPending=active;
}
function closePanelAfterOutsideClick(e){
  const panel=outsidePanelPending;outsidePanelPending=null;
  if(!panel||panel.hidden)return;
  closeTimelinePanel(panel,{refresh:true});
}
function resetRangeInline(box){box.hidden=true;box.innerHTML='';box.closest('.range,.point-wrap,.boundary-wrap')?.classList.remove('panel-on-top');}
function installNoteExpandControl(textarea){
  if(!textarea||textarea.dataset.expandReady)return textarea;
  textarea.dataset.expandReady='true';
  const wrap=document.createElement('div');wrap.className='note-editor-wrap';
  textarea.before(wrap);wrap.appendChild(textarea);
  const button=document.createElement('button');button.type='button';button.className='note-expand-toggle';button.textContent='↗';button.setAttribute('aria-expanded','false');button.setAttribute('aria-label',t('expandNote'));button.title=t('expandNote');
  const heading=textarea.closest('.range-note-inline')?.querySelector('.inline-title');
  if(heading){heading.classList.add('note-editor-title');heading.appendChild(button);wrap.classList.add('has-header-toggle');}else wrap.appendChild(button);
  button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();const expanded=wrap.classList.toggle('expanded');button.textContent=expanded?'↙':'↗';button.setAttribute('aria-expanded',String(expanded));button.setAttribute('aria-label',t(expanded?'collapseNote':'expandNote'));button.title=t(expanded?'collapseNote':'expandNote');requestAnimationFrame(()=>{const future=wrap.closest('.future-editor-popover');if(future&&!future.hidden)positionFutureDraftEditor();else revealPanel(wrap.closest('.range-inline,.range-actions-popover,.point-inline,.note-composer')||wrap);});});
  return textarea;
}
function openRangeStatePicker(el,r){
  const box=el.querySelector('.range-state-inline');closeOtherPanels(box);el.classList.add('panel-on-top');box.innerHTML=`<div class="inline-title">${t('changeState')}</div>`;const chips=document.createElement('div');chips.className='inline-state-list';
  const ids=new Set(visibleStates().map(s=>s.id));if(r.stateId)ids.add(r.stateId);
  state.states.filter(s=>ids.has(s.id)).forEach(s=>{const b=document.createElement('button');b.type='button';b.className='mini-state'+(r.stateId===s.id?' selected':'');b.style.setProperty('--state-color',s.color);b.innerHTML=`<span></span>${esc(stateName(s.id))}`;b.onclick=()=>{if(r.type==='state'&&r.stateId===s.id)return;const snap=snapshotState();if(!changeRangeState(r.id,s.id,selectedDay)){showPersistError();return;}pulseFeedback();renderAll();undo(t('stateChanged',{state:stateName(s.id)}),()=>{restoreSnapshot(snap);renderAll();});};chips.appendChild(b);});
  box.appendChild(chips);box.hidden=false;revealPanel(box);
}
function openRangeNoteEditor(el,r){
  const box=el.querySelector('.range-note-inline'),savedNote=state.rangeNotes?.[r.id]??r.note??'';closeOtherPanels(box);el.classList.add('panel-on-top');box.innerHTML=`<div class="inline-title">${t('rangeNoteTitle')}</div><textarea class="inline-note" rows="3" placeholder="${esc(t('rangeNotePlaceholder'))}">${esc(savedNote)}</textarea>`;box.hidden=false;revealPanel(box);const ta=installNoteExpandControl(box.querySelector('textarea')),before=snapshotState(),key=`range-note:${r.id}:${uid('edit')}`,label=el.querySelector('.range-note');const commit=autosaveField(ta,{key,msg:()=>t('rangeNoteUndo',{text:ta.value.trim().slice(0,18)||t('clear')}),before,save:value=>{if(!setRangeNote(r.id,value))return false;label.innerHTML=value.trim()?linkifiedNoteHtml(value):'+ Note';label.classList.toggle('has-note',!!value.trim());return true;}});box.__flush=commit;setTimeout(()=>ta.focus({preventScroll:true}),20);ta.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();commit();resetRangeInline(box);}};
}
function openRangeActions(el,r,mergePrevious=null){
  const box=el.querySelector('.range-actions-popover');closeOtherPanels(box);el.classList.add('panel-on-top');box.innerHTML=`<div class="inline-title">${t('rangeActions')}</div><button type="button" class="range-action-item insert">${t('insertSwitch')}</button><button type="button" class="range-action-item insert-point">${t('insertPoint')}</button>${mergePrevious?`<button type="button" class="range-action-item merge">${t('mergePrevious')}</button>`:''}<button type="button" class="range-action-item danger delete">${t('deleteRange')}</button>`;box.hidden=false;revealPanel(box);
  box.querySelector('.insert').onclick=()=>openInsertSwitch(el,r);
  box.querySelector('.insert-point').onclick=()=>openInsertPoint(el,r);
  box.querySelector('.delete').onclick=()=>confirmClearRange(el,r);
  box.querySelector('.merge')?.addEventListener('click',()=>confirmMergeRange(el,r,mergePrevious));
}
function confirmClearRange(el,r){
  const box=el.querySelector('.range-actions-popover');box.innerHTML=`<div class="inline-title">${t('deleteRangeTitle')}</div><p class="inline-help">${t('deleteRangeHelp')}</p><div class="inline-actions"><button type="button" class="text-btn cancel">${t('keep')}</button><span></span><button type="button" class="text-btn range-delete-confirm confirm">${t('delete')}</button></div>`;revealPanel(box);
  box.querySelector('.cancel').onclick=()=>resetRangeInline(box);
  box.querySelector('.confirm').onclick=()=>{const snap=snapshotState();if(!deleteRange(r.id,selectedDay)){showPersistError();return;}renderAll();undo(t('rangeDeleted'),()=>{restoreSnapshot(snap);renderAll();});};
}
function confirmMergeRange(el,r,previous){
  const continued=previous.type==='off'?t('previousOffContinues'):t('previousStateContinues');
  const box=el.querySelector('.range-actions-popover');box.innerHTML=`<div class="inline-title">${t('mergeQuestion')}</div><p class="inline-help">${t('mergeNoteHelp',{continued})}</p><div class="inline-actions"><button type="button" class="text-btn cancel">${t('keepBoundary')}</button><span></span><button type="button" class="text-btn merge-confirm confirm">${t('mergeRanges')}</button></div>`;revealPanel(box);
  box.querySelector('.cancel').onclick=()=>resetRangeInline(box);
  box.querySelector('.confirm').onclick=()=>{const snap=snapshotState();if(!removeBoundary(r.id)){showPersistError();return;}renderAll();undo(t('mergedPrevious'),()=>{restoreSnapshot(snap);renderAll();});};
}
function openInsertSwitch(el,r){
  const box=el.querySelector('.range-actions-popover'),mid=Math.min(r.end-60000,Math.max(r.start+60000,r.start+(r.end-r.start)/2)),dayTs=dayStart(selectedDay);closeOtherPanels(box);box.innerHTML=`<div class="inline-title">${t('insertDateHint')}</div><input class="insert-time auto-time" type="time" aria-label="${t('switchTime')}" value="${timeInputValue(mid)}"><div class="inline-state-list insert-states"></div>`;const timeInput=box.querySelector('.insert-time');attachSharedDateTimePicker(timeInput,{kind:'time',step:5});const list=box.querySelector('.insert-states');visibleStates().forEach(s=>{const b=document.createElement('button');b.type='button';b.className='mini-state';b.style.setProperty('--state-color',s.color);b.innerHTML=`<span></span>${esc(stateName(s.id))}`;b.onclick=()=>{const at=timeOnDay(timeInput.value,dayTs,mid),snap=snapshotState();if(!insertSwitchInRange(r.id,s.id,at)){toast(t('timeMustBeInside'));return;}renderAll();undo(t('insertedUndo',{state:stateName(s.id)}),()=>{restoreSnapshot(snap);renderAll();});};list.appendChild(b);});box.hidden=false;revealPanel(box);
}

function openInsertPoint(el,r){
  const box=el.querySelector('.range-actions-popover'),mid=Math.min(now(),Math.max(r.start,r.start+(Math.min(r.end,now())-r.start)/2));
  closeOtherPanels(box);el.classList.add('panel-on-top');
  box.innerHTML=`<div class="inline-title">${t('insertPoint')}</div><div class="insert-point-fields"><label><span>${t('date')}</span><input class="insert-point-date" type="date" value="${dayKey(mid)}" aria-label="${t('date')}"></label><label><span>${t('time')}</span><input class="insert-point-time" type="time" value="${timeInputValue(mid)}" aria-label="${t('time')}"></label></div><div class="point-type-switch insert-point-type-switch" role="group" aria-label="${esc(t('pointTypeLabel'))}"><button type="button" class="point-type active" data-insert-type="text">${t('pointTypeText')}</button><button type="button" class="point-type" data-insert-type="transaction">${t('pointTypeTransaction')}</button><button type="button" class="point-type" data-insert-type="measurement">${t('pointTypeMeasurement')}</button></div><div class="insert-point-form" data-insert-form="text"><textarea class="insert-point-note" rows="2" placeholder="${esc(t('pointNotePlaceholder'))}"></textarea></div><div class="insert-point-form" data-insert-form="transaction" hidden><div class="record-amount"><button class="currency-trigger" type="button" aria-label="${t('currencyUnit')}">¥</button><input class="insert-transaction-amount" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00" aria-label="${t('amount')}"></div><input class="record-title insert-transaction-title" type="text" placeholder="${esc(t('transactionTitlePlaceholder'))}"><div class="insert-transaction-model" data-insert-transaction-model="income-expense"><div class="record-kind-switch"><button type="button" class="record-kind active" data-insert-kind="expense">${t('expense')}</button><button type="button" class="record-kind" data-insert-kind="income">${t('income')}</button></div></div><div class="insert-transaction-model flow-fields" data-insert-transaction-model="flow" hidden><div class="account-candidate-group" data-candidate-picker><span>${t('fromAccount')}</span><input class="insert-out-account" type="hidden" value="wallet"><div class="candidate-current"><span class="candidate-current-value"></span><button type="button" class="candidate-toggle" data-toggle-account-picker></button></div><div class="candidate-chips"></div></div><span class="flow-arrow" aria-hidden="true">→</span><div class="account-candidate-group" data-candidate-picker><span>${t('toAccount')}</span><input class="insert-in-account" type="hidden" value="${EXPENSE_ACCOUNT}"><div class="candidate-current"><span class="candidate-current-value"></span><button type="button" class="candidate-toggle" data-toggle-account-picker></button></div><div class="candidate-chips"></div></div></div><div class="account-candidate-group transaction-category" data-candidate-picker><span>${t('category')}</span><input class="insert-category" type="hidden" value="${esc(recordPresets.categories[0]||'')}"><div class="candidate-current"><span class="candidate-current-value"></span><button type="button" class="candidate-toggle" data-toggle-account-picker></button></div><div class="candidate-chips"></div></div></div><div class="insert-point-form insert-measurement-form" data-insert-form="measurement" hidden><div class="measure-presets insert-measure-presets"></div><div class="measure-value-row"><input class="insert-measurement-value" type="number" inputmode="decimal" min="0" step="any" placeholder="300" aria-label="${t('measurementValue')}"><span class="insert-measurement-unit"></span></div></div><div class="insert-point-footer"><div class="inline-hint insert-point-status">${t('autosaveUndoHint')}</div><button class="text-btn insert-point-delete" type="button" hidden>${t('delete')}</button></div>`;
  const transactionForm=box.querySelector('[data-insert-form="transaction"]'),routeLine=document.createElement('div');routeLine.className='transaction-route-line';transactionForm.insertBefore(routeLine,transactionForm.querySelector('.insert-transaction-model'));transactionForm.querySelectorAll('.insert-transaction-model,.transaction-category').forEach(node=>routeLine.appendChild(node));
  installNumberAdjustControls(box);installNoteExpandControl(box.querySelector('.insert-point-note'));box.hidden=false;revealPanel(box);
  const date=box.querySelector('.insert-point-date'),time=box.querySelector('.insert-point-time'),note=box.querySelector('.insert-point-note'),status=box.querySelector('.insert-point-status'),deleteButton=box.querySelector('.insert-point-delete');
  attachSharedDateTimePicker(date,{kind:'date'});attachSharedDateTimePicker(time,{kind:'time',step:5});
  const before=snapshotState(),key=`insert-point:${r.id}:${uid('edit')}`;let pointId=null,lastSig='';let timer=null,pointType='text',selectedMeasure=recordPresets.measurements.find(item=>item.name==='water')?.id||recordPresets.measurements[0]?.id||null;
  const setType=(type)=>{pointType=type;box.querySelectorAll('[data-insert-type]').forEach(button=>button.classList.toggle('active',button.dataset.insertType===type));box.querySelectorAll('[data-insert-form]').forEach(form=>form.hidden=form.dataset.insertForm!==type);};
  const renderChoices=()=>{
    renderCandidateChips(box.querySelector('[data-insert-transaction-model="flow"] .insert-out-account')?.parentElement.querySelector('.candidate-chips'),flowAccountOptions('wallet'), 'wallet','insert-out',accountLabel);
    renderCandidateChips(box.querySelector('[data-insert-transaction-model="flow"] .insert-in-account')?.parentElement.querySelector('.candidate-chips'),flowAccountOptions(EXPENSE_ACCOUNT),EXPENSE_ACCOUNT,'insert-in',accountLabel);
    renderCandidateChips(box.querySelector('.insert-category')?.parentElement.querySelector('.candidate-chips'),recordPresets.categories,recordPresets.categories[0],'insert-category',categoryLabel);
    const presets=box.querySelector('.insert-measure-presets');presets.innerHTML='';recordPresets.measurements.forEach(item=>{const button=document.createElement('button');button.type='button';button.className='measure-preset'+(item.id===selectedMeasure?' active':'');button.dataset.insertMeasure=item.id;button.textContent=`${measurementLabel(item)} · ${item.unit}`;presets.appendChild(button);});const selectedPreset=recordPresets.measurements.find(item=>item.id===selectedMeasure);box.querySelector('.insert-measurement-unit').textContent=selectedPreset?.unit||'';
  };
  const setTransactionModelFields=()=>box.querySelectorAll('[data-insert-transaction-model]').forEach(form=>form.hidden=form.dataset.insertTransactionModel!==transactionModel);
  const moveEditorToSelectedDay=(at)=>{
    const nextDay=dayStart(at);if(dayKey(nextDay)===dayKey(selectedDay))return;
    const active=document.activeElement,selection=active===note?[note.selectionStart,note.selectionEnd]:null;box.remove();selectedDay=nextDay;renderDays();renderStream(true);
    const nextHost=[...document.querySelectorAll('.range[data-range-id]')].find(node=>node.dataset.rangeId===r.id),placeholder=nextHost?.querySelector('.range-actions-popover');if(!nextHost||!placeholder){box.hidden=true;return;}
    placeholder.replaceWith(box);nextHost.classList.add('panel-on-top');box.hidden=false;requestAnimationFrame(()=>{if(active?.isConnected){active.focus({preventScroll:true});if(selection&&active===note)note.setSelectionRange(...selection);}});
  };
  const placePoint=(at)=>{
    document.querySelector(`.point-wrap[data-point-id="${CSS.escape(pointId)}"]`)?.remove();const visibleRange=dayRanges(selectedDay).find(item=>item.id===r.id&&at>=item.start&&at<item.end),point=state.points.find(item=>item.id===pointId),list=visibleRange&&document.querySelector(`.range[data-range-id="${CSS.escape(r.id)}"] .point-list`);if(!point||!list)return;
    const node=buildPoint(point),siblings=[...list.querySelectorAll('.point-wrap')],next=siblings.find(item=>Number(item.dataset.pointAt)>at);list.insertBefore(node,next||null);
  };
  const readDraft=()=>{
    if(pointType==='text'){const text=note.value.trim();return text?{text,recordType:'text',data:null}:null;}
    if(pointType==='transaction'){
      const text=box.querySelector('.insert-transaction-title').value.trim(),amount=Number(box.querySelector('.insert-transaction-amount').value),tag=box.querySelector('.insert-category').value,amountRow=box.querySelector('.insert-transaction-amount').closest('.record-amount'),currency=amountRow.dataset.currency||'CNY',flowMinor=moneyToMinor(amount,currency);if(!text||!Number.isFinite(amount)||amount<=0||flowMinor===null||!tag)return null;
      let outAccount,inAccount;if(transactionModel==='flow'){outAccount=box.querySelector('.insert-out-account').value;inAccount=box.querySelector('.insert-in-account').value;}else{const kind=box.querySelector('.record-kind.active')?.dataset.insertKind||'expense';outAccount=kind==='income'?INCOME_ACCOUNT:UNKNOWN_ACCOUNT;inAccount=kind==='income'?UNKNOWN_ACCOUNT:EXPENSE_ACCOUNT;}
      return {text,recordType:'transaction',data:{outAccount,flowMinor,inAccount,tag,currency}};
    }
    const preset=recordPresets.measurements.find(item=>item.id===selectedMeasure),raw=box.querySelector('.insert-measurement-value').value,value=Number(raw);if(!preset||!raw||!Number.isFinite(value)||value<0)return null;return {text:measurementLabel(preset),recordType:'measurement',data:{value,unit:preset.unit,presetId:preset.id}};
  };
  const commit=()=>{
    clearTimeout(timer);timer=null;const draft=readDraft();if(!draft){status.textContent=t('quickIncompleteHint');return true;}
    const dateTs=dayStartFromKey(date.value),at=Number.isFinite(dateTs)?timeOnDay(time.value,dateTs):NaN,sig=JSON.stringify([date.value,time.value,draft]);if(sig===lastSig)return true;
    if(!Number.isFinite(at)){status.textContent=t('invalidDateTime');return true;}const liveRange=rangeById(r.id);if(!liveRange||at<liveRange.start||at>=liveRange.end){status.textContent=t('timeMustBeInside');return true;}if(at>now()){status.textContent=t('pointCannotBeFuture');return true;}
    const ok=autoSaveMutation(key,t('pointRecordUndo',{text:draft.text.slice(0,18)}),before,()=>{if(pointId)return updatePoint(pointId,{...draft,at});const id=insertPointInRange(r.id,draft.text,at,draft);if(!id)return false;pointId=id;return true;});if(!ok)return false;
    lastSig=sig;deleteButton.hidden=false;status.textContent=t('autosaveUndoHint');moveEditorToSelectedDay(at);placePoint(at);return true;
  };
  const schedule=(delay=260)=>{status.textContent=t('autosaveUndoHint');clearTimeout(timer);timer=setTimeout(commit,delay);};
  attachCurrencyPicker(box.querySelector('.insert-transaction-amount')?.closest('.record-amount'),'CNY',()=>schedule(0));
  renderChoices();setTransactionModelFields();
  box.querySelectorAll('[data-insert-type]').forEach(button=>button.addEventListener('click',()=>{commit();setType(button.dataset.insertType);}));
  box.querySelectorAll('[data-insert-kind]').forEach(button=>button.addEventListener('click',()=>{box.querySelectorAll('[data-insert-kind]').forEach(item=>item.classList.toggle('active',item===button));schedule(0);}));
  box.querySelectorAll('input,textarea').forEach(input=>{input.addEventListener('input',()=>schedule(input===date||input===time?120:260));input.addEventListener('change',commit);input.addEventListener('blur',commit);});
  box.onpointerdown=event=>{if(!event.target.closest('[data-candidate-picker]'))closeCandidatePickers(box);};
  box.onclick=event=>{
    const toggle=event.target.closest('[data-toggle-account-picker]');if(toggle){toggleCandidatePicker(toggle,box);return;}
    const choice=event.target.closest('[data-choice-kind^="insert-"]');if(choice){const kind=choice.dataset.choiceKind.slice(7),hidden=box.querySelector({out:'.insert-out-account',in:'.insert-in-account',category:'.insert-category'}[kind]);if(!hidden)return;hidden.value=choice.dataset.choiceValue;const group=hidden.closest('[data-candidate-picker]');renderCandidateChips(group.querySelector('.candidate-chips'),kind==='category'?recordPresets.categories:flowAccountOptions(hidden.value),hidden.value,choice.dataset.choiceKind,kind==='category'?categoryLabel:accountLabel);group.classList.remove('open','opens-above');commit();return;}
    const measure=event.target.closest('[data-insert-measure]');if(measure){selectedMeasure=measure.dataset.insertMeasure;const preset=recordPresets.measurements.find(item=>item.id===selectedMeasure);box.querySelector('.insert-measurement-unit').textContent=preset?.unit||'';renderChoices();schedule(0);}
  };
  deleteButton.onclick=()=>{if(!pointId)return;const snap=snapshotState(),id=pointId;if(!deletePoint(id)){showPersistError();return;}pointId=null;lastSig='';renderAll();undo(t('pointDeletedUndo'),()=>{restoreSnapshot(snap);renderAll();});};
  box.__flush=commit;setTimeout(()=>{if(pointType==='text')note.focus({preventScroll:true});},20);
}

function pointTypeIcon(type){const paths={text:'<path d="M4 2.75h5.7l2.3 2.3v8.2H4z"/><path d="M9.5 2.9v2.4h2.3M6 8h4M6 10.5h4"/>',transaction:'<path d="M2.5 5h10M9.5 2l3 3-3 3M13.5 11h-10M6.5 8l-3 3 3 3"/>',measurement:'<path d="M2.5 13.25h11M4 11V8.5M6.7 11V5M9.3 11V7M12 11V3"/>'};return `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[type]||paths.text}</svg>`;}
function buildPoint(p){
  const wrap=document.createElement('div');wrap.className=`point-wrap${p.recordType?` point-${p.recordType}`:''}`;wrap.dataset.pointId=p.id;wrap.dataset.pointAt=String(p.at);
  let extra='',markType=p.recordType==='transaction'?'transaction':p.recordType==='measurement'?'measurement':'text';
  if(p.recordType==='transaction'&&p.data){const d=pointRecordFields('transaction',p.data)?.data||p.data,amount=formatMoney(d.flowMinor,d.currency),category=categoryLabel(d.tag),isIncome=d.outAccount===INCOME_ACCOUNT,isExpense=d.inAccount===EXPENSE_ACCOUNT,isTransfer=!isIncome&&!isExpense;
    if(transactionModel==='flow'){extra=`<span class="point-extra transaction flow-transaction"><span class="account-flow"><span>${esc(accountLabel(d.outAccount))}</span><span aria-hidden="true">→</span><span>${esc(accountLabel(d.inAccount))}</span></span><span class="point-value">${amount}</span><span class="transaction-tag">${esc(category)}</span></span>`;}
    else if(isTransfer){extra=`<span class="point-extra transaction"><span class="point-type-label">${t('transfer')}</span><span class="point-value">${amount}</span><span>${esc(accountLabel(d.outAccount))} → ${esc(accountLabel(d.inAccount))} · ${esc(category)}</span></span>`;}
    else{const kind=isIncome?'income':'expense';extra=`<span class="point-extra transaction"><span class="point-type-label">${t(kind)}</span><span class="point-value">${isIncome?'+':'−'}${amount}</span><span>${esc(category)}</span></span>`;}}
  else if(p.recordType==='measurement'&&p.data){extra=`<span class="point-extra measurement"><span class="point-value">${esc(p.data.value)}${esc(p.data.unit)}</span></span>`;}
  wrap.innerHTML=`<div class="point-note" role="group" tabindex="0" aria-label="${esc(t('noteContent'))}"><span class="point-time">${fmtTime(p.at)}</span><span class="point-text"><span class="point-mark point-mark-${markType}">${pointTypeIcon(markType)}</span><span class="point-content">${p.repeated?`<span class="point-repeat-mark" title="${t('repeatMarker')}">↻</span>`:''}${linkifiedNoteHtml(p.text)}${extra}</span></span></div><div class="point-inline" hidden></div>`;const trigger=wrap.querySelector('.point-note');trigger.addEventListener('click',e=>{if(e.target.closest('a'))return;openPointEditor(wrap,p);});trigger.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target===trigger){e.preventDefault();openPointEditor(wrap,p);}});return wrap;
}
function buildLoosePoint(p){const div=document.createElement('div');div.className='loose-point';div.dataset.streamAt=String(p.at);div.dataset.streamKind='point';div.appendChild(buildPoint(p));return div;}
function openPointEditor(wrap,p){
  const box=wrap.querySelector('.point-inline'),savedPoint=state.points.find(point=>point.id===p.id)||p;closeOtherPanels(box);wrap.classList.add('panel-on-top');wrap.closest('.range')?.classList.add('panel-on-top');
  const isTransaction=savedPoint.recordType==='transaction',isMeasurement=savedPoint.recordType==='measurement',d=isTransaction?(pointRecordFields('transaction',savedPoint.data)?.data||savedPoint.data||{}):savedPoint.data||{},isIncome=d.outAccount===INCOME_ACCOUNT,isExpense=d.inAccount===EXPENSE_ACCOUNT,isTransfer=!isIncome&&!isExpense,showFlowEditor=isTransaction&&transactionModel==='flow';
  let editor=isTransaction?`<div class="point-typed-editor"><div class="record-kind-switch">${isTransfer?`<span class="point-type-label transfer-kind-label">${t('transfer')}</span>`:''}<button type="button" class="record-kind ${isExpense?'active':''}" data-record-kind="expense">${t('expense')}</button><button type="button" class="record-kind ${isIncome?'active':''}" data-record-kind="income">${t('income')}</button></div><div class="record-amount"><button class="currency-trigger" type="button" aria-label="${t('currencyUnit')}">¥</button><input class="point-edit-amount" type="number" inputmode="decimal" min="0.01" step="0.01" value="${moneyFromMinor(Number(d.flowMinor||0),d.currency).toFixed(currencyDigits(d.currency))}" aria-label="${t('amount')}"></div><input class="record-title point-edit-title" type="text" value="${esc(savedPoint.text)}"><div class="record-options"><label><span>${t('category')}</span><select class="point-edit-category">${recordPresets.categories.map(value=>`<option value="${esc(value)}" ${d.tag===value?'selected':''}>${esc(categoryLabel(value))}</option>`).join('')}</select></label></div></div>`:
    isMeasurement?`<div class="point-typed-editor point-measurement-editor"><div class="account-candidate-group measurement-preset-picker" data-candidate-picker><input class="point-edit-measurement-preset" type="hidden" value="${esc(measurementPresetForPoint(savedPoint)?.id||`legacy:${savedPoint.id}`)}"><div class="candidate-current"><span class="candidate-current-value"></span><button type="button" class="candidate-toggle" data-toggle-account-picker aria-expanded="false">${t('changeChoice')}</button></div><div class="candidate-chips"></div></div><div class="measure-value-row"><input class="point-edit-value" type="number" inputmode="decimal" min="0" step="any" value="${esc(d.value)}" aria-label="${t('measurementValue')}"><span class="point-edit-unit-label">${esc(d.unit||'')}</span></div></div>`:
    `<textarea class="point-edit-text" rows="2" aria-label="${t('noteContent')}">${esc(savedPoint.text)}</textarea>`;
  box.innerHTML=`${editor}<div class="point-edit-footer"><div class="inline-hint">${t('autosaveUndoHint')}</div><button type="button" class="point-delete delete" aria-label="${t('delete')}">${t('delete')}</button></div>`;installNumberAdjustControls(box);installNoteExpandControl(box.querySelector('.point-edit-text'));box.hidden=false;revealPanel(box);
  if(isTransaction){
    const routeLine=document.createElement('div');routeLine.className='transaction-route-line';box.querySelector('.point-edit-title').after(routeLine);routeLine.append(box.querySelector('.record-kind-switch'),box.querySelector('.record-options'));
    const categoryLabelNode=box.querySelector('.record-options label');
    for(const [label,selector,field,kind,values,labelFor] of [[categoryLabelNode,'.point-edit-category',d.tag||recordPresets.categories[0]||'','edit-category',recordPresets.categories,categoryLabel]]){
      const select=label.querySelector(selector),hidden=document.createElement('input'),current=document.createElement('div'),summary=document.createElement('span'),toggle=document.createElement('button'),chips=document.createElement('div');hidden.type='hidden';hidden.className=selector.slice(1);hidden.value=field;current.className='candidate-current';summary.className='candidate-current-value';toggle.type='button';toggle.className='candidate-toggle';toggle.dataset.toggleAccountPicker='';toggle.setAttribute('aria-expanded','false');toggle.textContent=t('changeChoice');current.append(summary,toggle);chips.className='candidate-chips';select.replaceWith(hidden);label.classList.add('account-candidate-group','transaction-category');label.dataset.candidatePicker='';label.append(current,chips);const choices=[...new Set([...values,field])].filter(Boolean);renderCandidateChips(chips,choices,field,kind,labelFor);
    }
  }
  if(showFlowEditor){
    box.querySelector('.record-kind-switch').hidden=true;
    const flow=document.createElement('div');flow.className='transaction-model-fields flow-fields';
    for(const [key,labelText] of [['outAccount',t('fromAccount')],['inAccount',t('toAccount')]]){const wrapper=document.createElement('div'),caption=document.createElement('span'),input=document.createElement('input'),current=document.createElement('div'),summary=document.createElement('span'),toggle=document.createElement('button'),chips=document.createElement('div');wrapper.className='account-candidate-group';wrapper.dataset.candidatePicker='';caption.textContent=labelText;input.type='hidden';input.className=`point-edit-${key}`;input.value=d[key]||'';current.className='candidate-current';summary.className='candidate-current-value';toggle.type='button';toggle.className='candidate-toggle';toggle.dataset.toggleAccountPicker='';toggle.setAttribute('aria-expanded','false');toggle.textContent=t('changeChoice');current.append(summary,toggle);chips.className='candidate-chips';wrapper.append(caption,input,current,chips);flow.appendChild(wrapper);renderCandidateChips(chips,flowAccountOptions(input.value),input.value,`edit-${key}`,accountLabel);if(key==='outAccount'){const arrow=document.createElement('span');arrow.className='flow-arrow';arrow.textContent='→';flow.appendChild(arrow);}}
    box.querySelector('.record-options').before(flow);
  }
  if(isMeasurement){const selected=measurementPresetForPoint(savedPoint),selectedId=selected?.id||`legacy:${savedPoint.id}`,group=box.querySelector('.measurement-preset-picker'),chips=group.querySelector('.candidate-chips'),options=recordPresets.measurements.map(item=>({id:item.id,label:`${measurementLabel(item)} · ${item.unit}`}));if(!selected)options.push({id:selectedId,label:`${savedPoint.text} · ${d.unit} · ${t('legacyPreset')}`});chips.innerHTML='';chips.setAttribute('role','group');for(const option of options){const button=document.createElement('button');button.type='button';button.className='candidate-chip'+(option.id===selectedId?' selected':'');button.dataset.choiceKind='edit-measurement';button.dataset.choiceValue=option.id;button.textContent=option.label;button.setAttribute('aria-pressed',String(option.id===selectedId));chips.appendChild(button);}box.querySelector('.point-edit-measurement-preset').value=selectedId;const selectedLabel=options.find(option=>option.id===selectedId)?.label||'',toggle=group.querySelector('.candidate-toggle');group.querySelector('.candidate-current-value').textContent=selectedLabel;toggle.textContent=selectedLabel;toggle.setAttribute('aria-label',selectedLabel);}
  const before=snapshotState(),key=`point:${p.id}:${uid('edit')}`,trigger=wrap.querySelector('.point-note'),pointId=savedPoint.id;let timer=null,last=JSON.stringify([savedPoint.text,savedPoint.recordType||'text',savedPoint.data||null]);
  const readDraft=()=>{
    if(isTransaction){const text=box.querySelector('.point-edit-title').value.trim(),amountText=box.querySelector('.point-edit-amount').value,amount=Number(amountText);if(!text||!amountText||!Number.isFinite(amount)||amount<=0)return null;const amountRow=box.querySelector('.point-edit-amount').closest('.record-amount'),currency=amountRow.dataset.currency||d.currency||'CNY',flowMinor=moneyToMinor(amount,currency);if(flowMinor===null)return null;const tag=box.querySelector('.point-edit-category').value;let outAccount,inAccount;if(showFlowEditor){outAccount=box.querySelector('.point-edit-outAccount').value.trim();inAccount=box.querySelector('.point-edit-inAccount').value.trim();}else{const selectedKind=box.querySelector('.record-kind.active')?.dataset.recordKind;if(!selectedKind&&isTransfer){outAccount=d.outAccount;inAccount=d.inAccount;}else{const kind=selectedKind||'expense';outAccount=kind==='income'?INCOME_ACCOUNT:UNKNOWN_ACCOUNT;inAccount=kind==='income'?UNKNOWN_ACCOUNT:EXPENSE_ACCOUNT;}}if(!outAccount||!inAccount)return null;return {text,recordType:'transaction',data:{outAccount,flowMinor,inAccount,tag,currency}};}
    if(isMeasurement){const raw=box.querySelector('.point-edit-value').value,value=Number(raw),presetId=box.querySelector('.point-edit-measurement-preset').value,preset=recordPresets.measurements.find(item=>item.id===presetId);if(!raw||!Number.isFinite(value)||value<0)return null;if(preset)return {text:presetId===measurementPresetForPoint(savedPoint)?.id?savedPoint.text:measurementLabel(preset),recordType:'measurement',data:{value,unit:preset.unit,presetId}};return {text:savedPoint.text,recordType:'measurement',data:{value,unit:d.unit,...(d.presetId?{presetId:d.presetId}:{})}};}
    return {text:box.querySelector('.point-edit-text').value.trim(),recordType:'text',data:null};
  };
  const commit=()=>{clearTimeout(timer);timer=null;const draft=readDraft();if(!draft)return true;const sig=JSON.stringify([draft.text,draft.recordType,draft.data]);if(sig===last)return true;const ok=autoSaveMutation(key,t('pointRecordUndo',{text:draft.text.slice(0,18)||t('clear')}),before,()=>updatePoint(pointId,{...draft}));if(ok){last=sig;const updated=state.points.find(point=>point.id===pointId),fresh=buildPoint(updated).querySelector('.point-note');trigger.innerHTML=fresh.innerHTML;box.querySelector('.inline-hint').textContent=t('autosaveUndoHint');}return ok;};
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(commit,320);};if(isTransaction)attachCurrencyPicker(box.querySelector('.record-amount'),d.currency||'CNY',schedule);box.querySelectorAll('input,textarea,select').forEach(field=>{field.addEventListener('input',schedule);field.addEventListener('change',commit);field.addEventListener('blur',commit);});box.onpointerdown=event=>{if(!event.target.closest('[data-candidate-picker]'))closeCandidatePickers(box);};box.onclick=event=>{const toggle=event.target.closest('[data-toggle-account-picker]');if(toggle){toggleCandidatePicker(toggle,box);return;}const choice=event.target.closest('[data-choice-kind^="edit-"]');if(!choice){closeCandidatePickers(box);return;}const key=choice.dataset.choiceKind.slice(5);if(key==='measurement'){const hidden=box.querySelector('.point-edit-measurement-preset');hidden.value=choice.dataset.choiceValue;const group=choice.closest('[data-candidate-picker]');group?.classList.remove('open','opens-above');const toggle=group?.querySelector('.candidate-toggle');toggle?.setAttribute('aria-expanded','false');toggle.textContent=choice.textContent;toggle?.setAttribute('aria-label',choice.textContent);const preset=recordPresets.measurements.find(item=>item.id===hidden.value);if(preset)box.querySelector('.point-edit-unit-label').textContent=preset.unit;box.querySelectorAll('[data-choice-kind="edit-measurement"]').forEach(button=>{const active=button.dataset.choiceValue===hidden.value;button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));});box.querySelector('.candidate-current-value').textContent=choice.textContent;commit();return;}const hidden=box.querySelector(`.point-edit-${key}`);if(!hidden)return;hidden.value=choice.dataset.choiceValue;const group=hidden.parentElement.querySelector('.candidate-chips'),items=key==='category'?recordPresets.categories:recordPresets.accounts,labelFor=key==='category'?categoryLabel:accountLabel;renderCandidateChips(group,[...new Set([...items,hidden.value])],hidden.value,choice.dataset.choiceKind,labelFor);hidden.parentElement.classList.remove('open','opens-above');hidden.parentElement.querySelector('.candidate-toggle')?.setAttribute('aria-expanded','false');commit();};box.querySelectorAll('.record-kind').forEach(button=>button.addEventListener('click',()=>{box.querySelectorAll('.record-kind').forEach(item=>item.classList.toggle('active',item===button));commit();}));box.__flush=commit;
  box.querySelector('.delete').onclick=()=>{if(!commit())return;const snap=snapshotState();if(!deletePoint(pointId)){toast(t('noteEmpty'));return;}renderAll();undo(t('pointDeletedUndo'),()=>{restoreSnapshot(snap);renderAll();});};
  const focusField=box.querySelector('.point-edit-text,.point-edit-title,.point-edit-value');setTimeout(()=>focusField?.focus({preventScroll:true}),20);
}
function revealAutoHideScrollbar(target){
  const scroller=target===document?document.documentElement:target;
  if(!(scroller instanceof Element))return;
  scroller.classList.add('is-scrolling');clearTimeout(scrollHideTimers.get(scroller));
  scrollHideTimers.set(scroller,setTimeout(()=>scroller.classList.remove('is-scrolling'),700));
}
function updateNoteSearchScrollbar(show=false){const list=qs('noteSearchResults'),sheet=qs('noteSearchSheet')?.querySelector('.note-search-sheet'),track=qs('noteSearchScrollbar'),thumb=track?.firstElementChild;if(!list||!sheet||!track||!thumb)return;const maxScroll=list.scrollHeight-list.clientHeight;if(list.clientHeight<1||maxScroll<1){track.hidden=true;track.classList.remove('visible');clearTimeout(noteSearchScrollbarTimer);return;}track.hidden=false;const listRect=list.getBoundingClientRect(),sheetRect=sheet.getBoundingClientRect(),thumbHeight=Math.max(24,Math.round(list.clientHeight*list.clientHeight/list.scrollHeight)),travel=Math.max(0,list.clientHeight-thumbHeight),offset=Math.round(list.scrollTop/maxScroll*travel);track.style.top=`${Math.round(listRect.top-sheetRect.top)}px`;track.style.right=`${Math.max(2,Math.round(sheetRect.right-listRect.right+2))}px`;track.style.height=`${list.clientHeight}px`;thumb.style.height=`${thumbHeight}px`;thumb.style.transform=`translateY(${offset}px)`;if(show){track.classList.add('visible');clearTimeout(noteSearchScrollbarTimer);noteSearchScrollbarTimer=setTimeout(()=>track.classList.remove('visible'),700);}}
function bindAutoHideScrollbars(){document.addEventListener('scroll',e=>revealAutoHideScrollbar(e.target),true);window.addEventListener('scroll',()=>revealAutoHideScrollbar(document.documentElement),{passive:true});const list=qs('noteSearchResults');list?.addEventListener('scroll',()=>updateNoteSearchScrollbar(true),{passive:true});window.addEventListener('resize',()=>updateNoteSearchScrollbar(),{passive:true});window.visualViewport?.addEventListener('resize',()=>updateNoteSearchScrollbar());}

function buildBoundary(left,right){
  const wrap=document.createElement('div');wrap.className='boundary-wrap';wrap.dataset.streamAt=String(right.start);wrap.dataset.streamKind='boundary';
  const b=document.createElement('button');b.type='button';b.className='boundary';b.dataset.rightId=right.id;b.innerHTML=`<span class="boundary-end-time" aria-label="${t('boundaryAria')}">${fmtTime(right.start)}</span><i class="boundary-line"></i>`;b.title=t('boundaryHelp');
  const editor=document.createElement('div');editor.className='range-inline boundary-inline';editor.hidden=true;editor.setAttribute('role','group');editor.setAttribute('aria-label',t('adjustBoundary'));
  b.onclick=e=>openBoundaryFromClick(e,right,b);
  wrap.append(editor,b);attachBoundaryDrag(b,right.id,right.start);return wrap;
}
let ignoreTouchBoundaryClick=false,touchClickResetTimer=null;
function openBoundaryFromClick(e,right,anchor){
  if(suppressBoundaryClick){suppressBoundaryClick=false;return;}
  if(e.pointerType==='touch'||ignoreTouchBoundaryClick)return;
  openBoundary(right,anchor);
}
function attachBoundaryDrag(el,rightId,startAt){
  let startY=0,candidate=startAt,dragging=false,pointerId=null,touchId=null,touchStartX=0,touchStartY=0,touchTimer=null,touchLongPressed=false,touchDragging=false;
  const clearTouchHold=()=>{clearTimeout(touchTimer);touchTimer=null;};
  const findTouch=(list,id)=>{for(let i=0;i<list.length;i++){const touch=list.item?list.item(i):list[i];if(touch?.identifier===id)return touch;}return null;};
  const resetTouchClickGuard=()=>{clearTimeout(touchClickResetTimer);touchClickResetTimer=setTimeout(()=>{ignoreTouchBoundaryClick=false;suppressBoundaryClick=false;},400);};
  const setEndLabel=time=>{const label=el.querySelector('.boundary-end-time');if(label)label.textContent=fmtTime(time);};
  const resetEndLabel=()=>setEndLabel(rangeById(rightId)?.start??startAt);
  const commitDrag=()=>{const snap=snapshotState();if(moveBoundary(rightId,candidate)){renderAll();undo(t('movedBoundary'),()=>{restoreSnapshot(snap);renderAll();});}else{resetEndLabel();toast(t('boundaryOutOfRange'));}};
  const cancelTouch=(suppressClick=true)=>{clearTouchHold();touchId=null;touchLongPressed=false;touchDragging=false;if(suppressClick){ignoreTouchBoundaryClick=true;resetTouchClickGuard();}else{ignoreTouchBoundaryClick=false;clearTimeout(touchClickResetTimer);}suppressBoundaryClick=false;};
  // Let ordinary touch movement scroll the page. Only after a stationary hold
  // do we cancel touchmove and take over the gesture for boundary dragging.
  el.addEventListener('touchstart',e=>{
    if(e.touches.length!==1||!e.target.closest('.boundary-line'))return;
    const touch=e.changedTouches[0];touchId=touch.identifier;touchStartX=touch.clientX;touchStartY=touch.clientY;candidate=startAt;touchLongPressed=false;touchDragging=false;ignoreTouchBoundaryClick=true;clearTimeout(touchClickResetTimer);
    touchTimer=setTimeout(()=>{if(touchId!==touch.identifier)return;touchLongPressed=true;suppressBoundaryClick=true;setEndLabel(candidate);pulseFeedback(10);},520);
  },{passive:true});
  el.addEventListener('touchmove',e=>{
    if(touchId===null)return;const touch=findTouch(e.changedTouches,touchId)||findTouch(e.touches,touchId);if(!touch)return;
    if(!touchLongPressed){if(Math.hypot(touch.clientX-touchStartX,touch.clientY-touchStartY)>9)cancelTouch(true);return;}
    if(e.cancelable)e.preventDefault();const dy=touch.clientY-touchStartY;if(Math.abs(dy)<8&&!touchDragging)return;touchDragging=true;const minutes=Math.round((dy/1.5)/5)*5;candidate=startAt+minutes*60000;setEndLabel(candidate);
  },{passive:false});
  el.addEventListener('touchend',e=>{
    if(touchId===null||!findTouch(e.changedTouches,touchId))return;clearTouchHold();
    if(touchLongPressed){suppressBoundaryClick=true;if(touchDragging)commitDrag();else{resetEndLabel();openBoundary(rangeById(rightId)||{id:rightId,start:startAt},el);}}
    cancelTouch(true);
  },{passive:true});
  el.addEventListener('touchcancel',()=>{resetEndLabel();cancelTouch(true);},{passive:true});
  el.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='mouse')return;pointerId=e.pointerId;startY=e.clientY;candidate=startAt;dragging=false;el.setPointerCapture?.(pointerId);
  });
  el.addEventListener('pointermove',e=>{
    if(pointerId!==e.pointerId)return;const dy=e.clientY-startY;if(Math.abs(dy)<8&&!dragging)return;dragging=true;suppressBoundaryClick=true;const minutes=Math.round((dy/1.5)/5)*5;candidate=startAt+minutes*60000;setEndLabel(candidate);
  });
  const finish=(e,cancelled=false)=>{if(pointerId!==e.pointerId)return;pointerId=null;el.releasePointerCapture?.(e.pointerId);if(!dragging)return;if(cancelled)resetEndLabel();else commitDrag();dragging=false;};
  el.addEventListener('pointerup',finish);
  el.addEventListener('pointercancel',e=>finish(e,true));
  el.addEventListener('contextmenu',e=>e.preventDefault());
}
function openBoundary(right,anchor){
  const at=fullRangeById(right.id)?.start??right.start,isRangeStart=anchor.matches?.('.range-start-edit'),host=isRangeStart?anchor.closest('.range'):anchor.closest('.boundary-wrap'),box=isRangeStart?host?.querySelector('.range-start-inline'):host?.querySelector('.boundary-inline');if(!box)return;
  if(boundaryContext?.anchor===anchor){closeBoundary();return;}closeBoundary();closeOtherPanels(box);host.classList.add('panel-on-top');box.className=`range-inline boundary-inline${isRangeStart?' range-start-inline':''}`;box.innerHTML=`<input class="timeline-time-input shared-picker-source" type="hidden" aria-label="${t('time')}" title="${t('boundaryDateHint')}">`;
  const input=box.querySelector('input'),before=snapshotState(),dayTs=dayStart(selectedDay),undoKey=`time:${right.id}:${uid('edit')}`;input.value=fmtTime(at);boundaryContext={rightId:right.id,at,originalAt:at,dayTs,host,box,input,before,undoKey};
  const commit=()=>{const ctx=boundaryContext;if(!ctx||ctx.input!==input)return;const value=input.value;if(!/^\d{2}:\d{2}$/.test(value))return false;const movedAt=timeOnDay(value,ctx.dayTs,ctx.at);if(!Number.isFinite(movedAt))return false;if(Math.abs(movedAt-ctx.at)<1000)return true;const ok=moveBoundary(ctx.rightId,movedAt);if(!ok){toast(t('cannotMoveBoundary'));return false;}const actualAt=rangeById(ctx.rightId)?.start;if(!Number.isFinite(actualAt))return false;ctx.at=actualAt;undo(t('timeChanged',{from:fmtTime(ctx.originalAt),to:fmtTime(actualAt)}),()=>restoreSnapshot(ctx.before),ctx.undoKey);refreshStreamTimeLabels();ctx.needsStreamRebuild=reassignVisiblePoints()||ctx.needsStreamRebuild;renderNow();renderStates();return true;};
  attachSharedDateTimePicker(input,{kind:'time',step:1});const pickerHost=input.__sharedPickerHost,trigger=anchor,positionAnchor=isRangeStart?anchor:anchor.querySelector('.boundary-end-time');pickerHost.classList.add('timeline-picker-field');input.__sharedPickerOptions.trigger=trigger;input.__sharedPickerOptions.positionAnchor=positionAnchor;input.__sharedPickerOptions.align=isRangeStart?'start':'after';input.__sharedPickerOptions.gap=isRangeStart?8:2;trigger.setAttribute('aria-haspopup','dialog');input.addEventListener('input',commit);input.addEventListener('change',commit);box.__flush=()=>{};boundaryContext.anchor=anchor;boundaryContext.flush=box.__flush;box.hidden=false;input.__sharedOpen();
}
function closeBoundary(){const ctx=boundaryContext;if(ctx?.box){ctx.input?.__sharedClose?.();ctx.flush?.();ctx.box.hidden=true;ctx.box.innerHTML='';ctx.host?.classList.remove('panel-on-top','time-editing');}boundaryContext=null;if(ctx?.needsStreamRebuild)renderStream(true);}
function refreshStreamTimeLabels(){const ranges=new Map(dayRanges(selectedDay).map(r=>[r.id,r]));document.querySelectorAll('.range[data-range-id]').forEach(el=>{const r=ranges.get(el.dataset.rangeId);if(!r)return;const duration=el.querySelector('.range-duration');if(duration)duration.textContent=fmtDur(r.end-r.start);const start=el.querySelector('.range-start-edit');if(start)start.textContent=fmtTime(r.start);});document.querySelectorAll('.boundary[data-right-id]').forEach(b=>{const r=ranges.get(b.dataset.rightId);if(r&&b.querySelector('span'))b.querySelector('span').textContent=fmtTime(r.start);});}
function reassignVisiblePoints(){
  const stream=qs('stream'),ranges=dayRanges(selectedDay);let needsRebuild=false;
  for(const point of pointsForDay(selectedDay)){
    const node=stream.querySelector(`.point-wrap[data-point-id="${CSS.escape(point.id)}"]`);if(!node){needsRebuild=true;continue;}
    node.dataset.pointAt=String(point.at);
    const owner=ranges.find(range=>point.at>=range.start&&point.at<range.end),loose=node.closest('.loose-point');
    if(owner){
      const list=stream.querySelector(`.range[data-range-id="${CSS.escape(owner.id)}"] .point-list`);if(!list){needsRebuild=true;continue;}
      if(node.parentElement!==list)list.appendChild(node);
      if(loose)loose.remove();
      const next=[...list.querySelectorAll('.point-wrap')].find(item=>item!==node&&Number(item.dataset.pointAt)>point.at);list.insertBefore(node,next||null);
    }else if(loose){loose.dataset.streamAt=String(point.at);}
    else{const wrapper=document.createElement('div');wrapper.className='loose-point';wrapper.dataset.streamAt=String(point.at);wrapper.dataset.streamKind='point';wrapper.appendChild(node);stream.appendChild(wrapper);}
  }
  for(const range of ranges){const el=stream.querySelector(`.range[data-range-id="${CSS.escape(range.id)}"]`);if(el)el.dataset.streamAt=String(range.start);}
  for(const boundary of stream.querySelectorAll('.boundary[data-right-id]')){const range=ranges.find(item=>item.id===boundary.dataset.rightId),wrap=boundary.closest('.boundary-wrap');if(range&&wrap)wrap.dataset.streamAt=String(range.start);}
  [...stream.children].sort((a,b)=>Number(a.dataset.streamAt||0)-Number(b.dataset.streamAt||0)||({boundary:0,point:1,range:2,now:3}[a.dataset.streamKind]??4)-({boundary:0,point:1,range:2,now:3}[b.dataset.streamKind]??4)).forEach(node=>stream.appendChild(node));
  return needsRebuild;
}
function finishNewStateDraft(){const input=qs('newStateName');if(input)input.value='';}

function performSwitch(id){
  const snap=snapshotState();if(!switchNow(id)){if(lastPersistError)showPersistError();else toast(currentStateId()===id?t('alreadyState',{state:stateName(id)}):t('cannotSwitch'));return;}pulseFeedback();selectedDay=dayStart(now());renderAll();undo(t('switchUndo',{state:stateName(id)}),()=>{restoreSnapshot(snap);renderAll();});
}

function setQuickPointType(type,{commit=true}={}){
  if(!['text','transaction','measurement'].includes(type))return;
  if(commit)quickNoteCommit?.();quickPointType=type;
  document.querySelectorAll('.point-type').forEach(button=>button.classList.toggle('active',button.dataset.pointType===type));
  document.querySelectorAll('.point-form').forEach(form=>form.hidden=form.dataset.pointForm!==type);
  qs('quickNoteHint').textContent=t(type==='text'?'quickNoteHint':'quickStructuredHint');
}
function scheduleQuickPointSave(){clearTimeout(quickNoteTimer);quickNoteTimer=setTimeout(()=>quickNoteCommit?.(),320);}
function quickPointDraft(){
  if(quickPointType==='text')return {text:qs('quickNoteInput').value.trim(),recordType:'text',data:null};
  if(quickPointType==='transaction'){
    const text=qs('quickTransactionTitle').value.trim(),amount=Number(qs('quickTransactionAmount').value);
    if(!text||!Number.isFinite(amount)||amount<=0)return null;
    const amountRow=qs('quickTransactionAmount').closest('.record-amount'),currency=amountRow.dataset.currency||'CNY',flowMinor=moneyToMinor(amount,currency);if(flowMinor===null)return null;
    const category=qs('quickTransactionCategory').value;
    if(transactionModel==='flow'){const outAccount=qs('quickTransactionOut').value.trim(),inAccount=qs('quickTransactionIn').value.trim();if(!outAccount||!inAccount)return null;return {text,recordType:'transaction',data:{outAccount,flowMinor,inAccount,tag:category,currency}};}
    const kind=document.querySelector('.record-kind.active')?.dataset.recordKind||'expense';
    return {text,recordType:'transaction',data:{outAccount:kind==='income'?INCOME_ACCOUNT:UNKNOWN_ACCOUNT,flowMinor,inAccount:kind==='income'?UNKNOWN_ACCOUNT:EXPENSE_ACCOUNT,tag:category,currency}};
  }
  const text=qs('quickMeasurementTitle').value.trim();
  const rawValue=qs('quickMeasurementValue').value.trim(),value=Number(rawValue),unit=qs('quickMeasurementUnit').value;
  if(!text||!rawValue||!Number.isFinite(value)||value<0)return null;
  const preset=document.querySelector('.measure-preset.active');if(!preset)return null;
  return {text,recordType:'measurement',data:{value,unit,presetId:preset.dataset.measureId}};
}
function openQuickNote(type='text'){
  const panel=qs('noteComposer');closeOtherPanels(panel);qs('quickToolsPanel').hidden=false;qs('quickToolsToggle').setAttribute('aria-expanded','true');updateQuickToolsPosition();quickNotePointId=null;quickNoteBefore=snapshotState();quickNoteUndoKey=`quick-note:${uid('edit')}`;quickNoteAt=now();quickPointType=type;
  qs('quickNoteInput').value='';qs('quickTransactionAmount').value='';syncAmountCurrency(qs('quickTransactionAmount').closest('.record-amount'),'CNY');qs('quickTransactionTitle').value='';qs('quickTransactionOut').value='wallet';qs('quickTransactionIn').value=EXPENSE_ACCOUNT;qs('quickTransactionCategory').value=recordPresets.categories[0]||'';qs('quickMeasurementValue').value='';qs('quickMeasurementTitle').value='';qs('quickMeasurementUnit').value='';document.querySelectorAll('.record-kind').forEach(button=>button.classList.toggle('active',button.dataset.recordKind==='expense'));const measureDefault=recordPresets.measurements.find(x=>x.name==='water')||recordPresets.measurements[0];if(measureDefault)chooseMeasurementPreset(measureDefault.id);setTransactionModel(transactionModel);renderQuickTransactionChoices();setQuickPointType(type,{commit:false});
  panel.hidden=false;revealPanel(panel);let lastSig='';
  const commit=({refresh=true}={})=>{
    clearTimeout(quickNoteTimer);quickNoteTimer=null;const draft=quickPointDraft(),at=quickNoteAt;
    if(!draft){qs('quickNoteHint').textContent=t('quickIncompleteHint');return true;}
    const {text,recordType,data}=draft,sig=JSON.stringify([text,recordType,data]);if(sig===lastSig)return true;
    if(recordType==='text'&&!text){if(quickNotePointId){const id=quickNotePointId;if(!autoSaveMutation(quickNoteUndoKey,t('eraseNote'),quickNoteBefore,()=>deletePoint(id)))return false;quickNotePointId=null;if(refresh)renderStream(true);}lastSig=sig;return true;}
    const ok=autoSaveMutation(quickNoteUndoKey,t('pointRecordUndo',{text:text.slice(0,18)}),quickNoteBefore,()=>{
      if(quickNotePointId)return updatePoint(quickNotePointId,{text,at,recordType,data});
      const id=addPoint(text,at,{recordType,data});if(!id)return false;quickNotePointId=id;return true;
    });
    if(ok){lastSig=sig;if(dayKey(selectedDay)!==dayKey(now())){selectedDay=dayStart(now());renderDays();}if(refresh)renderStream(true);}
    return ok;
  };
  quickNoteCommit=commit;panel.__flush=commit;
  qs('quickNoteInput').focus({preventScroll:true});
}
function closeQuickNote({refresh=true}={}){
  quickNoteCommit?.({refresh});clearTimeout(quickNoteTimer);quickNoteTimer=null;const hadPoint=!!quickNotePointId;qs('noteComposer').hidden=true;
  ['quickNoteInput','quickTransactionAmount','quickTransactionTitle','quickMeasurementValue','quickMeasurementTitle'].forEach(id=>{const field=qs(id);if(field)field.value='';});
  quickNotePointId=null;quickNoteCommit=null;quickNoteBefore=null;quickNoteUndoKey=null;if(!refresh&&hadPoint)quickNoteNeedsStreamRender=true;
}

function renderSettings(){
  setTransactionModel(transactionModel);
  renderPresetSettings();let savedTab='states';try{savedTab=localStorage.getItem('life_trace_settings_tab')||'states';}catch(_){}setSettingsTab(savedTab);
  const newColor=qs('newStateColor');if(newColor)newColor.value=PALETTE[state.states.length%PALETTE.length];fitChipInput(qs('newStateName'),7,14);
  const box=qs('stateSettings');box.innerHTML='';
  state.states.filter(s=>s.locked||!s.archived).forEach(s=>{
    const row=document.createElement('div');row.className='state-setting'+(s.locked?' locked':'');row.dataset.stateId=s.id;
    if(s.locked){
      row.innerHTML=`<span class="state-swatch" style="--swatch:${esc(s.color)}" aria-hidden="true"></span><span class="state-name-static">${esc(stateName(s.id))}</span>`;
    }else{
      const visibleName=stateName(s.id);
      row.innerHTML=`<input type="color" aria-label="${esc(t('colorFor',{state:visibleName}))}" value="${esc(s.color)}"><input type="text" aria-label="${t('stateName')}" value="${esc(visibleName)}"><button class="state-remove" type="button" aria-label="${esc(t('removeStateShortcut',{state:visibleName}))}" title="${esc(t('removeStateShortcut',{state:visibleName}))}">×</button>`;
      const color=row.querySelector('input[type=color]'),name=row.querySelector('input[type=text]'),before=snapshotState(),key=`state-edit:${s.id}:${uid('edit')}`;fitChipInput(name,2,12);let timer=null,nameTouched=false;
      const commit=()=>{clearTimeout(timer);timer=null;const nextName=nameTouched?(name.value.trim()||s.name):s.name,nextColor=color.value;if(nextName===s.name&&nextColor===s.color)return true;return autoSaveMutation(key,t('stateColorChanged',{before:visibleName,after:nextName}),before,()=>transact(()=>{const target=stateById(s.id);if(!target)return false;target.name=nextName;target.color=nextColor;return true;}),()=>{renderNow();renderStates();document.querySelectorAll('.range-state').forEach(el=>{if(el.dataset.stateId===s.id)el.textContent=stateName(s.id);});});};
      name.addEventListener('input',()=>{nameTouched=true;clearTimeout(timer);timer=setTimeout(commit,320);});color.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(commit,320);});[name,color].forEach(input=>{input.addEventListener('change',commit);input.addEventListener('blur',commit);input.__flush=commit;});row.__flush=commit;
      row.querySelector('.state-remove').onclick=()=>{const snap=snapshotState();if(!archiveState(s.id,true)){showPersistError();return;}renderSettings();renderAll();undo(t('stateRemovedFromQuickSwitch',{state:visibleName}),()=>{restoreSnapshot(snap);renderSettings();renderAll();});};
    }
    box.appendChild(row);
  });
  renderSyncConflicts();
  renderMacSyncStatus();
}

function renderSyncConflicts(){
  const box=qs('syncConflicts');if(!box)return;
  const conflicts=state.sync?.conflicts||[];box.hidden=!conflicts.length;box.innerHTML='';if(!conflicts.length)return;
  const title=document.createElement('div');title.className='sync-conflict-title';title.textContent=t('syncConflictCount',{count:conflicts.length});box.appendChild(title);
  if(conflicts.length>1){const batch=document.createElement('div');batch.className='sync-conflict-batch-actions';for(const [label,choice,confirmKey] of [[t('syncKeepAllLocal'),'local','syncKeepAllConfirm'],[t('syncUseAllIncoming'),'incoming','syncUseAllConfirm']]){const button=document.createElement('button');button.type='button';button.textContent=label;button.onclick=()=>{if(!confirm(t(confirmKey,{count:conflicts.length})))return;if(!window.LifeTraceSync?.resolveConflicts(choice)){showPersistError();return;}renderAll();renderSettings();};batch.appendChild(button);}box.appendChild(batch);}
  for(const conflict of conflicts){
    const kind=conflict.kind||conflict.op?.kind||'event',row=document.createElement('section');row.className='sync-conflict-row';
    const header=document.createElement('div');header.className='sync-conflict-kind';header.textContent=t({point:'syncPointConflict',event:'syncEventConflict',state:'syncStateConflict',plan:'syncPlanConflict',rangeNote:'syncRangeNoteConflict'}[kind]||'syncConflictTitle');row.appendChild(header);
    const versions=document.createElement('div');versions.className='sync-conflict-versions';
    const normalizedExisting=conflict.existing?.payload!==undefined?conflict.existing:{kind:'event',id:conflict.existing?.id||conflict.op?.entityId,payload:conflict.existing||null};
    const imported={kind, id:conflict.op?.entityId, payload:conflict.op?.action==='delete'?null:conflict.op?.payload};
    const labelFor=(snapshot)=>{
      if(!snapshot?.payload)return t('syncVersionDeleted');const payload=snapshot.payload;
      if(snapshot.kind==='point'){
        const details=[fmtTime(payload.at),payload.text||''];
        if(payload.recordType==='transaction'&&Number.isFinite(payload.data?.flowMinor))details.push(formatMoney(payload.data.flowMinor,payload.data.currency));
        if(payload.recordType==='measurement'&&payload.data)details.push(`${payload.data.value}${payload.data.unit||''}`);
        return details.filter(Boolean).join(' · ');
      }
      if(snapshot.kind==='event')return `${fmtTime(payload.at)} · ${payload.type==='switch'?stateName(payload.stateId):t('unrecorded')}`;
      if(snapshot.kind==='state')return `${payload.name||stateName(payload.id)} · ${payload.color||''}`;
      if(snapshot.kind==='plan')return `${new Date(payload.at).toLocaleString()} · ${payload.text||''}`;
      return String(payload||t('syncVersionEmpty'));
    };
    for(const [snapshot,key] of [[normalizedExisting,'syncLocalVersion'],[imported,'syncIncomingVersion']]){
      const item=document.createElement('div');item.className='sync-conflict-version';const name=document.createElement('strong');name.textContent=t(key);const value=document.createElement('span');value.textContent=labelFor(snapshot);item.append(name,value);versions.appendChild(item);
    }
    row.appendChild(versions);
    const actions=document.createElement('div');actions.className='sync-conflict-actions';
    const choices=[[t('syncKeepLocal'),'local'],[t('syncUseIncoming'),'incoming']];if(kind==='point'&&normalizedExisting.payload&&imported.payload)choices.push([t('syncKeepBoth'),'both']);
    for(const [label,choice] of choices){const button=document.createElement('button');button.type='button';button.textContent=label;button.onclick=()=>{if(!resolveSyncConflict(conflict.id,choice)){showPersistError();return;}renderAll();renderSettings();};actions.appendChild(button);}
    row.appendChild(actions);
    box.appendChild(row);
  }
}

function addNewState(){
  const input=qs('newStateName'),name=input.value.trim();
  if(!name){input.focus({preventScroll:true});return;}
  const existing=state.states.find(s=>s.name.trim().toLocaleLowerCase()===name.toLocaleLowerCase());
  if(existing){if(!existing.archived){toast(t('stateExists'));input.focus({preventScroll:true});return;}const before=snapshotState();if(!archiveState(existing.id,false)){showPersistError();return;}input.value='';renderSettings();renderStates();undo(t('stateRestoredToQuickSwitch',{state:stateName(existing.id)}),()=>{restoreSnapshot(before);renderSettings();renderAll();});return;}
  const before=snapshotState(),id=uid('st'),color=qs('newStateColor')?.value||PALETTE[state.states.length%PALETTE.length];
  if(!transact(()=>{state.states.push({id,name,color,locked:false,archived:false});return true;})){showPersistError();return;}
  input.value='';renderSettings();renderStates();undo(t('stateCreated',{state:name}),()=>{restoreSnapshot(before);renderSettings();renderAll();});input.focus({preventScroll:true});
}
