import {mountGeoreferenceCalibration} from './viewer-georeference-calibration-ui.js';
import {mountMapImpact} from './viewer-map-impact-ui.js';
import {setupCityGML} from './viewer-citygml.js';
import {registerAtlasRestartSave} from './atlas-runtime-status.js';
import {setupProjectUI} from './viewer-project-ui.js';
import {createIndexedMapWorker} from './viewer-indexed-worker.js';
import {formattedXmlFile} from './viewer-xml-download.js';
import {appendTrafficLightControl,setTrafficLightMap} from './viewer-traffic-light-state.js';
import {furnitureKind} from '/domain/road-furniture.js';
import {setupRoutePlanner} from './viewer-route-ui.js';
import {setupJunctionTraffic} from './viewer-junction-traffic-ui.js';
import {mountSurfaceMarks} from './viewer-surface-mark-ui.js';
import {setupJunctionWorkspace} from './viewer-junction-workspace.js';
import {setupHelpTips} from './viewer-help.js';
import {environmentKinds,resolveEnvironment} from '/domain/viewer-environment.js';
import {setupDefaultMap} from './viewer-default-map.js';
import {indexRoundabouts} from '/domain/viewer-groups.js';
import {setupMapGroups} from './viewer-map-groups-ui.js';
import {setupMapGroupExport} from './viewer-map-group-export-ui.js';
import {setupMapImportPlacement} from './viewer-map-import-ui.js';
import {setupRoadDesign} from './viewer-design-ui.js';
import {mergeGISRegions,gisRegionKey} from '/domain/gis-regions.js';
import {createSessionCache} from './viewer-session.js';
import {setupGISLayers} from './viewer-gis-layers.js';
import { createFloatingPanels } from './viewer-panels.js';
import { createMapScene } from './viewer-scene.js';
import { furnitureOmission } from '/domain/road-furniture.js';
import {indexJunctions,canFocusSelection} from '/domain/viewer-inspection.js';
const $=id=>document.getElementById(id);
document.addEventListener('traffic-lights-change',()=>{if(scene&&roads.length&&!worker)describe(scene.environment(selected));});
const junctionTools=document.createElement('div');junctionTools.id='junctionTools';junctionTools.innerHTML='<label>普通路口 ID <input id="junctionId" placeholder="新建或已有 junction ID"></label><button id="assignJunction" disabled>选中连接段加入路口（草稿）</button><p class="note" data-help>先连接 A/B，再将新增连接段加入路口。删除路口连接段会清理相应通行关系。</p><label><input id="previewEdits" type="checkbox" checked>同步预览草稿（青色为新增 / 优化道路）</label>';$('connectRoads').after(junctionTools);
let pendingShape=null;
let previewWorker=null;const draftHighlights=new Set();
const junctionConnect=document.createElement('button');junctionConnect.id='connectJunction';junctionConnect.textContent='连接 A/B 并加入上述路口（草稿）';$('assignJunction').after(junctionConnect);
const modeLabel=document.createElement('label');modeLabel.innerHTML='编辑模式 <select id="editorMode"><option value="road">道路编辑</option><option value="junction">路口编辑</option></select>';$('draftBadge').before(modeLabel);
const optimizeRoadButton=document.createElement('button');optimizeRoadButton.id='optimizeRoad';optimizeRoadButton.textContent='优化选中道路的车道与过渡（草稿）';$('connectRoads').after(optimizeRoadButton);
const junctionActions=document.createElement('div');junctionActions.innerHTML='<button id="useSelectedJunction">↙ 带入选中路口 ID</button><button id="optimizeJunction">检查并优化此路口（草稿）</button><p class="note" data-help>补齐已有直行方向的车道连接、校正推算连接线和 laneLink。无法确认的转向保留待复核。</p>';junctionTools.prepend(junctionActions);
const optimizationReport=document.createElement('div');optimizationReport.id='optimizationReport';optimizationReport.className='note';$('connectStatus').after(optimizationReport);
junctionTools.after($('previewEdits').closest('label'));
const lanePanel=document.createElement('section');lanePanel.id='laneEditor';lanePanel.innerHTML=`<h3>逐车道连接</h3><p class="note" data-help>① 选道路并设为 A/B → ② 选择端点 → ③ 添加映射，预览后更新。</p><label>A 入口端点 <select id="laneFromEnd"><option value="end">终点</option><option value="start">起点</option></select></label><label>B 出口端点 <select id="laneToEnd"><option value="start">起点</option><option value="end">终点</option></select></label><button id="loadLaneOptions">读取 A/B 可用车道</button><div id="laneRows"></div><button id="addLaneRow" disabled>＋ 添加一条映射</button><button id="saveLaneRows" disabled>将车道连接加入草稿</button><p id="laneHint" class="note">先在地图或道路目录选路，设为 A、B。路口 ID 使用下方输入框。</p>`;junctionActions.after(lanePanel);lanePanel.querySelector('h3').after($('junctionId').closest('label'));$('setFrom').textContent='设为入口道路 A';$('setTo').textContent='设为出口道路 B';
const multiJunction=document.createElement('section');multiJunction.id='multiJunctionEditor';multiJunction.innerHTML='<h3>多道路路口</h3><p class="note" data-help>添加 3–12 条外部道路并选择接入端点，自动遍历道路间转向和车道组合。结果进入草稿供复核。</p><details><summary>默认车道转向规则</summary><ul class="note"><li>单车道：可直行、左转、右转</li><li>双车道：内侧可直行或左转；外侧可直行或右转</li><li>三车道：内侧仅左转；中间直行连接出口内侧与中间；外侧右转并直行连接出口外侧</li><li>四车道及以上：内侧仅左转，中间直行，外侧仅右转</li><li>一、二车道端点有中央隔离带时，最内侧车道可掉头</li></ul></details><div id="junctionArms"></div><button id="addJunctionArm" type="button">＋ 添加道路端点</button><button id="generateJunctionMovements" type="button" disabled>生成默认转向连接（草稿）</button><p id="junctionBatchStatus" class="note" role="status"></p>';lanePanel.after(multiJunction);
function addJunctionArm(preset){const row=document.createElement('div');row.className='junction-arm-row';const road=document.createElement('select');road.setAttribute('aria-label','路口道路');for(const item of roads.filter(r=>r.junction==='-1')){const option=document.createElement('option');option.value=item.id;option.textContent=`${item.name||'未命名道路'} · ${item.id}`;road.append(option);}const used=new Set([...$('junctionArms').querySelectorAll('.junction-arm-row select:first-child')].map(select=>select.value)),preferred=[...road.options].find(option=>!used.has(option.value));if(preferred)road.value=preferred.value;const end=document.createElement('select');end.setAttribute('aria-label','接入端点');for(const [value,label]of [['start','起点'],['end','终点']]){const option=document.createElement('option');option.value=value;option.textContent=label;end.append(option);}const remove=document.createElement('button');remove.type='button';remove.textContent='移除';remove.onclick=()=>{row.remove();updateConnectionControls();};road.onchange=end.onchange=updateConnectionControls;if(preset?.roadId){if(![...road.options].some(o=>o.value===preset.roadId))road.add(new Option(preset.name||preset.roadId,preset.roadId));road.value=preset.roadId;end.value=preset.end||'end';}row.append(road,end,remove);$('junctionArms').append(row);updateConnectionControls();}
function resetJunctionArms(){const root=$('junctionArms');root.replaceChildren();}
$('addJunctionArm').onclick=addJunctionArm;
$('generateJunctionMovements').onclick=()=>stageEdit('junctionMovements',{arms:[...$('junctionArms').children].map(row=>({roadId:row.querySelector('select').value,end:row.querySelectorAll('select')[1].value}))});
let laneOptions=null,laneRequest=0,pickedFromLane=null;
function invalidateLanes(){laneRequest++;laneOptions=null;pickedFromLane=null;scene?.setLanePorts([]);$('laneRows').replaceChildren();$('addLaneRow').disabled=$('saveLaneRows').disabled=true;}
function addLaneRow(mapping){if(!laneOptions)return;const row=document.createElement('div');row.className='lane-mapping-row';for(const key of ['from','to']){const select=document.createElement('select');select.dataset.side=key;select.setAttribute('aria-label',key==='from'?'入口车道':'出口车道');for(const lane of laneOptions[key]){const o=document.createElement('option');o.value=lane.id;o.textContent=`${key==='from'?'入口':'出口'} ${lane.id} · ${lane.width.toFixed(2)} m`;select.append(o);}if(mapping)select.value=mapping[key];row.append(select);}const remove=document.createElement('button');remove.textContent='删除';remove.onclick=()=>row.remove();row.append(remove);$('laneRows').append(row);}
$('loadLaneOptions').onclick=()=>{if(!fromRoad||!toRoad||connectionWorker||worker)return;invalidateLanes();const request=laneRequest,task=createIndexedMapWorker('/viewer-connect-worker.js',{type:'module'});$('laneHint').textContent='读取车道…';task.onmessage=({data})=>{task.terminate();if(request!==laneRequest)return;if(data.type==='error'){$('laneHint').textContent=data.message;return;}laneOptions=data;$('addLaneRow').disabled=$('saveLaneRows').disabled=!(data.from.length&&data.to.length);$('laneHint').textContent=data.from.length&&data.to.length?'只列出通向所选端点的有效行车道。可添加多行，分别指定分流或合流。':'此端点没有符合行驶方向的车道，请切换端点。';if(data.from.length&&data.to.length){const ports=['from','to'].flatMap(side=>data[side].filter(l=>l.point).map(l=>({...l,side,position:[l.point.x-mapOrigin[0],l.point.z-mapOrigin[1],-l.point.y-mapOrigin[2]]})));scene.setLanePorts(ports,port=>{if(port.side==='from'){pickedFromLane=port.id;for(const p of ports)p.button.classList.toggle('picked',p.side==='from'&&p.id===port.id);$('laneHint').textContent='已选 A '+port.id+'，请点选 B 车道中心点；可连续选择多个 B。';}else if(pickedFromLane!==null){const exists=[...$('laneRows').children].some(row=>row.querySelector('[data-side=from]').value===String(pickedFromLane)&&row.querySelector('[data-side=to]').value===String(port.id));if(!exists)addLaneRow({from:pickedFromLane,to:port.id});$('laneHint').textContent='已添加 A '+pickedFromLane+' → B '+port.id;}else $('laneHint').textContent='请先点选 A 入口车道中心点';});if(ports.length)scene.fit({bounds:[0,1,2].map(i=>Math.min(...ports.map(p=>p.position[i]))).concat([0,1,2].map(i=>Math.max(...ports.map(p=>p.position[i]))))});$('laneHint').textContent='地图上先点 A 中心点，再点 B 中心点添加映射；也可使用下方列表。';}};task.onerror=()=>{task.terminate();$('laneHint').textContent='读取失败，请重试';};task.postMessage({action:'laneOptions',file:draftFile||workingFile,fromId:fromRoad.id,toId:toRoad.id,fromEnd:$('laneFromEnd').value,toEnd:$('laneToEnd').value});};
$('laneFromEnd').onchange=$('laneToEnd').onchange=()=>{invalidateLanes();updateConnectionControls();};$('addLaneRow').onclick=()=>addLaneRow();$('saveLaneRows').onclick=()=>stageEdit('laneConnect');
function setEditorMode(){if(pendingShape)$('editorMode').value='shape';if(['road','junction'].includes($('editorMode').value))$('connectionPanel').dataset.workflow=$('editorMode').value;const isJunction=$('connectionPanel').dataset.workflow==='junction';junctionTools.hidden=!isJunction;$('optimizeRoad').hidden=isJunction;$('connectRoads').hidden=isJunction;$('editorTitle').textContent=isJunction?'路口编辑 · 草稿':'道路编辑 · 草稿';document.dispatchEvent(new Event('editor-mode-sync'));}
$('editorMode').onchange=setEditorMode;setEditorMode();
function clearPreview(){previewWorker?.terminate();previewWorker=null;scene?.previewDraft(null);}
function previewEdits(){
  clearPreview();if(!draftFile||!$('previewEdits').checked)return;
  const task=createIndexedMapWorker('/viewer-worker.js',{type:'module'}),batches=[];previewWorker=task;
  task.onmessage=({data})=>{if(previewWorker!==task)return;if(data.type==='batch')batches.push(data.roads);if(data.type==='done'){task.terminate();previewWorker=null;scene.previewDraft(batches,[...draftHighlights]);$('connectStatus').textContent='草稿预览已同步。关闭预览可对比原地图；确认后点击更新地图。';}if(data.type==='error'){clearPreview();$('connectStatus').textContent='预览失败：'+data.message;}};
  task.onerror=()=>{clearPreview();$('connectStatus').textContent='预览处理器异常，草稿保留';};task.postMessage({file:draftFile,origin:mapOrigin,roadIds:[...draftHighlights]});
}
$('previewEdits').onchange=previewEdits;
let junctionTraffic=null;
let scene,worker,roads=[],selected=null,started=0,mapMetadata=null,mapOrigin=null,gisResult=null,gisController=null;
let osmWorker=null,osmReport=null,importSerial=0;
let junctions=new Map(),selectedJunction=null,roundabouts=new Map(),selectedRoundabout=null;
let workingFile=null,connectionWorker=null,fromRoad=null,toRoad=null,modified=false,exportingXml=false;
let batchRoadIds=[];
let mapGroupsUI=null,activeMapGroup=null,groupFocusWorker=null,replaceNextMap=false;
let draftFile=null,draftCatalog=new Map(),draftChanges=[],draftHistory=[],draftHistoryEntries=[],editSelected=null,applyingDraft=false;
const routePlanner=setupRoutePlanner({loadPackageMap:file=>new Promise((resolve,reject)=>load(file,false,null,null,{resolve,reject})),scene:()=>scene,file:()=>workingFile,inspectFile:()=>draftFile||workingFile,hasDraft:()=>Boolean(draftFile),hasRepairDraft:()=>Boolean(draftFile&&draftHistoryEntries.some(entry=>entry.module==='连接问题修复')),origin:()=>mapOrigin,busy:()=>Boolean(worker||connectionWorker||draftFile||pendingShape),editBusy:()=>Boolean(worker||connectionWorker||pendingShape),applyDraft:()=>$('applyDraft').click(),repairIssue:(diagnostic,expectedFile)=>new Promise((resolve,reject)=>{if(expectedFile!==(draftFile||workingFile))return reject(Error('地图或草稿已变化，请重新检查连接'));stageEdit('repairRouteIssue',{diagnostic},result=>result.error?reject(Error(result.error)):resolve(result));})});
const floating=createFloatingPanels(id=>{if(id==='connectionPanel'){renderDraftPicker();updateConnectionControls();}});
function status(message){$('status').textContent=message;}
try{scene=createMapScene($('viewport'),(road,inspect=false)=>{if(!road){if(selectRoad(null)!==false)status('已取消选择');return;}if($('inspectionType').value==='roundabout'){const group=roundabouts.get(road.roundaboutId);if(group){selectRoundabout(group);if(inspect)openInspection();}else status('此道路不属于已标记的环岛。');}else if($('inspectionType').value==='junction'){const junction=junctions.get(String(road.junction));if(junction){selectJunction(junction);if(inspect)openInspection();}else status('此道路不是路口连接段；可切换为道路点选。');}else if(selectRoad(road)!==false&&inspect)openInspection();});}catch(error){status(`无法启动 WebGL：${error.message}`);$('open').disabled=true;$('demo').disabled=true;}
scene?.assetsReady.then(result=>{$('assetstatus').textContent=`本地 GLB 模型 ${result.count} 个已就绪${result.failures.length?` · ${result.failures.length} 个失败，使用简化替代`:''}`;if(roads.length&&!worker)describe(scene.environment(selected));if(gisResult&&$('gisStyle').value==='models')scene.setGIS(gisResult,'models');});
function clearMapGroupSelection(){
  groupFocusWorker?.terminate();groupFocusWorker=null;
  if(activeMapGroup)scene?.selectRoads(batchRoadIds);
  activeMapGroup=null;
}
function selectRoad(road){
  clearMapGroupSelection();
  gisController?.abort();gisController=null;
  scene?.shapeEditor.clear();selectedJunction=null;selectedRoundabout=null;selected=road;scene.select(road);$('selectionTitle').textContent='选中道路';$('details').replaceChildren();
  editSelected=road&&draftCatalog.get(road.id)||null;$('draftRoadPicker').value=editSelected?.id??'';document.dispatchEvent(new Event('road-selection-change'));updateConnectionControls();
  updateGISControls();
  if(!road){$('details').textContent='在地图中点击道路，查看来源属性。';return;}
  const dl=document.createElement('dl');
  for(const [key,value] of [['名称',road.name||'未命名'],['ID',road.id],['长度',`${road.length.toFixed(2)} m`],['车道数',road.lanes],['车道段',road.sections],['几何',road.geometry],['路口',road.junction==='-1'?'非连接道路':road.junction]]){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=key;dd.textContent=value;dl.append(dt,dd);}
  $('details').append(dl);
  const environmentLabel=document.createElement('label');environmentLabel.className='selectlabel';environmentLabel.textContent='道路环境';const environmentSelect=document.createElement('select');environmentSelect.id='roadEnvironment';
  for(const [value,text] of [['auto','跟随场景／道路类型'],...Object.entries(environmentKinds)]){const option=document.createElement('option');option.value=value;option.textContent=text;environmentSelect.append(option);}environmentSelect.value=scene.getRoadEnvironment(road.id);
  const environmentNote=document.createElement('p');environmentNote.className='note';environmentNote.id='roadEnvironmentNote';const explain=()=>{environmentNote.textContent=`道路类型：${road.environmentType||'未提供'}；当前环境：${environmentKinds[resolveEnvironment(road,scene.getRoadEnvironment(road.id),$('environmentPreset').value)]}。仅影响环境示意，不修改道路数据。`;};
  environmentSelect.onchange=()=>{scene.setRoadEnvironment(road.id,environmentSelect.value);describe(scene.environment(road));explain();cacheSave();};environmentLabel.append(environmentSelect);$('details').append(environmentLabel,environmentNote);explain();
  for(const [label,items] of [['道路连接',road.links],['目标物 object',road.objects],['交通信号 signal',road.signals],['信号引用 signalReference',road.signalReferences]]){
    const section=document.createElement('details'),title=document.createElement('summary');title.textContent=label+' · '+items.length;section.append(title);
    for(const item of items.slice(0,20)){
      const p=document.createElement('p');p.className='note';
      p.textContent=Object.entries(item).filter(([key])=>!['p','heading','complex','kind','renderRepeat','localOutlines','groundY','surfaceMarkExtent'].includes(key)).map(([key,value])=>key+': '+(typeof value==='object'?JSON.stringify(value):value)).join(' · ');section.append(p);if(furnitureKind(item)==='light')appendTrafficLightControl(item,section);
      if(item.kind==='object'||item.kind==='signal'){
        const reason=item.renderRepeat?.placements.length?'':furnitureOmission(item);
        if(reason)p.textContent+=' · 显示：'+reason;
      }
    }
    if(items.length>20){const p=document.createElement('p');p.textContent='仅列出前 20 项';section.append(p);}
    $('details').append(section);
  }
  describe(scene.environment(road));status(`选中道路 ${road.id} · ${road.name||'未命名'} · ${road.length.toFixed(2)} m`);
  const optimize=document.createElement('button');optimize.textContent='优化此道路';optimize.onclick=()=>{$('editorMode').value='road';setEditorMode();if($('connectionPanel').hidden)$('openRoadEditor').click();};$('details').append(optimize);
}
function selectJunction(junction){
  selectRoad(null);selectedJunction=junction;scene.select(junction);$('selectionTitle').textContent='选中路口';$('details').replaceChildren();
  const title=document.createElement('p');title.textContent=`Junction ${junction.id} · ${junction.roads.length} 条连接道路`;
  const note=document.createElement('p');note.className='note';note.dataset.help='';note.textContent='青色显示连接道路，金色外框表示这些道路的几何包围范围，并非源文件中的精确路口边界。按 F 定位。';$('details').append(title,note);
  for(const road of junction.roads){const button=document.createElement('button');button.textContent=`检查连接道路 ${road.id}`;button.onclick=()=>{setInspectionType('road');if(selectRoad(road)!==false)scene.fit(road);};$('details').append(button);}
  status(`选中路口 ${junction.id} · ${junction.roads.length} 条连接道路 · 按 F 定位`);
  document.dispatchEvent(new Event('road-selection-change'));updateConnectionControls();
}
function selectRoundabout(group){selectRoad(null);selectedRoundabout=group;scene.select(group);$('selectionTitle').textContent='选中环岛';$('details').replaceChildren();const p=document.createElement('p');p.textContent=`${group.name} · ${group.roads.length} 条道路`;const button=document.createElement('button');button.textContent='整体移动环岛';button.onclick=()=>{if($('roadToolsPanel').hidden)$('openRoadTools').click();$('editorMode').value='move';$('editorMode').dispatchEvent(new Event('change'));};$('details').append(p,button);document.dispatchEvent(new Event('road-selection-change'));updateConnectionControls();status('选中环岛 '+group.id+' · 按 F 定位');}
function setInspectionType(type){const name={road:'道路',junction:'路口',roundabout:'环岛'}[type];$('inspectionType').value=type;$('pickMode').title='点选'+name+' · V 切换';$('pickMode').setAttribute('aria-label',$('pickMode').title);$('pickHint').textContent='V 切换点选 · 当前：'+name;$('search').setAttribute('aria-label','搜索'+name);$('search').placeholder='搜索'+name+'名称或 ID';list();}
function describe(environment){
  if(!environment)return;const {objects:o,signals:s}=environment.furniture;
  $('diagnostics').textContent=`目标物 object ${environment.objects} 个（显示 ${environment.displayed}）；交通信号 signal ${environment.signals} 个（显示 ${environment.displayedSignals}）。细节模型 ${o.detailed+s.detailed} 个，未能可靠建模而省略 ${o.omitted+s.omitted} 个（保留源记录，不绘制占位实体）。标志牌使用本地牌面模型，未知类型显示蓝底矩形，不推断指令；交通灯可独立控制红黄绿灯，未配置时关闭。护栏沿 repeat 与零高度局部轮廓线铺设 PBR 波形梁。渲染各层上限 10000 个实例/线段；截断记录 ${o.truncated+s.truncated} 个，未支持的沿线定义 ${o.unsupported+s.unsupported} 个。复杂定义共 ${environment.complex} 个，其他实体轮廓尚未重建。缺失尺寸使用模型默认值；pitch/roll 未渲染。当前示意建筑 ${environment.buildings} 栋、树木 ${environment.trees} 棵、路灯 ${environment.lamps} 盏；选中道路后补充周边环境。地面不是实测地形；模型仅用于显示，不修改源文件。`;
}
function list(){
  setBatchRoads(batchRoadIds.filter(id=>draftCatalog.has(id)));junctions=indexJunctions(roads);roundabouts=indexRoundabouts(roads);updateMapStructureStats();
  const junctionMode=$('inspectionType').value==='junction',roundaboutMode=$('inspectionType').value==='roundabout';
  const roadIds=new Set(roads.map(r=>r.id));
  const query=$('search').value.trim().toLowerCase(),matched=(roundaboutMode?[...roundabouts.values()]:junctionMode?[...junctions.values()]:[...roads,...[...draftCatalog.values()].filter(r=>!roadIds.has(r.id))]).filter(r=>`${r.id} ${r.name}`.toLowerCase().includes(query));
  $('results').replaceChildren();
  for(const road of matched.slice(0,80)){const button=document.createElement('button');button.textContent=roundaboutMode?`${road.name} · ${road.roads.length} 条道路`:junctionMode?`Junction ${road.id} · ${road.roads.length} 条连接道路`:`${road.id} · ${road.name||'未命名道路'}`;button.title=button.textContent;button.onclick=()=>{if(!junctionMode&&!roundaboutMode&&!roads.includes(road)){clearMapGroupSelection();editSelected=road;document.dispatchEvent(new Event('road-selection-change'));updateConnectionControls();}else if((roundaboutMode?selectRoundabout(road):junctionMode?selectJunction(road):selectRoad(road))!==false)scene.fit(road);globalSearch.classList.remove('expanded');};$('results').append(button);}
  const p=document.createElement('p');p.className='note';p.textContent=matched.length?`匹配 ${matched.length} 项 · 显示前 80 项`:junctionMode?'没有匹配的路口连接道路':'没有匹配道路';$('results').append(p);
}
function busy(value){scene?.setLoading(value);$('progress').hidden=!value;$('cancel').hidden=!value;}
let packageMapCompletion=null;
function cancel(message='已取消读取'){
  packageMapCompletion?.reject(Error(message));packageMapCompletion=null;
  if(osmWorker){osmWorker.terminate();osmWorker=null;importSerial++;busy(false);updateConnectionControls();status('已取消 OSM 转换，当前地图保留');return;}
  if(!worker)return;worker.terminate();worker=null;
  if(applyingDraft){applyingDraft=false;$('connectStatus').textContent=message+'，原地图和草稿已保留。';}
  else{scene.clear();roads=[];selectRoad(null);list();$('roadcount').textContent='—';$('distance').textContent='—';updateMapStructureStats(false);$('empty').hidden=false;}
  busy(false);updateConnectionControls();status(message);
}
function updateMapStructureStats(loaded=true){
 const ids=new Set();let ramp=0,tunnel=0,bridge=0;
 if(loaded)for(const road of roads){const structure=road.structureSummary;if(!structure)continue;if(structure.ramp)ramp++;if(structure.tunnel)tunnel++;if(structure.bridge)bridge++;if(structure.interchange)ids.add(structure.interchange.trim().toLowerCase());}
 const counts={Junction:junctions.size,Roundabout:roundabouts.size,Ramp:ramp,Tunnel:tunnel,Bridge:bridge,Interchange:ids.size};
 for(const [key,value] of Object.entries(counts))$('mapStat'+key).textContent=loaded?value.toLocaleString():'—';
}
function load(file,apply=false,conversion=null,undoState=null,completion=null){
  const preserveView=apply&&!conversion;
  const preservedMapGroup=preserveView?activeMapGroup:null;
  clearPreview();
  importSerial++;
  if(!scene||!file){completion?.reject(Error('地图视口未就绪'));return;}
  if(file.size>512*1024*1024){status('文件超过 512 MiB，请分区后打开');completion?.reject(Error('地图大小超过限制'));return;}
  cancel();stopConnection();packageMapCompletion=completion;applyingDraft=apply;
  if(!apply){document.dispatchEvent(new Event('map-source-change'));scene.restoreEnvironments([]);pendingShape=null;geoLayers.reset();workingFile=file;setTrafficLightMap(file.name+':'+file.size);modified=false;draftFile=null;draftChanges=[];draftHistory=[];draftHistoryEntries=[];draftHighlights.clear();$('optimizationReport').replaceChildren();draftCatalog=new Map();fromRoad=null;toRoad=null;editSelected=null;scene.clear();roads=[];selectRoad(null);$('search').value='';list();$('roadcount').textContent='—';$('distance').textContent='—';updateMapStructureStats(false);$('filename').textContent=file.name;$('filemeta').textContent=(file.size/1024/1024).toFixed(1)+' MiB · 后台解析';}
  gisController?.abort();$('empty').hidden=true;busy(true);$('progress').value=0;started=performance.now();status(apply?'正在校验并更新草稿地图…':'开始读取地图…');
  const pending=[];worker=createIndexedMapWorker('/viewer-worker.js',{type:'module'});const loadWorker=worker;updateConnectionControls();
  worker.onerror=()=>{if(worker===loadWorker)cancel('读取失败：后台解析器异常');};
  worker.onmessage=({data})=>{
    if(worker!==loadWorker)return;
    if(data.type==='progress'){ $('progress').value=data.progress;status('解析中 '+data.progress.toFixed(0)+'% · '+data.count+' 条道路');}
    if(data.type==='batch'){
      try{if(apply)pending.push(data.roads);else{scene.batch(data.roads);roads.push(...data.roads);$('roadcount').textContent=roads.length.toLocaleString();if(roads.length===data.roads.length)scene.fit();}}
      catch(error){cancel('读取失败：'+error.message);return;}
      loadWorker.postMessage({type:'ack'});
    }
    if(data.type==='error')cancel('读取失败：'+data.message);
    if(data.type==='done'){
      const selectedId=selected?.id,junctionId=selectedJunction?.id,roundaboutId=selectedRoundabout?.id;
      if(apply){if(preserveView)roads=scene.update(pending);else{scene.clear();roads=[];for(const batch of pending){scene.batch(batch);roads.push(...batch);}}workingFile=file;document.dispatchEvent(new Event('map-applied'));modified=true;draftFile=null;draftChanges=[];draftHistoryEntries=[];draftHighlights.clear();$('optimizationReport').replaceChildren();fromRoad=null;toRoad=null;editSelected=null;}
      if(apply&&mapMetadata&&JSON.stringify(mapMetadata)!==JSON.stringify(data.metadata)&&gisResult){$('gis').checked=false;scene.toggle('gis',false);$('gisstatus').textContent='地图地理定位已变化，原 GIS 建筑缓存已保留并隐藏，请按新位置重新获取或导入。';}
      osmReport=conversion??(apply?osmReport:null);if(conversion)$('search').value='';mapMetadata=data.metadata;mapOrigin=data.origin;
      if(!preserveView){gisResult=null;renderGISRegions();scene.previewRegion(null);$('gisReset').click();$('gisClear').disabled=true;$('gisExport').disabled=true;$('gisFit').disabled=true;$('giscredit').hidden=true;$('gisstatus').textContent='尚未匹配 GIS 建筑。';}
      worker.terminate();worker=null;applyingDraft=false;busy(false);draftCatalog=new Map(roads.map(r=>[r.id,{id:r.id,name:r.name,vertexCount:r.vertexCount,templateId:r.templateId,templateName:r.templateName,mapGroupId:r.mapGroupId,mapGroupName:r.mapGroupName}]));
      setBatchRoads(batchRoadIds.filter(id=>draftCatalog.has(id)));junctions=indexJunctions(roads);roundabouts=indexRoundabouts(roads);updateMapStructureStats();resetJunctionArms();if(preserveView&&roundaboutId&&roundabouts.has(roundaboutId))selectRoundabout(roundabouts.get(roundaboutId));else if(preserveView&&junctionId&&junctions.has(junctionId))selectJunction(junctions.get(junctionId));else selectRoad(preserveView?roads.find(r=>r.id===selectedId)||null:null);updateGISControls();if(!selected)describe(scene.environment());if(!preserveView)scene.fit();renderDraftPicker();updateConnectionControls();
      if(preservedMapGroup?.kind==='map'&&roads.some(r=>r.mapGroupId===preservedMapGroup.id)){activeMapGroup=preservedMapGroup;scene.selectRoads(roads.filter(r=>r.mapGroupId===preservedMapGroup.id).map(r=>r.id));document.dispatchEvent(new Event('road-selection-change'));}
      const seconds=((performance.now()-started)/1000).toFixed(1);$('roadcount').textContent=roads.length.toLocaleString();$('distance').textContent=(roads.reduce((n,r)=>n+r.length,0)/1000).toFixed(1);$('filename').textContent=file.name;$('filemeta').textContent=(file.size/1024/1024).toFixed(1)+' MiB · '+seconds+' 秒 · 本地读取';
      $('connectStatus').textContent=apply?'草稿已统一应用，地图已更新。可以导出修改版。':'可选择道路开始编辑，修改后点击更新地图。';
      status((apply?'地图已更新':'载入完成')+' · '+roads.length+' 条道路 · '+seconds+' 秒');if(undoState){draftHistory.pop();restoreDraftState(undoState);}finishRecovery();cacheSave();packageMapCompletion?.resolve();packageMapCompletion=null;
    }
  };worker.postMessage({file,origin:preserveView?mapOrigin:undefined,backpressure:true});
}
$('open').onclick=()=>{replaceNextMap=false;$('file').value='';$('file').click();};$('replaceMap').onclick=()=>{replaceNextMap=true;$('file').value='';$('file').click();};$('file').onchange=()=>importMap($('file').files[0],{replace:replaceNextMap});$('cancel').onclick=()=>cancel();
$('inspectionType').onchange=()=>setInspectionType($('inspectionType').value);
$('pickMode').onclick=()=>setInspectionType(['road','junction','roundabout'][(['road','junction','roundabout'].indexOf($('inspectionType').value)+1)%3]);
document.addEventListener('keydown',event=>{const target=selectedRoundabout||selectedJunction||selected;if(scene&&canFocusSelection(event)){event.preventDefault();const point=scene.shapeEditor.selectedPoint();if(point){scene.focusPoint(point);status('定位控制点');}else if(scene.routeEditor.selectedPoint()){scene.focusPoint(scene.routeEditor.selectedPoint());status('定位路线控制点');}else if(scene.scenarioTrajectory.inspect()?.enabled&&scene.scenarioTrajectory.inspect()?.selectedPoint){scene.focusPoint(scene.scenarioTrajectory.inspect().selectedPoint);status('定位目标轨迹控制点');}else if(junctionTraffic?.focus()||scene.focusTraffic()){status('定位当前交通信号');}else if(target){scene.fit(target,true);openInspection();status((selectedJunction?'定位路口 ':'定位道路 ')+target.id);}else scene.view('perspective');}});
$('search').oninput=list;
const cameraViews=['fit','top','perspective'];let cameraView='fit';
function setCameraView(value){if(!scene)return;cameraView=value;if(value==='fit'){scene.fit();describe(scene.environment());}else scene.view(value);}
for(const value of cameraViews)$(value).onclick=()=>setCameraView(value);
document.addEventListener('keydown',event=>{if(!scene||event.defaultPrevented||event.key?.toLowerCase()!=='c'||event.repeat||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||event.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return;event.preventDefault();setCameraView(cameraViews[(cameraViews.indexOf(cameraView)+1)%cameraViews.length]);});
for(const [id,text] of [['edges','道路边沿线'],['centers','各车道中心线']]){const label=document.createElement('label');const input=document.createElement('input');input.type='checkbox';input.id=id;label.append(input,document.createTextNode(text));$('markings').closest('label').after(label);}
for(const id of ['edges','centers','roads','markings','objects','signals','buildings','trees','lamps','ground','gis'])$(id).onchange=()=>scene?.toggle(id,$(id).checked);
$('furnitureGround').onchange=()=>{if(scene&&roads.length)describe(scene.environment(selected));};
$('lighting').onchange=()=>scene?.lighting($('lighting').value);
$('environmentPreset').onchange=()=>{if(!scene||!roads.length)return;describe(scene.environment());if(selected&&$('roadEnvironmentNote'))$('roadEnvironmentNote').textContent=`道路类型：${selected.environmentType||'未提供'}；当前环境：${environmentKinds[resolveEnvironment(selected,scene.getRoadEnvironment(selected.id),$('environmentPreset').value)]}。仅影响环境示意，不修改道路数据。`;};
document.addEventListener('dragover',e=>{e.preventDefault();$('drop').hidden=false;});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').hidden=true;});
document.addEventListener('drop',e=>{e.preventDefault();$('drop').hidden=true;importMap(e.dataTransfer.files[0]);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!floating.closeTop())cancel();$('drop').hidden=true;}});
const defaultMap=setupDefaultMap();$('demo').onclick=async()=>{try{load(await defaultMap.read());}catch(error){status(error.message);}};

