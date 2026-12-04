import {readMatchedSceneArchive} from './matched-scene-zip.js';
import {setupScenarioImport} from './viewer-scenario-ui.js';
import {setupRouteControlEditor} from './viewer-route-edit-ui.js';
import {finalizeRouteSurface} from '/domain/route-shape-edit.js';
export function setupRoutePlanner(context){
 const $=id=>document.getElementById(id),button=document.createElement('button');button.id='openRoutePlanner';button.type='button';button.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" style="display:block;margin:auto"><path d="M4 18V9a4 4 0 0 1 8 0v6a4 4 0 0 0 8 0V5m-3 3 3-3 3 3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';button.title='场景编辑';button.setAttribute('aria-label','场景编辑');button.dataset.openPanel='routePlannerPanel';$('openGIS').before(button);
 const panel=document.createElement('section');panel.id='routePlannerPanel';panel.className='floating-panel';panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-labelledby','routePlannerTitle');panel.innerHTML=`<div class="floating-title" tabindex="0"><strong id="routePlannerTitle">场景编辑</strong><button data-close-panel="routePlannerPanel" aria-label="关闭场景编辑">×</button></div>
 <div class="scene-workspace-tabs" role="tablist" aria-label="场景编辑功能"><button id="sceneRouteTab" type="button" role="tab" aria-controls="sceneRouteWorkspace" aria-selected="true" data-scene-mode="route">路径规划</button><button id="sceneDynamicTab" type="button" role="tab" aria-controls="sceneDynamicWorkspace" aria-selected="false" data-scene-mode="dynamic">动态场景</button></div>
 <div class="floating-body route-planner-body">
  <div id="sceneRouteWorkspace" class="scene-workspace" role="tabpanel" aria-labelledby="sceneRouteTab">
  <section class="route-section"><div class="route-section-title"><h3>路网检查</h3><button id="routeCheck">检查连接</button></div><p id="routeCheckStatus" class="note">检查当前地图或草稿的机动车道、匝道与路口连接。</p>
   <label class="route-toggle"><input id="routeShowIssues" type="checkbox" checked>标注连接问题与未连接端口</label>
   <details id="routeIssueDetails"><summary>连接检查详情 <span id="routeIssueCount"></span></summary><input id="routeIssueFilter" type="search" placeholder="按道路 ID 或问题内容筛选" aria-label="筛选连接问题"><p id="routeRepairStatus" class="route-repair-status" role="status" hidden></p><ul id="routeIssues"></ul><p id="routeIssueNote" class="note">红色：连接问题；橙色：未连接端口，可能为地图边界。点击条目定位。</p></details><div id="routeRepairDraftActions" class="route-repair-draft" hidden><p class="note">修复已加入草稿，可继续逐项修复；更新地图会应用全部草稿。Ctrl+Z 撤销上一步。</p><button id="routeApplyRepairs">更新地图</button></div>
  </section>
  <section class="route-section"><div class="route-section-title"><h3 id="routeStopsHeading">路线选点</h3><span class="route-order-hint">按行驶顺序</span></div><div class="route-pick-actions"><button id="routePick" disabled>连续选点</button><button id="routeClear" class="danger" disabled>清空选点</button></div><ol id="routeStops" aria-label="路线选点"></ol><p id="routeEmpty" class="note" data-help data-help-anchor="routeStopsHeading" hidden>首点为起点，末点为终点，中间为途经点。</p><button id="routePlan" class="primary" disabled>规划最短路线</button><p id="routeSummary" class="note"></p><div id="routeControlHost"></div></section>
  <button id="routeExport" disabled>导出精简路由点 JSON</button></div><div id="sceneDynamicWorkspace" class="scene-workspace" role="tabpanel" aria-labelledby="sceneDynamicTab" hidden></div>
 </div>
 <section class="route-section route-preview-section"><div class="route-section-title"><h3 id="scenePreviewHeading">场景预览</h3><label class="route-toggle"><input id="routeFollow" type="checkbox" checked>跟随车辆</label></div><p class="note route-auto-speed" data-help data-help-anchor="scenePreviewHeading">按道路限速行驶，终点前自动刹停。</p><div class="route-play-actions"><button id="routePreview" disabled>▶ 预览</button><button id="routePause" disabled>暂停 / 继续</button><button id="routeStop" disabled>停止</button><button type="button" id="importPreviewPackage" aria-label="导入场景包" title="导入场景包（ZIP、7z、RAR、TAR）"><span aria-hidden="true">＋</span></button><input type="file" id="previewPackageFile" accept=".zip,.7z,.rar,.tar,.tgz,.tar.gz,.tar.bz2,.tar.xz" hidden></div><div class="route-play-timeline"><input id="routeSeek" type="range" aria-label="预览进度" min="0" max="1" value="0" step="0.01" disabled><output id="routePlaybackTime" for="routeSeek">0.0 / 0.0 秒</output><select id="routePlaybackRate" aria-label="播放倍速"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option><option value="4">4×</option></select></div><p class="note route-vehicle-credit"><a id="routeCarCredit" href="/assets/route-car/MODEL3-SOURCE.md" target="_blank" rel="noopener">Model 3 · Ameer Studio · CC BY 4.0</a></p><details class="route-asset-credits" hidden><summary>素材与许可</summary><p class="note"><a href="/assets/route-car/MODEL3-SOURCE.md" target="_blank" rel="noopener">Model 3 · Ameer Studio · CC BY 4.0</a><br><a href="/assets/scenario-actors/ATTRIBUTION.md" target="_blank" rel="noopener">其他参与者 · Innerscene · CC0</a></p></details>
  <details id="previewWarnings" class="note" hidden><summary></summary><ul></ul></details><p id="routeStatus" role="status" class="route-status">先检查路网，再按顺序选点。</p>
 </section>`;document.body.append(panel);
 let worker=null,ready=false,pending=false,selected=[],picking=false,route=null,source=null,diagnostics=[],selectedIssue=null,scenario=null,fixing=false,repairFlow=false,checkedIssueCount=0,routeEditor=null,requestSerial=0;const requests=new Map();
 const say=text=>{$('routeStatus').textContent=text;playbackControls();};
 let lastPreviewWarnings;
 function renderPreviewWarnings(warnings){
  if(warnings===lastPreviewWarnings)return;
  lastPreviewWarnings=warnings;const box=$('previewWarnings');box.hidden=!warnings?.length;box.open=false;
  box.querySelector('summary').textContent=warnings?.length?`预览警告（${warnings.length}）`:'';
  box.querySelector('ul').replaceChildren(...(warnings??[]).map(message=>{const item=document.createElement('li');item.textContent=message;return item;}));
 }
 let seekFrame=null,requestedSeek=null;
 function playbackControls(){const current=scenario?.inspect();renderPreviewWarnings(current?.run?.previewWarnings);panel.dataset.previewCompact=String(sceneMode==='dynamic'&&['boundary','generalization'].includes(current?.workflow)&&(!current.ready||current.workflow==='boundary'));const playback=context.scene()?.routing,blocked=pending||fixing||Boolean(routeEditor?.active())||Boolean(scenario?.busy())||Boolean(scenario&&!scenario.ready());$('routePause').disabled=blocked||!playback?.canPause?.();$('routeStop').disabled=blocked||!playback?.canStop?.();const progress=playback?.playbackProgress?.(),duration=progress?.duration??0,elapsed=progress?.elapsed??0;const seek=$('routeSeek');seek.disabled=blocked||!progress?.enabled||duration<=0;seek.max=String(duration||1);if(!requestedSeek)seek.value=String(elapsed);$('routePlaybackTime').textContent=`${elapsed.toFixed(1)} / ${duration.toFixed(1)} 秒`;}
 function repairNotice(text='',state='info'){const box=$('routeRepairStatus');box.textContent=text;box.dataset.state=state;box.hidden=!text;}
 const stops=()=>selected;
 function request(action,payload){return new Promise((resolve,reject)=>{if(!worker||!ready||source!==networkFile())return reject(Error('地图已变化，请重新检查连接'));const requestId=++requestSerial;requests.set(requestId,{resolve,reject});worker.postMessage({action,...payload,requestId});});}
 function clearRequests(){for(const item of requests.values())item.reject(Error('地图已变化，本次路线修改已取消'));requests.clear();}
 function routeSummary(){$('routeSummary').textContent=route?`全长 ${route.distance.toFixed(1)} m · ${route.geometryEdited?'自由平滑路线':route.segments.length+' 个车道段'} · ${route.waypoints.length} 个精简路由点`:'';}

 const networkFile=()=>context.inspectFile?.()??context.file(),editBusy=()=>context.editBusy?.()??context.busy();
 let sceneMode='route';
 function syncSceneScope(){const visible=!panel.hidden&&!panel.inert&&!panel.classList.contains('dock-inactive');scenario?.setActive?.(sceneMode==='dynamic'&&visible);routeEditor?.setScope(sceneMode==='route'&&visible);syncRoutePath();}
 function setSceneMode(mode){if(mode!==sceneMode&&routeEditor?.active()){if(routeEditor.busy()||!routeEditor.finish())return;}sceneMode=mode;picking=false;context.scene()?.routePick(null);for(const tab of panel.querySelectorAll('[data-scene-mode]')){const active=tab.dataset.sceneMode===mode;tab.setAttribute('aria-selected',String(active));$(tab.getAttribute('aria-controls')).hidden=!active;}syncSceneScope();controls();}
 for(const tab of panel.querySelectorAll('[data-scene-mode]'))tab.onclick=()=>setSceneMode(tab.dataset.sceneMode);
 function controls(){const editing=Boolean(routeEditor?.active()),blocked=pending||fixing||Boolean(scenario?.busy())||Boolean(routeEditor?.busy()),draft=Boolean(context.hasDraft?.());$('routePick').textContent=picking?'结束选点':'连续选点';$('routePick').setAttribute('aria-pressed',String(picking));$('routeClear').disabled=blocked||editing||!selected.length;for(const b of $('routeStops').querySelectorAll('button'))b.disabled=blocked||editing;$('routePick').disabled=!ready||blocked||draft||editing;$('routePlan').disabled=!ready||blocked||draft||editing||selected.length<2;$('routeCheck').disabled=blocked||editing;$('routePreview').disabled=(!route&&!scenario?.inspect().run)||blocked||editing||Boolean(scenario&&!scenario.ready());$('routeExport').disabled=!route||blocked||editing;for(const b of $('routeIssues').querySelectorAll('button.route-issue-repair'))b.disabled=blocked||editing||editBusy();$('routeRepairDraftActions').hidden=!(draft&&(context.hasRepairDraft?.()??repairFlow));$('routeApplyRepairs').disabled=blocked||editing||editBusy()||!draft;playbackControls();}


 function invalidateRoute(){route=null;scenario?.routeChanged();context.scene()?.routing.showRoute();$('routeSummary').textContent='';routeEditor?.refresh();$('routePause').disabled=$('routeStop').disabled=true;controls();}
 function render(){const list=$('routeStops');list.replaceChildren();$('routeEmpty').hidden=true;
  const points=selected;for(const [i,p]of points.entries()){const role=i===0?'起点':i===points.length-1?'终点':'途经 '+i,li=document.createElement('li');li.className=(i===0?'route-stop start':i===points.length-1?'route-stop end':'route-stop');
   const label=document.createElement('span');label.className='route-stop-role';label.textContent=role;
   const info=document.createElement('div');info.className='route-stop-info';const road=document.createElement('span');road.className='route-stop-road';road.textContent=p.roadId;road.title=`道路 ${p.roadId} · 车道 ${p.laneId} · s ${p.s.toFixed(1)} m`;
   const detail=document.createElement('span');detail.className='route-stop-meta';detail.textContent=`车道 ${p.laneId} · s ${p.s.toFixed(1)} m`;info.append(road,detail);
   const remove=document.createElement('button');remove.className='route-stop-remove';remove.textContent='×';remove.title='移除'+role;remove.setAttribute('aria-label','移除'+role);remove.onclick=event=>{event.stopPropagation();if(routeEditor?.active())return;selected.splice(i,1);invalidateRoute();render();};const focus=document.createElement('button');focus.className='route-stop-focus';focus.type='button';focus.title='定位'+role+' · '+p.roadId;focus.setAttribute('aria-label',focus.title);focus.append(label,info);focus.onclick=()=>{if(Array.isArray(p.position)){context.scene()?.routing.stop();context.scene()?.focusPoint(p.position.map((v,i)=>v-context.origin()[i]));li.focus();}};li.append(focus,remove);list.append(li);
  }context.scene()?.routing.showStops(routeEditor?.active()?[]:stops(),context.origin());controls();
 }
 const matchesIssue=(item,term)=>[item.roadId,item.targetRoadId,item.message,item.code].join(' ').toLowerCase().includes(term);
 function focusIssue(item){
  if(source!==networkFile()||!diagnostics.includes(item))return;
  const restoreFocus=Boolean(document.activeElement?.closest('#routeIssues'));selectedIssue=item;
  if(!matchesIssue(item,$('routeIssueFilter').value.trim().toLowerCase()))$('routeIssueFilter').value='';
  if(panel.hidden||panel.classList.contains('dock-inactive'))button.click();
  setSceneMode('route');
  $('routeIssueDetails').open=true;renderIssues();const row=$('routeIssues').querySelector('.selected');row?.scrollIntoView({block:'nearest',inline:'nearest'});if(restoreFocus)row?.querySelector('.route-issue').focus({preventScroll:true});
  context.scene()?.routing.stop();context.scene()?.routing.highlightIssue(item);if(item.position)context.scene()?.focusPoint(item.position.map((v,i)=>v-context.origin()[i]));say(`${item.roadId}：${item.message}`);
 }
 async function repairIssue(item){
  if(pending||fixing||routeEditor?.active()||scenario?.busy()||editBusy())return;if(!item.repair?.available){focusIssue(item);const message=item.message+' · '+(item.repair?.reason??'缺少可确定的修复依据，请定位核对。');say(message);repairNotice(message,item.severity==='error'?'error':'info');return;}
  const original=context.file(),inspected=source,before=checkedIssueCount;if(!inspected||inspected!==networkFile()){const message='地图或草稿已变化，请重新检查连接';say(message);repairNotice(message,'error');return;}if(!context.repairIssue){const message='当前页面尚未加载修复入口，请保存后刷新';say(message);repairNotice(message,'error');return;}
  fixing=true;picking=false;context.scene()?.routePick(null);context.scene()?.routing.stop();controls();const message='正在修复 '+item.roadId+' 的连接问题…';say(message);repairNotice(message);
  try{const result=await context.repairIssue(item,inspected);if(result.file!==networkFile())return;fixing=false;repairFlow=true;checkNetwork((result.report?.[0]??'修复已加入草稿')+'；已重新检查草稿，可继续逐项修复。',before);}
  catch(error){if(context.file()===original&&networkFile()===inspected){const message='未修改草稿：'+error.message;say(message);repairNotice(message,'error');}}
  finally{fixing=false;controls();}
 }
 function renderIssues(){const term=$('routeIssueFilter').value.trim().toLowerCase(),filtered=diagnostics.filter(d=>matchesIssue(d,term)),index=filtered.indexOf(selectedIssue),start=index>=200?Math.max(0,index-100):0;$('routeIssues').replaceChildren();
  // Keep the row budget while including a picked marker beyond the first window.
  for(const item of filtered.slice(start,start+200)){const li=document.createElement('li');li.className='route-issue-row '+item.severity+(item===selectedIssue?' selected':'');li.dataset.issueId=String(item.id);const link=document.createElement('button');link.type='button';link.className='route-issue';link.disabled=!item.position;if(item===selectedIssue)link.setAttribute('aria-current','true');const title=document.createElement('strong'),label=item.roadId+(item.laneId!==undefined?` · ${item.laneId}`:'');title.textContent=label;const text=document.createElement('span');text.textContent=item.message;link.title=`道路 ${item.roadId}${item.laneId!==undefined?' · 车道 '+item.laneId:''}：${item.message}`;link.setAttribute('aria-label',link.title);link.append(title,text);link.onclick=()=>focusIssue(item);
   const repair=document.createElement('button');repair.type='button';repair.className='route-issue-repair';repair.textContent=item.repair?.available?'修复':item.kind==='open-port'?'边界':'手动';repair.title=item.repair?.reason??'请定位核对连接';repair.setAttribute('aria-label',(item.repair?.available?'自动修复':'查看处理建议')+' '+link.title);repair.dataset.issueId=String(item.id);repair.dataset.repairable=String(Boolean(item.repair?.available));repair.onclick=()=>repairIssue(item);li.append(link,repair);$('routeIssues').append(li);}
  $('routeIssueCount').textContent=String(filtered.length);$('routeIssueNote').textContent=`点击地图标记或条目联动定位，当前项以青色高亮。完整信息见提示。修复先入草稿；“手动”可查看原因。橙色端口可能为正常边界。${filtered.length>200?`列表显示第 ${start+1}–${Math.min(start+200,filtered.length)} 项，请筛选查看其他项目。`:''}`;controls();
 }

 $('routeIssueFilter').oninput=renderIssues;$('routeShowIssues').onchange=()=>context.scene()?.routing.setIssuesVisible($('routeShowIssues').checked);
 document.addEventListener('route-issue-picked',e=>focusIssue(e.detail));
 function reset(){clearRequests();routeEditor?.reset();repairNotice();scenario?.mapChanged();worker?.terminate();worker=null;ready=pending=false;checkedIssueCount=0;source=null;selected=[];selectedIssue=null;picking=false;invalidateRoute();context.scene()?.routePick(null);render();$('routeCheckStatus').textContent='地图已变化，请重新检查连接并选点。';diagnostics=[];context.scene()?.routing.showIssues([],context.origin());$('routeIssueFilter').value='';renderIssues();say('先检查路网，再按顺序选点。');}
 function checkNetwork(resultNotice='',repairedBefore=null){
  if(!networkFile())return say('请先打开地图');if(editBusy()||fixing||routeEditor?.active()||scenario?.busy())return say('请先完成正在进行的编辑或预览计算');const filter=$('routeIssueFilter').value;reset();$('routeIssueFilter').value=filter;source=networkFile();pending=true;controls();if(repairedBefore!==null)repairNotice('修复已加入草稿，正在复查连接…');const task=new Worker('/viewer-route-worker.js',{type:'module'});worker=task;say('正在建立车道连接图…');
  task.onmessage=({data})=>{if(worker!==task)return;if(source!==networkFile()){reset();return;}if(data.requestId){const item=requests.get(data.requestId);if(!item)return;requests.delete(data.requestId);if(data.type==='error')item.reject(Error(data.message));else item.resolve(data.type==='snap'?data.point:data.type==='controls'?data.controls:data.route);return;}if(data.type==='progress'){say(data.message);return;}pending=false;if(data.type==='ready'){ready=true;checkedIssueCount=data.issueCount;const draft=source!==context.file();$('routeCheckStatus').textContent=`${draft?'草稿 · ':''}${data.roads.toLocaleString()} 条道路 · ${data.lanes.toLocaleString()} 个机动车道段 · ${data.issueCount.toLocaleString()} 项连接问题 · ${data.openCount.toLocaleString()} 个未连接端口${data.diagnosticsTruncated?'（地图标注最多 10,000 项）':''}`;diagnostics=data.diagnostics??data.issues;context.scene().routing.showIssues(diagnostics,context.origin());context.scene().routing.setIssuesVisible($('routeShowIssues').checked);renderIssues();if(repairedBefore!==null)repairNotice(`修复已加入草稿：连接问题 ${repairedBefore} → ${data.issueCount}。点击“更新地图”后生效。`,'success');else if(resultNotice)repairNotice(resultNotice);say(resultNotice||(draft?'草稿检查完成，可逐项修复；更新地图后再规划路线。':'点击连续选点，依次选择路线位置。'));}else if(data.type==='snap'){selected.push(data.point);invalidateRoute();render();say('已吸附车道中心线，继续点击道路追加点，末点自动作为终点。');if(picking)armPick();}else if(data.type==='route'){route=data.route;context.scene().routing.showRoute(route,context.origin());scenario?.refresh();routeSummary();routeEditor?.refresh();say('路线已规划，点击预览从起点驶向终点。');}else if(data.type==='error'){say(data.message);if(!ready)repairNotice((repairedBefore!==null?'修复草稿已保留，复查失败：':'连接检查失败：')+data.message,'error');if(picking&&ready)armPick();}controls();};task.onerror=()=>{if(worker!==task)return;clearRequests();pending=false;ready=false;controls();const message='规划处理器失败，请重新检查路网';say(message);repairNotice(message,'error');};task.postMessage({action:'load',file:source});
 }
 $('routeCheck').onclick=()=>checkNetwork();$('routeApplyRepairs').onclick=()=>{if(!pending&&!fixing&&!editBusy())context.applyDraft?.();};

 function armPick(){if(!picking||pending)return;if(selected.length>=22){picking=false;say('最多 22 个点，请规划或移除选点');return;}context.scene().routePick((roadId,position)=>{pending=true;controls();worker.postMessage({action:'snap',roadId,position:position.map((v,i)=>v+context.origin()[i])});});}
 $('routePick').onclick=()=>{if(routeEditor?.active())return;if(context.busy())return say('请先更新地图或放弃草稿');picking=!picking;context.scene().drawRoad(null);context.scene().shapeEditor.clear();context.scene().boxSelect(null);context.scene().routePick(null);if(picking)armPick();say(picking?'依次点击道路，最后一点为终点；Esc 结束选点。':'已结束选点');controls();};
 $('routePlan').onclick=()=>{if(routeEditor?.active())return;if(context.busy())return say('请先更新地图或放弃草稿');invalidateRoute();picking=false;context.scene().routePick(null);pending=true;controls();worker.postMessage({action:'plan',stops:stops()});say('正在搜索最短可行路线…');};
 $('routeClear').onclick=()=>{context.scene().routePick(null);selected=[];picking=false;invalidateRoute();render();};
 $('routeFollow').onchange=()=>context.scene().routing.setFollow($('routeFollow').checked);
 function clearSeek(){if(seekFrame!==null)cancelAnimationFrame(seekFrame);seekFrame=requestedSeek=null;}
 function commitSeek(){
  const request=requestedSeek;clearSeek();
  if(request&&request.route===route&&request.run===scenario?.inspect()?.run&&request.map===networkFile()&&
    !$('routeSeek').disabled&&scenario?.beforePreview?.()!==false)context.scene()?.routing.seek(request.time);
  playbackControls();
 }
 $('routePreview').onclick=async()=>{clearSeek();if(routeEditor?.active()||(!route&&!scenario?.inspect().run)||pending||fixing||scenario?.busy()||scenario&&!scenario.ready()||scenario?.beforePreview?.()===false)return;context.scene().routing.setPlaybackRate(Number($('routePlaybackRate').value));await context.scene().routing.play(null,say);playbackControls();};
 $('routeSeek').oninput=event=>{
  requestedSeek={time:Number(event.target.value),route,run:scenario?.inspect()?.run,map:networkFile()};
  if(seekFrame===null)seekFrame=requestAnimationFrame(commitSeek);
 };
 $('routeSeek').onchange=()=>{if(requestedSeek)commitSeek();};
 $('routePlaybackRate').onchange=event=>context.scene()?.routing.setPlaybackRate(Number(event.target.value));
 $('routePause').onclick=()=>{const playback=context.scene()?.routing;if(!playback?.canPause()||scenario&&!scenario.ready()||scenario?.beforePreview?.()===false)return;playback.pause();playbackControls();};
 $('routeStop').onclick=()=>{clearSeek();context.scene()?.routing.stop();playbackControls();};
 $('routeExport').onclick=()=>{if(!route||routeEditor?.active())return;const edited=Boolean(route.geometryEdited),data={version:edited?2:1,egoLocalRoute:scenario?.inspect().run?.egoLocalRoute??null,criterion:edited?'free-horizontal-smoothed-route':'sampled-distance-with-legal-lane-changes',...(edited?{provenanceMode:'reference-only',shapeEdit:route.shapeEdit,referenceSegments:route.referenceSegments,referenceLaneChanges:route.referenceLaneChanges}:{}),laneChanges:route.laneChanges,speedLimits:route.speedLimits,source:source.name,distance:route.distance,stops:stops(),waypoints:route.waypoints.map(p=>({...edited?{referenceRoadId:p.roadId,referenceLaneId:p.laneId,referenceSection:p.section,referenceS:p.s}:{roadId:p.roadId,laneId:p.laneId,section:p.section,s:p.s},x:p.position[0],y:-p.position[2],z:p.position[1]}))},url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='atlas-route.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 async function moveSurface(pick){const hit=context.scene()?.routeSurface(pick.position,context.origin());if(hit?.status!=='inside')throw Error('该位置未覆盖当前高度的路面，请选择道路上的位置');return {...pick,position:[pick.position[0],hit.height,pick.position[2]],surfaceRoads:[hit.roadId]};}
 async function smooth({route:base,controls:points}){const candidate=await request('smooth-route',{route:base,controls:points}),scene=context.scene(),origin=context.origin(),result=finalizeRouteSurface(candidate,position=>scene?.routeSurface(position,origin));if(!result.shapeEdit.surfaceVerified){const error=Error('平滑轨迹部分超出路面或高度不匹配，请调整红色路段附近的控制点');error.candidateRoute=result;throw error;}return result;}
 // The edit transaction owns visibility; clearing a scene overlay must not keep the committed path hidden.
 function syncRoutePath(){context.scene()?.routing.setPathVisible(!routeEditor?.overlayVisible());}
 routeEditor=setupRouteControlEditor({host:$('routeControlHost'),scene:context.scene,origin:context.origin,route:()=>route,stops,available:()=>ready&&!pending&&!fixing&&!context.busy()&&!scenario?.busy(),sample:args=>request('sample-controls',args),moveSurface,smooth,commit:(_points,result)=>{route=result;scenario?.routeChanged();context.scene()?.routing.showRoute(route,context.origin());routeSummary();render();scenario?.refresh();},beforeBegin:()=>{if(scenario?.beforePreview?.()===false)return false;picking=false;context.scene()?.routePick(null);context.scene()?.drawRoad(null);context.scene()?.shapeEditor.clear();context.scene()?.boxSelect(null);return true;},changed:()=>{render();scenario?.refresh();syncRoutePath();},status:say});
 function restoreStoredRoute(saved){
  if(!saved?.projectRestore&&(context.busy()||context.hasDraft?.())||routeEditor?.active())throw Error('请先完成地图处理或路线编辑');
  const candidate=structuredClone(saved?.route),points=candidate?.dense;
  if(!Array.isArray(points)||points.length<2||points.length>200000||!Number.isFinite(candidate.distance)||candidate.distance<=0||!Array.isArray(candidate.waypoints)||!Array.isArray(candidate.segments)||points.some((p,i)=>!Array.isArray(p.position)||p.position.length!==3||!p.position.every(Number.isFinite)||!Number.isFinite(p.distance)||i>0&&p.distance<points[i-1].distance))throw Error('存档路线几何无效，未恢复');
  routeEditor?.reset();picking=false;context.scene()?.routePick(null);context.scene()?.routing.stop();route=candidate;selected=Array.isArray(saved.stops)?structuredClone(saved.stops):[];scenario?.routeChanged();context.scene()?.routing.showRoute(route,context.origin());routeSummary();render();scenario?.refresh();
 }
 scenario=setupScenarioImport({...context,showSourceReference:reference=>{route=reference;selected=[];context.scene()?.routing.showRoute(route,context.origin());routeSummary();render();},restoreStoredRoute,routeStops:stops,routeEditing:()=>Boolean(routeEditor?.active()),busy:()=>context.busy()||Boolean(routeEditor?.active()),route:()=>route,changed:controls,activateDynamic:()=>setSceneMode('dynamic')});
 $('importPreviewPackage').onclick=()=>$('previewPackageFile').click();
 $('previewPackageFile').onchange=async event=>{
  const [file]=event.target.files;event.target.value='';if(!file)return;
  const button=$('importPreviewPackage');button.disabled=true;
  try{
   if(context.file()&&!confirm('场景包验证通过后将载入包内地图和场景。继续导入？'))return;
   say('正在读取场景包并校验依赖…');
   if(await scenario.importMatchedPackage(await readMatchedSceneArchive(file)))await $('routePreview').onclick();
  }catch(error){say('场景包导入失败：'+error.message);}finally{button.disabled=false;}
 };

 new MutationObserver(()=>{const inactive=panel.hidden||panel.inert||panel.classList.contains('dock-inactive');if(inactive){picking=false;context.scene()?.routePick(null);context.scene()?.routing.stop();}syncSceneScope();}).observe(panel,{attributes:true,attributeFilter:['hidden','class','inert']});syncSceneScope();
 document.addEventListener('map-source-change',()=>{repairFlow=false;reset();});document.addEventListener('map-applied',()=>{const recheck=repairFlow;reset();if(recheck)queueMicrotask(()=>checkNetwork('修复草稿已应用，连接检查完成。'));});document.addEventListener('road-draft-restored',()=>{if(repairFlow)queueMicrotask(()=>checkNetwork('撤销或放弃已生效，连接检查已刷新。'));});document.addEventListener('road-edit-staged',reset);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented){picking=false;context.scene()?.routePick(null);say('已取消选点');controls();}});
 return {reset,impactReferences(){
  const {imported,run}=scenario.inspect();
  return {route,scenario:imported?{signalHeads:run?.bindings??[]}:null};
 },captureProject:()=>({route:structuredClone(route),stops:structuredClone(selected),scenario:scenario.captureProject()}),async restoreProject(saved){if(saved?.route)restoreStoredRoute({...saved,projectRestore:true});else{route=null;selected=[];context.scene()?.routing.showRoute(null,context.origin());routeSummary();render();}await scenario.restoreProject(saved?.scenario);},inspect:()=>({route,stops:selected,controlEditor:routeEditor.inspect()})};
}
