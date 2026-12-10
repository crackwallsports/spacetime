"use strict";

const SYNC_FORMAT="life-trace-increment";
const SYNC_SCHEMA_VERSION=3;

function freshSyncMeta(){return {deviceId:uid('device'),nextSeq:1,peerDeviceId:null,receivedThrough:{},acknowledgedThrough:{},outbox:[],conflicts:[]};}
function ensureSyncMeta(target=state){
  if(!target.sync||typeof target.sync!=='object')target.sync=freshSyncMeta();
  const s=target.sync;
  if(typeof s.deviceId!=='string'||!s.deviceId)s.deviceId=uid('device');
  if(!Number.isSafeInteger(s.nextSeq)||s.nextSeq<1)s.nextSeq=1;
  if(!s.receivedThrough||typeof s.receivedThrough!=='object')s.receivedThrough={};
  if(!s.acknowledgedThrough||typeof s.acknowledgedThrough!=='object')s.acknowledgedThrough={};
  if(!Array.isArray(s.outbox))s.outbox=[];
  if(!Array.isArray(s.conflicts))s.conflicts=[];
  return s;
}
function canonicalSyncValue(value){
  if(Array.isArray(value))return value.map(canonicalSyncValue);
  if(!value||typeof value!=='object')return value;
  return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonicalSyncValue(value[k])]));
}
function syncEqual(a,b){return JSON.stringify(canonicalSyncValue(a))===JSON.stringify(canonicalSyncValue(b));}
function syncEntityMap(items){return new Map((items||[]).map(item=>[String(item.id),item]));}
function syncEntityKey(kind,id){return `${kind}:${id}`;}
function syncEntitySnapshot(kind,id){
  let payload=null;
  if(kind==='rangeNote')payload=Object.prototype.hasOwnProperty.call(state.rangeNotes||{},id)?state.rangeNotes[id]:null;
  else payload=(state[{state:'states',event:'events',point:'points',plan:'plans'}[kind]]||[]).find(item=>String(item.id)===String(id))||null;
  return {kind,id:String(id),payload:deepClone(payload)};
}
function syncOperationMatchesCurrent(op){
  const current=syncEntitySnapshot(op.kind,op.entityId).payload;
  if(op.action==='delete')return current===null;
  return syncEqual(current,op.kind==='rangeNote'?String(op.payload||''):op.payload);
}
function latestSyncOperations(operations){
  const latest=new Map();for(const op of operations)latest.set(syncEntityKey(op.kind,op.entityId),op);
  return [...latest.values()].sort((a,b)=>a.seq-b.seq);
}
function pendingLocalSyncKeys(meta,peerAck){return new Set((meta.outbox||[]).filter(op=>op.seq>peerAck).map(op=>syncEntityKey(op.kind,op.entityId)));}
function addSyncConflict(op,sourceDeviceId,conflictType='concurrent-edit',existing=syncEntitySnapshot(op.kind,op.entityId),localOps=[]){
  const conflicts=ensureSyncMeta().conflicts;
  let item=conflicts.find(c=>c.sourceDeviceId===sourceDeviceId&&c.kind===op.kind&&String(c.op?.entityId)===String(op.entityId)&&c.conflictType===conflictType&&String(c.existing?.id??c.op?.entityId)===String(existing?.id??op.entityId));
  if(item){item.op=deepClone(op);item.existing=deepClone(existing);if(localOps.length)item.localOps=deepClone(localOps);item.updatedAt=new Date().toISOString();}
  else conflicts.push({id:uid('conflict'),sourceDeviceId,kind:op.kind,conflictType,op:deepClone(op),existing:deepClone(existing),localOps:deepClone(localOps),createdAt:new Date().toISOString()});
  return item||conflicts[conflicts.length-1];
}
function syncChanges(before,after){
  const changes=[];
  for(const [field,kind] of [['states','state'],['events','event'],['points','point'],['plans','plan']]){
    const a=syncEntityMap(before[field]),b=syncEntityMap(after[field]);
    for(const [id,item] of b)if(!a.has(id)||!syncEqual(a.get(id),item))changes.push({kind,action:'put',entityId:id,payload:deepClone(item)});
    for(const id of a.keys())if(!b.has(id))changes.push({kind,action:'delete',entityId:id});
  }
  const a=before.rangeNotes||{},b=after.rangeNotes||{};
  for(const id of new Set([...Object.keys(a),...Object.keys(b)]))if((a[id]||'')!==(b[id]||''))changes.push({kind:'rangeNote',action:b[id]?'put':'delete',entityId:id,payload:b[id]||null});
  return changes;
}
function appendSyncChange(meta,change){
  const seq=meta.nextSeq++;
  meta.outbox.push({opId:`${meta.deviceId}:${seq}`,seq,...change});
}
function recordLocalSyncChanges(before,after){
  if(!before||!after)return;
  const meta=ensureSyncMeta(after);
  for(const change of syncChanges(before,after))appendSyncChange(meta,change);
  renderMacSyncStatus();
}
function initializeSync(){
  ensureSyncMeta(state);
  if(!localStorage.getItem('life_trace_sync_initialized')){
    // Existing history is the local baseline; only later mutations enter the outbox.
    localStorage.setItem('life_trace_sync_initialized','1');
  }
  writeStoredState(state);
  window.LifeTraceSync={
    deviceId:()=>ensureSyncMeta().deviceId,
    buildBundle:buildIncrementalBundle,
    preview:previewIncrementalBundle,
    importBundle:importIncrementalBundle,
    showMacImportPrompt:showMacImportPrompt,
    resolveConflict:resolveSyncConflict,
    resolveConflicts:resolveSyncConflicts,
    publishMacBundle:publishMacIncrementalBundle,
    syncStatus:syncStatus
  };
  window.LifeTraceMac={
    switchState:(id)=>performSwitch(id),
    stop:()=>{const before=snapshotState();if(!stopRecording())return false;renderAll();undo(t('stopDone'),()=>{restoreSnapshot(before);renderAll();});return true;},
    addPoint:(text)=>{const value=String(text||'').trim();if(!value)return false;const before=snapshotState(),id=addPoint(value,now());if(id){renderAll();undo(t('pointNoteUndo',{text:value.slice(0,18)}),()=>{restoreSnapshot(before);renderAll();});}return !!id;},
    openPointCapture:()=>{if(qs('noteComposer').hidden)openQuickNote();return true;},
    openStatePicker:()=>{if(qs('quickToolsPanel').hidden)qs('quickToolsToggle').click();return true;},
    requestSync:()=>{window.webkit?.messageHandlers?.lifeTraceSync?.postMessage({type:'sync-now'});return true;},
    chooseSyncFolder:()=>{window.webkit?.messageHandlers?.lifeTraceSync?.postMessage({type:'choose-sync-folder'});return true;},
    setSyncResult:(message)=>{window.__macSyncLastResult=String(message||'');renderMacSyncStatus();return true;},
    refresh:()=>{renderAll();renderMacSyncStatus();return true;}
  };
  renderMacSyncStatus();
}
function buildIncrementalBundle(){
  const meta=ensureSyncMeta(),peer=meta.peerDeviceId,ack=peer?(Number(meta.acknowledgedThrough[peer])||0):0;
  const operations=meta.outbox.filter(op=>op.seq>ack).map(deepClone);
  const acknowledgements={...meta.receivedThrough};
  const fromSeq=operations.length?operations[0].seq:ack+1,throughSeq=operations.length?operations[operations.length-1].seq:ack;
  return {format:SYNC_FORMAT,schemaVersion:SYNC_SCHEMA_VERSION,app:'Life Trace',sourceDeviceId:meta.deviceId,sourceSequence:{from:fromSeq,through:throughSeq},acknowledgements,createdAt:new Date().toISOString(),operations};
}
function bundleError(bundle){
  // Schema 1 was used by V4.5.x for plain-text Point increments. Its
  // operation shape is unchanged, so newer apps can safely import it while
  // continuing to export the current schema.
  if(!bundle||bundle.format!==SYNC_FORMAT||![1,2,SYNC_SCHEMA_VERSION].includes(bundle.schemaVersion))return 'format';
  if(typeof bundle.sourceDeviceId!=='string'||!bundle.sourceDeviceId||!Array.isArray(bundle.operations)||!bundle.sourceSequence)return 'invalid';
  if(bundle.sourceDeviceId===ensureSyncMeta().deviceId)return 'self';
  if(bundle.operations.some(op=>!Number.isSafeInteger(op.seq)||typeof op.opId!=='string'||!['state','event','point','plan','rangeNote'].includes(op.kind)||!['put','delete'].includes(op.action)))return 'invalid';
  return null;
}
function previewIncrementalBundle(bundle){
  const error=bundleError(bundle);if(error)return {error};
  const meta=ensureSyncMeta(),received=Number(meta.receivedThrough[bundle.sourceDeviceId])||0;
  const operations=bundle.operations.filter(op=>op.seq>received);
  let events=0,points=0,states=0,plans=0,notes=0;
  for(const op of operations){
    if(op.kind==='event'&&op.action==='put'){
      events++;
    }else if(op.kind==='point')points++;
    else if(op.kind==='state')states++;
    else if(op.kind==='plan')plans++;
    else if(op.kind==='rangeNote')notes++;
  }
  const peerAck=Number(bundle.acknowledgements?.[meta.deviceId])||0,pending=pendingLocalSyncKeys(meta,peerAck),conflictKeys=new Set(),eventTimes=new Map(state.events.map(e=>[Number(e.at),String(e.id)]));
  for(const op of latestSyncOperations(operations)){
    const key=syncEntityKey(op.kind,op.entityId);
    if(pending.has(key)&&!syncOperationMatchesCurrent(op)){conflictKeys.add(key);continue;}
    if(op.kind==='event'&&op.action==='put'){
      const owner=eventTimes.get(Number(op.payload?.at));if(owner&&owner!==String(op.entityId))conflictKeys.add(`event-time:${owner}:${op.entityId}`);
      else eventTimes.set(Number(op.payload?.at),String(op.entityId));
    }else if(op.kind==='event'&&op.action==='delete'){
      for(const [at,id] of eventTimes)if(id===String(op.entityId))eventTimes.delete(at);
    }
  }
  return {error:null,sourceDeviceId:bundle.sourceDeviceId,operations,events,points,states,plans,notes,conflicts:conflictKeys.size,acknowledged:peerAck,alreadyReceived:operations.length===0};
}
function applySyncOperation(op,options={}){
  if(op.kind==='event'){
    const i=state.events.findIndex(x=>x.id===op.entityId);
    if(op.action==='delete'){if(i>=0){delete state.rangeNotes[op.entityId];state.events.splice(i,1);}return;}
    const existing=state.events.find(x=>x.id!==op.entityId&&x.at===op.payload?.at);
    if(existing&&!options.force){const localOps=(options.pendingOps||[]).filter(item=>item.kind==='event'&&String(item.entityId)===String(existing.id));addSyncConflict(op,options.sourceDeviceId,'event-time',syncEntitySnapshot('event',existing.id),localOps);return false;}
    if(i>=0)state.events[i]=deepClone(op.payload);else state.events.push(deepClone(op.payload));return;
  }
  if(op.kind==='point'){
    const i=state.points.findIndex(x=>x.id===op.entityId);
    if(op.action==='delete'){if(i>=0)state.points.splice(i,1);return;}
    if(i>=0)state.points[i]=deepClone(op.payload);else state.points.push(deepClone(op.payload));return;
  }
  if(op.kind==='state'){
    const i=state.states.findIndex(x=>x.id===op.entityId);
    if(op.action==='delete'){if(i>=0&&!state.states[i].locked)state.states.splice(i,1);return;}
    if(i>=0)state.states[i]=deepClone(op.payload);else state.states.push(deepClone(op.payload));return;
  }
  if(op.kind==='plan'){
    const i=state.plans.findIndex(x=>String(x.id)===String(op.entityId));
    if(op.action==='delete'){if(i>=0)state.plans.splice(i,1);return;}
    if(i>=0)state.plans[i]=deepClone(op.payload);else state.plans.push(deepClone(op.payload));return;
  }
  if(op.kind==='rangeNote'){
    if(op.action==='delete')delete state.rangeNotes[op.entityId];else state.rangeNotes[op.entityId]=String(op.payload||'');
  }
}
function importIncrementalBundle(bundle){
  const preview=previewIncrementalBundle(bundle);if(preview.error)return {ok:false,error:preview.error};
  let appliedCount=0;
  const applied=transact(()=>{
    const meta=ensureSyncMeta(),source=bundle.sourceDeviceId,current=Number(meta.receivedThrough[source])||0;
    meta.peerDeviceId=source;
    const peerAck=Number(bundle.acknowledgements?.[meta.deviceId])||0;
    meta.acknowledgedThrough[source]=Math.max(Number(meta.acknowledgedThrough[source])||0,peerAck);
    meta.outbox=meta.outbox.filter(op=>op.seq>meta.acknowledgedThrough[source]);
    const operations=bundle.operations.filter(x=>x.seq>current).sort((a,b)=>a.seq-b.seq),pendingOps=meta.outbox.filter(op=>op.seq>meta.acknowledgedThrough[source]),pending=pendingLocalSyncKeys(meta,meta.acknowledgedThrough[source]);
    let cursor=current;
    for(const op of operations){
      const key=syncEntityKey(op.kind,op.entityId);
      const unresolved=meta.conflicts.find(c=>c.sourceDeviceId===source&&c.kind===op.kind&&String(c.op?.entityId)===String(op.entityId));
      if(unresolved){
        if(syncOperationMatchesCurrent(op)){meta.conflicts=meta.conflicts.filter(c=>c.id!==unresolved.id);cursor=op.seq;appliedCount++;continue;}
        const localSeqs=(unresolved.localOps||[]).map(item=>Number(item.seq)||0),peerResolvedLocal=localSeqs.length&&Math.max(...localSeqs)<=peerAck&&!pending.has(key);
        if(!peerResolvedLocal)break;
        // The peer acknowledged our conflicting local operation and sent its
        // chosen version as a later operation. Skip this stale conflicting op;
        // the following resolution operations will converge the entity safely.
        meta.conflicts=meta.conflicts.filter(c=>c.id!==unresolved.id);
        cursor=op.seq;appliedCount++;continue;
      }
      if(pending.has(key)&&!syncOperationMatchesCurrent(op)){
        const localOps=pendingOps.filter(item=>syncEntityKey(item.kind,item.entityId)===key);
        addSyncConflict(op,source,'concurrent-edit',syncEntitySnapshot(op.kind,op.entityId),localOps);break;
      }
      const didApply=applySyncOperation(op,{sourceDeviceId:source,pendingOps});if(didApply===false)break;
      cursor=op.seq;appliedCount++;
    }
    meta.receivedThrough[source]=Math.max(current,cursor);
    return true;
  },{sync:false});
  if(!applied)return {ok:false,error:'storage'};
  return {ok:true,received:appliedCount,events:preview.events,points:preview.points,plans:preview.plans,conflicts:Math.max(preview.conflicts,state.sync.conflicts.length),alreadyReceived:preview.alreadyReceived,sourceDeviceId:bundle.sourceDeviceId,receivedThrough:state.sync.receivedThrough[bundle.sourceDeviceId]||0};
}
function appendCurrentSyncEntity(meta,kind,id){
  const current=syncEntitySnapshot(kind,id),action=current.payload===null?'delete':'put';
  appendSyncChange(meta,{kind,action,entityId:String(id),payload:action==='put'?deepClone(current.payload):null});
}
function applySyncConflictChoice(conflict,choice){
  const before=deepClone(state);
  const op=conflict.op,kind=conflict.kind||op.kind,existing=conflict.existing?.payload!==undefined?conflict.existing:{kind:'event',id:conflict.existing?.id||op.entityId,payload:conflict.existing||null},meta=ensureSyncMeta();
  if(choice===true)choice='incoming';else if(choice===false||!choice)choice='local';
  if(choice==='incoming'){
    if(conflict.conflictType==='event-time'&&existing.kind==='event'&&String(existing.id)!==String(op.entityId)){
      state.events=state.events.filter(e=>String(e.id)!==String(existing.id));delete state.rangeNotes[existing.id];
    }
    applySyncOperation(op,{force:true,sourceDeviceId:conflict.sourceDeviceId});
    recordLocalSyncChanges(before,state);
  }else if(choice==='both'&&kind==='point'&&op.action==='put'&&existing.payload){
    const copy={...deepClone(op.payload),id:uid('point')};state.points.push(copy);
    appendCurrentSyncEntity(meta,'point',op.entityId);
    recordLocalSyncChanges(before,state);
  }else{
    if(conflict.conflictType==='event-time'&&String(existing.id)!==String(op.entityId))appendSyncChange(meta,{kind:'event',action:'delete',entityId:String(op.entityId)});
    appendCurrentSyncEntity(meta,kind,kind==='event'&&conflict.conflictType==='event-time'?existing.id:op.entityId);
  }
  state.sync.conflicts=state.sync.conflicts.filter(c=>c.id!==conflict.id&&c.op?.opId!==op.opId);
  if(conflict.sourceDeviceId)state.sync.receivedThrough[conflict.sourceDeviceId]=Math.max(Number(state.sync.receivedThrough[conflict.sourceDeviceId])||0,Number(op.seq)||0);
}
function resolveSyncConflict(conflictId,choice){
  const before=deepClone(state),conflict=state.sync.conflicts.find(c=>c.id===conflictId);if(!conflict)return false;
  applySyncConflictChoice(conflict,choice);
  normalizeState();
  if(!writeStoredState(state)){state=before;return false;}
  return true;
}
function resolveSyncConflicts(choice){
  const before=deepClone(state),conflicts=deepClone(state.sync?.conflicts||[]);if(!conflicts.length)return true;
  for(const conflict of conflicts)applySyncConflictChoice(conflict,choice);
  normalizeState();
  if(!writeStoredState(state)){state=before;return false;}
  return true;
}
function syncStatus(){
  const meta=ensureSyncMeta(),peer=meta.peerDeviceId;
  return {deviceId:meta.deviceId,peerDeviceId:peer,pending:meta.outbox.filter(op=>op.seq>(peer?(Number(meta.acknowledgedThrough[peer])||0):0)).length,conflicts:state.sync?.conflicts?.length||0,receivedThrough:peer?(Number(meta.receivedThrough[peer])||0):0,acknowledgedThrough:peer?(Number(meta.acknowledgedThrough[peer])||0):0};
}
function renderMacSyncStatus(){
  const section=document.getElementById('macSyncSection');if(!section)return;
  const available=!!window.webkit?.messageHandlers?.lifeTraceSync;section.hidden=!available;if(!available)return;
  const result=document.getElementById('macSyncResult');if(result)result.textContent=window.__macSyncLastResult||t('macSyncNotChecked');
  const status=syncStatus(),pending=document.getElementById('macSyncPending'),conflicts=document.getElementById('macSyncConflicts');
  if(pending)pending.textContent=t('macSyncPending',{count:status.pending});if(conflicts)conflicts.textContent=t('macSyncConflicts',{count:status.conflicts});
}
function downloadIncrementalBundle(){
  const bundle=buildIncrementalBundle(),blob=new Blob([JSON.stringify(bundle,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='iPhone增量.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return bundle;
}
function publishMacIncrementalBundle(){
  const bundle=buildIncrementalBundle();
  if(typeof window!=='undefined'&&window.webkit?.messageHandlers?.lifeTraceSync)window.webkit.messageHandlers.lifeTraceSync.postMessage({type:'write-increment',bundle});
  return bundle;
}
function showMacImportPrompt(bundle,token){
  const preview=previewIncrementalBundle(bundle);
  if(preview.error||preview.alreadyReceived)return false;
  const existing=document.getElementById('macImportPrompt');
  if(existing){if(existing.dataset.token===token)return true;existing.remove();}
  const overlay=document.createElement('div');overlay.id='macImportPrompt';overlay.className='mac-import-backdrop';overlay.dataset.token=token;overlay.setAttribute('role','presentation');
  const dialog=document.createElement('section');dialog.className='mac-import-card';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','macImportTitle');
  dialog.innerHTML=`<div class="mac-import-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 16V4m0 0L7 9m5-5 5 5M5 14v5h14v-5"/></svg></div><div class="mac-import-copy"><div class="mac-import-eyebrow">${esc(t('macImportEyebrow'))}</div><h2 id="macImportTitle">${esc(t('macImportTitle'))}</h2><p>${esc(t('macImportDescription'))}</p></div><div class="mac-import-counts"><div><strong>${preview.events}</strong><span>${esc(t('macImportEvents'))}</span></div><div><strong>${preview.points}</strong><span>Point</span></div><div><strong>${preview.plans}</strong><span>${esc(t('macImportPlans'))}</span></div><div><strong>${preview.notes}</strong><span>${esc(t('macImportNotes'))}</span></div></div>${preview.conflicts?`<p class="mac-import-conflict">${esc(t('macImportConflict',{count:preview.conflicts}))}</p>`:''}<div class="mac-import-hint">${esc(t('macImportLaterHint'))}</div><div class="mac-import-actions"><button type="button" class="mac-import-later">${esc(t('macImportLater'))}</button><button type="button" class="mac-import-merge">${esc(t('macImportMerge'))}</button></div><div class="mac-import-status" aria-live="polite"></div>`;
  overlay.append(dialog);document.body.append(overlay);
  const post=(type,status)=>{if(window.webkit?.messageHandlers?.lifeTraceSync)window.webkit.messageHandlers.lifeTraceSync.postMessage({type,token,status});};
  const dismiss=()=>{overlay.remove();post('defer-import',t('macImportDeferredStatus'));};
  dialog.querySelector('.mac-import-later').onclick=dismiss;
  overlay.addEventListener('click',e=>{if(e.target===overlay)dismiss();});
  dialog.querySelector('.mac-import-merge').onclick=()=>{
    const button=dialog.querySelector('.mac-import-merge'),status=dialog.querySelector('.mac-import-status');button.disabled=true;dialog.querySelector('.mac-import-later').disabled=true;status.textContent=t('macImportWorking');
    const result=importIncrementalBundle(bundle);
    if(!result.ok){button.disabled=false;dialog.querySelector('.mac-import-later').disabled=false;status.textContent=t('macImportFailed');return;}
    window.LifeTraceMac?.refresh();status.textContent=t('macImportDone',{count:result.received});post('import-complete',t('macImportDone',{count:result.received}));
    setTimeout(()=>overlay.remove(),850);
  };
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();dismiss();}});
  dialog.querySelector('.mac-import-merge').focus();
  return true;
}
initializeSync();
