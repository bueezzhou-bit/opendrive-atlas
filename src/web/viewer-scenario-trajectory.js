import * as THREE from 'three';
import {editableScenarioActors} from '/domain/scenario-trajectory-edit.js';
import {scenarioTrajectoryColor} from '/domain/scenario-trajectory-colors.js';
import {selectScenarioControl} from '/domain/scenario-control-selection.js';

/** An editable overlay; source execution frames and the global route stay untouched. */
export function setupScenarioTrajectoryEditor({scene,camera,controls,canvas,roadCoverage=()=>({status:'unknown'}),roadSurface,pickRoad}){
 const root=new THREE.Group();root.name='ScenarioTrajectoryEditor';scene.add(root);
 const handles=new THREE.Group(),halos=new THREE.Group();halos.name='SelectedTrajectoryControls';root.add(handles,halos);
 const ray=new THREE.Raycaster(),plane=new THREE.Plane(),local=new THREE.Vector3(),hitPoint=new THREE.Vector3();
 let points=[],origin=[0,0,0],entity=null,selectedIndex=-1,selectedIndices=[],selectionAnchor=-1,enabled=false,drag=null,onChange=null,onSelect=null,onSelection=null,onMiss=null;
 let route=null,polygon=null,owned=[],segments=[],visibleFrames=[],paths=[],color=null,cursorBefore=null,currentLayout=null,drawing=null,reference=null,box=null,coverageCache=new Map(),outsideSamples=[],outsideMarkers=null;
 const validPosition=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
 const copyPoints=()=>points.map(p=>({...p,position:[...p.position]}));
 const toLocal=p=>p.map((v,i)=>v-origin[i]);
 function notify(changed=false){onChange?.(copyPoints(),selectedIndex,{changed,selectedIndices:[...selectedIndices]});}
 function cast(event){const r=canvas.getBoundingClientRect();if(r.width<=0||r.height<=0)return false;ray.setFromCamera(new THREE.Vector2((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1),camera);return true;}
 function restoreCursor(){if(cursorBefore!==null){canvas.style.cursor=cursorBefore;cursorBefore=null;}}
 function setCursor(value){if(cursorBefore===null)cursorBefore=canvas.style.cursor;canvas.style.cursor=value;}
 function coverage(position){const key=position.join(',');if(!coverageCache.has(key)){let status='unknown';try{const result=roadCoverage(position,origin);if(['inside','outside','unknown'].includes(result?.status))status=result.status;}catch{}coverageCache.set(key,status);}return coverageCache.get(key);}
 function paint(){for(const mesh of handles.children){mesh.userData.coverage=coverage(points[mesh.userData.index].position);mesh.material.color.set(mesh.userData.coverage==='outside'?'#ff3c4f':color);halos.children[mesh.userData.index].visible=mesh.visible&&selectedIndices.includes(mesh.userData.index);}}
 function pathFor(run,name){
  const positions=[],visibility=[],groups=[],edges=[];let previous=null,segment=-1;
  for(const [frameIndex,frame]of run.frames.entries()){
   const state=frame.states?.find(s=>s.name===name);
   visibility[frameIndex]=Boolean(state?.visible&&validPosition(state.position)&&Number.isFinite(frame.time));
   if(!visibility[frameIndex]){previous=null;continue;}
   if(!previous||state.jump||frame.time<=previous.time)segment++;
   else{positions.push(...toLocal(previous.position),...toLocal(state.position));edges.push([previous.frameIndex,frameIndex]);}
   groups[frameIndex]=segment;previous={position:state.position,time:frame.time,frameIndex};
  }
  return {positions,visibility,groups,edges};
 }
 function drawPolygon(){
  if(!polygon)return;const positions=[];
  for(let i=1;i<points.length;i++)if(visibleFrames[points[i-1].frameIndex]&&visibleFrames[points[i].frameIndex]&&segments[points[i-1].frameIndex]===segments[points[i].frameIndex])positions.push(...toLocal(points[i-1].position),...toLocal(points[i].position));
  polygon.geometry.dispose();polygon.geometry=new THREE.BufferGeometry();polygon.geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));polygon.computeLineDistances();
 }
 function update(){
  const height=Math.max(1,canvas.clientHeight);
  for(const mesh of handles.children){
   let scale;if(camera.isOrthographicCamera)scale=(camera.top-camera.bottom)/Math.max(camera.zoom,1e-9)/height;
   else{local.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse);scale=Math.abs(local.z)*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*2/height;}
   mesh.scale.setScalar(Math.max(.005,scale*(selectedIndices.includes(mesh.userData.index)?8:6)));
   const halo=halos.children[mesh.userData.index];halo.position.copy(mesh.position);halo.scale.copy(mesh.scale);halo.quaternion.copy(camera.quaternion);
  }
  for(const mesh of drawing?.markers.children??[]){local.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse);const scale=camera.isOrthographicCamera?(camera.top-camera.bottom)/Math.max(camera.zoom,1e-9)/height:Math.abs(local.z)*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*2/height;mesh.scale.setScalar(Math.max(.005,scale*(mesh.userData.anchor?6:5)));}
 }
 function cancelDrag(notifyChange=false){
  if(!drag)return;const ended=drag;drag=null;for(const [index,base]of ended.bases){points[index].position=[...base];handles.children[index].position.fromArray(toLocal(base));}drawPolygon();
  controls.enabled=ended.controlsEnabled;restoreCursor();
  if(canvas.hasPointerCapture?.(ended.pointerId))canvas.releasePointerCapture(ended.pointerId);
  paint();update();if(notifyChange)notify(false);
 }
 function finishBox({cancel=false}={}){if(!box)return;const ended=box;box=null;ended.element?.remove();controls.enabled=ended.controlsEnabled;restoreCursor();if(canvas.hasPointerCapture?.(ended.pointerId))canvas.releasePointerCapture(ended.pointerId);if(cancel)setSelection(ended.selection,ended.activeIndex);else{onSelection?.([...selectedIndices],selectedIndex);notify(false);}}
 function clear(){
  cancelDrag();finishBox({cancel:true});stopDraw();restoreCursor();polygon?.geometry.dispose();for(const resource of owned)resource.dispose();owned=[];
  for(const child of [...root.children])if(child!==handles&&child!==halos)root.remove(child);handles.clear();halos.clear();
  route=null;polygon=null;points=[];segments=[];visibleFrames=[];paths=[];color=null;entity=null;selectedIndex=-1;selectedIndices=[];selectionAnchor=-1;currentLayout=null;reference=null;coverageCache=new Map();outsideSamples=[];outsideMarkers=null;onChange=null;onSelect=null;onSelection=null;onMiss=null;root.visible=false;
 }
 function show({run,referenceRun=null,entity:name,controls:input=[],origin:mapOrigin=[0,0,0],onChange:change,onSelect:selectChange,selectedIndices:selection=[],selectionAnchorIndex=-1,onSelection:selectionChange,onMiss:miss}={}){
  clear();
  if(typeof name!=='string'||!Array.isArray(run?.frames)||!validPosition(mapOrigin))return false;
  const actors=editableScenarioActors(run);if(!actors.some(actor=>actor.name===name))return false;
  if(!Array.isArray(input)||input.length>65)throw Error('轨迹控制点最多 65 个');
  const seen=new Set();
  for(const point of input){
   const frame=run.frames[point?.frameIndex],state=frame?.states?.find(s=>s.name===name);
   if(!Number.isInteger(point?.frameIndex)||!state||!validPosition(state.position)||!validPosition(point.position)||!Number.isFinite(frame.time)||!Number.isFinite(point.time)||Math.abs(point.time-frame.time)>1e-7||seen.has(point.frameIndex)||point.frameIndex<Math.max(-1,...seen))throw Error('轨迹控制点必须按时间对应参与者的有效采样帧');
   seen.add(point.frameIndex);
  }
  points=input.map(p=>({...p,position:[...p.position]}));origin=[...mapOrigin];entity=name;onChange=change;onSelect=selectChange;onSelection=selectionChange;onMiss=miss;
  color=scenarioTrajectoryColor(run,name);
  for(const actor of actors){
   const layout=pathFor(run,actor.name),current=actor.name===name,actorColor=scenarioTrajectoryColor(run,actor.name);
   const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(layout.positions,3));
   const material=new THREE.LineBasicMaterial({color:actorColor,depthTest:false,depthWrite:false,transparent:true,opacity:current?.95:.38});
   const line=new THREE.LineSegments(geometry,material);line.name='AdaptedActorTrajectory';line.userData.entity=actor.name;line.renderOrder=current?91:89;root.add(line);owned.push(geometry,material);
   paths.push({entity:actor.name,color:actorColor,segments:layout.positions.length/6});
   if(current){route=line;visibleFrames=layout.visibility;segments=layout.groups;currentLayout=layout;}
   for(const [frameIndex,frame]of run.frames.entries()){const state=frame.states?.find(state=>state.name===actor.name);if(state?.visible&&validPosition(state.position)&&coverage(state.position)==='outside')outsideSamples.push({entity:actor.name,frameIndex,position:state.position});}
  }
  if(referenceRun&&referenceRun!==run&&Array.isArray(referenceRun.frames)){
   const layout=pathFor(referenceRun,name),geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(layout.positions,3));const material=new THREE.LineDashedMaterial({color:'#aab6c0',depthTest:false,depthWrite:false,dashSize:1.2,gapSize:.75,transparent:true,opacity:.85});reference=new THREE.LineSegments(geometry,material);reference.name='OriginalActorTrajectory';reference.renderOrder=92;reference.computeLineDistances();root.add(reference);owned.push(geometry,material);
  }
  const outsideGeometry=new THREE.BufferGeometry(),outsideMaterial=new THREE.PointsMaterial({color:'#ff3c4f',size:5,sizeAttenuation:false,depthTest:false,depthWrite:false,transparent:true,opacity:.95});outsideMarkers=new THREE.Points(outsideGeometry,outsideMaterial);outsideMarkers.name='OutsideRoadTrajectorySamples';outsideMarkers.renderOrder=94;root.add(outsideMarkers);owned.push(outsideGeometry,outsideMaterial);paintOutsideSamples();
  const polygonGeometry=new THREE.BufferGeometry(),polygonMaterial=new THREE.LineDashedMaterial({color,depthTest:false,depthWrite:false,dashSize:1,gapSize:.6,transparent:true,opacity:.85});
  polygon=new THREE.LineSegments(polygonGeometry,polygonMaterial);polygon.name='PendingTrajectoryControls';polygon.renderOrder=92;root.add(polygon);
  owned.push(polygonMaterial);
  const handleGeometry=new THREE.SphereGeometry(1,12,8),haloGeometry=new THREE.RingGeometry(1.25,1.65,24),haloMaterial=new THREE.MeshBasicMaterial({color:'#ffe592',side:THREE.DoubleSide,depthTest:false,depthWrite:false,transparent:true,opacity:.98});owned.push(handleGeometry,haloGeometry,haloMaterial);
  for(const [index,point]of points.entries()){
   const material=new THREE.MeshBasicMaterial({color,depthTest:false,depthWrite:false});owned.push(material);
   const mesh=new THREE.Mesh(handleGeometry,material);mesh.position.fromArray(toLocal(point.position));mesh.userData.index=index;mesh.visible=visibleFrames[point.frameIndex];mesh.renderOrder=95;mesh.name='TrajectoryControl'+index;handles.add(mesh);
   const halo=new THREE.Mesh(haloGeometry,haloMaterial);halo.renderOrder=96;halo.visible=false;halos.add(halo);
  }
  root.visible=true;handles.visible=halos.visible=enabled;polygon.visible=enabled&&!reference;drawPolygon();setSelection(selection,undefined,{anchorIndex:selectionAnchorIndex});update();root.updateMatrixWorld(true);return true;
 }
 function setSelection(indices=[],activeIndex,{anchorIndex}={}){selectedIndices=[...new Set(indices.filter(index=>Number.isInteger(index)&&points[index]&&visibleFrames[points[index].frameIndex]))].sort((a,b)=>a-b);selectedIndex=Number.isInteger(activeIndex)&&selectedIndices.includes(activeIndex)?activeIndex:selectedIndices.at(-1)??-1;if(Number.isInteger(anchorIndex))selectionAnchor=points[anchorIndex]?anchorIndex:-1;paint();update();return [...selectedIndices];}
 function select(index){setSelection([index],index);return selectedIndex;}
 function setEnabled(value){enabled=Boolean(value);if(!enabled){cancelDrag(true);finishBox({cancel:true});stopDraw();restoreCursor();}handles.visible=halos.visible=enabled&&!drawing;polygon&&(polygon.visible=enabled&&!drawing&&!reference);}
 function paintOutsideSamples(exclude=null){if(!outsideMarkers)return;const positions=outsideSamples.filter(sample=>!exclude||sample.entity!==entity||sample.frameIndex<exclude.startFrameIndex||sample.frameIndex>exclude.endFrameIndex).flatMap(sample=>toLocal(sample.position));outsideMarkers.geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));outsideMarkers.geometry.computeBoundingSphere();}
 function replaceRouteGeometry(exclude=null){
  if(!route||!currentLayout)return;const positions=[];
  currentLayout.edges.forEach(([a,b],index)=>{if(!exclude||a<exclude.startFrameIndex||b>exclude.endFrameIndex)positions.push(...currentLayout.positions.slice(index*6,index*6+6));});
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));const index=owned.indexOf(route.geometry);route.geometry.dispose();if(index>=0)owned[index]=geometry;else owned.push(geometry);route.geometry=geometry;
 }
 function finishDrawGesture(){if(!drawing?.gesture)return;const ended=drawing.gesture;drawing.gesture=null;controls.enabled=ended.controlsEnabled;if(canvas.hasPointerCapture?.(ended.pointerId))canvas.releasePointerCapture(ended.pointerId);}
 function paintDraw(){
  if(!drawing)return;if(drawing.mode==='add'){update();return;}const data=drawing.points;
  drawing.line.geometry.dispose();drawing.line.geometry=new THREE.BufferGeometry().setFromPoints(data.map(point=>new THREE.Vector3(...toLocal(point))));drawing.line.computeLineDistances();drawing.markers.clear();
  for(const position of drawing.points){const mesh=new THREE.Mesh(drawing.geometry,coverage(position)==='outside'?drawing.outsideMaterial:drawing.material);mesh.position.fromArray(toLocal(position));mesh.renderOrder=97;drawing.markers.add(mesh);}update();
 }
 function startDraw({mode='redraw',segment,points:input=[],height,onAdd:add,onChange:change,onCancel:cancel,onMiss:miss}={}){
  if(!['redraw','add'].includes(mode)||!entity||!route||!segment||!Array.isArray(input)||input.some(point=>!validPosition(point)))return false;
  const {startFrameIndex:a,endFrameIndex:b}=segment;if(!Number.isInteger(a)||!Number.isInteger(b)||a>b||!visibleFrames[a]||!visibleFrames[b]||segments[a]!==segments[b])return false;
  const start=points.find(point=>point.frameIndex===a)?.position,end=points.find(point=>point.frameIndex===b)?.position;if(!start||!end)return false;
  if(height!==undefined&&!Number.isFinite(height))return false;cancelDrag(true);finishBox({cancel:true});stopDraw();
  const group=new THREE.Group(),markers=new THREE.Group(),geometry=new THREE.SphereGeometry(1,10,8),material=new THREE.MeshBasicMaterial({color,depthTest:false,depthWrite:false}),lineMaterial=new THREE.LineDashedMaterial({color,depthTest:false,depthWrite:false,dashSize:.7,gapSize:.45}),line=new THREE.Line(new THREE.BufferGeometry(),lineMaterial);group.name='PendingTrajectoryDraw';line.renderOrder=96;group.add(line,markers);root.add(group);
  const outsideMaterial=new THREE.MeshBasicMaterial({color:'#ff3c4f',depthTest:false,depthWrite:false});drawing={mode,segment:{startFrameIndex:a,endFrameIndex:b},points:input.map(point=>[...point]),height:height??start[1],group,markers,geometry,material,outsideMaterial,line,lineMaterial,add,change,cancel,miss,gesture:null};if(mode==='redraw'){replaceRouteGeometry(drawing.segment);paintOutsideSamples(drawing.segment);handles.visible=halos.visible=false;polygon.visible=false;if(reference)reference.visible=false;}setCursor('crosshair');canvas.focus({preventScroll:true});paintDraw();return true;
 }
 function stopDraw({cancel=false}={}){
  if(!drawing)return [];finishDrawGesture();const ended=drawing,result=ended.points.map(point=>[...point]);drawing=null;ended.line.geometry.dispose();ended.lineMaterial.dispose();ended.geometry.dispose();ended.material.dispose();ended.outsideMaterial.dispose();ended.group.removeFromParent();replaceRouteGeometry();paintOutsideSamples();handles.visible=halos.visible=enabled;polygon&&(polygon.visible=enabled&&!reference);if(reference)reference.visible=true;restoreCursor();if(cancel)ended.cancel?.();return result;
 }
 function drawUndo(){if(!drawing?.points.length||drawing.mode==='add')return false;drawing.points.pop();paintDraw();drawing.change?.(drawing.points.map(point=>[...point]));return true;}
 function drawOnRoad(active,event){
  if(active.mode==='add'){
   const hit=pickRoad?.(event);if(!hit||!validPosition(hit.position)){active.miss?.('请点击道路边界内的可见路面');return;}
   const point=hit.position.map((value,index)=>value+origin[index]);if(roadSurface?.(point,origin)?.status!=='inside'){active.miss?.('该位置不在可确认的当前层路面内');return;}
   active.add?.(point);return;
  }
  if(active.points.length>=65){active.miss?.('最多绘制 65 个点');return;}
  const hit=pickRoad?.(event);if(!hit||!validPosition(hit.position)){active.miss?.('请点击道路边界内的可见路面');return;}
  const point=hit.position.map((value,index)=>value+origin[index]),previous=active.points.at(-1);
  if(!previous&&Math.abs(point[1]-active.height)>2){active.miss?.('该位置与当前轨迹不在同一层路面');return;}
  const steps=previous?Math.max(1,Math.ceil(Math.hypot(point[0]-previous[0],point[2]-previous[2])/.5)):1;
  if(steps>20000){active.miss?.('两点距离过大，请增加中间点');return;}
  for(let i=0;i<=steps;i++){
   const position=previous?previous.map((value,axis)=>value+(point[axis]-value)*i/steps):point,coverage=roadSurface?.(position,origin);
   if(coverage?.status!=='inside'){active.miss?.('两点之间超出当前层道路边界，请沿路面增加中间点');return;}
  }
  active.points.push(point);paintDraw();active.change?.(active.points.map(value=>[...value]));
 }
 canvas.addEventListener('pointerdown',event=>{
  if(drawing&&event.button===0&&event.isPrimary!==false){event.preventDefault();event.stopImmediatePropagation();if(drawing.gesture)return;drawing.gesture={pointerId:event.pointerId,x:event.clientX,y:event.clientY,moved:false,controlsEnabled:controls.enabled};controls.enabled=false;canvas.focus({preventScroll:true});canvas.setPointerCapture(event.pointerId);return;}
  if(!enabled||drag||box||event.button!==0||event.isPrimary===false||!points.length)return;
  // Commit a focused list input before capturing a gesture; its blur handler may rebuild this overlay.
  canvas.focus({preventScroll:true});if(!enabled||!points.length||!cast(event))return;
  update();root.updateMatrixWorld(true);const hit=ray.intersectObjects(handles.children.filter(mesh=>mesh.visible),false)[0];
  if(!hit){
   if(!(event.ctrlKey||event.metaKey))return;
   const element=(canvas.ownerDocument??globalThis.document).createElement('div');element.className='scenario-trajectory-marquee';element.setAttribute('aria-hidden','true');element.style.cssText='position:fixed;pointer-events:none;z-index:10000;border:1px solid #ffe592;background:rgba(255,229,146,.14);left:'+event.clientX+'px;top:'+event.clientY+'px;width:0;height:0';(canvas.ownerDocument??globalThis.document).body.append(element);
   box={pointerId:event.pointerId,x:event.clientX,y:event.clientY,selection:[...selectedIndices],activeIndex:selectedIndex,element,controlsEnabled:controls.enabled};controls.enabled=false;event.preventDefault();event.stopImmediatePropagation();setCursor('crosshair');canvas.focus({preventScroll:true});canvas.setPointerCapture(event.pointerId);return;
  }
  const index=hit.object.userData.index,picked=selectScenarioControl(points,selectedIndices,index,{anchorIndex:selectionAnchor,shift:event.shiftKey,toggle:event.ctrlKey||event.metaKey});selectionAnchor=picked.anchorIndex;setSelection(picked.selection,picked.activeIndex);
  if(event.shiftKey){event.preventDefault();event.stopImmediatePropagation();onSelection?.([...selectedIndices],selectedIndex,{anchorIndex:selectionAnchor});notify(false);return;}
  const base=[...points[index].position];plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0,1,0),hit.object.position);
  // Retain the pointer-to-handle offset, so a click on the sphere edge never snaps the path.
  if(!ray.ray.intersectPlane(plane,hitPoint))return;
  const indices=selectedIndices.includes(index)?selectedIndices:[];drag={pointerId:event.pointerId,index,base,bases:new Map(indices.map(value=>[value,[...points[value].position]])),offset:hit.object.position.clone().sub(hitPoint),controlsEnabled:controls.enabled};
  controls.enabled=false;event.preventDefault();event.stopImmediatePropagation();setCursor('grabbing');canvas.focus({preventScroll:true});canvas.setPointerCapture(event.pointerId);onSelect?.(selectedIndex);onSelection?.([...selectedIndices],selectedIndex,{anchorIndex:selectionAnchor});notify(false);
 },true);
 canvas.addEventListener('pointermove',event=>{
  if(drawing?.gesture&&event.pointerId===drawing.gesture.pointerId){event.preventDefault();event.stopImmediatePropagation();drawing.gesture.moved||=Math.hypot(event.clientX-drawing.gesture.x,event.clientY-drawing.gesture.y)>5;return;}
  if(box){
   if(event.pointerId!==box.pointerId)return;event.preventDefault();event.stopImmediatePropagation();const rect=canvas.getBoundingClientRect(),left=Math.min(box.x,event.clientX),top=Math.min(box.y,event.clientY),right=Math.max(box.x,event.clientX),bottom=Math.max(box.y,event.clientY);Object.assign(box.element.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});const added=[];
   camera.updateMatrixWorld();for(const mesh of handles.children)if(mesh.visible){local.copy(mesh.position).project(camera);if(local.z< -1||local.z>1||local.x< -1||local.x>1||local.y< -1||local.y>1)continue;const x=rect.left+(local.x+1)*rect.width/2,y=rect.top+(1-local.y)*rect.height/2;if(x>=left&&x<=right&&y>=top&&y<=bottom)added.push(mesh.userData.index);}setSelection([...box.selection,...added],added.at(-1)??box.activeIndex);return;
  }
  if(drag){
   if(event.pointerId!==drag.pointerId)return;event.preventDefault();event.stopImmediatePropagation();
   if(cast(event)&&ray.ray.intersectPlane(plane,hitPoint)){hitPoint.add(drag.offset);const dx=hitPoint.x+origin[0]-drag.base[0],dz=hitPoint.z+origin[2]-drag.base[2];for(const [index,base]of drag.bases){points[index].position=[base[0]+dx,base[1],base[2]+dz];handles.children[index].position.fromArray(toLocal(points[index].position));}drawPolygon();paint();update();}return;
  }
  if(drawing)return;
  if(!enabled||!points.length||event.buttons||!cast(event)){restoreCursor();return;}update();root.updateMatrixWorld(true);if(ray.intersectObjects(handles.children.filter(mesh=>mesh.visible),false).length)setCursor('grab');else restoreCursor();
 },true);
 canvas.addEventListener('pointerup',event=>{
  if(box&&event.pointerId===box.pointerId){event.preventDefault();event.stopImmediatePropagation();finishBox();return;}
  if(drawing?.gesture&&event.pointerId===drawing.gesture.pointerId){event.preventDefault();event.stopImmediatePropagation();const gesture=drawing.gesture,active=drawing;finishDrawGesture();if(!gesture.moved&&Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)<=5)drawOnRoad(active,event);return;}
  if(!drag||event.pointerId!==drag.pointerId)return;event.preventDefault();event.stopImmediatePropagation();const ended=drag;drag=null;
  controls.enabled=ended.controlsEnabled;restoreCursor();if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
  if(![...ended.bases].some(([index,base])=>points[index].position.some((value,axis)=>Math.abs(value-base[axis])>1e-7))){notify(false);return;}
  const hit=pickRoad?.(event),grounded=new Map();
  if(hit&&validPosition(hit.position)){
   const target=[points[ended.index].position[0],hit.position[1]+origin[1],points[ended.index].position[2]],delta=target.map((value,index)=>value-ended.base[index]);
   for(const [index,base]of ended.bases){const position=base.map((value,axis)=>value+delta[axis]),coverage=roadSurface?.(position,origin);if(coverage?.status!=='inside'){grounded.clear();break;}position[1]=coverage.height;grounded.set(index,position);}
  }
  for(const [index,base]of ended.bases){points[index].position=[...(grounded.size===ended.bases.size?grounded.get(index):base)];handles.children[index].position.fromArray(toLocal(points[index].position));}drawPolygon();paint();update();
  if(grounded.size!==ended.bases.size)onMiss?.('所选控制点超出当前层道路边界，已恢复拖动前位置');
  const changed=[...ended.bases].some(([index,base])=>points[index].position.some((v,i)=>Math.abs(v-base[i])>1e-7));notify(changed);
 },true);
 canvas.addEventListener('pointercancel',event=>{if(box&&event.pointerId===box.pointerId){event.stopImmediatePropagation();finishBox({cancel:true});}if(drawing?.gesture&&event.pointerId===drawing.gesture.pointerId){event.stopImmediatePropagation();finishDrawGesture();}if(drag&&event.pointerId===drag.pointerId){event.stopImmediatePropagation();cancelDrag(true);}},true);
 canvas.addEventListener('lostpointercapture',event=>{if(box&&event.pointerId===box.pointerId)finishBox({cancel:true});if(drawing?.gesture&&event.pointerId===drawing.gesture.pointerId)finishDrawGesture();if(drag&&event.pointerId===drag.pointerId)cancelDrag(true);},true);
 canvas.addEventListener('pointerleave',()=>{if(!drag&&!drawing&&!box)restoreCursor();});
 (canvas.ownerDocument??globalThis.document)?.addEventListener('keydown',event=>{if(drawing&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();stopDraw({cancel:true});}},true);
 function inspect(){
  if(!entity)return null;const bounds=new THREE.Box3();
  const attribute=route?.geometry.getAttribute('position');if(attribute?.count)bounds.setFromBufferAttribute(attribute);
  for(const point of points)if(visibleFrames[point.frameIndex]&&(!drawing||drawing.mode==='add'||point.frameIndex<drawing.segment.startFrameIndex||point.frameIndex>drawing.segment.endFrameIndex))bounds.expandByPoint(new THREE.Vector3(...toLocal(point.position)));
  if(drawing)for(const point of drawing.points)bounds.expandByPoint(new THREE.Vector3(...toLocal(point)));
  const selectedVisible=(!drawing||drawing.mode==='add')&&selectedIndex>=0&&Boolean(visibleFrames[points[selectedIndex].frameIndex]);
  return {entity,color,paths:paths.map(path=>({...path,segments:path.entity===entity?(attribute?.count??0)/2:path.segments})),enabled,dragging:Boolean(drag),selecting:Boolean(box),referenceSegments:reference?(reference.geometry.getAttribute('position')?.count??0)/2:0,outsideSamples:outsideSamples.map(sample=>({entity:sample.entity,frameIndex:sample.frameIndex})),outsideControls:handles.children.filter(mesh=>mesh.userData.coverage==='outside').map(mesh=>mesh.userData.index),selectedHalos:halos.children.filter(mesh=>mesh.visible).length,drawing:drawing?{mode:drawing.mode,segment:{...drawing.segment},points:drawing.points.map(point=>[...point]),height:drawing.height}:null,selectedIndex,selectedIndices:[...selectedIndices],selectedVisible,selectedPoint:selectedVisible?toLocal(points[selectedIndex].position):null,controls:copyPoints(),segments:(attribute?.count??0)/2,bounds:bounds.isEmpty()?null:[...bounds.min.toArray(),...bounds.max.toArray()]};
 }
 return {show,clear,setEnabled,select,setSelection,startDraw,stopDraw,drawUndo,update,inspect};
}
