"use strict";

let swipeStart=null,wheelGestureActive=false,wheelDisplacement=0,wheelEndTimer=0;

function closeSheet(id){const sheet=qs(id);for(const input of sheet.querySelectorAll('input,textarea'))if(input.__flush?.()===false)return false;sheet.hidden=true;if(id==='noteSearchSheet')setSearchScrollLock(false);if(id==='settingsSheet')finishNewStateDraft();return true;}
function anyEditorOpen(){return !!document.querySelector('.sheet-backdrop:not([hidden]),.plan-confirm-backdrop:not([hidden]),.future-editor-popover:not([hidden]),.currency-picker-popover:not([hidden]),.shared-date-time-popover:not([hidden]),.plan-repeat-menu:not([hidden]),.quick-tools-panel:not([hidden]),.note-composer:not([hidden]),.range-inline:not([hidden]),.range-actions-popover:not([hidden]),.point-inline:not([hidden]),.boundary-inline:not([hidden]),.history-picker:not([hidden]),.undo-history:not([hidden])');}

function bind(){
  bindAutoHideScrollbars();
  installNoteExpandControl(qs('quickNoteInput'));
  installNoteExpandControl(qs('planText'));
  const ignoredSwipeTarget='button,input,textarea,select,[contenteditable="true"],.boundary,.range-start-edit,.boundary-inline,.range-actions-popover,.point-inline,.note-composer,.currency-picker-popover,.shared-date-time-popover,.future-editor-popover,.plan-confirm-backdrop';
  streamSection?.addEventListener('pointerdown',event=>{if(event.pointerType!=='touch'||!event.isPrimary||event.target.closest(ignoredSwipeTarget))return;swipeStart={x:event.clientX,y:event.clientY,id:event.pointerId,dragging:false};try{streamSection.setPointerCapture(event.pointerId);}catch(_){}});
  streamSection?.addEventListener('pointermove',event=>{if(!swipeStart||event.pointerId!==swipeStart.id)return;const dx=event.clientX-swipeStart.x,dy=event.clientY-swipeStart.y,ax=Math.abs(dx),ay=Math.abs(dy),intentThreshold=12;if(!swipeStart.dragging&&ay>=intentThreshold&&ay>ax*1.15){swipeStart=null;return;}if(ax<intentThreshold||ax<ay*1.2)return;if(!swipeStart.dragging&&!timelinePagerStart()){swipeStart=null;return;}swipeStart.dragging=true;if(event.cancelable)event.preventDefault();timelinePagerMove(dx);},{passive:false});
  streamSection?.addEventListener('pointerup',event=>{if(!swipeStart||event.pointerId!==swipeStart.id)return;const dragging=swipeStart.dragging;swipeStart=null;if(dragging)timelinePagerEnd();});
  streamSection?.addEventListener('pointercancel',event=>{if(!swipeStart||event.pointerId!==swipeStart.id)return;const dragging=swipeStart.dragging;swipeStart=null;if(dragging)timelinePagerCancel();});
  streamSection?.addEventListener('lostpointercapture',event=>{if(!swipeStart||event.pointerId!==swipeStart.id)return;const dragging=swipeStart.dragging;swipeStart=null;if(dragging)timelinePagerCancel();});
  streamSection?.addEventListener('wheel',event=>{if(window.__lifeTraceNativePager)return;const scale=event.deltaMode===WheelEvent.DOM_DELTA_LINE?16:event.deltaMode===WheelEvent.DOM_DELTA_PAGE?innerWidth:1,dx=-event.deltaX*scale,dy=event.deltaY*scale;if(Math.abs(dx)<0.5||Math.abs(dx)<Math.abs(dy)*1.2)return;if(event.target.closest('input,textarea,select,[contenteditable="true"],.boundary-inline,.range-actions-popover,.point-inline,.note-composer,.shared-date-time-popover,.future-editor-popover,.plan-confirm-backdrop'))return;if(!wheelGestureActive){wheelGestureActive=true;wheelDisplacement=0;if(!timelinePagerStart()){wheelGestureActive=false;return;}}event.preventDefault();wheelDisplacement+=dx;timelinePagerMove(wheelDisplacement);clearTimeout(wheelEndTimer);wheelEndTimer=setTimeout(()=>{timelinePagerEnd();wheelGestureActive=false;wheelDisplacement=0;},180);},{passive:false});
  attachCurrencyPicker(qs('quickTransactionAmount').closest('.record-amount'),'CNY',()=>quickNoteCommit?.());
  installNumberAdjustControls(document);
  document.body.append(qs('futureEditorPopover'));
  bindSettingsSheetDrag();
  qs('noteSearchTrigger').onclick=openNoteSearch;
  qs('quickSearchBtn').onclick=openNoteSearch;
  qs('noteSearchClose').onclick=()=>closeSheet('noteSearchSheet');
  qs('noteSearchInput').addEventListener('input',e=>{if(!e.isComposing)scheduleNoteSearchResults();});
  qs('noteSearchInput').addEventListener('compositionend',scheduleNoteSearchResults);
  qs('noteSearchInput').addEventListener('keydown',e=>{if(e.key==='Enter'){const first=qs('noteSearchResults').querySelector('.note-search-result');if(first){e.preventDefault();first.click();}}else if(e.key==='ArrowDown'){const first=qs('noteSearchResults').querySelector('.note-search-result');if(first){e.preventDefault();first.focus();}}});
  qs('noteSearchResults').addEventListener('keydown',e=>{if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;const list=qs('noteSearchResults'),items=[...list.querySelectorAll('.note-search-result')],index=items.indexOf(document.activeElement);if(e.key==='ArrowUp'&&index===0){e.preventDefault();qs('noteSearchInput').focus();return;}const next=e.key==='Home'?0:e.key==='End'?items.length-1:e.key==='ArrowDown'?Math.min(items.length-1,index+1):Math.max(0,index-1);if(items[next]){e.preventDefault();items[next].focus();}});
  qs('quickToolsToggle').onclick=()=>{const panel=qs('quickToolsPanel');if(panel.hidden){closeOtherPanels(panel);panel.hidden=false;qs('quickToolsToggle').setAttribute('aria-expanded','true');updateQuickToolsPosition();revealPanel(panel);}else closeTimelinePanel(panel);};
  qs('backToTop').onclick=()=>qs('stream').scrollTo({top:0,behavior:'smooth'});
  qs('undoHistoryTrigger').onclick=()=>{const panel=qs('undoHistory');if(panel.hidden){closeOtherPanels(panel);renderUndoHistory();panel.hidden=false;positionUndoHistory();}else panel.hidden=true;};
  qs('undoLatest').onclick=()=>{if(!qs('noteComposer').hidden)closeQuickNote();performUndo(undoStack.length-1);};
  qs('undoRedoAction').onclick=performRedo;
  qs('undoHistoryClose').onclick=()=>qs('undoHistory').hidden=true;
  qs('settingsBtn').onclick=()=>{const panel=qs('settingsSheet');closeOtherPanels(panel);renderSettings();panel.hidden=false;};
  qs('quickSettingsBtn').onclick=()=>{const panel=qs('settingsSheet');closeOtherPanels(panel);renderSettings();panel.hidden=false;};
  qs('macSyncNow').onclick=()=>window.LifeTraceMac?.requestSync();
  qs('macSyncFolder').onclick=()=>window.LifeTraceMac?.chooseSyncFolder();
  qs('localeZh').onclick=()=>setUiLocale('zh-CN');
  qs('localeEn').onclick=()=>setUiLocale('en');
  qs('transactionModelIncomeExpense').onclick=()=>setTransactionModel('income-expense');
  qs('transactionModelFlow').onclick=()=>setTransactionModel('flow');
  document.querySelectorAll('[data-close-sheet]').forEach(b=>b.onclick=()=>closeSheet(b.dataset.closeSheet));
  document.querySelectorAll('.sheet-backdrop').forEach(bg=>bg.addEventListener('click',e=>{if(e.target===bg)closeSheet(bg.id);}));
  document.addEventListener('pointerdown',rememberOutsidePanelPointer,true);
  document.addEventListener('pointerdown',closeSharedPickerOnOutsidePointer,true);
  document.addEventListener('pointerdown',closeCurrencyPickerOnOutsidePointer,true);
  document.addEventListener('click',closePanelAfterOutsideClick);

  attachSharedDateTimePicker(qs('historyDate'),{kind:'date',max:()=>dayKey(now()),positionAnchor:()=>qs('dayNav').querySelector('.history-btn'),expandedTrigger:()=>qs('dayNav').querySelector('.history-btn'),align:'end',gap:6});
  qs('historyDate').onchange=()=>{const ts=dayStartFromKey(qs('historyDate').value);if(!Number.isFinite(ts))return;futureViewActive=false;selectedDay=ts;closeHistory();renderDays();renderStream(true);};
  qs('planAdd').onclick=addPlanFromForm;
  qs('planDateTrigger').onclick=()=>openFutureDraftEditor('date');qs('planTimeTrigger').onclick=()=>openFutureDraftEditor('time');qs('planContentTrigger').onclick=()=>openFutureDraftEditor('content');
  const planRepeatInput=qs('planRepeat'),planRepeatPicker=qs('planRepeatPicker');createPlanRepeatPicker(planRepeatPicker,planRepeatInput.value,next=>{planRepeatInput.value=next;planRepeatPicker.__setRepeatLabel(next);},{create:true});
  qs('planMonthPrev').onclick=()=>movePlanCalendarMonth(-1);qs('planMonthNext').onclick=()=>movePlanCalendarMonth(1);qs('planCalendarToday').onclick=()=>selectPlanCalendarDate(planDateFloorKey());
  document.querySelectorAll('.plan-time-segment button').forEach(button=>button.onclick=()=>{const parsed=planTimeValue(),current=parsed??(()=>{const [h,m]=qs('planTime').value.split(':').map(Number);return h*60+m;})(),delta=Number(button.dataset.timeStep)*(button.dataset.timePart==='hour'?60:1);commitFuturePlanTime(current+delta);});
  ['planHour','planMinute'].forEach(id=>{const input=qs(id);input.addEventListener('input',()=>{input.value=input.value.replace(/\D/g,'').slice(0,2);});input.addEventListener('change',()=>{const minutes=planTimeValue();if(minutes===null){updatePlanTimeInputValues();toast(t('invalidDateTime'));return;}commitFuturePlanTime(minutes);});input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();input.dispatchEvent(new Event('change'));input.blur();}});});
  qs('planText').addEventListener('input',()=>{if(!futureEditorContext?.planId)updateFutureDraftLabels();});
  qs('planConfirmClose').onclick=()=>closePlanConfirmation(true);qs('planConfirmCancel').onclick=()=>closePlanConfirmation(true);qs('planConfirmOk').onclick=confirmPlanAction;qs('planConfirmModal').addEventListener('click',e=>{if(e.target===qs('planConfirmModal'))closePlanConfirmation(true);});qs('planConfirmModal').addEventListener('keydown',e=>{if(e.key!=='Tab')return;const buttons=[...qs('planConfirmModal').querySelectorAll('button:not([disabled])')],first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
  document.addEventListener('click',e=>{if(!e.target.closest('.repeat-picker')&&!e.target.closest('.plan-repeat-menu'))closePlanRepeatMenus();if(!e.target.closest('.future-create-dock,#futureEditorPopover,.plan-date,.plan-time,.plan-content'))closeFutureDraftEditor();});

  qs('stopBtn').onclick=()=>{const snap=snapshotState();if(!stopRecording()){if(lastPersistError)showPersistError();return;}pulseFeedback();renderAll();undo(t('stopDone'),()=>{restoreSnapshot(snap);renderAll();});};

  document.querySelectorAll('.quick-point-type').forEach(button=>button.onclick=()=>openQuickNote(button.dataset.quickPointType));
  document.querySelectorAll('.point-type').forEach(button=>button.addEventListener('click',()=>setQuickPointType(button.dataset.pointType)));
  const pointComposer=qs('noteComposer');
  setTransactionModel(transactionModel);
  renderQuickTransactionChoices();renderMeasurementPresets();
  pointComposer.addEventListener('input',event=>{if(event.target.closest('.point-form'))scheduleQuickPointSave();});
  pointComposer.addEventListener('change',event=>{if(event.target.closest('.point-form'))quickNoteCommit?.();});
  pointComposer.addEventListener('focusout',event=>{if(event.target.closest('.point-form'))quickNoteCommit?.();});
  pointComposer.addEventListener('pointerdown',event=>{if(!event.target.closest('[data-candidate-picker]'))closeCandidatePickers(pointComposer);},true);
  pointComposer.addEventListener('click',event=>{const toggle=event.target.closest('[data-toggle-account-picker]');if(toggle){toggleCandidatePicker(toggle,pointComposer);return;}const candidate=event.target.closest('[data-choice-kind]');if(candidate){chooseQuickCandidate(candidate.dataset.choiceKind,candidate.dataset.choiceValue);return;}const measure=event.target.closest('.measure-preset');if(measure){chooseMeasurementPreset(measure.dataset.measureId);return;}closeCandidatePickers(pointComposer);});
  document.querySelectorAll('.record-kind').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('.record-kind').forEach(item=>item.classList.toggle('active',item===button));quickNoteCommit?.();}));
  document.querySelectorAll('.settings-tab').forEach(button=>button.addEventListener('click',()=>setSettingsTab(button.dataset.settingsTab)));
  qs('addAccountPresetBtn').onclick=()=>{if(addRecordPreset('accounts',qs('newAccountPreset').value))qs('newAccountPreset').value='';};
  qs('addCategoryPresetBtn').onclick=()=>{if(addRecordPreset('categories',qs('newCategoryPreset').value))qs('newCategoryPreset').value='';};
  qs('addMeasurementPresetBtn').onclick=()=>{if(addRecordPreset('measurements',qs('newMeasurementPreset').value,qs('newMeasurementUnit').value)){qs('newMeasurementPreset').value='';qs('newMeasurementUnit').value='';}};
  [['newAccountPreset','addAccountPresetBtn'],['newCategoryPreset','addCategoryPresetBtn'],['newMeasurementUnit','addMeasurementPresetBtn']].forEach(([input,button])=>qs(input).addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();qs(button).click();}}));
  qs('newMeasurementPreset').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();qs('newMeasurementUnit').focus({preventScroll:true});}});
  ['accountPresetChips','categoryPresetChips','measurementPresetChips'].forEach(id=>qs(id).addEventListener('click',event=>{const button=event.target.closest('[data-remove-preset]');if(button&&!removeRecordPreset(button.dataset.removePreset,button.dataset.presetIndex))toast(t('keepOnePreset'));}));

  qs('addStateBtn').onclick=addNewState;
  qs('newStateName').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addNewState();}});

  qs('exportBtn').onclick=()=>downloadState(state,`life-trace-${dayKey(now())}.json`);
  qs('importBtn').onclick=()=>qs('importFile').click();
  qs('exportIncrementBtn').onclick=()=>{
    if(window.webkit?.messageHandlers?.lifeTraceSync){publishMacIncrementalBundle();toast(t('exportIncrement'));}
    else downloadIncrementalBundle();
  };
  qs('importIncrementBtn').onclick=()=>qs('incrementImportFile').click();
  qs('incrementImportFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    try{
      const bundle=await parseImportedState(f),preview=previewIncrementalBundle(bundle);
      if(preview.error){toast(t('syncInvalid'));return;}
      if(preview.alreadyReceived){const result=importIncrementalBundle(bundle);toast(t('syncAlreadyReceived'));renderSettings();return;}
      const summary=t('syncImportSummary',{events:preview.events,points:preview.points,plans:preview.plans,notes:preview.notes,conflicts:preview.conflicts});
      if(!confirm(summary))return;
      const result=importIncrementalBundle(bundle);
      if(!result.ok){toast(t('syncInvalid'));return;}
      clearUndoHistory();selectedDay=dayStart(now());renderAll();renderSettings();
      toast(t('syncImportDone',{events:result.events,points:result.points,plans:result.plans,conflicts:state.sync.conflicts.length}));
    }catch(err){console.warn(err);toast(t('syncInvalid'));}
  };
  qs('importFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    try{
      const payload=await parseImportedState(f);
      const merge=confirm(t('importMergePrompt'));
      if(merge){const result=mergeFromImport(payload);if(!result){showPersistError();return;}clearUndoHistory();toast(t('fullImportDone',{events:result.addedEvents,points:result.addedPoints,plans:result.addedPlans,eventConflicts:result.skippedConflicts,planConflicts:result.skippedPlanConflicts}));}
      else if(confirm(t('replacePrompt'))){if(!replaceFromImport(payload)){showPersistError();return;}clearUndoHistory();toast(t('backupRestored'));}
      else return;
      selectedDay=dayStart(now());renderAll();renderSettings();
    }catch(err){console.warn(err);toast(t('invalidImport'));}
  };

  window.addEventListener('keydown',e=>{
    if((e.metaKey||e.ctrlKey)&&((e.shiftKey&&e.key.toLowerCase()==='z')||(e.key.toLowerCase()==='y'))&&!e.target.matches('input,textarea,select')&&redoStack.length){e.preventDefault();performRedo();return;}
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='f'){e.preventDefault();openNoteSearch();return;}
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'&&!e.target.matches('input,textarea,select')&&undoStack.length){e.preventDefault();performUndo(undoStack.length-1);return;}
    if(e.target.matches('input,textarea,select')||anyEditorOpen()){
      if(e.key==='Escape'){if(sharedDateTimeContext){closeSharedDateTimePicker();return;}if(!qs('planConfirmModal').hidden){closePlanConfirmation(true);return;}if(futureEditorActive){closeFutureDraftEditor();return;}closePlanRepeatMenus();closeQuickNote();closeBoundary();closeHistory();document.querySelectorAll('.range-inline:not([hidden]),.range-actions-popover:not([hidden]),.point-inline:not([hidden])').forEach(x=>closeTimelinePanel(x));document.querySelectorAll('.sheet-backdrop:not([hidden])').forEach(x=>closeSheet(x.id));if(!qs('quickToolsPanel').hidden)closeTimelinePanel(qs('quickToolsPanel'));qs('undoHistory').hidden=true;}return;
    }
    if(e.key>='1'&&e.key<='9'){const s=visibleStates()[Number(e.key)-1];if(s)performSwitch(s.id);}
    else if(e.key.toLowerCase()==='n')openQuickNote();
    else if(e.key==='Escape'){if(sharedDateTimeContext){closeSharedDateTimePicker();return;}closeQuickNote();closeBoundary();closeHistory();document.querySelectorAll('.range-inline:not([hidden]),.range-actions-popover:not([hidden]),.point-inline:not([hidden])').forEach(x=>closeTimelinePanel(x));if(!qs('quickToolsPanel').hidden)closeTimelinePanel(qs('quickToolsPanel'));qs('undoHistory').hidden=true;}
  });

  window.matchMedia('(max-width:640px)').addEventListener?.('change',()=>renderDays());
  window.addEventListener('scroll',updateQuickToolsPosition,{passive:true});
  qs('stream').addEventListener('scroll',()=>{updateQuickToolsPosition();const panel=document.querySelector('.range-actions-popover:not([hidden]),.point-inline:not([hidden])');if(panel)positionMobileTimelinePopover(panel);},{passive:true});
  qs('stream').addEventListener('scroll',positionSharedDateTimePicker,{passive:true});
  qs('planList').addEventListener('scroll',()=>{if(futureEditorContext?.planId)positionFutureDraftEditor();},{passive:true});
  window.addEventListener('resize',()=>{fitQuickToolsLabel();updateQuickToolsPosition();},{passive:true});
  window.addEventListener('resize',positionSharedDateTimePicker,{passive:true});
  window.visualViewport?.addEventListener('resize',positionSharedDateTimePicker);
  window.visualViewport?.addEventListener('scroll',positionSharedDateTimePicker);
  window.addEventListener('resize',()=>{if(futureEditorActive)positionFutureDraftEditor();},{passive:true});
  window.addEventListener('resize',positionSharedDateTimePicker,{passive:true});window.visualViewport?.addEventListener('resize',positionSharedDateTimePicker);window.visualViewport?.addEventListener('scroll',positionSharedDateTimePicker);
  window.visualViewport?.addEventListener('resize',()=>{if(futureEditorActive)positionFutureDraftEditor();});
  window.visualViewport?.addEventListener('scroll',()=>{if(futureEditorActive)positionFutureDraftEditor();});
  window.visualViewport?.addEventListener('resize',updateQuickToolsPosition);
  window.visualViewport?.addEventListener('scroll',updateQuickToolsPosition);
  window.visualViewport?.addEventListener('resize',handleVisualViewportChange);
  window.visualViewport?.addEventListener('scroll',handleVisualViewportChange);
  window.addEventListener('resize',handleVisualViewportChange,{passive:true});
  document.addEventListener('focusin',e=>{if(e.target.matches('input,textarea,[contenteditable="true"]'))requestAnimationFrame(()=>{const panel=e.target.closest('.quick-tools-panel,.range-inline,.range-actions-popover,.point-inline,.boundary-inline');if(panel)revealPanel(panel);});});
  window.addEventListener('resize',positionUndoHistory);
  window.visualViewport?.addEventListener('resize',positionUndoHistory);
}

