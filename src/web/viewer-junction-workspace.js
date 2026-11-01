import {createIndexedMapWorker} from './viewer-indexed-worker.js';
export function setupJunctionWorkspace(context){
 const $=id=>document.getElementById(id),tools=$('junctionTools'),pair=$('roadPairingControls'),panel=$('connectionPanel');
 const lane=$('laneEditor'),optimize=$('optimizeJunction'),assign=$('assignJunction'),connect=$('connectJunction');
 const scope=document.createElement('section');scope.className='junction-scope';scope.innerHTML='<h3>当前编辑路口</h3><p data-help class="note">先指定路口 ID。已有路口按源文件连接关系带入外部道路及端点；新建路口在地图点选道路后添加。生成的连接进入草稿，确认后更新地图。</p><datalist id="junctionChoices"></datalist><p id="junctionContextStatus" class="note" role="status">输入已有或新建路口 ID。</p>';
 const useSelected=$('useSelectedJunction'),label=$('junctionId').closest('label');label.firstChild.textContent='路口 ID ';$('junctionId').setAttribute('list','junctionChoices');const idRow=document.createElement('div');idRow.className='junction-id-row';scope.querySelector('h3').after(idRow);idRow.append(label,useSelected);useSelected.textContent='带入选中';useSelected.title='使用地图选中的路口';useSelected.setAttribute('aria-label','使用地图选中的路口');
 const tabs=document.createElement('div');tabs.className='road-edit-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','路口编辑功能');
 tools.replaceChildren(scope,tabs,$('multiJunctionEditor'));
 // The scope is shared, while manual mapping and automatic generation are independent pages.
 pair.parentElement.prepend(tools);pair.append(lane);$('multiJunctionEditor').querySelector('h3').textContent='多道路自动连接';
 const actions=document.createElement('div');actions.className='junction-scope-actions';scope.append(actions);
 optimize.classList.remove('editor-stage-source');optimize.textContent='检查路口';optimize.title='检查当前 ID 的路口并加入草稿；确认预览后更新地图';actions.append(optimize);
 const deleteJunction=document.createElement('button');deleteJunction.id='deleteJunction';deleteJunction.type='button';deleteJunction.className='danger';deleteJunction.textContent='删除路口';deleteJunction.title='删除当前路口 ID 及其连接道路，保留外部道路；先加入草稿，可撤回';deleteJunction.onclick=()=>context.stage('deleteJunction');actions.append(deleteJunction);
 const deleteRoad=document.createElement('button');deleteRoad.id='deleteSelectedRoad';deleteRoad.type='button';deleteRoad.className='danger';deleteRoad.textContent='删除选中道路';deleteRoad.title='删除地图选中的道路并加入草稿';deleteRoad.onclick=()=>$('deleteRoad').click();actions.append(deleteRoad);
 const updateActions=()=>{deleteJunction.disabled=optimize.disabled;deleteRoad.disabled=$('deleteRoad').disabled;};updateActions();for(const source of [optimize,$('deleteRoad')])new MutationObserver(updateActions).observe(source,{attributes:true,attributeFilter:['disabled']});
 assign.hidden=connect.hidden=true;tools.append(assign,connect);
 const rules=$('multiJunctionEditor').querySelector('details');rules.classList.add('junction-turn-rules');$('multiJunctionEditor').append(rules);
 const preview=$('previewEdits').closest('label');preview.lastChild.textContent='同步预览草稿';preview.title='全局开关：同步显示所有编辑草稿，青色表示新增或优化道路';$('furnitureGround').closest('label').before(preview);
 document.addEventListener('junction-deleted',()=>{stop();loadedId=null;$('junctionId').value='';context.resetPair();$('junctionArms').replaceChildren();$('junctionContextStatus').textContent='路口删除已加入草稿；可在草稿记录中撤回。';context.refresh();});
 const quick=pair.querySelector('.connection-quick'),a=$('setFrom'),b=$('setTo'),ar=$('fromRoad'),br=$('toRoad'),swap=$('swapRoads');quick.replaceChildren();quick.append(a,b,ar,br,swap);
 for(const [name,buttonId,roadId,endId]of [['A · 入口道路','setFrom','fromRoad','laneFromEnd'],['B · 出口道路','setTo','toRoad','laneToEnd']]){
  const card=document.createElement('section');card.className='junction-endpoint-card';const title=document.createElement('h4');title.textContent=name;card.append(title,$(buttonId),$(roadId),$(endId).closest('label'));quick.append(card);
 }
 quick.append($('swapRoads'));$('laneHint').textContent='分别点选道路并设为 A/B，确认各自端点后读取车道。';
 let task='multi',reader=null,serial=0,loadedId=null;
 const buttons=new Map();
 for(const [key,title]of [['multi','多道路自动连接'],['manual','逐车道连接']]){const button=document.createElement('button');button.type='button';button.textContent=title;button.setAttribute('role','tab');button.onclick=()=>{task=key;sync();};buttons.set(key,button);tabs.append(button);}
 function sync(){const junction=panel.dataset.workflow==='junction';panel.dataset.junctionTask=task;tools.hidden=!junction;lane.hidden=!junction;$('editSelected').hidden=junction&&task!=='manual';for(const id of ['laneFromEnd','laneToEnd'])$(id).closest('label').hidden=!junction;pair.hidden=junction&&task!=='manual';pair.open=true;$('multiJunctionEditor').hidden=task!=='multi';for(const [key,button]of buttons)button.setAttribute('aria-selected',String(key===task));document.dispatchEvent(new Event('junction-task-change'));}
 function stop(){reader?.terminate();reader=null;serial++;}
 function loadScope(){
  stop();context.resetPair();const id=$('junctionId').value.trim(),file=context.file();loadedId=id;$('junctionArms').replaceChildren();context.refresh();
  if(!id||!file){$('junctionContextStatus').textContent='载入地图后，输入已有或新建路口 ID。';return;}
  const token=serial;reader=createIndexedMapWorker('/viewer-connect-worker.js',{type:'module'});$('junctionContextStatus').textContent='正在读取路口道路与端点…';
  reader.onmessage=({data})=>{if(token!==serial||file!==context.file()||id!==$('junctionId').value.trim())return;stop();if(data.type==='error'){$('junctionContextStatus').textContent='读取失败：'+data.message;return;}
   for(const arm of data.arms)context.addArm(arm);
   $('junctionContextStatus').textContent=data.exists?`路口 ${id}：${data.arms.length} 个外部道路端点，${data.connectorIds.length} 条已有连接道路。${data.warnings.join('；')}`:`新建路口 ${id}：在地图点选道路，再点击“添加选中道路端点”。`;
   context.refresh();
  };reader.onerror=()=>{stop();$('junctionContextStatus').textContent='读取路口失败，请重新选择 ID。';};reader.postMessage({action:'junctionContext',file,junctionId:id});
 }
 $('junctionId').addEventListener('focus',()=>{$('junctionChoices').replaceChildren(...context.ids().map(id=>new Option(id,id)));});
 $('junctionId').addEventListener('input',()=>{stop();context.resetPair();$('junctionArms').replaceChildren();loadedId=null;context.refresh();});$('junctionId').addEventListener('change',loadScope);
 $('useSelectedJunction').onclick=()=>{const junction=context.selectedJunction();if(junction){$('junctionId').value=junction.id;loadScope();}};
 $('addJunctionArm').textContent='＋ 添加选中道路端点';$('addJunctionArm').onclick=()=>{
  if(!$('junctionId').value.trim()){$('junctionBatchStatus').textContent='请先指定上方路口 ID。';return;}
  const road=context.selected();if(!road||road.junction!=='-1'){$('junctionBatchStatus').textContent='请切换为道路点选，在地图选择一条外部道路。';return;}
  if([...$('junctionArms').children].some(row=>row.querySelector('select').value===road.id)){$('junctionBatchStatus').textContent='此道路已在列表中，请调整对应端点。';return;}
  context.addArm({roadId:road.id,name:road.name,end:'end'});$('junctionBatchStatus').textContent=`已添加 ${road.id}，请确认接入起点或终点。`;
 };
 document.addEventListener('editor-mode-sync',sync);$('editorMode').addEventListener('change',sync);
 document.addEventListener('road-selection-change',()=>{const junction=context.selectedJunction();if(panel.dataset.workflow==='junction'&&junction&&junction.id!==loadedId){$('junctionId').value=junction.id;loadScope();}});
 document.addEventListener('map-source-change',()=>{stop();loadedId=null;$('junctionId').value='';$('junctionArms').replaceChildren();$('junctionContextStatus').textContent='输入已有或新建路口 ID。';});
 sync();
}
