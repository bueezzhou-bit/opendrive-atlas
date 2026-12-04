import {setupStructureTemplates} from './viewer-structure-templates-ui.js';
import {setupRoundabout} from './viewer-roundabout-ui.js';
import {setupRoadDesignForm} from './viewer-road-design-form.js';
import {setupRoadMove} from './viewer-move-ui.js';
export function setupRoadDesign(context){
 const $=id=>document.getElementById(id),mode=$('editorMode');
 for(const [value,text]of [['draw','绘制道路'],['transition','自动过渡'],['move','移动道路'],['shape','线形控制点']]){const option=document.createElement('option');option.value=value;option.textContent=text;mode.append(option);}
 const editorForm=setupRoadDesignForm(context),drawForm=setupRoadDesignForm(context,{drawing:true}),host=editorForm.element;drawForm.element.id='drawPropertiesPanel';
 const shape=$('shapeStart').closest('section'),connections=$('connectRoads').closest('details');shape.after(host);
 const transition=document.createElement('section');transition.id='roadTransitionPanel';transition.className='road-design';transition.innerHTML='<h3>自动道路过渡</h3><p class="note" data-help>选择过渡道路后，根据前后道路连接、车道数、宽度及标线自动推算。外侧车道渐入/渐出，标线按前后断面分段继承。需存在唯一同向连接；推算结果先进入草稿。</p>';host.after(transition);transition.append($('optimizeRoad'));$('optimizeRoad').textContent='生成选中道路过渡（草稿）';
 const draw=document.createElement('section');draw.id='drawRoadPanel';draw.className='road-design';draw.innerHTML='<h3>绘制新道路曲线</h3><p class="note" data-help>先载入地图，点击开始后在视口逐点绘制；点落在当前视图中心高程平面。至少 2 点，最多 65 点。可撤销末点；生成后使用线形控制点进一步调整高程。</p><button id="startRoadDraw">开始点选控制点</button><button id="undoRoadDraw">撤销末点</button><button id="cancelRoadDraw">取消绘制</button><button id="finishRoadDraw">完成绘制并加入草稿</button><p id="drawRoadStatus" class="note" role="status">尚未绘制</p>';host.before(draw);
 const move=setupRoadMove(context,host),movePanel=$('startRoadMove').closest('section');movePanel.id='roadMovePanel';shape.id='shapeControlPanel';shape.hidden=false;
 const roundabout=setupStructureTemplates(context,setupRoundabout(context));
 let points=[];
 function clear(){roundabout.clear();move.clear();points=[];context.scene().drawRoad(null);context.scene().showDrawPoints([]);$('drawRoadStatus').textContent='尚未绘制';}
 function refresh(){context.scene().showDrawPoints(points);$('drawRoadStatus').textContent=`已绘制 ${points.length} 个控制点；完成绘制后生成草稿曲线。`;}
 $('startRoadDraw').onclick=()=>{if(!context.file())return $('drawRoadStatus').textContent='请先载入地图';context.scene().drawRoad(p=>{if(points.length>=65)return;points.push(p);refresh();});$('drawRoadStatus').textContent='请在地图点选控制点，可旋转/平移后继续点选。';};
 $('undoRoadDraw').onclick=()=>{points.pop();refresh();};$('cancelRoadDraw').onclick=clear;
 $('finishRoadDraw').onclick=()=>{context.scene().drawRoad(null);if(points.length<2)return $('drawRoadStatus').textContent='至少需要 2 个点';const o=context.origin();context.stage('createRoad',{points:points.map(p=>({x:p[0]+o[0],y:-(p[2]+o[2]),z:p[1]+o[1]})),design:drawForm.read()});};
 let roadTab='properties';const tabs=document.createElement('div');tabs.className='road-edit-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','道路编辑功能');host.before(tabs);
 tabs.after($('deleteRoad'));
 host.id='roadPropertiesPanel';host.setAttribute('role','tabpanel');host.setAttribute('aria-labelledby','roadPropertiesTab');
 const connectionGroup=document.createElement('section');connectionGroup.id='roadConnectionsPanel';connectionGroup.setAttribute('role','tabpanel');connectionGroup.setAttribute('aria-labelledby','roadConnectionsTab');host.after(connectionGroup);connectionGroup.append(transition,connections);
 for(const [key,title,id,panel]of [['properties','道路属性编辑','roadPropertiesTab',host],['connections','道路连接编辑','roadConnectionsTab',connectionGroup]]){const button=document.createElement('button');button.id=id;button.type='button';button.textContent=title;button.setAttribute('role','tab');button.setAttribute('aria-controls',panel.id);button.onclick=()=>{roadTab=key;show();};button.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const target=e.key==='Home'?tabs.firstElementChild:e.key==='End'?tabs.lastElementChild:button===tabs.firstElementChild?tabs.lastElementChild:tabs.firstElementChild;target.click();target.focus();}};tabs.append(button);}
 let editorWorkflow='road',toolWorkflow='draw';
 function show(){
  const value=mode.value==='transition'?'road':mode.value;
  if(['road','junction'].includes(value))editorWorkflow=value;else if(['draw','move','shape'].includes(value))toolWorkflow=value;
  $('connectionPanel').dataset.workflow=editorWorkflow;$('roadToolsPanel').dataset.workflow=toolWorkflow;
  mode.closest('label').hidden=true;editChoice.hidden=true;workflow.hidden=true;modebar.hidden=false;taskModes.hidden=false;
  host.hidden=editorWorkflow!=='road'||roadTab!=='properties';tabs.hidden=editorWorkflow!=='road';$('deleteRoad').hidden=editorWorkflow!=='road';
  connectionGroup.hidden=!(editorWorkflow==='junction'||roadTab==='connections');transition.hidden=editorWorkflow!=='road';connections.hidden=false;
  $('junctionTools').hidden=editorWorkflow!=='junction';$('connectRoads').hidden=editorWorkflow==='junction';$('optimizeRoad').hidden=false;
  if(editorWorkflow==='junction'||roadTab==='connections')connections.open=true;
  for(const button of tabs.children){const active=(button.id==='roadPropertiesTab')===(roadTab==='properties');button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;}
  draw.hidden=drawForm.element.hidden=toolWorkflow!=='draw';
  if(lastToolWorkflow!==toolWorkflow){context.scene().drawRoad(null);move.show(toolWorkflow==='move');lastToolWorkflow=toolWorkflow;}
  shape.hidden=toolWorkflow!=='shape';
  for(const button of modeButtons){const active=[editorWorkflow,toolWorkflow].includes(button.dataset.mode);button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;}
  $('editorTitle').textContent=(editorWorkflow==='junction'?'路口编辑':'道路编辑')+' · 草稿';
  $('roadToolsTitle').textContent=({draw:'绘制道路',move:'移动道路',shape:'道路控制点',roundabout:'导入模板'}[toolWorkflow])+' · 草稿';refreshStageActions();
 }
 let lastToolWorkflow;
 for(const option of mode.options)if(['draw','move','shape','transition'].includes(option.value))option.hidden=true;
 const editChoice=document.createElement('label');editChoice.innerHTML='编辑模式 <select id=editModeChoice><option value=road>道路编辑</option><option value=junction>路口编辑</option></select>';mode.closest('label').after(editChoice);editChoice.querySelector('select').onchange=()=>{mode.value=editChoice.querySelector('select').value;mode.dispatchEvent(new Event('change'));};
 const workflow=document.createElement('label');workflow.innerHTML='绘制与调整 <select id="roadWorkflow"><option value="draw">绘制道路</option><option value="move">移动道路</option></select>';mode.closest('label').after(workflow);workflow.querySelector('select').onchange=()=>{mode.value=workflow.querySelector('select').value;mode.dispatchEvent(new Event('change'));}; const body=$('connectionPanel').querySelector('.floating-body'),content=body.querySelector('.editor-content');
 const modebar=document.createElement('div');modebar.className='editor-modebar';modebar.setAttribute('aria-label','编辑工作流');
 const roadModes=document.createElement('nav');roadModes.className='editor-mode-tabs';roadModes.setAttribute('role','tablist');roadModes.setAttribute('aria-label','编辑对象');
 const taskModes=document.createElement('nav');taskModes.className='editor-task-tabs';taskModes.setAttribute('role','tablist');taskModes.setAttribute('aria-label','道路工具');
 const modeButtons=[];
 for(const [value,title,group] of [['road','道路',roadModes],['junction','路口',roadModes],['draw','绘制',taskModes],['move','移动',taskModes],['shape','控制点',taskModes]]){const button=document.createElement('button');button.type='button';button.textContent=title;button.setAttribute('role','tab');button.dataset.mode=value;button.onclick=()=>{mode.value=value;mode.dispatchEvent(new Event('change'));};button.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const items=[...group.children],at=items.indexOf(button),next=e.key==='Home'?0:e.key==='End'?items.length-1:(at+(e.key==='ArrowRight'?1:items.length-1))%items.length;items[next].click();items[next].focus();};group.append(button);modeButtons.push(button);}
 modebar.append(roadModes);body.insertBefore(modebar,content);editChoice.hidden=true;workflow.hidden=true;
 const workspace=document.createElement('div');workspace.className='road-workspace-scroll';body.insertBefore(workspace,content);workspace.append(content);
 const toolBody=$('roadToolsPanel').querySelector('.road-tools-body'),toolScroll=document.createElement('div');toolScroll.className='road-tools-scroll';toolBody.append(taskModes,toolScroll);toolScroll.append(draw,drawForm.element,movePanel,shape);
 const templateBody=$('templatePanel').querySelector('.template-body'),templateScroll=document.createElement('div');templateScroll.className='road-tools-scroll';templateBody.append(templateScroll);templateScroll.append(roundabout.element);
 const commit=content.querySelector('.editor-commit');if(commit)body.append(commit);
 const toolCommit=document.createElement('div');toolCommit.className='editor-pair editor-commit';toolCommit.innerHTML='<button id="toolDiscardDraft" type="button">放弃草稿</button><button id="toolApplyDraft" type="button" class="primary">更新地图</button>';toolBody.append(toolCommit);
  const stageIds=['stageMapGeolocation','replaceMapGeoreference','applyRoadDesign','finishRoadDraw','finishRoadMove','shapeStop','connectRoads','assignJunction','connectJunction','saveLaneRows','generateJunctionMovements','optimizeJunction','createRoundabout','importStructureTemplate'];
  $('deleteRoad').classList.add('danger');$('deleteRoad').textContent='删除选中道路（加入草稿）';$('optimizeRoad').textContent='生成自动过渡（加入草稿）';
  
  function makeStageBar(footer){const button=document.createElement('button');button.type='button';button.className='primary editor-stage-button';button.textContent='加入草稿';button.setAttribute('aria-label','将当前编辑加入草稿');footer.prepend(button);const state={footer,button,active:true,action:footer===commit?'applyRoadDesign':'finishRoadDraw'};button.onclick=()=>{const source=$(state.action);if(source&&!source.disabled)source.click();};return state;}
  const templateCommit=document.createElement('div');templateCommit.className='editor-pair editor-commit';templateCommit.innerHTML='<button id=templateDiscardDraft>放弃草稿</button><button id=templateApplyDraft class=primary>更新地图</button>';templateBody.append(templateCommit);
  const editorStage=makeStageBar(commit),toolStage=makeStageBar(toolCommit),templateStage=makeStageBar(templateCommit);
  const stageOwner=node=>{if(node.closest('.surface-mark-editor'))return null;if(node.closest('.map-geolocation'))return node.matches('[data-longitude],[data-latitude],[data-stage]')?'stageMapGeolocation':'replaceMapGeoreference';if(node.closest('#structureLibrary'))return 'importStructureTemplate';if(node.closest('#multiJunctionEditor'))return 'generateJunctionMovements';if(node.closest('#laneEditor'))return 'saveLaneRows';if(node.closest('#roadTransitionPanel'))return 'optimizeRoad';if(node.closest('#roadPropertiesPanel'))return 'applyRoadDesign';if(node.closest('#drawPropertiesPanel'))return 'finishRoadDraw';if(node.closest('#junctionTools'))return 'connectJunction';if(node.closest('#roadPairingControls'))return 'connectRoads';if(node.closest('#shapeControlPanel'))return 'shapeStop';if(node.closest('#roadMovePanel'))return 'finishRoadMove';if(node.closest('#roundaboutControls'))return 'createRoundabout';if(node.closest('#drawRoadPanel'))return 'finishRoadDraw';return null;};
  for(const panel of [body,toolBody,templateBody]){panel.addEventListener('focusin',event=>{const owner=stageOwner(event.target);if(owner){(panel===body?editorStage:panel===templateBody?templateStage:toolStage).action=owner;refreshStageActions();}});panel.addEventListener('input',event=>{const owner=stageOwner(event.target);if(owner){(panel===body?editorStage:panel===templateBody?templateStage:toolStage).action=owner;refreshStageActions();}});}
  function syncStageBar(state){state.button.disabled=!state.active||!$(state.action)||$(state.action).disabled;}
  function refreshStageActions(){
   const editorAllowed=editorWorkflow==='junction'?[({multi:'generateJunctionMovements',manual:'saveLaneRows',repair:'optimizeJunction'}[$('connectionPanel').dataset.junctionTask]||'saveLaneRows')]:roadTab==='connections'?['connectRoads','deleteRoad','optimizeRoad']:['applyRoadDesign'];
   const toolAllowed=toolWorkflow==='shape'?['shapeStop']:toolWorkflow==='move'?['finishRoadMove','stageMapGeolocation','replaceMapGeoreference']:['finishRoadDraw'];
   for(const [state,allowed] of [[editorStage,editorAllowed],[toolStage,toolAllowed],[templateStage,[roundabout.action()]]]){if(!allowed.includes(state.action))state.action=allowed[0];state.button.textContent=state===editorStage&&editorWorkflow==='junction'?({generateJunctionMovements:'生成连接并加入草稿',saveLaneRows:'车道映射加入草稿',optimizeJunction:'检查并加入草稿'}[state.action]||'加入草稿'):'加入草稿';if(['stageMapGeolocation','replaceMapGeoreference'].includes(state.action))state.button.textContent=$(state.action).textContent;state.button.title=$(state.action)?.textContent.trim()||'请先选择编辑操作';syncStageBar(state);}
  }
  for(const id of stageIds){const source=$(id);if(source){if(!['stageMapGeolocation','replaceMapGeoreference'].includes(id))source.classList.add('editor-stage-source');new MutationObserver(()=>[editorStage,toolStage,templateStage].forEach(syncStageBar)).observe(source,{attributes:true,attributeFilter:['disabled','hidden']});}}
  for(const [mirror,source] of [['toolDiscardDraft','discardDraft'],['toolApplyDraft','applyDraft'],['templateDiscardDraft','discardDraft'],['templateApplyDraft','applyDraft']]){const sync=()=>$(mirror).disabled=$(source).disabled;sync();new MutationObserver(sync).observe($(source),{attributes:true,attributeFilter:['disabled']});$(mirror).addEventListener('click',()=>$(source).click());}
 const syncTemplate=()=>{roundabout.show(!$('templatePanel').hidden);refreshStageActions();};new MutationObserver(syncTemplate).observe($('templatePanel'),{attributes:true,attributeFilter:['hidden']});syncTemplate();
 const tools=$('openRoadTools');
 tools.addEventListener('click',()=>{if(!$('roadToolsPanel').hidden){mode.value=toolWorkflow;mode.dispatchEvent(new Event('change'));}});
 $('openRoadEditor').addEventListener('click',()=>{if(['draw','move','shape','roundabout'].includes(mode.value)){mode.value=editorWorkflow;mode.dispatchEvent(new Event('change'));}},true);
 
 document.addEventListener('road-selection-change',()=>{shape.hidden=toolWorkflow!=='shape';});
 new MutationObserver(()=>{if($('roadToolsPanel').hidden){clear();lastToolWorkflow=undefined;}}).observe($('roadToolsPanel'),{attributes:true,attributeFilter:['hidden']});
 document.addEventListener('map-source-change',()=>{clear();roundabout.reset();});
 document.addEventListener('template-task-change',refreshStageActions);document.addEventListener('junction-task-change',refreshStageActions);mode.addEventListener('change',show);document.addEventListener('editor-mode-sync',show);show();
 for(const id of ['open','demo','discardDraft','applyDraft'])$(id).addEventListener('click',clear);
 document.addEventListener('keydown',e=>{if(e.key==='Escape')context.scene().drawRoad(null);});
 return {clear};
}
