import * as THREE from 'three';
import {selectScenarioControl} from '/domain/scenario-control-selection.js';

/** Route anchors stay in world coordinates; only this overlay uses the shifted scene. */
export function setupRouteEditor({scene,camera,controls,canvas,pickRoad}){
 const root=new THREE.Group(),preview=new THREE.Group();root.name='RouteControlEditor';preview.name='RouteControlPreview';root.visible=preview.visible=false;scene.add(root,preview);
 const ray=new THREE.Raycaster(),plane=new THREE.Plane(),planeHit=new THREE.Vector3(),viewPoint=new THREE.Vector3();
 let points=[],origin=[0,0,0],enabled=false,selectedIndex=-1,selectedIndices=[],selectionAnchor=-1,drag=null,onSelect=null,onSelection=null,onMove=null,onMiss=null,cursorBefore=null,owned=[];
 const validPosition=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
 const local=position=>position.map((value,index)=>value-origin[index]);
 const clonePoints=()=>points.map(point=>({...point,position:[...point.position]}));
 function cast(event){const rect=canvas.getBoundingClientRect();if(rect.width<=0||rect.height<=0)return false;ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),camera);return true;}
 function cursor(value){if(cursorBefore===null)cursorBefore=canvas.style.cursor;canvas.style.cursor=value;}
 function restoreCursor(){if(cursorBefore!==null){canvas.style.cursor=cursorBefore;cursorBefore=null;}}
 function paint(){for(const marker of root.children){const active=marker.userData.index===selectedIndex;marker.children[0].material.color.set(active?0xffffff:marker.userData.color);marker.children[1].visible=selectedIndices.includes(marker.userData.index);}}
 function update(){
  if(!root.visible)return;const height=Math.max(1,canvas.clientHeight||canvas.getBoundingClientRect().height);
  for(const marker of root.children){viewPoint.copy(marker.position).applyMatrix4(camera.matrixWorldInverse);const unit=camera.isOrthographicCamera?(camera.top-camera.bottom)/Math.max(camera.zoom,1e-9)/height:Math.abs(viewPoint.z)*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*2/height;marker.scale.setScalar(Math.max(.005,unit*(marker.userData.index===selectedIndex?8:6)));}
 }
 function release(ended){controls.enabled=ended.controlsEnabled;restoreCursor();if(canvas.hasPointerCapture?.(ended.pointerId))canvas.releasePointerCapture(ended.pointerId);}
 function restorePoints(ended){for(const [index,base]of ended.bases){if(!points[index])continue;points[index].position=[...base];root.children[index]?.position.fromArray(local(base));}update();}
 function cancelDrag(){if(!drag)return;const ended=drag;drag=null;restorePoints(ended);release(ended);}
 function clear(){setEnabled(false);restoreCursor();for(const resource of owned)resource.dispose();owned=[];root.clear();preview.clear();points=[];selectedIndex=-1;selectedIndices=[];selectionAnchor=-1;onSelect=null;onSelection=null;onMove=null;onMiss=null;}
 function setSelection(indices=[],activeIndex,{anchorIndex}={}){selectedIndices=[...new Set(indices.filter(index=>Number.isInteger(index)&&points[index]))].sort((a,b)=>a-b);selectedIndex=selectedIndices.includes(activeIndex)?activeIndex:selectedIndices.at(-1)??-1;if(Number.isInteger(anchorIndex))selectionAnchor=points[anchorIndex]?anchorIndex:-1;paint();update();return [...selectedIndices];}
 function select(index){setSelection([index],index,{anchorIndex:index});return selectedIndex;}
 function selectionChanged(){if(onSelection)onSelection([...selectedIndices],selectedIndex,{anchorIndex:selectionAnchor});else onSelect?.(selectedIndex);}
 function show({points:input=[],origin:mapOrigin=[0,0,0],selectedIndex:index=0,selectedIndices:selection=null,selectionAnchorIndex=-1,onSelect:selectPoint,onSelection:selectMany,onMove:movePoint,onMiss:miss,candidateRoute=null,originalRoute=null}={}){
  clear();if(!Array.isArray(input)||!validPosition(mapOrigin)||input.some(point=>!validPosition(point?.position)))return false;
  points=input.map(point=>({...point,position:[...point.position]}));origin=[...mapOrigin];onSelect=selectPoint;onSelection=selectMany;onMove=movePoint;onMiss=miss;
  function path(route,color,dashed=false){if(!route?.dense?.length)return;const geometry=new THREE.BufferGeometry().setFromPoints(route.dense.map(point=>new THREE.Vector3(...local(point.position)).add(new THREE.Vector3(0,.16,0)))),material=dashed?new THREE.LineDashedMaterial({color,dashSize:1.2,gapSize:.8,depthTest:false,transparent:true,opacity:.8}):new THREE.LineBasicMaterial({color,depthTest:false});owned.push(geometry,material);const line=new THREE.Line(geometry,material);if(dashed)line.computeLineDistances();line.renderOrder=dashed?92:93;line.name=dashed?'OriginalRoute':'SmoothedRoute';preview.add(line);}
  path(originalRoute,0x95a9b8,true);path(candidateRoute,0xffd260);
  const checks=candidateRoute?.shapeEdit?.surfaceChecks??[];if(checks.length){const segments=[];for(let i=1;i<candidateRoute.dense.length;i++)if(checks[i]?.status!=='inside'||checks[i-1]?.status!=='inside')for(const p of [candidateRoute.dense[i-1],candidateRoute.dense[i]])segments.push(...local(p.position).map((v,j)=>v+(j===1?.2:0)));if(segments.length){const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(segments,3));const material=new THREE.LineBasicMaterial({color:0xff4a57,depthTest:false});owned.push(geometry,material);const line=new THREE.LineSegments(geometry,material);line.name='OutsideRoute';line.renderOrder=94;preview.add(line);}}
  const geometry=new THREE.SphereGeometry(1,14,10),haloGeometry=new THREE.SphereGeometry(1.35,12,8);owned.push(geometry,haloGeometry);
  for(const [i,point]of points.entries()){
   const color=i===0?0x63ff8d:i===points.length-1?0xff735f:0xffda65,material=new THREE.MeshBasicMaterial({color,depthTest:false,depthWrite:false}),haloMaterial=new THREE.MeshBasicMaterial({color:0xffe592,depthTest:false,depthWrite:false,wireframe:true,transparent:true,opacity:.85});owned.push(material,haloMaterial);
   const marker=new THREE.Group(),sphere=new THREE.Mesh(geometry,material),halo=new THREE.Mesh(haloGeometry,haloMaterial);marker.name='RouteControl'+i;marker.position.fromArray(local(point.position));marker.userData={index:i,color};sphere.userData.index=i;sphere.renderOrder=97;halo.renderOrder=96;marker.add(sphere,halo);root.add(marker);
  }
  root.visible=preview.visible=enabled&&points.length>0;setSelection(selection??[index],index,{anchorIndex:selectionAnchorIndex});root.updateMatrixWorld(true);return true;
 }
 function setEnabled(value){enabled=Boolean(value);if(!enabled){cancelDrag();restoreCursor();}root.visible=preview.visible=enabled&&points.length>0;update();}
 canvas.addEventListener('pointerdown',event=>{
  if(!enabled||drag||!points.length||event.button!==0||event.isPrimary===false||!cast(event))return;
  update();root.updateMatrixWorld(true);const hit=ray.intersectObjects(root.children.map(marker=>marker.children[0]),false)[0];if(!hit)return;
  event.preventDefault();event.stopImmediatePropagation();const index=hit.object.userData.index,picked=selectScenarioControl(points.map(point=>({...point,visible:true})),selectedIndices,index,{anchorIndex:selectionAnchor,shift:event.shiftKey,toggle:event.ctrlKey||event.metaKey});selectionAnchor=picked.anchorIndex;setSelection(picked.selection,picked.activeIndex);selectionChanged();
  if(event.shiftKey||!selectedIndices.includes(index))return;
  const marker=root.children[index];plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0,1,0),marker.position);
  if(!ray.ray.intersectPlane(plane,planeHit))return;
  drag={pointerId:event.pointerId,index,base:[...points[index].position],bases:new Map(selectedIndices.map(i=>[i,[...points[i].position]])),x:event.clientX,y:event.clientY,moved:false,offset:marker.position.clone().sub(planeHit),controlsEnabled:controls.enabled};controls.enabled=false;cursor('grabbing');canvas.focus({preventScroll:true});canvas.setPointerCapture?.(event.pointerId);
 },true);
 canvas.addEventListener('pointermove',event=>{
  if(drag){
   if(event.pointerId!==drag.pointerId)return;event.preventDefault();event.stopImmediatePropagation();drag.moved||=Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>=4;
   if(drag.moved&&cast(event)&&ray.ray.intersectPlane(plane,planeHit)){planeHit.add(drag.offset);const dx=planeHit.x+origin[0]-drag.base[0],dz=planeHit.z+origin[2]-drag.base[2];for(const [index,base]of drag.bases){points[index].position=[base[0]+dx,base[1],base[2]+dz];root.children[index].position.fromArray(local(points[index].position));}update();}return;
  }
  if(!enabled||!points.length||event.buttons||!cast(event)){restoreCursor();return;}update();root.updateMatrixWorld(true);if(ray.intersectObjects(root.children.map(marker=>marker.children[0]),false).length)cursor('grab');else restoreCursor();
 },true);
 canvas.addEventListener('pointerup',event=>{
  if(!drag||event.pointerId!==drag.pointerId)return;event.preventDefault();event.stopImmediatePropagation();const ended=drag;drag=null;release(ended);
  if(!ended.moved&&Math.hypot(event.clientX-ended.x,event.clientY-ended.y)<4)return;
  // Pick the actual visible surface to retain the selected bridge/tunnel deck.
  const hit=pickRoad?.(event);
  if(!hit||typeof hit.roadId!=='string'||!validPosition(hit.position)){restorePoints(ended);onMiss?.(ended.index);return;}
  const position=hit.position.map((value,index)=>value+origin[index]),delta=position.map((value,index)=>value-ended.base[index]);for(const [index,base]of ended.bases){points[index].position=base.map((value,axis)=>value+delta[axis]);root.children[index].position.fromArray(local(points[index].position));}points[ended.index].roadId=hit.roadId;update();onMove?.(ended.index,{roadId:hit.roadId,position:[...position]},{selectedIndices:[...selectedIndices],points:clonePoints()});
 },true);
 canvas.addEventListener('pointercancel',event=>{if(drag&&event.pointerId===drag.pointerId){event.preventDefault();event.stopImmediatePropagation();cancelDrag();}},true);
 canvas.addEventListener('lostpointercapture',event=>{if(drag&&event.pointerId===drag.pointerId)cancelDrag();},true);
 canvas.addEventListener('pointerleave',()=>{if(!drag)restoreCursor();});
 canvas.addEventListener('dblclick',event=>{if(enabled&&points.length&&cast(event)){update();root.updateMatrixWorld(true);if(ray.intersectObjects(root.children.map(marker=>marker.children[0]),false).length){event.preventDefault();event.stopImmediatePropagation();}}},true);
 (canvas.ownerDocument??globalThis.document)?.addEventListener('keydown',event=>{if(drag&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();cancelDrag();}},true);
 function selectedPoint(){return enabled&&points[selectedIndex]?local(points[selectedIndex].position):null;}
 function inspect(){return {enabled,selectedIndex,selectedIndices:[...selectedIndices],selectedHalos:root.children.filter(marker=>marker.children[1].visible).length,points:clonePoints(),dragging:Boolean(drag),selectedPoint:selectedPoint(),paths:preview.children.map(line=>line.name)};}
 return {show,setEnabled,clear,select,setSelection,selectedPoint,inspect,update};
}
