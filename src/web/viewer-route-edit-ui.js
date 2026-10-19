import {selectScenarioControl} from '/domain/scenario-control-selection.js';

const copyPoints=points=>points.map(point=>({...point,position:[...point.position]}));
const samePoints=(a,b)=>a.length===b.length&&a.every((point,index)=>point.kind===b[index].kind&&point.sourceDistance===b[index].sourceDistance&&point.position.every((value,axis)=>value===b[index].position[axis]));
const pointRole=(point,index,length)=>point.kind==='start'?'路线起点':point.kind==='end'?'路线终点':point.kind==='via'?`路线途经点 ${point.stopIndex??index}`:index===0?'路线起点':index===length-1?'路线终点':`采样点 ${index+1}`;
const pointType=point=>({start:'起点',end:'终点',via:'途经',sample:'采样'}[point.kind]??'采样');
const pointKey=point=>point?String(point.id??`${point.kind}:${point.stopIndex??''}:${point.sourceDistance}`):null;
const coordinate=value=>String(Number(value.toFixed(6)));
const validPoint=point=>Array.isArray(point?.position)&&point.position.length===3&&point.position.every(Number.isFinite);

/** Geometry edits retain the original ordered route stops as a separate contract. */
export function setupRouteControlEditor({host,scene,origin,route,stops,available,sample,moveSurface,smooth,commit,beforeBegin=()=>true,changed=()=>{},status=()=>{}}){
 const section=document.createElement('section');section.id='routeControlEditor';section.hidden=true;
 section.innerHTML=`<div class="route-section-title"><h3 id="routeControlHeading">路线控制点</h3></div><p class="note" data-help data-help-anchor="routeControlHeading">沿已规划路线均匀采样控制点，数量包含两端；原路线起点、途经点和终点另外保留，重合时合并。列表与地图选中项同步。Shift 点击另一点可选中两点之间的所有点，Ctrl / Cmd 点击可增减多选。拖动选中组或修改列表 X / Y 可在路面上同步平移，不吸附车道中心线。× 可删除普通采样点，起点、途经点和终点保留，至少保留 3 点。金色为平滑候选，灰色为当前路线。点击“平滑并应用路线”后更新预览和导出；原路线选点保持不变。F 定位当前点。无法贴合路面时保留原路线与待修改控制点。</p><button id="routeControlToggle" type="button" aria-pressed="false">编辑路线控制点</button><div id="routeControlFields" hidden><div class="route-control-sampling"><label><span>均匀采样数量</span><input id="routeControlCount" aria-label="均匀采样数量" type="number" min="3" max="65" step="1" value="9"></label><button id="routeControlResample" type="button">更新采样</button></div><p id="routeControlCountNote" class="note"></p><div class="scenario-trajectory-table-wrap" aria-label="路线控制点列表"><table class="scenario-trajectory-table"><thead><tr><th scope="col">点</th><th scope="col">类型</th><th scope="col">X（米）</th><th scope="col">Y（米）</th><th scope="col" class="trajectory-delete-heading" aria-label="删除控制点"></th></tr></thead><tbody id="routeControlPoints"></tbody></table></div><div class="route-control-selection"><label class="route-toggle trajectory-select-all"><input id="routeControlSelectAll" type="checkbox">全选</label><p id="routeControlSelectionStatus" class="note" role="status"></p></div><p id="routeControlMeta" class="note"></p><div class="route-control-actions"><button id="routeControlFocus" type="button">定位控制点</button><button id="routeControlMove" type="button" aria-pressed="false">重新选取位置</button></div><p id="routeControlLegend" class="route-control-legend note" hidden><span><i class="route-control-original"></i>当前路线</span><span><i class="route-control-candidate"></i>平滑候选</span></p><div class="route-control-actions"><button id="routeControlApply" type="button" class="primary">平滑并应用路线</button><button id="routeControlCancel" type="button">取消修改</button></div><p id="routeControlStatus" class="note" role="status"></p></div>`;host.append(section);
 const $=id=>section.querySelector('#'+id),overlay=()=>scene()?.routeEditor;
 let active=false,inScope=false,busy=false,previewBusy=false,points=[],baseline=[],index=-1,selection=[],selectionAnchor=null,generation=0,pickMode=null,configuredCount=9,sampledCount=9,baselineCount=9,candidateRoute=null,candidateValid=false;
 const locked=()=>busy||previewBusy;
 const dirty=()=>active&&(configuredCount!==baselineCount||!samePoints(points,baseline));
 const needsResample=()=>configuredCount!==sampledCount;
 const overlayVisible=()=>active&&inScope&&!locked()&&!pickMode&&points.length>0;
 const anchorIndex=()=>points.findIndex(point=>pointKey(point)===selectionAnchor);
 const say=text=>{$('routeControlStatus').textContent=text;status(text);};
 function stopPick(){if(pickMode)scene()?.routePick(null);pickMode=null;}
 function canDelete(value){return points.length>3&&points[value]?.kind==='sample'&&!points[value].mandatory;}
 function pointRows({scroll=false,force=false}={}){
  const body=$('routeControlPoints');
  if(body.children.length!==points.length||points.some((point,i)=>body.children[i]?.dataset.key!==pointKey(point))){
   body.replaceChildren();
   for(const [i,point]of points.entries()){
    const row=document.createElement('tr');row.dataset.index=String(i);row.dataset.key=pointKey(point);row.setAttribute('aria-label',`路线控制点 ${i+1}`);row.innerHTML=`<th scope="row">${i+1}</th><td class="trajectory-point-type"></td><td><input type="number" step="any" data-axis="x" aria-label="路线控制点 ${i+1} X 坐标"></td><td><input type="number" step="any" data-axis="y" aria-label="路线控制点 ${i+1} Y 坐标"></td>`;
    const cell=document.createElement('td'),remove=document.createElement('button');remove.type='button';remove.className='trajectory-point-delete';remove.textContent='×';remove.setAttribute('aria-label',`删除路线控制点 ${i+1}`);remove.addEventListener('pointerdown',event=>event.stopPropagation());remove.onclick=event=>{event.stopPropagation();deleteControl(i);};cell.append(remove);row.append(cell);
    row.addEventListener('pointerdown',event=>{if(event.button!==0||event.target.closest('button')||locked()||pickMode)return;if(event.shiftKey||event.ctrlKey||event.metaKey)event.preventDefault();select(i,{shift:event.shiftKey,toggle:event.ctrlKey||event.metaKey});});
    row.addEventListener('keydown',event=>{if(event.target!==row||!['Enter',' '].includes(event.key)||locked()||pickMode)return;event.preventDefault();select(i,{shift:event.shiftKey,toggle:event.ctrlKey||event.metaKey});});
    for(const input of row.querySelectorAll('input'))input.onchange=()=>editCoordinate(i,input.dataset.axis);body.append(row);
   }
  }
  for(const row of body.children){
   const i=Number(row.dataset.index),point=points[i];row.classList.toggle('is-selected',selection.includes(i));row.classList.toggle('is-current',i===index);row.setAttribute('aria-selected',String(selection.includes(i)));row.tabIndex=active&&!locked()&&!pickMode?0:-1;row.querySelector('.trajectory-point-type').textContent=pointType(point);row.title=pointRole(point,i,points.length)+(point.roadId!==undefined?' · 道路 '+point.roadId:'');
   for(const input of row.querySelectorAll('input')){if(force||document.activeElement!==input)input.value=coordinate(input.dataset.axis==='x'?point.position[0]:-point.position[2]);input.disabled=locked()||!active||Boolean(pickMode);}
   const remove=row.querySelector('.trajectory-point-delete');remove.disabled=locked()||!active||Boolean(pickMode)||!canDelete(i);remove.title=canDelete(i)?'删除此采样控制点':point.mandatory||point.kind!=='sample'?'路线起点、途经点和终点需保留':'至少保留 3 个控制点';
  }
  if(scroll)body.querySelector('tr.is-current')?.scrollIntoView({block:'nearest',inline:'nearest'});
 }
 function paint(){
  section.hidden=!route();$('routeControlFields').hidden=!active;$('routeControlToggle').textContent=active?'结束控制点编辑':'编辑路线控制点';$('routeControlToggle').setAttribute('aria-pressed',String(active));$('routeControlToggle').disabled=locked()||!active&&!available();
  const point=points[index];$('routeControlMeta').textContent=point?`${pointRole(point,index,points.length)}${point.roadId!==undefined?' · 道路 '+point.roadId:''} · 沿路面自由移动`:'';
  $('routeControlCountNote').textContent=points.length?`均匀采样数量 ${sampledCount}（含两端）；当前保留 ${points.length} 个控制点，含原路线选点。${needsResample()?'数量已修改，请更新采样。':''}`:'';
  if(document.activeElement!==$('routeControlCount'))$('routeControlCount').value=String(configuredCount);
  for(const id of ['routeControlCount','routeControlResample','routeControlFocus','routeControlMove','routeControlSelectAll'])$(id).disabled=locked()||!active||Boolean(pickMode)&&id!=='routeControlMove';
  $('routeControlFocus').disabled||=!point;$('routeControlMove').disabled||=!point;
  const all=$('routeControlSelectAll');all.checked=points.length>0&&selection.length===points.length;all.indeterminate=selection.length>0&&selection.length<points.length;$('routeControlSelectionStatus').textContent=`已选 ${selection.length} / ${points.length} 个控制点`;
  $('routeControlApply').disabled=locked()||!dirty()||Boolean(pickMode)||needsResample();$('routeControlCancel').disabled=locked()||!dirty()&&!pickMode;
  $('routeControlMove').setAttribute('aria-pressed',String(Boolean(pickMode)));$('routeControlLegend').hidden=!candidateRoute;pointRows();
 }
 function syncOverlay(){
  const view=overlay();if(!view)return;
  if(!active||!inScope){view.clear();return;}
  view.show({points,origin:origin(),selectedIndex:index,selectedIndices:selection,selectionAnchorIndex:anchorIndex(),candidateRoute,originalRoute:route(),onSelect:select,onSelection:(indices,current,{anchorIndex:anchor=current}={})=>{if(!active||locked()||!inScope)return;selectionAnchor=pointKey(points[anchor]);setSelection(indices,current,{scroll:true});},onMove:(i,pick,group)=>move(i,pick,group),onMiss:message=>say(typeof message==='string'?message:'未命中道路表面，控制点已恢复。请拖到可见路面。')});view.setEnabled(overlayVisible());
 }
 function update(){paint();syncOverlay();changed();}
 function setSelection(indices,current,{scroll=false}={}){
  selection=[...new Set(indices)].filter(i=>Number.isInteger(i)&&i>=0&&i<points.length).sort((a,b)=>a-b);index=selection.includes(current)?current:selection.includes(index)?index:selection[0]??-1;
  paint();if(overlay()?.setSelection)overlay().setSelection(selection,index,{anchorIndex:anchorIndex()});else overlay()?.select(index);if(scroll)pointRows({scroll:true});changed();
 }
 function select(value,{shift=false,toggle=false}={}){if(!active||locked()||pickMode||!Number.isInteger(value)||value<0||value>=points.length)return;const picked=selectScenarioControl(points.map(point=>({...point,visible:true})),selection,value,{anchorIndex:anchorIndex(),shift,toggle});selectionAnchor=pointKey(points[picked.anchorIndex]);setSelection(picked.selection,picked.activeIndex);}
 function validatePoints(result){if(!Array.isArray(result)||result.length<3||result.some(point=>!validPoint(point)))throw Error('控制点计算结果无效');return copyPoints(result);}
 function retainSelection(previous,oldCurrent=index){const keys=selection.map(i=>pointKey(previous[i])),currentKey=pointKey(previous[oldCurrent]);selection=points.flatMap((point,i)=>keys.includes(pointKey(point))?[i]:[]);index=points.findIndex(point=>pointKey(point)===currentKey);if(index<0&&oldCurrent>=0){index=Math.min(oldCurrent,points.length-1);if(!selection.length&&index>=0)selection=[index];}if(!selection.includes(index))index=selection[0]??-1;if(anchorIndex()<0)selectionAnchor=null;}
 async function preview(){
  if(!active||locked()||!dirty())return;
  const token=generation;previewBusy=true;candidateRoute=null;candidateValid=false;update();say('正在生成平滑候选路线…');
  try{const result=await smooth({route:route(),controls:copyPoints(points)});if(token!==generation)return;candidateRoute=result;candidateValid=true;say('金色为平滑候选路线，当前路线保留为灰色参考；点击“平滑并应用路线”后生效。');}
  catch(error){if(token===generation){candidateRoute=error.candidateRoute??null;candidateValid=false;say('候选路线未应用：'+error.message+'。请调整控制点，或取消修改。');}}
  finally{if(token===generation){previewBusy=false;update();}}
 }
 async function move(target,pick,{points:groupPoints,selectedIndices}={}){
  if(!active||locked()||!inScope||!points[target])return;stopPick();
  if(!validPoint(pick)||groupPoints!==undefined&&(!Array.isArray(groupPoints)||groupPoints.length!==points.length||groupPoints.some(point=>!validPoint(point)))){say('控制点坐标无效，当前修改保留。');return;}
  const moving=Array.isArray(selectedIndices)?[...new Set(selectedIndices)].filter(i=>Number.isInteger(i)&&points[i]):selection.includes(target)?[...selection]:[target];if(!moving.includes(target))moving.push(target);
  const previous=copyPoints(points),delta=pick.position.map((value,axis)=>value-previous[target].position[axis]);
  const requests=moving.map(i=>({i,pick:{...(i===target?pick:{}),position:groupPoints?[...groupPoints[i].position]:i===target?[...pick.position]:previous[i].position.map((value,axis)=>value+(axis===1?0:delta[axis]))}}));
  busy=true;let moved=false;const token=generation;update();say('正在读取所选控制点的路面…');
  try{
   const movedPoints=await Promise.all(requests.map(async item=>{const point=await moveSurface(item.pick,{previous:previous[item.i]});if(!validPoint(point))throw Error('控制点坐标无效');return {i:item.i,point};}));if(token!==generation)return;
   const next=copyPoints(previous);for(const {i,point}of movedPoints)next[i]={...next[i],...point,position:[...point.position],id:previous[i].id,kind:previous[i].kind,sourceDistance:previous[i].sourceDistance,mandatory:previous[i].mandatory,stopIndex:previous[i].stopIndex};points=next;selection=moving.sort((a,b)=>a-b);index=target;if(anchorIndex()<0)selectionAnchor=pointKey(points[target]);moved=true;candidateRoute=null;candidateValid=false;say('所选控制点已暂存，正在生成平滑候选。');
  }catch(error){if(token===generation){pointRows({force:true});say('所选控制点未修改：'+error.message);}}
  finally{if(token===generation){busy=false;update();if(moved)await preview();}}
 }
 function arm(){
  if(!active||locked()||!inScope||!points[index])return;if(pickMode){stopPick();say('已取消重新选取位置，待修改控制点保留。');update();return;}pickMode='move';overlay()?.setEnabled(false);
  scene()?.routePick((roadId,position)=>move(index,{roadId,position:position.map((value,axis)=>value+origin()[axis])}));paint();changed();say('点击道路表面移动当前控制点；多选时所选组同步平移，不吸附车道中心线。Esc 取消。');
 }
 function finish(){if(!active||locked())return false;if(dirty()){say('请先应用或取消控制点修改，再结束编辑。');return false;}stopPick();active=false;points=[];baseline=[];selection=[];selectionAnchor=null;index=-1;candidateRoute=null;candidateValid=false;generation++;update();scene()?.routing.showStops(stops(),origin());return true;}
 $('routeControlToggle').onclick=async()=>{
  if(active){finish();return;}if(!available()||!route()||beforeBegin()===false)return;scene()?.routing.stop();active=busy=true;const saved=route().shapeEdit?.controls,requested=route().shapeEdit?.requestedControlCount;configuredCount=sampledCount=baselineCount=Number.isInteger(requested)&&requested>=3&&requested<=65?requested:9;index=-1;selection=[];selectionAnchor=null;candidateRoute=null;candidateValid=false;const token=++generation;update();say('正在载入路线控制点…');
  try{const result=saved??await sample({route:route(),stops:stops(),count:configuredCount});if(token!==generation)return;points=validatePoints(result);baseline=copyPoints(points);index=0;selection=[0];selectionAnchor=pointKey(points[0]);say('列表与地图可同步多选，拖动或修改 X / Y 可平移所选组；调整数量后点击“更新采样”。');}
  catch(error){if(token===generation){active=false;points=[];baseline=[];selection=[];index=-1;say('无法进入控制点编辑：'+error.message);}}
  finally{if(token===generation){busy=false;update();}}
 };
 $('routeControlCount').onchange=()=>{const value=$('routeControlCount').valueAsNumber;if(!Number.isInteger(value)||value<3||value>65){$('routeControlCount').value=String(configuredCount);say('均匀采样数量应为 3–65 的整数。');return;}configuredCount=value;paint();changed();if(needsResample())say('数量已修改；点击“更新采样”沿当前候选曲线重新生成控制点。');};
 $('routeControlResample').onclick=async()=>{
  if(!active||locked()||pickMode)return;const count=$('routeControlCount').valueAsNumber;if(!Number.isInteger(count)||count<3||count>65){say('均匀采样数量应为 3–65 的整数。');return;}configuredCount=count;busy=true;let resampled=false;const token=generation,previous=points;update();say('正在沿当前曲线重新均匀采样…');
  try{const result=await sample({route:route(),stops:stops(),count,controls:copyPoints(points)});if(token!==generation)return;points=validatePoints(result);sampledCount=count;retainSelection(previous);resampled=true;candidateRoute=null;candidateValid=false;say('已沿当前曲线更新采样，正在生成平滑候选。');}
  catch(error){if(token===generation)say('未更新采样，当前控制点保留：'+error.message);}
  finally{if(token===generation){busy=false;update();if(resampled)await preview();}}
 };
 function editCoordinate(target,axis){if(!active||locked()||pickMode||!points[target])return;const row=$('routeControlPoints').querySelector(`tr[data-index="${target}"]`),input=row.querySelector(`[data-axis="${axis}"]`);if(!input.value.trim()||!Number.isFinite(input.valueAsNumber)){say('请输入有效的 X / Y 坐标。');pointRows({force:true});return;}const position=[...points[target].position];position[axis==='x'?0:2]=axis==='x'?input.valueAsNumber:-input.valueAsNumber;move(target,{position});}
 async function deleteControl(target){
  if(!active||locked()||pickMode||!canDelete(target))return;const previous=points;points=points.filter((point,i)=>i!==target);retainSelection(previous);candidateRoute=null;candidateValid=false;update();say('采样控制点已删除；原路线选点保持不变，正在生成平滑候选。');await preview();
 }
 $('routeControlSelectAll').onchange=()=>{if(!active||locked()||pickMode)return;selectionAnchor=null;setSelection($('routeControlSelectAll').checked?points.map((point,i)=>i):[],index);};
 $('routeControlFocus').onclick=()=>{if(active&&points[index])scene()?.focusPoint(points[index].position.map((value,axis)=>value-origin()[axis]));};$('routeControlMove').onclick=arm;
 $('routeControlCancel').onclick=()=>{if(locked())return;stopPick();const previous=points;points=copyPoints(baseline);retainSelection(previous);configuredCount=sampledCount=baselineCount;candidateRoute=null;candidateValid=false;say('已取消修改，保留当前路线与原路线选点。');update();};
 $('routeControlApply').onclick=async()=>{
  if(!dirty()||locked()||pickMode||needsResample())return;busy=true;const token=generation,controls=copyPoints(points),cached=candidateValid?candidateRoute:null;update();say('正在平滑并检查路线与道路表面…');
  try{const result=cached??await smooth({route:route(),controls});if(token!==generation)return;const applied=result.shapeEdit?.controls?validatePoints(result.shapeEdit.controls):controls;result.shapeEdit={...result.shapeEdit,controls:copyPoints(applied),requestedControlCount:configuredCount};commit(copyPoints(applied),result);baseline=copyPoints(applied);points=copyPoints(applied);baselineCount=sampledCount=configuredCount;candidateRoute=null;candidateValid=false;say('平滑路线已应用，预览与导出已更新；原路线选点保持不变。');}
  catch(error){if(token===generation){candidateRoute=error.candidateRoute??candidateRoute;candidateValid=false;say('未应用，原路线已保留：'+error.message+'。请调整控制点或取消修改。');}}
  finally{if(token===generation){busy=false;update();}}
 };
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&active&&!locked()&&pickMode){event.preventDefault();event.stopImmediatePropagation();stopPick();say('已取消道路选点，待应用修改保留。');update();}},true);
 return {active:()=>active,overlayVisible,busy:locked,dirty,points:()=>active?copyPoints(points):null,select,finish,refresh:paint,setScope(value){inScope=Boolean(value);if(!inScope)stopPick();update();},reset(){generation++;stopPick();active=busy=previewBusy=false;points=[];baseline=[];selection=[];selectionAnchor=null;index=-1;configuredCount=sampledCount=baselineCount=9;candidateRoute=null;candidateValid=false;overlay()?.clear();paint();changed();},inspect:()=>({active,busy:locked(),dirty:dirty(),selectedIndex:index,selection:[...selection],selectionAnchorIndex:anchorIndex(),points:copyPoints(points),picking:pickMode,sampleCount:sampledCount,requestedCount:configuredCount,candidateRoute,candidateValid})};
}