function updateGISControls(){const ready=Boolean(mapMetadata?.georeference&&roads.length&&!worker&&!gisController&&($('gisCenter').value==='view'||selected));$('gisFetch').disabled=$('gisImport').disabled=$('gisPreview').disabled=!ready;$('geostatus').textContent=mapMetadata?.georeference?'已读取地图投影 · 区域以绿色边框标示':'地图尚无 geoReference，无法自动匹配位置';}
function regionAnchor(){
  if($('gisCenter').value==='road'&&selected)return [0,1,2].map(i=>(selected.bounds[i]+selected.bounds[i+3])/2);
  const center=scene.regionCenter();let nearest=null,distance=Infinity;
  for(const r of roads){const x=(r.bounds[0]+r.bounds[3])/2,z=(r.bounds[2]+r.bounds[5])/2,d=Math.hypot(x-center[0],z-center[2]);if(d<distance){distance=d;nearest=r;}}
  if(nearest)center[1]=(nearest.bounds[1]+nearest.bounds[4])/2;return center;
}
$('gisPreview').onclick=()=>scene.previewRegion(regionAnchor(),Number($('gisExtent').value));
$('gisCenter').onchange=$('gisExtent').onchange=()=>{scene.previewRegion(null);updateGISControls();};
function applyGISOffset(){const values=['X','Y','Z'].map(k=>Number($('gisOffset'+k).value)),angle=Number($('gisOffsetAngle')?.value??0)*Math.PI/180;if(!values.every(v=>Number.isFinite(v)&&Math.abs(v)<=100000)||!Number.isFinite(angle)||Math.abs(angle)>Math.PI*2){status('显示偏移须在 ±100 km，旋转须在 ±360°');return;}scene.gisOffset(...values,angle);const transform={x:values[0],y:values[1],z:values[2],angle};if(gisResult)gisResult.displayOffset={...transform,reference:'OpenDRIVE axes',angleUnit:'radians',surveyed:false};document.dispatchEvent(new CustomEvent('gis-offset-change',{detail:transform}));}
for(const k of ['X','Y','Z'])$('gisOffset'+k).oninput=applyGISOffset;
$('gisReset').onclick=()=>{for(const k of ['X','Y','Z','Angle'])if($('gisOffset'+k))$('gisOffset'+k).value='0';applyGISOffset();};
$('gisStyle').onchange=()=>{if(gisResult){gisResult.displayStyle=$('gisStyle').value;geoLayers.refresh();}};
$('gisClear').onclick=()=>{scene.setGIS({buildings:[]});scene.previewRegion(null);gisResult=null;geoLayers.gisChanged();renderGISRegions();$('gisClear').disabled=$('gisExport').disabled=$('gisFit').disabled=true;$('gisstatus').textContent='GIS 已清除，几何与材质显存已释放。';$('giscredit').hidden=true;};
async function requestGIS(source,geojson,sourceName=source){
  if(!roads.length||worker||!mapMetadata?.georeference||($('gisCenter').value==='road'&&!selected))return;
  const anchor=regionAnchor(),metadata=mapMetadata,origin=mapOrigin,extentMeters=Number($('gisExtent').value);scene.previewRegion(anchor,extentMeters);
  const controller=new AbortController();gisController=controller;updateGISControls();$('gisstatus').textContent=source==='osm'?'正在查询 OpenStreetMap 建筑…':'正在匹配本地 GIS 坐标…';
  try{
    const response=await fetch('/api/viewer/gis',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source,geojson,metadata,origin,anchor,extentMeters}),signal:controller.signal});const result=await response.json();if(!response.ok)throw new Error(result.error);
    if(controller.signal.aborted||metadata!==mapMetadata)return;
    const key=gisRegionKey(sourceName,anchor,extentMeters),regions=[...(gisResult?.regions??[])].filter(r=>r.key!==key);if(regions.length>=32)throw Error('建筑分区超过 32 组，请先移除分区');regions.push({key,source,sourceName,anchor,extentMeters,result});mergeGISRegions(regions);const buildings=mergeGISRegions(regions.filter(r=>!r.hidden));gisResult={...result,buildings,regions,metadata,origin,anchor,displayStyle:$('gisStyle').value};geoLayers.refresh();renderGISRegions();applyGISOffset();$('gisClear').disabled=false;$('gisExport').disabled=false;$('gisFit').disabled=!result.buildings.length;$('gis').checked=true;scene.toggle('gis',true);
    if(result.buildings.length){$('buildings').checked=false;scene.toggle('buildings',false);}
    $('gisstatus').textContent=`${result.location[1].toFixed(5)}°N, ${result.location[0].toFixed(5)}°E · 本次 ${result.buildings.length} 个建筑轮廓，累计 ${gisResult.buildings.length} 个（${gisResult.regions.length} 分区），${result.estimated} 个高度为推算/估计，跳过 ${result.skipped} 项。${result.buildings.length?'':'该范围未获取可用轮廓，可导入当地 GIS 数据。'} 数据时间：${result.osmTimestamp??result.retrievedAt}`;
    $('giscredit').hidden=!result.sourceUrl;$('giscredit').textContent=result.attribution;if(result.sourceUrl)$('giscredit').href=result.sourceUrl;
    const sourceList=document.createElement('span');sourceList.textContent=result.buildings.slice(0,5).map(b=>`${b.name||b.id} · ${b.height} m（${b.heightSource==='source-height'?'源高度':b.heightSource==='levels-times-3m'?'楼层推算':'估高'}）`).join('；');$('gisstatus').append(document.createElement('br'),sourceList);cacheSave();
  }catch(error){if(!controller.signal.aborted)$('gisstatus').textContent=`GIS 匹配失败：${error.message}。可导入本地 WGS84 GeoJSON。`;}
  finally{if(gisController===controller)gisController=null;updateGISControls();}
}
$('gisFetch').onclick=()=>requestGIS('osm');$('gisImport').onclick=()=>{$('gisFile').value='';$('gisFile').click();};
$('gisFile').onchange=async()=>{try{const file=$('gisFile').files[0];if(!file)return;if(file.size>15*1024*1024)throw new Error('本地 GeoJSON 超过 15 MiB');await requestGIS('geojson',JSON.parse(await file.text()),file.name);}catch(error){$('gisstatus').textContent=error.message;}};
const gisRegionsPanel=document.createElement('section');gisRegionsPanel.innerHTML='<h3>已载入建筑分区</h3><p class="note" data-help>按当前视图或选中道路分区获取；重叠 OSM 建筑按 ID 去重。同一范围重新获取会更新该分区。建筑按 500 米块绘制，视锥外不绘制。</p><div id="gisRegions"></div>';$('gisFetch').parentElement.append(gisRegionsPanel);
function renderGISRegions(){const list=$('gisRegions');if(!list)return;list.replaceChildren();for(const [i,r]of (gisResult?.regions??[]).entries()){const row=document.createElement('div');row.className='gis-part-row';const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=!r.hidden;label.append(check,document.createTextNode(`${i+1} · ${r.sourceName||r.source} · ${r.extentMeters} m · ${r.result.buildings.length} 栋`));const refresh=()=>{gisResult.buildings=mergeGISRegions(gisResult.regions.filter(v=>!v.hidden));geoLayers.refresh();renderGISRegions();cacheSave();};check.onchange=()=>{r.hidden=!check.checked;refresh();};const fit=document.createElement('button');fit.textContent='定位';fit.onclick=()=>{const [x,y,z]=r.anchor,d=r.extentMeters/2;scene.fit({bounds:[x-d,y,z-d,x+d,y+30,z+d]});};const remove=document.createElement('button');remove.textContent='移除';remove.onclick=()=>{gisResult.regions=gisResult.regions.filter(v=>v!==r);refresh();};row.append(label,fit,remove);list.append(row);}if(!gisResult?.regions?.length)list.textContent='尚无建筑分区';}
$('gisExport').onclick=()=>{if(!gisResult)return;const url=URL.createObjectURL(new Blob([JSON.stringify(gisResult,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='gis-provenance.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('gisFit').onclick=()=>scene.fitGeo(['gis','customModels','features']);

function updateConnectionControls(){
  if(activeMapGroup?.kind==='map'&&![...draftCatalog.values()].some(r=>r.mapGroupId===activeMapGroup.id))clearMapGroupSelection();
  const busy=Boolean(worker||connectionWorker||osmWorker),ready=Boolean(workingFile&&!busy),valid=editSelected&&draftCatalog.has(editSelected.id);
  const armRows=[...$('junctionArms').children],armKeys=armRows.map(row=>row.querySelector('select').value);
  $('generateJunctionMovements').disabled=!ready||armRows.length<3||armRows.length>12||new Set(armKeys).size!==armKeys.length||armRows.some(row=>!row.querySelector('select').value)||!$('junctionId').value.trim();$('addJunctionArm').disabled=armRows.length>=12||!roads.some(r=>r.junction==='-1');
  $('setFrom').disabled=$('setTo').disabled=$('deleteRoad').disabled=!ready||!valid;
  $('assignJunction').disabled=!ready||!valid;
  $('optimizeRoad').disabled=!ready||!valid;
  $('useSelectedJunction').disabled=!ready||!selectedJunction;
  $('optimizeJunction').disabled=!ready||!$('junctionId').value.trim();
  $('swapRoads').disabled=!ready||!fromRoad||!toRoad;
  $('connectRoads').disabled=!ready||!fromRoad||!toRoad||fromRoad.id===toRoad.id;
  $('connectJunction').disabled=$('connectRoads').disabled;
  $('applyDraft').disabled=!draftFile||busy||Boolean(pendingShape);$('discardDraft').disabled=(!draftFile&&!pendingShape)||busy;
  $('exportMap').disabled=!workingFile||!modified||busy||Boolean(draftFile)||exportingXml;
  if($('shapeExtend')){const enabled=ready&&valid&&!pendingShape;$('shapeExtend').disabled=!enabled;$('shapeExtend').title=pendingShape?'请先将控制点调整加入草稿':'延长当前道路并预览草稿';for(const id of ['shapeExtendEndpoint','shapeExtendDistance'])$(id).disabled=!ready||!valid;}
  $('draftRoadPicker').disabled=busy;$('draftSearch').disabled=busy;
  $('editSelected').textContent=valid?'选中 · '+editSelected.id+' · '+editSelected.name:'未选择草稿中的有效道路';
  $('fromRoad').textContent=fromRoad?'A · '+fromRoad.id+' · '+($('connectionPanel').dataset.workflow==='junction'?$('laneFromEnd').selectedOptions[0].text:'终点'):'A · 未选择';
  $('toRoad').textContent=toRoad?'B · '+toRoad.id+' · '+($('connectionPanel').dataset.workflow==='junction'?$('laneToEnd').selectedOptions[0].text:'起点'):'B · 未选择';
  $('cancelConnect').hidden=!connectionWorker;
  $('toolDraftCount').textContent=draftChanges.length?'('+draftChanges.length+')':'';
  $('draftBadge').textContent=pendingShape?'控制点已暂存 · 待完成调整':draftChanges.length?draftChanges.length+' 项修改待更新':'无待更新修改';
  $('osmPanel').hidden=!osmReport&&!osmWorker;$('exportConverted').disabled=!osmReport||!ready||!modified||Boolean(draftFile);$('osmReportDownload').disabled=!osmReport||busy;if(osmReport)$('osmStatus').textContent='已转换 '+osmReport.convertedWays+' 条 OSM way → '+osmReport.roadSegments+' 个路段 / '+osmReport.drivingLaneSegments+' 条路段车道；新增 '+osmReport.connectingRoads+' 条路口连接 · 待复核 '+osmReport.pendingTopology.length+' 处 · 跳过道路 '+osmReport.skippedWays.length+' 条。非道路要素未转换。';
  $('draftChanges').replaceChildren();for(const text of draftChanges){const li=document.createElement('li');li.textContent=text;$('draftChanges').append(li);}
  renderDraftHistory();
  $('open').disabled=$('replaceMap').disabled=busy||Boolean(pendingShape);$('open').textContent=workingFile?'＋ 合并地图':'＋ 打开地图';$('replaceMap').hidden=!workingFile;
  mapGroupsUI?.render(draftCatalog.values(),{busy:busy||Boolean(pendingShape),name:workingFile?.name});
}
function renderDraftHistory(){if(!$('draftHistoryList'))return;const list=$('draftHistoryList');list.replaceChildren();for(const [index,item]of draftHistoryEntries.entries()){const li=document.createElement('li'),module=document.createElement('strong'),description=document.createElement('p'),number=document.createElement('span');number.className='draft-history-number';number.textContent=String(index+1);module.textContent=item.module;description.textContent=item.description;li.append(number,module,description);list.append(li);}const empty=!draftHistoryEntries.length;$('draftHistoryEmpty').hidden=!empty;list.hidden=empty;$('draftHistoryCount').textContent=empty?'':String(draftHistoryEntries.length);$('undoDraftAction').disabled=!draftHistory.length||Boolean(worker||connectionWorker);}
function captureDraftState(){return {workingFile,modified,batchRoadIds:[...batchRoadIds],file:draftFile,changes:[...draftChanges],entries:structuredClone(draftHistoryEntries),highlights:[...draftHighlights],catalog:structuredClone([...draftCatalog]),edit:editSelected?.id??null,from:fromRoad?.id??null,to:toRoad?.id??null,pendingShape:pendingShape?structuredClone(pendingShape):null};}
function rememberEdit(state){draftHistory.push(state);if(draftHistory.length>5)draftHistory.shift();}
function restoreDraftState(previous){
  document.dispatchEvent(new Event('road-edit-staged'));
  stopShape();invalidateLanes();modified=previous.modified??modified;draftFile=previous.file;draftChanges=previous.changes;draftHistoryEntries=previous.entries;draftHighlights.clear();for(const id of previous.highlights)draftHighlights.add(id);draftCatalog=new Map(previous.catalog);pendingShape=previous.pendingShape;editSelected=draftCatalog.get(previous.edit)||null;fromRoad=draftCatalog.get(previous.from)||null;toRoad=draftCatalog.get(previous.to)||null;setBatchRoads((previous.batchRoadIds||[]).filter(id=>draftCatalog.has(id)));$('optimizationReport').replaceChildren();renderDraftPicker();updateConnectionControls();previewEdits();status('已撤回上一步操作 · 还可撤回 '+draftHistory.length+' 步');$('connectStatus').textContent='已撤回上一步操作。';cacheSave();document.dispatchEvent(new Event('road-draft-restored'));
}
function undoLastDraftAction(){
  if(worker||connectionWorker)return;
  const previous=draftHistory.at(-1);if(!previous){status('没有可撤回的操作（最多保留 5 步）');return;}
  if(previous.workingFile&&previous.workingFile!==workingFile){load(previous.workingFile,true,null,previous);return;}
  draftHistory.pop();restoreDraftState(previous);
}
document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'&&!event.shiftKey&&!event.altKey&&!event.repeat){if(event.target instanceof Element&&event.target.closest('input,textarea,select,[contenteditable="true"]'))return;event.preventDefault();undoLastDraftAction();}});
$('undoDraftAction').onclick=undoLastDraftAction;
function renderDraftPicker(){
  list();
  const q=$('draftSearch').value.toLowerCase(),entries=[...draftCatalog.values()].filter(r=>(r.id+' '+r.name).toLowerCase().includes(q)).slice(0,60);
  $('draftRoadPicker').replaceChildren();for(const r of entries){const option=document.createElement('option');option.value=r.id;option.textContent=r.id+' · '+r.name;$('draftRoadPicker').append(option);}
  $('draftRoadPicker').value=editSelected?.id??'';
}
let connectionDone=null;
function stopConnection(result={error:'操作已取消'}){connectionWorker?.terminate();connectionWorker=null;const done=connectionDone;connectionDone=null;done?.(result);}
$('draftSearch').oninput=renderDraftPicker;
$('draftRoadPicker').onchange=()=>{clearMapGroupSelection();const id=$('draftRoadPicker').value,road=roads.find(r=>r.id===id);if(road&&selected?.id!==id){if(selectRoad(road)!==false)scene.fit(road);}editSelected=draftCatalog.get(id)||null;document.dispatchEvent(new Event('road-selection-change'));updateConnectionControls();};
$('setFrom').onclick=()=>{invalidateLanes();fromRoad=editSelected;updateConnectionControls();};
$('setTo').onclick=()=>{invalidateLanes();toRoad=editSelected;updateConnectionControls();};
$('swapRoads').onclick=()=>{invalidateLanes();[fromRoad,toRoad]=[toRoad,fromRoad];[$('laneFromEnd').value,$('laneToEnd').value]=[$('laneToEnd').value,$('laneFromEnd').value];updateConnectionControls();};
$('cancelConnect').onclick=()=>{stopConnection();$('connectStatus').textContent='已取消当前操作，之前的草稿保留。';updateConnectionControls();};
function stageEdit(action,extra={},done=()=>{}){
  if(!workingFile||worker||connectionWorker){done({error:'编辑正在进行，请稍后重试'});return;}
  if(pendingShape&&action!=='shape'){$('shapeStatus').textContent='请先点击“完成调整”，再执行其他编辑。';done({error:'请先完成控制点调整'});return;}
  if(action==='connect'&&(!fromRoad||!toRoad)||action==='delete'&&!editSelected)return;
  const before=captureDraftState();
  const a=fromRoad?.id,b=toRoad?.id,roadId=extra.roadId??editSelected?.id;
  const task=action==='geolocateMap'?new Worker('/viewer-geolocation-worker.js',{type:'module'}):createIndexedMapWorker('/viewer-connect-worker.js',{type:'module'});connectionWorker=task;connectionDone=done;updateConnectionControls();$('connectStatus').textContent='正在处理草稿，地图保持不变…';if(action==='junctionMovements')$('junctionBatchStatus').textContent='正在遍历道路端点及默认车道转向…';
  const failure=message=>{if(task!==connectionWorker)return;stopConnection({error:message});if(action==='mergeMap'){mapGroupsUI?.message('合并失败：'+message+'；原地图与已有草稿保留。');status('合并失败：'+message);}if(action==='deleteRoads')$('batchRoadStatus').textContent='批量删除未加入草稿：'+message;if(action==='importTemplate')$('structureStatus').textContent='导入失败：'+message;if(action==='roundabout')$('roundaboutStatus').textContent='操作未加入草稿：'+message;if(['moveRoad','moveGroup'].includes(action))$('moveStatus').textContent='操作未加入草稿：'+message;$('connectStatus').textContent='操作未加入草稿：'+message;if(action==='junctionMovements')$('junctionBatchStatus').textContent='生成失败：'+message;updateConnectionControls();};
  task.onerror=()=>failure('编辑处理器异常，请重试');
  task.onmessage=({data})=>{
    if(task!==connectionWorker)return;if(data.type==='error'){failure(data.message);return;}rememberEdit(before);stopConnection(data);if(action==='shape'){pendingShape=null;$('shapeStatus').textContent='控制点修改已加入草稿，正在生成局部预览。';}draftFile=data.file;document.dispatchEvent(new Event('road-edit-staged'));invalidateLanes();if(['moveRoad','moveGroup'].includes(action))document.dispatchEvent(new Event('road-move-staged'));for(const id of [...(data.optimized||data.junctionBatch?[]:[data.id]),...(data.affected??[]),...(data.junctionBatch?(data.catalog??[]).map(item=>item.id):[])])if(id)draftHighlights.add(id);
    if(action==='importTemplate'){$('structureStatus').textContent='模板已加入草稿，可更新地图或整体移动。';editSelected=(data.catalog??[])[0]??editSelected;document.dispatchEvent(new Event('road-selection-change'));}if(action==='createRoad'){designUI.clear();editSelected=(data.catalog??[])[0]??editSelected;}if(data.geolocated){draftChanges.push(data.report[0]);}
    else if(data.optimized){for(const id of data.affected??[])draftHighlights.add(id);for(const r of data.catalog??[])draftCatalog.set(r.id,{...draftCatalog.get(r.id),...r});draftChanges.push(data.report[0]);$('optimizationReport').replaceChildren();for(const line of data.report){const p=document.createElement('p');p.textContent=line;$('optimizationReport').append(p);}}
    else if(data.batchDeleted){for(const id of data.removedRoadIds){draftCatalog.delete(id);draftHighlights.add(id);if(fromRoad?.id===id)fromRoad=null;if(toRoad?.id===id)toRoad=null;if(editSelected?.id===id)editSelected=null;}setBatchRoads([]);draftChanges.push('批量删除 '+data.removedRoadIds.length+' 条道路（清理关联连接）');}
    else if(data.junctionDeleted){for(const id of data.removedRoadIds){draftCatalog.delete(id);draftHighlights.delete(id);if(fromRoad?.id===id)fromRoad=null;if(toRoad?.id===id)toRoad=null;if(editSelected?.id===id)editSelected=null;}draftChanges.push(data.report[0]);document.dispatchEvent(new Event('junction-deleted'));}
    else if(data.removed){draftCatalog.delete(data.id);if(fromRoad?.id===data.id)fromRoad=null;if(toRoad?.id===data.id)toRoad=null;if(editSelected?.id===data.id)editSelected=null;draftChanges.push('删除 '+data.id+'（清理 '+data.cleanedRoads+' 条关联道路）');}
    else if(data.junctionBatch){for(const item of data.catalog??[])draftCatalog.set(item.id,{id:item.id,name:item.name,vertexCount:item.vertexCount});draftChanges.push(data.report?.[0]??`路口 ${data.junctionId} 自动生成 ${data.movementCount} 条车道转向连接`);$('optimizationReport').replaceChildren();for(const line of data.report??[]){const p=document.createElement('p');p.textContent=line;$('optimizationReport').append(p);} $('junctionBatchStatus').textContent=`已暂存 ${data.movementCount} 条转向连接，请检查地图预览及下方规则说明。`;editSelected=null;}
    else if(data.trafficEdited){draftChanges.push(data.report[0]);}
    else if(data.junctionEdited){if(data.junctionCreated){const r={id:data.id,name:'路口连接 '+a+' → '+b,vertexCount:data.vertices};draftCatalog.set(r.id,r);editSelected=r;}draftChanges.push('连接段 '+data.id+' 加入 junction '+data.junctionId+'（包含 laneLink）');}
    else if(data.direct){draftChanges.push('端点直接连接 '+a+' → '+b);}
    else{const r={id:data.id,name:'推算连接 '+a+' → '+b,vertexCount:data.vertices};draftCatalog.set(r.id,r);editSelected=r;draftChanges.push('连接 '+a+' → '+b+'，新增 '+r.id);}
    if(action==='mergeMap'){editSelected=draftCatalog.get(data.id)||null;activeMapGroup={kind:'map',id:data.mapGroupId};mapGroupsUI?.message(data.report.join(' '));document.dispatchEvent(new Event('road-selection-change'));status('地图已合并到草稿；可按组整体移动，确认后更新地图');}
    const module=action==='mergeMap'?'合并地图':action==='registerMapGroup'?'地图定位配准':action==='geolocateMap'?'地图地理定位':action==='configureJunctionTraffic'?'路口交通信号':action==='repairRouteIssue'?'连接问题修复':action==='deleteRoads'?'批量删除':action==='importTemplate'?'导入模板':action==='roundabout'?'绘制环岛':action==='moveGroup'?(extra.group.kind==='map'?'移动地图分组':extra.group.kind==='roundabout'?'移动环岛':extra.group.kind==='template'?'移动模板':'移动路口'):action==='createRoad'?'绘制道路':action==='extendShape'?'道路延长':['moveRoad','shape'].includes(action)?'移动道路':['deleteJunction','junction','connectJunction','laneConnect','junctionMovements','optimizeJunction'].includes(action)?'路口编辑':['connect','delete','optimizeRoad'].includes(action)?'道路连接编辑':'道路编辑';draftHistoryEntries.push({module,description:data.report?.[0]||draftChanges.at(-1)||`完成 ${module} 操作`});$('connectStatus').textContent='已加入草稿，正在生成预览…';renderDraftPicker();updateConnectionControls();if(action==='mergeMap')mapGroupsUI?.select(data.mapGroupId);previewEdits();cacheSave();
  };
  task.postMessage({file:draftFile||workingFile,action,...extra,fromEnd:$('laneFromEnd').value,toEnd:$('laneToEnd').value,mappings:[...$('laneRows').children].map(row=>({from:Number(row.querySelector('[data-side=from]').value),to:Number(row.querySelector('[data-side=to]').value)})),roadId,fromId:a,toId:b,junctionId:$('junctionId').value.trim(),vertexBudget:12000000-[...draftCatalog.values()].reduce((sum,r)=>sum+(r.vertexCount||0),0)});
}
$('connectRoads').onclick=()=>stageEdit('connect');$('deleteRoad').onclick=()=>stageEdit('delete');
$('assignJunction').onclick=()=>stageEdit('junction');
$('connectJunction').onclick=()=>stageEdit('connectJunction');
$('optimizeRoad').onclick=()=>stageEdit('optimizeRoad');$('optimizeJunction').onclick=()=>stageEdit('optimizeJunction');
$('junctionId').oninput=updateConnectionControls;
$('useSelectedJunction').onclick=()=>{if(selectedJunction){$('junctionId').value=selectedJunction.id;updateConnectionControls();}};
$('discardDraft').addEventListener('click',()=>{clearPreview();cacheSave();document.dispatchEvent(new Event('road-draft-restored'));});
$('discardDraft').onclick=()=>{if(draftFile||pendingShape)rememberEdit(captureDraftState());pendingShape=null;draftFile=null;draftChanges=[];draftHistoryEntries=[];draftHighlights.clear();$('optimizationReport').replaceChildren();fromRoad=null;toRoad=null;draftCatalog=new Map(roads.map(r=>[r.id,{id:r.id,name:r.name,vertexCount:r.vertexCount,templateId:r.templateId,templateName:r.templateName,mapGroupId:r.mapGroupId,mapGroupName:r.mapGroupName}]));editSelected=selected&&draftCatalog.get(selected.id)||null;renderDraftPicker();updateConnectionControls();$('connectStatus').textContent='草稿已放弃，保留当前地图。';};
$('applyDraft').onclick=()=>{if(pendingShape){$('shapeStatus').textContent='请先完成控制点调整并预览。';return;}if(draftFile&&!worker&&!connectionWorker)load(draftFile,true);};
$('exportMap').onclick=async()=>{if(!workingFile||!modified||draftFile||worker||connectionWorker||exportingXml)return;const source=workingFile;exportingXml=true;updateConnectionControls();try{const formatted=await formattedXmlFile(source),url=URL.createObjectURL(formatted),a=document.createElement('a');a.href=url;a.download=source.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);if(source===workingFile)$('connectStatus').textContent='已导出排版后的修改版，请查看下载记录。';}catch(error){status('导出失败：'+error.message);}finally{exportingXml=false;updateConnectionControls();}};
const mapGroupExport=setupMapGroupExport({file:()=>draftFile||workingFile,hasDraft:()=>Boolean(draftFile),busy:()=>Boolean(worker||connectionWorker||pendingShape||osmWorker||exportingXml),message:text=>{mapGroupsUI?.message(text);status(text);}});
mountMapImpact({apply:$('applyDraft'),files:()=>({base:workingFile,draft:draftFile}),references:()=>routePlanner.impactReferences(),
  locate:id=>{const road=roads.find(item=>item.id===id);if(road){selectRoad(road);scene?.fit(road,true);}},commit:()=>$('applyDraft').click()});
mountGeoreferenceCalibration({after:$('replaceMap'),current:()=>draftFile||workingFile});
const mapImportPlacement=setupMapImportPlacement({file:()=>draftFile||workingFile,busy:()=>Boolean(worker||connectionWorker||pendingShape||osmWorker),stage:(file,placement)=>stageEdit('mergeMap',{importedFile:file,baseName:workingFile.name,placement}),message:text=>{mapGroupsUI?.message(text);status(text);}});
async function importMap(file,{replace=false}={}){
  if(!file)return;
  if(worker||connectionWorker||osmWorker||pendingShape){status('请先完成当前地图处理或控制点调整，再导入地图');return;}
  cancel();stopConnection();const serial=++importSerial;
  if(!/\.(xodr|xml|osm)$/i.test(file.name)){status('请选择 .xodr 或 OSM XML（.osm/.xml）；PBF 和压缩文件需先转换为 XML');return;}
  let prefix;try{prefix=await file.slice(0,65536).text();}catch(error){if(serial===importSerial)status('无法读取地图文件：'+error.message);return;}if(serial!==importSerial)return;
  const isOSM=/\.osm$/i.test(file.name)||/<osm(?:\s|>)/.test(prefix.replace(/<!--[\s\S]*?-->/g,''));
  if(!isOSM){if(file.size>512*1024*1024){status('文件超过 512 MiB，请分区后打开');return;}if(workingFile&&!replace){if(file.size+(draftFile||workingFile).size>512*1024*1024){status('两张地图合计超过 512 MiB，请先分区后合并');return;}mapGroupsUI?.message('正在检查地图定位信息，原地图和已有草稿保留…');mapImportPlacement.open(file);}else load(file);return;}
  if(file.size>32*1024*1024){status('OSM XML 超过 32 MiB，请分区导入');return;}
  const task=new Worker('/viewer-osm-worker.js');osmWorker=task;busy(true);$('progress').removeAttribute('value');updateConnectionControls();$('osmStatus').textContent='正在将 OSM 转换为 OpenDRIVE…';status('本地转换 OSM 中，可取消；当前地图保留');
  const fail=message=>{if(task!==osmWorker)return;task.terminate();osmWorker=null;busy(false);updateConnectionControls();status('OSM 转换失败：'+message);};
  task.onerror=()=>fail('转换处理器异常');
  task.onmessage=({data})=>{if(task!==osmWorker)return;if(data.type==='error'){fail(data.message);return;}task.terminate();osmWorker=null;busy(false);if(workingFile&&!replace)mapImportPlacement.open(data.file);else load(data.file,true,data.report);};
  task.postMessage({file});
}
$('exportConverted').onclick=()=>$('exportMap').click();
$('osmReportDownload').onclick=()=>{if(!osmReport)return;const url=URL.createObjectURL(new Blob([JSON.stringify(osmReport,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='osm-conversion-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};

setupCityGML(()=>({scene,metadata:mapMetadata,origin:mapOrigin}));
const geoLayers=setupGISLayers(()=>({scene,metadata:mapMetadata,origin:mapOrigin,gis:gisResult}));

// Compact entry points preserve the existing panel IDs and draft pipeline.
setInspectionType('road');
document.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='v'&&!e.repeat&&!e.isComposing&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.target.closest('input,textarea,select,[contenteditable]')){e.preventDefault();$('pickMode').click();}});
const shapePanel=document.createElement('section');shapePanel.className='shape-tools';shapePanel.innerHTML='<h3>线形控制点</h3><p class="note" data-help>选中道路后启用。控制点及道路接缝均可拖动。水平模式沿地面拖动，高程模式上下拖动。松开暂存控制点；点击“完成调整”后统一预览受影响道路。</p><div class="shape-sampling-row"><label title="控制点数量，含起点与终点">点数<input id="shapeCount" aria-label="控制点数量（含两端）" type="number" min="5" max="65" step="1" value="9"></label><label>方向<select id="shapeAxis"><option value="xy">水平线形</option><option value="z">垂直高程</option></select></label></div><p class="note" data-help>5–65 个，含两端；少量点调整整体，加密后修细节。减少点数会简化曲线。</p><div class="editor-pair"><button id="shapeStart">显示控制点</button><button id="shapeStop">完成调整</button></div><p id="shapeStatus" class="note" role="status">支持多车道段、变宽和设施；线形重建后里程按长度比例同步。道路接缝同步联动相接道路的端点。</p>';
$('editSelected').after(shapePanel);
const shapeBoundaries=document.createElement('section');shapeBoundaries.id='shapeBoundarySettings';shapeBoundaries.className='shape-function-group';shapeBoundaries.hidden=true;shapeBoundaries.innerHTML='<h4>控制点朝向</h4><label>控制点<select id="shapePointPicker" aria-label="当前道路控制点" disabled><option value="">请先选择控制点</option></select></label><div class="shape-point-heading-row"><label>朝向（°）<input id="shapePointHeading" aria-label="控制点朝向（度）" type="number" min="-360" max="360" step="1" disabled></label><button id="shapePointHeadingReset" type="button" disabled>自动方向</button></div><p id="shapeHeadingNote" class="note">显示控制点后，点击地图中的点；输入角度或拖动旋转圆环。</p><p class="note" data-help>角度相对道路地图坐标：X 正向为 0°，Y 正向为 90°。旋转仅修改所选控制点的水平切向，不移动点位。自动方向取消该点的手动约束；连接端保留源方向与曲率。旋转中按 Esc 可取消。完成调整后生成平滑草稿，再更新地图。</p>';$('shapeStatus').before(shapeBoundaries);
const shapeBank=document.createElement('section');shapeBank.id='shapeBankSettings';shapeBank.className='shape-function-group';shapeBank.innerHTML='<h4>弯道超高</h4><label class="shape-bank-toggle"><input id="shapeAutoBank" type="checkbox">自动生成弯道超高</label><p class="note" data-help>工程假设：按 v²·曲率 / 9.81 计算倾角并限制最大横坡，平滑进出弯，端点继承原超高与变化率；不含轮胎摩擦补偿，不构成道路设计验收。默认关闭，关闭时保留原超高。来源接缝原有曲率不一致不会自动修复。</p><div class="shape-bank-pair"><label>设计速度（km/h）<input id="shapeBankSpeed" type="number" min="1" max="160" value="50" disabled></label><label>最大横坡（%）<input id="shapeBankMaximum" type="number" min="0.1" max="12" step="0.1" value="6" disabled></label></div><label>过渡长度（m）<input id="shapeBankTransition" type="number" min="1" max="1000" value="20" disabled></label>';$('shapeStatus').before(shapeBank);
$('shapeAutoBank').disabled=true;
let shapeSession=0,shapeModel=null,shapeLoadWorker=null,shapeDirectionWorker=null,shapeDirectionRevision=0;
const shapeDegrees=heading=>Number((Math.atan2(Math.sin(heading),Math.cos(heading))*180/Math.PI).toFixed(6));
function cancelShapeDirectionRead(){shapeDirectionRevision++;shapeDirectionWorker?.terminate();shapeDirectionWorker=null;}
function stopShape(){shapeSession++;shapeLoadWorker?.terminate();shapeLoadWorker=null;cancelShapeDirectionRead();shapeModel=null;shapeBoundaries.hidden=true;scene?.shapeEditor.clear();for(const id of ['shapePointPicker','shapePointHeading','shapePointHeadingReset','shapeAutoBank','shapeBankSpeed','shapeBankMaximum','shapeBankTransition'])$(id).disabled=true;$('shapePointPicker').replaceChildren(new Option('请先选择控制点',''));$('shapePointHeading').value='';$('shapeHeadingNote').textContent='显示控制点后，点击地图中的点；输入角度或拖动旋转圆环。';}
function readShapeParameters(){return {controlHeadings:[...(shapeModel?.controlHeadings??[])],autoBank:{enabled:$('shapeAutoBank').checked,speedKmh:Number($('shapeBankSpeed').value),maxPercent:Number($('shapeBankMaximum').value),transition:Number($('shapeBankTransition').value)}};}
function shapePointFields({force=false}={}){
 const index=shapeModel?.activeIndex??-1,direction=shapeModel?.controlDirections[index],valid=Boolean(direction),locked=Boolean(direction?.connected);
 $('shapePointPicker').disabled=!shapeModel;$('shapePointPicker').value=valid?String(index):'';$('shapePointHeading').disabled=!valid||locked;$('shapePointHeadingReset').disabled=!valid||locked||shapeModel.controlHeadings[index]==null;
 if(force||!valid||document.activeElement!==$('shapePointHeading'))$('shapePointHeading').value=valid?String(shapeDegrees(direction.heading)):'';
 $('shapePointHeading').title=valid?direction.reason??'': '';for(const option of $('shapePointPicker').options)if(option.value!==''){const i=Number(option.value),d=shapeModel.controlDirections[i];option.textContent=`点 ${i+1}${i===0?' · 起点':i===shapeModel.points.length-1?' · 终点':''}${d?.connected?' · 方向锁定':shapeModel.controlHeadings[i]!=null?' · 手动':''}`;}
 $('shapeHeadingNote').textContent=valid?`点 ${index+1} · ${locked?'已连接，方向锁定':shapeModel.controlHeadings[index]!=null?'手动方向':'自动方向'}${locked&&direction.reason?'。'+direction.reason:'；输入角度或拖动地图旋转圆环。'}`:'请在地图点击控制点，或从上方选择。';
}
function paintShapeDirections(){if(shapeModel)scene?.shapeEditor.setDirections(shapeModel.controlDirections.map((direction,index)=>({heading:shapeModel.controlHeadings[index]??direction.heading,locked:direction.connected})));}
function chooseShapePoint(index,{fromMap=false}={}){if(!shapeModel)return;if(index===-1){shapeModel.activeIndex=-1;if(!fromMap)scene?.shapeEditor.select(-1);shapePointFields();return;}if(!Number.isInteger(index)||index<0||index>=shapeModel.points.length)return;shapeModel.activeIndex=index;if(!fromMap)scene?.shapeEditor.select(index);shapePointFields({force:true});}
function refreshShapeDirections(){
 if(!shapeModel)return;cancelShapeDirectionRead();const model=shapeModel,session=shapeSession,revision=shapeDirectionRevision,task=createIndexedMapWorker('/viewer-connect-worker.js',{type:'module'});shapeDirectionWorker=task;
 task.onmessage=({data})=>{task.terminate();if(task===shapeDirectionWorker)shapeDirectionWorker=null;if(session!==shapeSession||revision!==shapeDirectionRevision||model!==shapeModel)return;if(data.type==='error'){$('shapeStatus').textContent='修改已保留，朝向暂不能拟合：'+data.message;return;}model.controlDirections=data.controlDirections;paintShapeDirections();shapePointFields();$('shapeStatus').textContent=data.directionError?'修改已保留，需调整方向或点位：'+data.directionError:'控制点修改已暂存；完成调整后生成全局平滑草稿。';};
 task.onerror=()=>{task.terminate();if(task===shapeDirectionWorker)shapeDirectionWorker=null;if(session===shapeSession&&model===shapeModel)$('shapeStatus').textContent='朝向计算失败，修改已保留，可调整后重试。';};
 task.postMessage({action:'shapeDirections',file:draftFile||workingFile,roadId:model.id,points:model.points,shapeOptions:readShapeParameters()});
}
function stageShapeParameters({directions=false}={}){if(!shapeModel||shapeModel.id!==editSelected?.id||worker||connectionWorker)return;pendingShape={id:shapeModel.id,points:shapeModel.points,options:readShapeParameters()};paintShapeDirections();shapePointFields();$('shapeStatus').textContent='控制点朝向/超高已暂存；完成调整后生成平滑草稿。';updateConnectionControls();cacheSave();if(directions)refreshShapeDirections();}
function setShapePointHeading(index,heading){if(!shapeModel||shapeModel.id!==editSelected?.id||worker||connectionWorker||!shapeModel.controlDirections[index]||shapeModel.controlDirections[index].connected)return;if(!Number.isFinite(heading))return;shapeModel.controlHeadings[index]=Math.atan2(Math.sin(heading),Math.cos(heading));shapeModel.controlDirections[index]={...shapeModel.controlDirections[index],heading:shapeModel.controlHeadings[index],explicit:true};stageShapeParameters({directions:true});}
$('shapePointPicker').onchange=()=>{if($('shapePointPicker').value!=='')chooseShapePoint(Number($('shapePointPicker').value));};
$('shapePointHeading').onchange=()=>{const input=$('shapePointHeading'),angle=input.valueAsNumber;if(!input.value.trim()||!Number.isFinite(angle)||Math.abs(angle)>360){$('shapeStatus').textContent='请输入 -360° 至 360° 的有效角度；当前方向未改变。';return;}setShapePointHeading(shapeModel?.activeIndex??-1,angle*Math.PI/180);};
$('shapePointHeadingReset').onclick=()=>{const index=shapeModel?.activeIndex??-1;if(!shapeModel||index<0||shapeModel.controlDirections[index]?.connected)return;shapeModel.controlHeadings[index]=null;stageShapeParameters({directions:true});};
for(const id of ['shapeBankSpeed','shapeBankMaximum','shapeBankTransition'])$(id).onchange=()=>stageShapeParameters();
$('shapeAutoBank').onchange=()=>{for(const id of ['shapeBankSpeed','shapeBankMaximum','shapeBankTransition'])$(id).disabled=!$('shapeAutoBank').checked;stageShapeParameters();};
$('shapeStop').onclick=()=>{if(worker||connectionWorker)return;const headingInput=$('shapePointHeading');if(!headingInput.disabled&&(!headingInput.value.trim()||!Number.isFinite(headingInput.valueAsNumber)||Math.abs(headingInput.valueAsNumber)>360)){$('shapeStatus').textContent='朝向角度无效，请先输入 -360° 至 360° 的有效数值，或恢复自动方向。';headingInput.focus();return;}stopShape();if(pendingShape){const pending=pendingShape;stageEdit('shape',{roadId:pending.id,points:pending.points,shapeOptions:pending.options});}else $('shapeStatus').textContent='已完成调整，没有待预览修改。';};
function hasShapeInteriorDirection(options){return options?.controlHeadings?.slice(1,-1).some(value=>value!=null);}
$('shapeStart').onclick=()=>{
 if(pendingShape&&pendingShape.id!==editSelected?.id){$('shapeStatus').textContent='请先完成当前控制点调整。';return;}const pointCount=Number($('shapeCount').value);if(!Number.isInteger(pointCount)||pointCount<5||pointCount>65){$('shapeStatus').textContent='控制点数量需为 5–65 的整数';return;}
 if(pendingShape&&pointCount!==pendingShape.points.length&&hasShapeInteriorDirection(pendingShape.options)){$('shapeCount').value=String(pendingShape.points.length);$('shapeStatus').textContent='存在手动内部朝向，请先完成调整并更新地图，再重新采样控制点。';return;}
 stopShape();if(!editSelected||worker||connectionWorker)return;const id=editSelected.id,session=shapeSession,task=createIndexedMapWorker('/viewer-connect-worker.js',{type:'module'});shapeLoadWorker=task;$('shapeStatus').textContent='读取控制点…';
 task.onmessage=({data})=>{
  task.terminate();if(task===shapeLoadWorker)shapeLoadWorker=null;if(session!==shapeSession||editSelected?.id!==id)return;if(data.type==='error'){$('shapeStatus').textContent=data.message;if(pendingShape)$('shapeCount').value=String(pendingShape.points.length);return;}
  const saved=data.shapeOptions??(pendingShape?.id===id?pendingShape.options:null);shapeModel={id,points:data.points,endpoints:data.endpoints,controlDirections:data.controlDirections,controlHeadings:saved?.controlHeadings?[...saved.controlHeadings]:Array(data.points.length).fill(null),activeIndex:-1};shapeBoundaries.hidden=false;
  if(!saved?.controlHeadings&&saved?.headings){shapeModel.controlHeadings[0]=saved.headings[0];shapeModel.controlHeadings[data.points.length-1]=saved.headings[1];}
  $('shapePointPicker').replaceChildren(new Option('请在地图点选…',''),...data.points.map((_,i)=>new Option(`点 ${i+1}`,String(i))));
  $('shapeAutoBank').disabled=false;$('shapeAutoBank').checked=saved?.autoBank?.enabled??false;for(const [name,key,fallback]of [['shapeBankSpeed','speedKmh',50],['shapeBankMaximum','maxPercent',6],['shapeBankTransition','transition',20]]){$(name).value=saved?.autoBank?.[key]??fallback;$(name).disabled=!$('shapeAutoBank').checked;}
  if(data.adjusted){pendingShape={id,points:data.points,options:readShapeParameters()};cacheSave();}
  const model=shapeModel;
  scene.shapeEditor.show(data.points.map(p=>[p.x-mapOrigin[0],p.z-mapOrigin[1],-p.y-mapOrigin[2],p.locked]),$('shapeAxis').value,positions=>{
   if(model!==shapeModel||editSelected?.id!==id||worker||connectionWorker){stopShape();return;}model.points=positions.map(p=>({x:p[0]+mapOrigin[0],y:-(p[2]+mapOrigin[2]),z:p[1]+mapOrigin[1]}));stageShapeParameters({directions:true});
  },{onSelect:index=>{if(model===shapeModel)chooseShapePoint(index,{fromMap:true});},onRotate:(index,heading,{preview=false,cancelled=false}={})=>{if(model!==shapeModel)return;if(preview){if(!cancelled)cancelShapeDirectionRead();if(model.activeIndex===index)$('shapePointHeading').value=String(shapeDegrees(heading));if(cancelled&&pendingShape?.id===model.id)refreshShapeDirections();return;}setShapePointHeading(index,heading);}});
  paintShapeDirections();shapePointFields();$('shapeStatus').textContent=data.directionError?'修改已保留，需调整方向或点位：'+data.directionError:'点击控制点后输入朝向角度，或拖动其旋转圆环；完成调整后生成平滑草稿。';
 };
 task.onerror=()=>{task.terminate();if(task===shapeLoadWorker)shapeLoadWorker=null;if(session===shapeSession)$('shapeStatus').textContent='控制点读取失败';};task.postMessage({action:'shapePoints',file:draftFile||workingFile,roadId:id,pointCount,points:pendingShape?.id===id?pendingShape.points:undefined,shapeOptions:pendingShape?.id===id?pendingShape.options:undefined});
};
$('shapeCount').onchange=()=>{$('shapeStart').click();};
$('shapeAxis').onchange=()=>{scene.shapeEditor.setMode($('shapeAxis').value);};
document.addEventListener('road-selection-change',stopShape);document.addEventListener('map-source-change',stopShape);
new MutationObserver(()=>{if($('roadToolsPanel').hidden)stopShape();}).observe($('roadToolsPanel'),{attributes:true,attributeFilter:['hidden']});
// Keep selection, geometry, connections, and commit controls visually separate.
const connectionDetails=document.createElement('details');connectionDetails.id='roadPairingControls';connectionDetails.open=false;connectionDetails.innerHTML='<summary>道路连接与车道映射</summary>';
shapePanel.after(connectionDetails);
for(const el of [$('setFrom').parentElement,$('fromRoad'),$('toRoad'),$('swapRoads'),$('connectRoads'),$('optimizeRoad'),junctionTools])connectionDetails.append(el);
$('editorMode').addEventListener('change',()=>{connectionDetails.open=true;shapePanel.hidden=$('editorMode').value==='junction';stopShape();});
for(const id of ['discardDraft','applyDraft','deleteRoad','open','demo','closeRoadEditor'])$(id).addEventListener('click',stopShape);


$('shapeAxis').setAttribute('aria-label','调整方向');
$('applyDraft').parentElement.classList.add('editor-commit');

const extendTools=document.createElement('section');extendTools.id='shapeExtendTools';extendTools.className='shape-function-group';extendTools.innerHTML='<h4>道路延长</h4><div class="shape-extension-row"><label>端点<select id="shapeExtendEndpoint" aria-label="道路延长端点"><option value="end">终点</option><option value="start">起点</option></select></label><label>长度（m）<input id="shapeExtendDistance" aria-label="道路延长长度（米）" type="number" min="1" max="1000" value="20"></label></div><button id="shapeExtend" type="button">延长并加入草稿</button><p id="shapeExtendStatus" class="note" role="status">终点沿朝向延长，起点沿反方向延长；已连接端不可延长。</p>';$('shapeStatus').before(extendTools);
$('shapeExtend').onclick=()=>{if(pendingShape){$('shapeExtendStatus').textContent='请先将控制点调整加入草稿，再延长道路。';return;}if(!workingFile||!editSelected||worker||connectionWorker)return;const input=$('shapeExtendDistance'),distance=input.valueAsNumber,endpoint=$('shapeExtendEndpoint').value;if(!input.value.trim()||!Number.isFinite(distance)||distance<1||distance>1000){$('shapeExtendStatus').textContent='请输入 1–1000 米的有效延长长度。';input.focus();return;}stopShape();$('shapeExtendStatus').textContent='正在生成延长草稿…';stageEdit('extendShape',{distance,endpoint},result=>{$('shapeExtendStatus').textContent=result.error?'延长未加入草稿：'+result.error:`已沿${endpoint==='start'?'起点反方向':'终点朝向'}延长 ${distance} 米并加入草稿，请更新地图。`;});};
updateConnectionControls();
const designUI=setupRoadDesign({scene:()=>scene,selection:()=>editSelected,moveSelection:()=>activeMapGroup|| (batchRoadIds.length?{kind:'selection',id:'selected-roads',roadIds:[...batchRoadIds]}:editSelected?.templateId?{kind:'template',id:editSelected.templateId}:selectedRoundabout||selectedJunction||editSelected),file:()=>draftFile||workingFile,origin:()=>mapOrigin,busy:()=>Boolean(worker||connectionWorker||pendingShape),stage:stageEdit});
const sidebarToggle=document.createElement('button');sidebarToggle.id='sidebarToggle';sidebarToggle.textContent='‹';sidebarToggle.title='收起工作空间';sidebarToggle.setAttribute('aria-label','收起工作空间');sidebarToggle.setAttribute('aria-expanded','true');$('viewport').append(sidebarToggle);sidebarToggle.onclick=()=>{const collapsed=document.body.classList.toggle('sidebar-collapsed');sidebarToggle.textContent=collapsed?'›':'‹';sidebarToggle.title=collapsed?'显示工作空间':'收起工作空间';sidebarToggle.setAttribute('aria-label',sidebarToggle.title);sidebarToggle.setAttribute('aria-expanded',String(!collapsed));};

const terrainBuildings=document.createElement('label');terrainBuildings.innerHTML='<input id="gisTerrainDrape" type="checkbox">OSM 建筑贴合导入地形（按中心点落地）';$('gisFit').before(terrainBuildings);$('gisTerrainDrape').onchange=()=>scene.setBuildingTerrain($('gisTerrainDrape').checked);
const terrainNote=document.createElement('p');terrainNote.className='note';terrainNote.dataset.help='';terrainNote.textContent='需先导入 DEM/DSM；覆盖外或无数据处保留原基底。DSM 可能含屋顶高度，贴合前请核对；仅调整显示，不改变源建筑坐标。';terrainBuildings.after(terrainNote);

const toolPaths={fit:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5',top:'M12 3 21 12 12 21 3 12Z',perspective:'M6 6h15l-3 12H3Z',openInspector:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14m5 12 6 6',openRoadEditor:'m4 16 12-12 4 4L8 20H4Zm10-10 4 4',openGIS:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m-9 9h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18',openNotes:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 7v7m0-10v.1'};
const toolSVG=path=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
for(const [id,path]of Object.entries(toolPaths)){const button=$(id),badge=id==='openRoadEditor'?$('toolDraftCount'):null;button.innerHTML=toolSVG(path);if(badge)button.append(badge);}
const drawPickIcon=()=>{$('pickMode').innerHTML=toolSVG($('inspectionType').value==='junction'?'M12 3v18M3 12h18m-6-6 3-3 3 3M3 18l3 3 3-3':'M5 19 19 5M7 5h12v12');};
const pickObserver=new MutationObserver(()=>{if(!$('pickMode').querySelector('svg'))drawPickIcon();});pickObserver.observe($('pickMode'),{childList:true});drawPickIcon();

// Cache source and draft blobs in IndexedDB; synchronous view state survives reload.
let sessionCache=null,recovery=null,recovering=true,cacheTimer;
function cacheSave(){
 clearTimeout(cacheTimer);cacheTimer=setTimeout(async()=>{if(recovering||worker||!workingFile||!sessionCache)return;
 const controls={};for(const e of document.querySelectorAll('input[id]:not([type=file]),select[id]'))controls[e.id]={value:e.value,checked:e.checked};
 try{await sessionCache.write({workingFile,draftFile,draftChanges,draftHistory,draftHistoryEntries,roadEnvironments:scene.saveEnvironments(),highlights:[...draftHighlights],catalog:[...draftCatalog],modified,osmReport,controls,gisResult,pendingShape,panels:['connectionPanel','roadToolsPanel','templatePanel','inspectorPanel','gisPanel'].filter(id=>$(id)&&!$(id).hidden),selected:selected?.id,junction:selectedJunction?.id,roundabout:selectedRoundabout?.id,edit:editSelected?.id,from:fromRoad?.id,to:toRoad?.id,view:scene.saveView()});}
 catch(error){status('自动缓存失败：'+error.message+'；请导出修改版保存');}
 },200);
}
function finishRecovery(){
 if(!recovery)return;const saved=recovery;recovery=null;
 scene.restoreEnvironments(saved.roadEnvironments);
 pendingShape=saved.pendingShape||null;draftFile=saved.draftFile;draftChanges=saved.draftChanges||[];draftHistory=(saved.draftHistory||[]).slice(-5);draftHistoryEntries=saved.draftHistoryEntries||[];draftHighlights.clear();for(const id of saved.highlights||[])draftHighlights.add(id);draftCatalog=new Map(saved.catalog?.length?saved.catalog:roads.map(r=>[r.id,{id:r.id,name:r.name,vertexCount:r.vertexCount,templateId:r.templateId,templateName:r.templateName,mapGroupId:r.mapGroupId,mapGroupName:r.mapGroupName}]));modified=saved.modified;osmReport=saved.osmReport;
 for(const [id,state] of Object.entries(saved.controls||{})){const e=$(id);if(e){e.value=state.value;if(e.type==='checkbox')e.checked=state.checked;}}
 if(saved.roundabout&&roundabouts.has(saved.roundabout))selectRoundabout(roundabouts.get(saved.roundabout));else if(saved.junction&&junctions.has(saved.junction))selectJunction(junctions.get(saved.junction));else selectRoad(roads.find(r=>r.id===saved.selected)||null);
 editSelected=draftCatalog.get(saved.edit)||null;fromRoad=draftCatalog.get(saved.from)||null;toRoad=draftCatalog.get(saved.to)||null;
 renderDraftPicker();updateConnectionControls();setEditorMode();previewEdits();if(saved.gisResult){gisResult=saved.gisResult;renderGISRegions();scene.setGIS(gisResult,$('gisStyle').value);const t=gisResult.displayOffset||{};scene.gisOffset(t.x||0,t.y||0,t.z||0,t.angle||0);}for(const [panel,button]of [['connectionPanel','openRoadEditor'],['roadToolsPanel','openRoadTools'],['templatePanel','openTemplates'],['inspectorPanel','openInspector'],['gisPanel','openGIS']])if(saved.panels?.includes(panel)&&$(panel)?.hidden)$(button).click();scene.restoreView(sessionCache.view()||saved.view);
 if(saved.controls?.lighting&&!saved.controls.weatherAuto)scene.lighting($('lighting').value);else scene.restoreWeatherControls();describe(scene.environment(selected));
 for(const id of ['edges','centers','roads','markings','objects','signals','buildings','trees','lamps','ground','gis'])scene.toggle(id,$(id).checked);
 recovering=false;status('已恢复本标签页的地图和编辑草稿');
}
document.addEventListener('change',cacheSave);
document.addEventListener('click',cacheSave);
window.addEventListener('pagehide',()=>{try{sessionCache?.saveView(scene?.saveView());}catch{}});
(async()=>{try{sessionCache=createSessionCache();recovery=await sessionCache.read();if(recovery?.workingFile)load(recovery.workingFile);else recovering=false;}catch(error){recovering=false;status('自动缓存不可用：'+error.message);}})();

// Keep one searchable catalog shared by inspection and editing.
const globalSearch=document.createElement('section');globalSearch.id='globalSearch';globalSearch.setAttribute('aria-label','全局地图搜索');
const searchHead=document.createElement('div');searchHead.className='global-search-head';searchHead.append($('search'));
const searchToggle=document.createElement('button');searchToggle.textContent='⌄';searchToggle.title='展开或收起搜索结果';searchToggle.setAttribute('aria-label',searchToggle.title);searchHead.append(searchToggle);
const searchBody=document.createElement('div');searchBody.className='global-search-body';searchBody.append($('inspectionType').closest('label'),$('results'));const weatherPopover=$('weatherPopover'),weatherButton=$('openWeather');globalSearch.append(searchHead,searchBody,weatherPopover);$('viewport').append(globalSearch);
$('inspectorPanel').querySelector('h2').remove();
function setWeatherPopover(open){
  weatherPopover.hidden=!open;
  weatherButton.setAttribute('aria-expanded',String(open));
  if(open){
    globalSearch.classList.remove('expanded');
    $('weatherAuto').focus({preventScroll:true});
  }
}
function showSearch(){
  setWeatherPopover(false);
  globalSearch.classList.add('expanded');
}
searchToggle.onclick=()=>globalSearch.classList.contains('expanded')?globalSearch.classList.remove('expanded'):showSearch();
$('search').addEventListener('focus',showSearch);
$('search').addEventListener('input',showSearch);
weatherButton.onclick=()=>setWeatherPopover(weatherPopover.hidden);
$('closeWeather').onclick=()=>{
  setWeatherPopover(false);
  weatherButton.focus();
};
function dismissSearchOverlay(event){
  if(event.key!=='Escape')return;
  if(!weatherPopover.hidden){
    event.stopPropagation();
    $('closeWeather').click();
  }else{
    globalSearch.classList.remove('expanded');
    $('search').blur();
  }
}
globalSearch.addEventListener('keydown',dismissSearchOverlay);
weatherButton.addEventListener('keydown',event=>{if(!weatherPopover.hidden)dismissSearchOverlay(event);});
document.addEventListener('pointerdown',event=>{
  if(!globalSearch.contains(event.target))globalSearch.classList.remove('expanded');
  if(!weatherPopover.hidden&&!weatherPopover.contains(event.target)&&!weatherButton.contains(event.target))setWeatherPopover(false);
});
function openInspection(){if(!(selectedRoundabout||selectedJunction||selected))return;showSearch();if($('inspectorPanel').hidden)$('openInspector').click();}
searchBody.prepend($('openInspector'));$('openInspector').innerHTML='查看选中对象属性 · F';$('openInspector').title='查看选中道路或路口属性';$('openInspector').setAttribute('aria-label',$('openInspector').title);

// Inspection shares the search dropdown instead of a second floating window.
$('openInspector').hidden=true;const inlineInspector=$('inspectorPanel');inlineInspector.classList.add('inline-inspector');searchBody.append(inlineInspector);for(const grip of inlineInspector.querySelectorAll('.panel-resize'))grip.remove();inlineInspector.removeAttribute('aria-modal');inlineInspector.setAttribute('role','region');

const inspectionHeading=inlineInspector.querySelector(".floating-title");inspectionHeading.setAttribute("aria-label","道路与路口属性");inspectionHeading.onpointerdown=inspectionHeading.onpointermove=inspectionHeading.onpointerup=inspectionHeading.onlostpointercapture=inspectionHeading.onkeydown=null;

// Keep road assignment close to the lane mapping task during repeated picking.
const connectionQuick=document.createElement('div');connectionQuick.className='connection-quick';connectionDetails.querySelector('summary').after(connectionQuick);
for(const el of [$('setFrom').parentElement,$('fromRoad'),$('toRoad'),$('swapRoads')])connectionQuick.append(el);
junctionTools.prepend(lanePanel);
const junctionAdvanced=document.createElement('details');junctionAdvanced.className='junction-advanced';junctionAdvanced.innerHTML='<summary>路口检查与其他操作</summary>';junctionTools.append(junctionAdvanced);junctionAdvanced.append(junctionActions,$('assignJunction'),$('connectJunction'));
function compactJunction(){const active=$('connectionPanel').dataset.workflow==='junction';$('connectionPanel').classList.toggle('junction-mode',active);if(active)connectionDetails.open=true;}
document.addEventListener('editor-mode-sync',compactJunction);$('editorMode').addEventListener('change',()=>{compactJunction();if($('editorMode').value==='junction')$('connectionPanel').querySelector('.floating-body').scrollTop=0;});compactJunction();

setupJunctionWorkspace({stage:stageEdit,ids:()=>[...junctions.keys()],resetPair:()=>{fromRoad=null;toRoad=null;invalidateLanes();},file:()=>draftFile||workingFile,selected:()=>selected,selectedJunction:()=>selectedJunction,addArm:addJunctionArm,refresh:updateConnectionControls});
junctionTraffic=setupJunctionTraffic({scene:()=>scene,origin:()=>mapOrigin,file:()=>draftFile||workingFile,busy:()=>Boolean(worker||connectionWorker||pendingShape),stage:stageEdit});
let surfaceMarkHighlightOwner=null;
const surfaceMarkContext={road:()=>editSelected??selected,junction:()=>$('junctionId').value.trim(),file:()=>draftFile||workingFile,
  busy:()=>Boolean(worker||connectionWorker||pendingShape),stage:stageEdit,
  selectRoad:id=>{const road=roads.find(item=>item.id===id);if(road)selectRoad(road);else{
    editSelected=draftCatalog.get(id)||null;$('draftRoadPicker').value=editSelected?.id??'';
    document.dispatchEvent(new Event('road-selection-change'));updateConnectionControls();
  }},
  highlight:(owner,mark)=>{
    if(!mark&&owner!==surfaceMarkHighlightOwner)return;
    surfaceMarkHighlightOwner=mark?owner:null;scene?.highlightSurfaceMark(mark);
  }
};
const roadMarkHost=document.createElement('section'),junctionMarkHost=document.createElement('section');
$('roadPropertiesPanel').append(roadMarkHost);
$('junctionTools').querySelector('.road-edit-tabs').before(junctionMarkHost);
const roadMarks=mountSurfaceMarks(roadMarkHost,surfaceMarkContext);
const junctionMarks=mountSurfaceMarks(junctionMarkHost,surfaceMarkContext,{junction:true});
scene?.setSurfaceMarkPicker({
  active:()=>!surfaceMarkContext.busy()&&(roadMarks.active()||junctionMarks.active()),
  select:(road,id)=>roadMarks.selectFromMap(road,id)||junctionMarks.selectFromMap(road,id)
});
setupHelpTips();

function focusMapGroup(){
 const file=draftFile||workingFile,group=activeMapGroup,origin=mapOrigin;if(!file||!group||!origin)return;
 const task=createIndexedMapWorker('/viewer-connect-worker.js',{type:'module'});groupFocusWorker=task;
 const finish=data=>{task.terminate();if(groupFocusWorker!==task)return;groupFocusWorker=null;if(file!==(draftFile||workingFile)||group!==activeMapGroup||!data.points?.length)return;const bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];for(const p of data.points){const point=[p.x-origin[0],p.z-origin[1],-p.y-origin[2]];for(let i=0;i<3;i++){bounds[i]=Math.min(bounds[i],point[i]-5);bounds[i+3]=Math.max(bounds[i+3],point[i]+5);}}scene.fit({bounds});};
 task.onmessage=({data})=>finish(data);task.onerror=()=>finish({});task.postMessage({file,action:'groupPoints',group});
}
mapGroupsUI=setupMapGroups({exportGroup:group=>mapGroupExport.open(group),select:group=>{if(worker||connectionWorker||pendingShape)return;scene.boxSelect(null);const first=group.roads[0],road=roads.find(r=>r.id===first?.id);selectRoad(road||null);setBatchRoads([]);editSelected=draftCatalog.get(first?.id)||null;activeMapGroup=group.kind==='map'?{kind:'map',id:group.id}:{kind:'selection',id:group.id,roadIds:group.roadIds};scene.selectRoads(group.roads.map(r=>r.id));document.dispatchEvent(new Event('road-selection-change'));updateConnectionControls();focusMapGroup();status(`已选择地图分组“${group.name}” · ${group.roads.length} 条道路`);},move:()=>{if($('roadToolsPanel').hidden)$('openRoadTools').click();$('editorMode').value='move';$('editorMode').dispatchEvent(new Event('change'));}});
const batchControls=document.createElement('section');batchControls.className='road-design batch-road-controls';batchControls.innerHTML='<h3>框选道路</h3><div class=batch-road-actions><button id=boxSelectRoads>框选道路</button><button id=clearRoadSelection>清空框选</button><button id=deleteSelectedRoads class=danger title="批量删除选中道路并加入草稿" disabled>批量删除</button></div><p class=note id=batchRoadStatus>拖出矩形，选择与选框相交的道路；Esc 取消框选。</p>';$('roadMovePanel').prepend(batchControls);
function setBatchRoads(ids){activeMapGroup=null;batchRoadIds=[...new Set(ids)];scene?.selectRoads(batchRoadIds);const status=$('batchRoadStatus');if(status)status.textContent=batchRoadIds.length?'已选 '+batchRoadIds.length+' 条道路：'+batchRoadIds.slice(0,12).join('、')+(batchRoadIds.length>12?'…':''):'尚未框选道路';if($('deleteSelectedRoads'))$('deleteSelectedRoads').disabled=!batchRoadIds.length;document.dispatchEvent(new Event('road-selection-change'));}
$('boxSelectRoads').onclick=()=>{if(!workingFile||worker||connectionWorker)return;if(draftFile){$('batchRoadStatus').textContent='请先应用或放弃当前草稿，再框选更新后的道路。';return;}scene.drawRoad(null);scene.shapeEditor.clear();scene.boxSelect(setBatchRoads);$('batchRoadStatus').textContent='在地图按住左键拖出矩形，松开完成框选；Esc 取消。';};$('clearRoadSelection').onclick=()=>{scene.boxSelect(null);setBatchRoads([]);};$('deleteSelectedRoads').onclick=()=>{if(batchRoadIds.length)stageEdit('deleteRoads',{roadIds:[...batchRoadIds]});};document.addEventListener('map-source-change',()=>{setBatchRoads([]);invalidateLanes();});

const projectVersions=setupProjectUI({hasWorkingMap:()=>Boolean(workingFile),capture:()=>{if(worker||connectionWorker||pendingShape)throw Error('请先完成地图处理或控制点草稿');if(!workingFile)throw Error('请先载入地图');const controls={};for(const e of document.querySelectorAll('input[id]:not([type=file]),select[id]'))controls[e.id]={value:e.value,checked:e.checked};return {map:{geoLayers:geoLayers.captureProject(),workingFile,draftFile,draftChanges,draftHistory:[],draftHistoryEntries,roadEnvironments:scene.saveEnvironments(),highlights:[...draftHighlights],catalog:[...draftCatalog],modified,osmReport,controls,gisResult,pendingShape,selected:selected?.id,junction:selectedJunction?.id,roundabout:selectedRoundabout?.id,edit:editSelected?.id,view:scene.saveView()},route:routePlanner.captureProject()};},restore:async editor=>{if(!editor?.map?.workingFile)throw Error('项目缺少工作地图');recovery=editor.map;recovering=true;load(editor.map.workingFile);await new Promise((resolve,reject)=>{const start=performance.now(),timer=setInterval(()=>{if(!worker){clearInterval(timer);if(recovery){recovery=null;recovering=false;reject(Error('项目地图加载失败，未恢复场景'));}else resolve();}else if(performance.now()-start>180000){clearInterval(timer);reject(Error('项目地图加载超时'));}},100);});await geoLayers.restoreProject(editor.map.geoLayers);await routePlanner.restoreProject({...editor.route,scenario:editor.scenario??editor.route?.scenario});cacheSave();}});
registerAtlasRestartSave(()=>projectVersions.saveForRestart(),()=>Boolean(workingFile));
