import {applyScenarioActorControls,controlsForScenarioActor,editableScenarioActors,translateScenarioControls,smoothScenarioActorControls,redrawScenarioActorSegment,groundScenarioActorTrajectory,removeScenarioActorControls,insertScenarioActorControl,retimeScenarioActorTrajectory} from '/domain/scenario-trajectory-edit.js';
import {scenarioTrajectoryColor} from '/domain/scenario-trajectory-colors.js';
import {selectScenarioControl} from '/domain/scenario-control-selection.js';

const copyControls=controls=>controls.map(point=>({...point,position:[...point.position]}));
const samePositions=(a,b)=>a.length===b.length&&a.every((point,index)=>point.frameIndex===b[index].frameIndex&&point.position.every((value,axis)=>value===b[index].position[axis]));
const copyReplacements=items=>items.map(item=>({...item,positions:item.positions.map(position=>[...position])}));

/** Edits timed replay samples only; the imported actions and global route stay outside this controller. */
export function setupScenarioTrajectoryUI({host,scene,origin,commit,active=()=>true,stopPreview=()=>{},changed=()=>{}}){
 const section=document.createElement('details');
 section.id='scenarioTrajectoryEdit';section.className='route-section scenario-trajectory-section';section.hidden=true;
 section.innerHTML=`<summary>场景编辑 · 进阶</summary><div class="scenario-body">
 <p class="note" data-help>调整适配后目标参与者的轨迹。主车与全局路线保持不变。</p>
 <div id="scenarioTrajectoryLegend" class="scenario-trajectory-legend" role="group" aria-label="编辑参与者"></div>
 <div class="scenario-trajectory-display"><label class="route-toggle"><input id="scenarioTrajectoryVisible" type="checkbox" checked>显示目标轨迹</label><button id="scenarioTrajectoryFocus" disabled>定位轨迹</button></div>
 <label class="route-toggle"><input id="scenarioTrajectoryEnabled" type="checkbox">编辑控制点</label>
 <p class="note" data-help>列表与地图选中项同步。Shift 点击另一点可选中两点之间的可见点，Ctrl / Cmd 点击可增减多选；按住 Ctrl / Cmd 在地图空白处拖动可框选加选。拖动选中组，或修改列表 X / Y 可将选中组同步平移。编辑期间时刻保持不变，应用时可平滑速度并调整控制点时间；编辑结果按当前层路面更新高度。每行可删除中间控制点，连续段首末及跳变边界保留；删除只改变编辑曲线，原始共享采样帧仍保留。</p>
 <div class="scenario-trajectory-table-wrap" aria-label="轨迹控制点列表"><table class="scenario-trajectory-table"><thead><tr><th scope="col">点</th><th scope="col">秒</th><th scope="col">X（米）</th><th scope="col">Y（米）</th><th scope="col" class="trajectory-delete-heading" aria-label="删除控制点"></th></tr></thead><tbody id="scenarioTrajectoryPoints"></tbody></table></div>
 <div id="scenarioTrajectorySelectionTools"><label class="route-toggle trajectory-select-all"><input id="scenarioTrajectorySelectAll" type="checkbox">全选</label><span id="scenarioTrajectorySelectionStatus" class="note" role="status"></span><button id="scenarioTrajectorySmooth">平滑</button><div id="scenarioTrajectoryPreviewLegend" class="scenario-trajectory-preview-legend" hidden><span><i class="trajectory-original-swatch"></i>原始轨迹</span><span><i class="trajectory-candidate-swatch"></i>待应用轨迹</span></div></div>
 <p class="note" data-help>平滑处理各连续选区的实际采样点，保留选区端点和原时间，不跨跳变及隐藏区间；应用时高度贴合当前层路面。灰色虚线为应用前轨迹，彩色实线为待应用轨迹；金色光环标记选中点，红点表示超出已知道路边界。边界按实际路面三角形判断，允许 2 米高度偏差以兼容轨迹锚点；缺少路面数据时不强行判定。此标注不检验整车包络或碰撞。</p>
 <details id="scenarioTrajectoryDrawTools"><summary>重绘当前连续段</summary><p class="note" data-help>“清除并重绘”隐藏当前可见连续段，在路面上左键绘制 2 至 65 点，首末位置替换原位置，按原时间重采样，点间连线须在路面内。“增加控制点”保留现有路径与控制点，点击路面后按最近轨迹区间插入控制点；新增点占用该区间尚未设为控制点的原采样帧，总控制点最多 65 个。原时间、跳变身份和其他连续段保留；各帧高度随道路坡度贴合。可撤掉本次末点，或取消整次操作以恢复开始前的待应用修改。完成后仍需应用轨迹；未完成时不能预览或导出。</p><div class="scenario-actions"><button id="scenarioTrajectoryDrawStart">清除并重绘当前段</button><button id="scenarioTrajectoryDrawAdd">增加控制点</button></div><div class="scenario-actions"><button id="scenarioTrajectoryDrawUndo" disabled>撤掉绘制末点</button><button id="scenarioTrajectoryDrawFinish" class="primary" disabled>完成重绘</button><button id="scenarioTrajectoryDrawCancel" disabled>取消重绘</button></div><p id="scenarioTrajectoryDrawStatus" class="note" role="status"></p></details>
 <label class="route-toggle"><input id="scenarioTrajectoryRetime" type="checkbox" checked>平滑速度并调整时间</label>
 <div class="scenario-actions"><button id="scenarioTrajectoryApply" class="primary" disabled>应用轨迹</button><button id="scenarioTrajectoryCancel" disabled>取消修改</button></div>
 <div class="scenario-actions"><button id="scenarioTrajectoryUndo" disabled>撤回轨迹编辑</button><button id="scenarioTrajectoryRestore" disabled>还原当前参与者</button></div>
 <p class="note" data-help>默认在应用时调整目标参与者的控制点时间，使速度过渡更平顺；保留连续段首末时间及仍然静止的停留时段。时间精度受场景采样间隔限制。总时长、主车及其他参与者保持不变，不重新执行源触发条件。可取消勾选以沿用原时间；仅保留最近 5 步撤回。</p>
 <p id="scenarioTrajectoryStatus" class="note" role="status"></p></div>`;
 host.append(section);
 const $=id=>section.querySelector('#'+id),overlay=()=>scene()?.scenarioTrajectory;
 let currentRun=null,baselineRun=null,actors=[],entity='',controls=[],savedControls=[],selectedIndex=-1,selection=[],selectionAnchorFrame=null,replacements=[],drawing=null,drawPoints=[],dirty=false,enabled=true,generation=0;
 const history=[];
 const say=text=>{$('scenarioTrajectoryStatus').textContent=text;};
 const available=()=>Boolean(currentRun&&entity&&controls.length);
 const isActive=()=>enabled&&active()&&!section.hidden&&section.open;
 const pending=()=>dirty||Boolean(drawing);
 function suspendDrawing(){if(drawing&&overlay()?.inspect?.()?.drawing){const points=overlay().stopDraw({cancel:false});if(drawing.mode!=='add'&&Array.isArray(points))drawPoints=points.map(point=>[...point]);}}
 function clearOverlay(){suspendDrawing();overlay()?.clear();overlay()?.setEnabled(false);}
 function updateDirty(){dirty=!samePositions(controls,savedControls)||replacements.some(item=>item.positions.some((position,index)=>{const state=currentRun.frames[item.startFrameIndex+index]?.states.find(state=>state.name===entity);return !state||position.some((value,axis)=>value!==state.position[axis]);}));}
 function legend(){
  $('scenarioTrajectoryLegend').replaceChildren();
  for(const actor of actors){
   const color=scenarioTrajectoryColor(currentRun,actor.name),button=document.createElement('button'),swatch=document.createElement('span'),name=document.createElement('span');
   button.type='button';button.className='legend-item'+(actor.name===entity?' is-current':'');button.setAttribute('aria-label',`编辑 ${actor.name} 的轨迹`);button.setAttribute('aria-pressed',String(actor.name===entity));button.style.setProperty('--trajectory-color',color);
   swatch.className='swatch';swatch.style.backgroundColor=color;swatch.setAttribute('aria-hidden','true');name.textContent=actor.name;button.title=actor.name;
   button.append(swatch,name);button.onclick=()=>chooseActor(actor.name);button.disabled=Boolean(drawing);
   $('scenarioTrajectoryLegend').append(button);
  }
 }
 function changedFromBaseline(){
  if(!baselineRun||!currentRun||baselineRun.frames.length!==currentRun.frames.length)return false;
  if(JSON.stringify(currentRun.trajectoryControlFrames?.[entity])!==JSON.stringify(baselineRun.trajectoryControlFrames?.[entity]))return true;
  return currentRun.frames.some((frame,index)=>frame.states.find(state=>state.name===entity)!==baselineRun.frames[index].states.find(state=>state.name===entity));
 }
 function actions(){
  const editable=available()&&controls.some(point=>point.visible!==false);
  $('scenarioTrajectoryVisible').disabled=!editable||Boolean(drawing);$('scenarioTrajectoryEnabled').disabled=!editable||Boolean(drawing);
  $('scenarioTrajectoryFocus').disabled=!editable;
  for(const input of $('scenarioTrajectoryPoints').querySelectorAll('input'))input.disabled=!editable||!$('scenarioTrajectoryEnabled').checked||Boolean(drawing);
  for(const row of $('scenarioTrajectoryPoints').children)row.tabIndex=editable&&!drawing?0:-1;
  for(const id of ['scenarioTrajectorySelectAll','scenarioTrajectorySmooth','scenarioTrajectoryDrawStart','scenarioTrajectoryDrawAdd'])$(id).disabled=!editable||Boolean(drawing);
  $('scenarioTrajectoryDrawAdd').disabled||=controls.length>=65;
  const visible=controls.flatMap((point,index)=>point.visible?[index]:[]),count=visible.filter(index=>selection.includes(index)).length;$('scenarioTrajectorySelectAll').checked=visible.length>0&&count===visible.length;$('scenarioTrajectorySelectAll').indeterminate=count>0&&count<visible.length;
  for(const button of $('scenarioTrajectoryPoints').querySelectorAll('.trajectory-point-delete'))button.disabled=!editable||!$('scenarioTrajectoryEnabled').checked||Boolean(drawing)||!canDelete(Number(button.dataset.index));
  $('scenarioTrajectorySmooth').disabled||=selection.length<2;
  $('scenarioTrajectoryPreviewLegend').hidden=!dirty||Boolean(drawing);$('scenarioTrajectoryPreviewLegend').style.setProperty('--trajectory-color',currentRun&&entity?scenarioTrajectoryColor(currentRun,entity):'#70d9ff');
  const adding=drawing?.mode==='add';$('scenarioTrajectoryDrawUndo').disabled=!drawing||!drawPoints.length;$('scenarioTrajectoryDrawFinish').disabled=!drawing||drawPoints.length<(adding?1:2);$('scenarioTrajectoryDrawCancel').disabled=!drawing;
  $('scenarioTrajectoryDrawUndo').textContent=adding?'撤掉新增点':'撤掉绘制末点';$('scenarioTrajectoryDrawFinish').textContent=adding?'完成增点':'完成重绘';$('scenarioTrajectoryDrawCancel').textContent=adding?'取消增点':'取消重绘';
  $('scenarioTrajectorySelectionStatus').textContent=`已选 ${selection.length} 点`;$('scenarioTrajectorySelectionStatus').setAttribute('aria-label',`已选 ${selection.length} 个可见控制点`);$('scenarioTrajectoryDrawStatus').textContent=drawing?(adding?`增点中 · 本次新增 ${drawPoints.length} 点，共 ${controls.length} / 65 点；完成或取消后才能预览。`:`重绘中 · 已绘制 ${drawPoints.length} / 65 点；完成或取消后才能预览。`):'';
  $('scenarioTrajectoryApply').disabled=!dirty||Boolean(drawing);$('scenarioTrajectoryCancel').disabled=!pending();
  $('scenarioTrajectoryUndo').disabled=!history.length||Boolean(drawing);$('scenarioTrajectoryRestore').disabled=!changedFromBaseline()||Boolean(drawing);for(const button of $('scenarioTrajectoryLegend').querySelectorAll('button'))button.disabled=Boolean(drawing);
 }
 function pointRows({scroll=false}={}){
  const body=$('scenarioTrajectoryPoints'),visible=controls.flatMap((point,index)=>point.visible!==false?[index]:[]),outside=new Set(overlay()?.inspect?.()?.outsideControls??[]);
  if(body.children.length!==visible.length||visible.some((index,row)=>Number(body.children[row]?.dataset.index)!==index)){
   body.replaceChildren();
   for(const index of visible){
    const row=document.createElement('tr');row.dataset.index=String(index);row.setAttribute('aria-label',`控制点 ${index+1}`);row.innerHTML=`<th scope="row">${index+1}</th><td class="trajectory-point-time"></td><td><input type="number" step="any" data-axis="x" aria-label="控制点 ${index+1} X 坐标"></td><td><input type="number" step="any" data-axis="y" aria-label="控制点 ${index+1} Y 坐标"></td>`;
    const cell=document.createElement('td'),remove=document.createElement('button');remove.type='button';remove.className='trajectory-point-delete';remove.dataset.index=String(index);remove.textContent='×';remove.setAttribute('aria-label',`删除控制点 ${index+1}`);remove.title=canDelete(index)?'删除此控制点':'连续段首末或跳变边界需保留';remove.addEventListener('pointerdown',event=>event.stopPropagation());remove.onclick=event=>{event.stopPropagation();deleteControl(index);};cell.append(remove);row.append(cell);
    row.addEventListener('pointerdown',event=>{if(drawing||event.button!==0||event.target.closest('button'))return;if(event.shiftKey||event.ctrlKey||event.metaKey)event.preventDefault();pickRow(index,event);});row.addEventListener('keydown',event=>{if(event.target!==row||!['Enter',' '].includes(event.key)||drawing)return;event.preventDefault();pickRow(index,event);});
    for(const input of row.querySelectorAll('input'))input.onchange=()=>coordinates(index,input.dataset.axis);body.append(row);
   }
  }
  for(const row of body.children){const index=Number(row.dataset.index),point=controls[index];row.classList.toggle('is-selected',selection.includes(index));row.classList.toggle('is-current',index===selectedIndex);row.classList.toggle('is-outside',outside.has(index));row.setAttribute('aria-selected',String(selection.includes(index)));row.title=outside.has(index)?'超出道路边界':'';row.querySelector('.trajectory-point-time').textContent=point.time.toFixed(2);for(const input of row.querySelectorAll('input'))if(document.activeElement!==input)input.value=String(Number((input.dataset.axis==='x'?point.position[0]:-point.position[2]).toFixed(6)));}
  if(scroll)body.querySelector('tr.is-current')?.scrollIntoView({block:'nearest',inline:'nearest'});
 }
 function pointFields({scroll=false}={}){
  if(overlay()?.setSelection)overlay().setSelection(selection,selectedIndex,{anchorIndex:controls.findIndex(point=>point.frameIndex===selectionAnchorFrame)});else overlay()?.select?.(selectedIndex);pointRows({scroll});actions();
 }
 function selectPoint(index,{preserveSelection=false}={}){
  selectedIndex=Number.isInteger(index)&&index>=0&&index<controls.length&&controls[index].visible!==false?index:preserveSelection?(selection[0]??-1):controls.findIndex(point=>point.visible!==false);
  if(!preserveSelection)selection=selectedIndex<0?[]:[selectedIndex];
  pointFields();
 }
 function groundCandidate(run,strict=false){return groundScenarioActorTrajectory(run,entity,position=>scene()?.routeSurface?.(position,origin())??{status:'unknown'},{previous:currentRun,strict});}
 function show(){
  if(!isActive()||!available()||!$('scenarioTrajectoryVisible').checked){clearOverlay();return;}
  suspendDrawing();
  const token=generation,name=entity;let visualRun=currentRun;
  if(dirty)try{visualRun=groundCandidate(applyScenarioActorControls(currentRun,entity,controls,{replacements}));}catch(error){say('待应用轨迹无法显示：'+error.message);clearOverlay();return;}
  overlay()?.show({run:visualRun,referenceRun:dirty?currentRun:null,entity:name,controls:controls.map(point=>({...point,position:[...(visualRun.frames[point.frameIndex].states.find(state=>state.name===name)?.position??point.position)]})),origin:origin(),selectedIndices:selection,selectionAnchorIndex:controls.findIndex(point=>point.frameIndex===selectionAnchorFrame),onSelection:(indices,index,{anchorIndex=index}={})=>{if(token!==generation||drawing||!isActive())return;selection=indices.filter(value=>Number.isInteger(value)&&controls[value]?.visible);selectionAnchorFrame=controls[anchorIndex]?.frameIndex??null;selectPoint(selection.includes(index)?index:selection[0]??-1,{preserveSelection:true});pointRows({scroll:true});},onMiss:message=>say(message+'。'),onChange:(points,index,{changed=true,selectedIndices}={})=>{
   if(token!==generation||entity!==name||!isActive())return;
   if(Array.isArray(selectedIndices))selection=selectedIndices.filter(value=>Number.isInteger(value)&&controls[value]?.visible);
   if(changed){
    if(points.length!==controls.length||points.some(point=>!Array.isArray(point.position)||!Number.isFinite(point.position[0])||!Number.isFinite(point.position[2]))){say('控制点坐标无效，已保留当前修改。');return;}
    stopPreview();controls=controls.map((point,i)=>({...point,position:[...points[i].position]}));updateDirty();
    say(dirty?'轨迹已调整，点击“应用轨迹”后用于预览与导出。':'控制点与当前已应用轨迹一致。');
   }
   selectPoint(selection.includes(index)?index:selection[0]??-1,{preserveSelection:true});if(changed){show();notifyChanged();}
  }});
  if($('scenarioTrajectoryEnabled').checked)stopPreview();
  overlay()?.setEnabled($('scenarioTrajectoryEnabled').checked);if(overlay()?.setSelection)overlay().setSelection(selection,selectedIndex);else overlay()?.select?.(selectedIndex);
  pointRows();
  if(drawing){const session=drawing;overlay()?.startDraw?.({mode:session.mode,segment:session.segment,points:drawPoints,height:controls[selectedIndex]?.position[1],onAdd:position=>{if(drawing!==session||token!==generation||!isActive())return;try{
   const result=insertScenarioActorControl(currentRun,entity,controls,session.segmentId,position,{replacements});
   if(Math.abs(position[1]-result.previousPosition[1])>2)throw Error('该位置与当前轨迹不在同一层路面');
   session.steps.push(editSnapshot());drawPoints.push([...position]);controls=result.controls;replacements=result.replacements;selection=[result.selectedIndex];selectedIndex=result.selectedIndex;selectionAnchorFrame=result.frameIndex;updateDirty();pointFields({scroll:true});show();say('已增加控制点；可继续点选路面，完成后检查并应用轨迹。');actions();notifyChanged();
  }catch(error){say('未增加控制点：'+error.message+'。');}},onChange:points=>{if(drawing!==session)return;drawPoints=points.map(point=>[...point]);actions();notifyChanged();},onCancel:()=>{if(drawing===session)cancelDrawing();},onMiss:message=>say('未加入绘制点：'+message+'。')});}
 }
 function loadActor({message=''}={}){
  generation++;drawing=null;drawPoints=[];clearOverlay();dirty=false;controls=[];savedControls=[];selection=[];selectionAnchorFrame=null;replacements=[];selectedIndex=-1;$('scenarioTrajectoryPoints').replaceChildren();legend();
  try{
   if(entity){controls=controlsForScenarioActor(currentRun,entity);savedControls=copyControls(controls);}
   selectPoint(controls.findIndex(point=>point.visible!==false));
   say(message||(!actors.length?'没有可编辑的目标参与者；主车、引用对象与静态地标不在此编辑。':selectedIndex<0?'该参与者没有可见轨迹段。':`已载入 ${controls.filter(point=>point.visible!==false).length} 个控制点；当前轨迹尚未修改。`));
   show();
  }catch(error){controls=[];savedControls=[];pointFields();clearOverlay();say(error.message);}
  actions();
 }
 function updateActors(){
  actors=editableScenarioActors(currentRun);const previous=entity;entity=actors.some(actor=>actor.name===previous)?previous:actors[0]?.name??'';
 }
 const notifyChanged=()=>changed();
 function commitRun(next,message,{rememberStep=true}={}){
  const previous={frames:currentRun.frames,trajectoryControlFrames:currentRun.trajectoryControlFrames,trajectoryRetiming:currentRun.trajectoryRetiming,entity};stopPreview();commit(next);if(rememberStep){history.push(previous);if(history.length>5)history.shift();}currentRun=next;loadActor({message});notifyChanged();
 }
 function chooseActor(name){if(name===entity||drawing||!actors.some(actor=>actor.name===name))return;if(pending()){say('请先应用或取消当前参与者的轨迹修改，再切换参与者。');return;}entity=name;loadActor();}
 $('scenarioTrajectoryVisible').onchange=()=>{if(!$('scenarioTrajectoryVisible').checked)$('scenarioTrajectoryEnabled').checked=false;show();actions();};
 $('scenarioTrajectoryFocus').onclick=()=>{
  if(!available()||!isActive())return;$('scenarioTrajectoryVisible').checked=true;show();const view=scene(),bounds=view?.scenarioTrajectory?.inspect()?.bounds;
  if(bounds){view.fit({bounds},true);say('已定位当前参与者轨迹。');}else say('当前参与者没有可定位的可见轨迹。');
 };
 $('scenarioTrajectoryEnabled').onchange=()=>{if($('scenarioTrajectoryEnabled').checked){stopPreview();$('scenarioTrajectoryVisible').checked=true;}show();actions();};
 function pickRow(index,event){
  const editEnabled=$('scenarioTrajectoryEnabled').checked;$('scenarioTrajectoryEnabled').checked=$('scenarioTrajectoryVisible').checked=true;stopPreview();
  const picked=selectScenarioControl(controls,selection,index,{anchorIndex:controls.findIndex(point=>point.frameIndex===selectionAnchorFrame),shift:event.shiftKey,toggle:event.ctrlKey||event.metaKey});selectionAnchorFrame=controls[picked.anchorIndex]?.frameIndex??null;setSelection(picked.selection,picked.activeIndex);
  if(!editEnabled)show();
 }
 function setSelection(indices,activeIndex){selection=[...new Set(indices)].filter(index=>Number.isInteger(index)&&controls[index]?.visible);if(selection.includes(activeIndex))selectedIndex=activeIndex;else if(!selection.includes(selectedIndex))selectedIndex=selection[0]??-1;pointFields();}
 $('scenarioTrajectorySelectAll').onchange=()=>{const checked=$('scenarioTrajectorySelectAll').checked;selectionAnchorFrame=null;setSelection(checked?controls.flatMap((point,index)=>point.visible?[index]:[]):[]);$('scenarioTrajectoryEnabled').checked=true;show();actions();};
 function canDelete(index){const point=controls[index];return Boolean(point?.visible&&!point.mandatory&&controls[index-1]?.segment===point.segment&&controls[index+1]?.segment===point.segment);}
 function deleteControl(index){if(drawing||!$('scenarioTrajectoryEnabled').checked||!canDelete(index))return;try{stopPreview();pendingEdit(removeScenarioActorControls(currentRun,entity,controls,[index],{replacements}),'控制点已删除，连接轨迹已更新；点击“应用轨迹”后生效。');}catch(error){say(error.message);}}
 function pendingEdit(result,message){const frames=selection.map(index=>controls[index]?.frameIndex),currentFrame=controls[selectedIndex]?.frameIndex,oldIndex=selectedIndex;controls=result.controls;replacements=result.replacements;selection=controls.flatMap((point,index)=>frames.includes(point.frameIndex)&&point.visible?[index]:[]);selectedIndex=controls.findIndex(point=>point.frameIndex===currentFrame);if(selectedIndex<0){selectedIndex=Math.min(oldIndex,controls.length-1);selection=controls[selectedIndex]?.visible?[selectedIndex]:selection;}if(!controls.some(point=>point.frameIndex===selectionAnchorFrame))selectionAnchorFrame=null;updateDirty();pointFields();show();say(message);actions();notifyChanged();}
 $('scenarioTrajectorySmooth').onclick=()=>{if(drawing)return;try{stopPreview();pendingEdit(smoothScenarioActorControls(currentRun,entity,controls,selection,{replacements}),'已平滑选中连续区间的实际采样；端点和时间保持不变，高度按当前层路面贴合，待应用。');}catch(error){say(error.message);}};
 function editSnapshot(){return {controls:copyControls(controls),replacements:copyReplacements(replacements),selection:[...selection],selectionAnchorFrame,selectedIndex,dirty};}
 function restoreEdit(previous){controls=previous.controls;replacements=previous.replacements;selection=previous.selection;selectionAnchorFrame=previous.selectionAnchorFrame;selectedIndex=previous.selectedIndex;dirty=previous.dirty;}
 function cancelDrawing(){
  if(!drawing)return;const previous=drawing;drawing=null;overlay()?.stopDraw?.({cancel:false});drawPoints=[];restoreEdit(previous);pointFields();show();say(`已取消${previous.mode==='add'?'增点':'重绘'}，恢复开始前的待应用轨迹修改。`);actions();notifyChanged();
 }
 function startDrawing(mode){
  if(drawing||selectedIndex<0)return;const current=controls[selectedIndex],segmentPoints=controls.filter(point=>point.segment===current.segment&&point.visible),first=segmentPoints[0],last=segmentPoints.at(-1);
  if(!first||!last||last.frameIndex-first.frameIndex<2){say('当前可见连续段至少需要三个采样帧才能重绘。');return;}
  if(mode==='add'&&controls.length>=65){say('控制点已达 65 点上限，请先删除可选中间点。');return;}
  stopPreview();drawing={...editSnapshot(),mode,steps:[],segment:{startFrameIndex:first.frameIndex,endFrameIndex:last.frameIndex},segmentId:current.segment};drawPoints=[];$('scenarioTrajectoryVisible').checked=$('scenarioTrajectoryEnabled').checked=true;show();say(mode==='add'?'原路径与控制点已保留；在当前层路面左键补点，完成后可继续平滑或调整。':'原段已从编辑视图清除；请在道路边界内左键绘制，点间连线也需位于路面内。');actions();notifyChanged();
 }
 $('scenarioTrajectoryDrawStart').onclick=()=>startDrawing('redraw');$('scenarioTrajectoryDrawAdd').onclick=()=>startDrawing('add');
 $('scenarioTrajectoryDrawUndo').onclick=()=>{if(drawing?.mode!=='add'){overlay()?.drawUndo?.();return;}const previous=drawing.steps.pop();if(!previous)return;drawPoints.pop();restoreEdit(previous);pointFields();show();say('已撤掉本次最后增加的控制点。');actions();notifyChanged();};
 $('scenarioTrajectoryDrawCancel').onclick=cancelDrawing;
 $('scenarioTrajectoryDrawFinish').onclick=()=>{
  if(!drawing)return;try{const adding=drawing.mode==='add';if(adding&&!drawPoints.length)return;const result=adding?{controls,replacements}:redrawScenarioActorSegment(currentRun,entity,controls,drawing.segmentId,drawPoints,{replacements,followSurface:true});overlay()?.stopDraw?.({cancel:false});drawing=null;drawPoints=[];pendingEdit(result,adding?'控制点已补充；可继续移动或平滑，检查后点击“应用轨迹”。':'重绘已按原时间重采样，新首末平面位置已替换；点击应用后生效。');}catch(error){say(error.message);}
 };
 function coordinates(index,axis){
  const point=controls[index];if(!point||!$('scenarioTrajectoryEnabled').checked)return;
  const row=$('scenarioTrajectoryPoints').querySelector(`tr[data-index="${index}"]`),x=row.querySelector('[data-axis="x"]'),y=row.querySelector('[data-axis="y"]');
  if(!x.value.trim()||!y.value.trim()||!Number.isFinite(x.valueAsNumber)||!Number.isFinite(y.valueAsNumber)){say('请输入有效的 X / Y 数值；当前轨迹未改变。');return;}
  try{stopPreview();if(!selection.includes(index))selection=[index];selectedIndex=index;const translated=translateScenarioControls(controls,selection,{x:axis==='x'?x.valueAsNumber-point.position[0]:0,z:axis==='y'?-y.valueAsNumber-point.position[2]:0});for(const i of selection){const hit=scene()?.routeSurface?.(translated[i].position,origin());if(hit?.status!=='inside')throw Error('所选点超出当前层道路边界，坐标修改未应用');translated[i].position[1]=hit.height;}controls=translated;updateDirty();say(dirty?'坐标修改待应用；高度贴合路面，应用时按勾选项处理时间。':'控制点与当前已应用轨迹一致。');show();pointFields();actions();notifyChanged();}catch(error){say(error.message);}
 }
 $('scenarioTrajectoryApply').onclick=()=>{
  if(!dirty||drawing)return;try{
   let next=groundCandidate(applyScenarioActorControls(currentRun,entity,controls,{replacements}),true);
   if($('scenarioTrajectoryRetime').checked)next=groundCandidate(retimeScenarioActorTrajectory(next,entity,{previous:currentRun}),true);
   else if(next.trajectoryRetiming?.[entity]){const trajectoryRetiming={...next.trajectoryRetiming};delete trajectoryRetiming[entity];next={...next,trajectoryRetiming};}
   const report=next.trajectoryRetiming?.[entity],timing=report?.applied===false?'沿用原时间，重新计时未改善速度平顺性。':report?`已调整 ${report.movedControls} 个控制点时间，最大偏移 ${report.maxTimeShift.toFixed(2)} 秒。`:'';
   commitRun(next,'轨迹已贴合当前层路面；'+timing+'场景预览和导出已更新。');
  }catch(error){say('未应用轨迹：'+error.message);}
 };
 $('scenarioTrajectoryCancel').onclick=()=>{loadActor({message:'已取消未应用的轨迹修改。'});notifyChanged();};
 $('scenarioTrajectoryUndo').onclick=()=>{
  const previous=history.at(-1);if(!previous)return;
  try{const next={...currentRun,frames:previous.frames,trajectoryControlFrames:previous.trajectoryControlFrames,trajectoryRetiming:previous.trajectoryRetiming};stopPreview();commit(next);history.pop();currentRun=next;entity=previous.entity;updateActors();loadActor({message:'已撤回上一步轨迹编辑；其他场景配置保持不变。'});notifyChanged();}catch(error){say(error.message);}
 };
 $('scenarioTrajectoryRestore').onclick=()=>{
  if(!changedFromBaseline())return;
  try{
   if(currentRun.frames.some((frame,index)=>frame.time!==baselineRun.frames[index]?.time))throw Error('适配结果已变化，请重新适配后编辑。');
   const frames=currentRun.frames.map((frame,index)=>{const original=baselineRun.frames[index].states.find(state=>state.name===entity);return {...frame,states:frame.states.map(state=>state.name===entity?original??state:state)};});
   const trajectoryControlFrames={...currentRun.trajectoryControlFrames};if(baselineRun.trajectoryControlFrames?.[entity])trajectoryControlFrames[entity]=baselineRun.trajectoryControlFrames[entity];else delete trajectoryControlFrames[entity];const trajectoryRetiming={...currentRun.trajectoryRetiming};if(baselineRun.trajectoryRetiming?.[entity])trajectoryRetiming[entity]=baselineRun.trajectoryRetiming[entity];else delete trajectoryRetiming[entity];commitRun({...currentRun,frames,trajectoryControlFrames,trajectoryRetiming},'当前参与者已还原为原适配轨迹；其他参与者保持不变。');
  }catch(error){say(error.message);}
 };
 document.addEventListener('keydown',event=>{
  if(!isActive()||!($('scenarioTrajectoryEnabled').checked||pending()||history.length)||!(event.ctrlKey||event.metaKey)||event.key?.toLowerCase()!=='z'||event.shiftKey||event.altKey||event.repeat||event.isComposing||event.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return;
  // Prevent the document-level map undo from discarding the adapted run in this edit scope.
  event.preventDefault();event.stopImmediatePropagation();
  if(drawing)cancelDrawing();else if(dirty)$('scenarioTrajectoryCancel').click();else if(history.length)$('scenarioTrajectoryUndo').click();else say('没有可撤回的轨迹编辑；地图操作保持不变。');
 },true);
 section.addEventListener('toggle',()=>{if(section.open&&isActive())stopPreview();show();});
 function clear(){generation++;drawing=null;drawPoints=[];clearOverlay();currentRun=null;baselineRun=null;history.length=0;actors=[];entity='';controls=[];savedControls=[];selection=[];selectionAnchorFrame=null;replacements=[];selectedIndex=-1;dirty=false;section.hidden=true;$('scenarioTrajectoryEnabled').checked=false;}
 function refresh(run,{reset=false}={}){
  if(!run){clear();return;}
  if(run===currentRun&&!reset){actions();return;}
  if(reset||!baselineRun){baselineRun=run;history.length=0;$('scenarioTrajectoryEnabled').checked=false;}
  currentRun=run;section.hidden=false;updateActors();loadActor();
 }
 return {refresh,setActive(value){const next=Boolean(value);if(enabled===next)return;enabled=next;if(!enabled)clearOverlay();else show();},clear,pending,beforePreview(){if(pending()){say('请先完成或取消重绘，并应用或取消轨迹修改，再预览或导出。');return false;}$('scenarioTrajectoryEnabled').checked=false;overlay()?.setEnabled(false);actions();return true;},inspect:()=>({entity,selectedIndex,selection:[...selection],dirty,history:history.length,active:isActive(),controls:copyControls(controls),replacements:copyReplacements(replacements),drawing:drawing?{mode:drawing.mode,segment:{...drawing.segment},points:drawPoints.map(point=>[...point])}:null})};
}