function bindSettingsSheetDrag(){
  const sheet=qs('settingsSheet')?.querySelector('.sheet'),handle=qs('settingsSheet')?.querySelector('.sheet-handle');
  if(!sheet||!handle)return;
  let drag=null;
  const reset=()=>{drag=null;sheet.classList.remove('dragging');sheet.style.removeProperty('--sheet-drag');};
  handle.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse'&&e.button!==0)return;
    drag={id:e.pointerId,y:e.clientY};sheet.classList.add('dragging');handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    sheet.style.setProperty('--sheet-drag',`${Math.max(0,e.clientY-drag.y)}px`);
  });
  handle.addEventListener('pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const distance=e.clientY-drag.y;reset();
    if(distance>64)closeSheet('settingsSheet');
  });
  handle.addEventListener('pointercancel',reset);
  handle.addEventListener('lostpointercapture',reset);
}

function registerServiceWorker(){if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(err=>console.warn('Service Worker 注册失败',err)));}
window.__onThemeChange=()=>renderAll();
window.__onLocaleChange=()=>{
  closeCurrencyPicker();document.querySelectorAll('.record-amount').forEach(row=>{if(row.querySelector('.currency-trigger'))syncAmountCurrency(row,row.dataset.currency||'CNY');});
  const sheet=qs('settingsSheet'),draft=qs('newStateName').value;
  if(!sheet.hidden)sheet.querySelectorAll('.state-setting').forEach(row=>row.__flush?.());
  renderAll();renderUndoHistory();
  if(futureEditorActive==='date')renderPlanCalendar();
  const repeatInput=qs('planRepeat'),repeatPicker=qs('planRepeatPicker');if(repeatPicker?.__setRepeatLabel)repeatPicker.__setRepeatLabel(repeatInput.value);updateFutureDraftLabels();
  if(!qs('noteSearchSheet').hidden)renderNoteSearchResults();
  if(!sheet.hidden){renderSettings();qs('newStateName').value=draft;}
};
bind();renderAll();renderUndoHistory();registerServiceWorker();
let nowClockTimer=0;
function scheduleNowClockRefresh(){clearTimeout(nowClockTimer);if(document.hidden)return;nowClockTimer=setTimeout(()=>{refreshNowClock();scheduleNowClockRefresh();},60000-(Date.now()%60000)+20);}
scheduleNowClockRefresh();
document.addEventListener('visibilitychange',()=>{if(!document.hidden){refreshNowClock();scheduleNowClockRefresh();}else clearTimeout(nowClockTimer);});
setInterval(()=>{
  if(document.hidden)return;
  renderNow();
  const currentToday=dayKey(now());
  if(currentToday!==lastTodayKey){if(dayKey(selectedDay)===lastTodayKey)selectedDay=dayStart(now());lastTodayKey=currentToday;renderDays();renderStream();}
  else if(futureViewActive){if(!futureEditorActive&&qs('planConfirmModal').hidden&&!document.querySelector('.plan-repeat-menu:not([hidden])'))renderPlans();}
  else if(dayKey(selectedDay)===currentToday)renderStream();
},30000);
