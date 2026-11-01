import * as THREE from 'three';

const wrap=value=>Math.atan2(Math.sin(value),Math.cos(value));
const validHeading=value=>typeof value==='number'&&Number.isFinite(value);
const ringPixels=36;

export function shapeHandles(scene,camera,renderer,controls){
 const canvas=renderer.domElement,group=new THREE.Group(),directions=new THREE.Group(),rotation=new THREE.Group();
 group.name='ShapeControlPoints';directions.name='ShapeBoundaryDirections';rotation.name='ShapePointRotation';scene.add(group,directions,rotation);
 const ray=new THREE.Raycaster(),plane=new THREE.Plane(),planeHit=new THREE.Vector3(),viewPoint=new THREE.Vector3(),cameraPosition=new THREE.Vector3(),screenPoint=new THREE.Vector3();
 const up=new THREE.Vector3(0,1,0),owned=new Set();
 let points=[],change=null,onSelect=null,onRotate=null,mode='xy',drag=null,active=-1,headings=[],moveArrow=null,ring=null,knob=null,ringRadius=0,cursorBefore=null,ignoredPointer=null,suppressClickUntil=0,hudMeasurement=null;
 const hud=document.createElement('div');hud.className='shape-rotation-hud';hud.hidden=true;hud.setAttribute('role','status');hud.style.cssText='position:fixed;z-index:9;pointer-events:none;padding:4px 7px;border:1px solid #4b867f;border-radius:4px;background:#102934eb;color:#c8ffef;font:11px sans-serif;white-space:nowrap;';canvas.ownerDocument.body.append(hud);
 const own=resource=>{owned.add(resource);return resource;};
 function makeArrow(){const helper=new THREE.ArrowHelper();helper.line.geometry=own(helper.line.geometry.clone());helper.cone.geometry=own(helper.cone.geometry.clone());own(helper.line.material);own(helper.cone.material);helper.line.material.depthTest=helper.cone.material.depthTest=false;helper.line.material.depthWrite=helper.cone.material.depthWrite=false;helper.line.renderOrder=helper.cone.renderOrder=103;return helper;}
 function unitAt(point){const height=Math.max(1,canvas.clientHeight||canvas.getBoundingClientRect().height);viewPoint.copy(point).applyMatrix4(camera.matrixWorldInverse);return Math.max(.00001,camera.isOrthographicCamera?(camera.top-camera.bottom)/Math.max(camera.zoom,1e-9)/height:Math.abs(viewPoint.z)*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*2/height);}
 function cursor(value){if(cursorBefore===null)cursorBefore=canvas.style.cursor;canvas.style.cursor=value;}
 function restoreCursor(){if(cursorBefore!==null){canvas.style.cursor=cursorBefore;cursorBefore=null;}}
 function cast(event){const rect=canvas.getBoundingClientRect();if(rect.width<=0||rect.height<=0)return false;ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),camera);return true;}
 function projected(point){const rect=canvas.getBoundingClientRect();screenPoint.copy(point).project(camera);return {x:rect.left+(screenPoint.x+1)*rect.width/2,y:rect.top+(1-screenPoint.y)*rect.height/2,visible:screenPoint.z>=-1&&screenPoint.z<=1};}
 function placeHud(screen){
  const rect=canvas.getBoundingClientRect(),left=Math.max(0,rect.left),right=Math.min(innerWidth,rect.right),top=Math.max(0,rect.top),bottom=Math.min(innerHeight,rect.bottom),uncovered=(x,y)=>canvas.ownerDocument.elementFromPoint(x,y)===canvas;
  if(!screen.visible||screen.x<left||screen.x>right||screen.y<top||screen.y>bottom||!uncovered(screen.x,screen.y)){if(!hud.hidden)hud.hidden=true;return;}
  if(hudMeasurement?.text!==hud.textContent){const wasHidden=hud.hidden;if(wasHidden)hud.hidden=false;const size=hud.getBoundingClientRect();hudMeasurement={text:hud.textContent,width:size.width,height:size.height};if(wasHidden)hud.hidden=true;}
  const size=hudMeasurement;if(size.width>right-left-8||size.height>bottom-top-8){if(!hud.hidden)hud.hidden=true;return;}
  const x=Math.max(left+4,Math.min(screen.x-70,right-size.width-4)),y=Math.max(top+4,Math.min(screen.y+ringPixels+10,bottom-size.height-4));hud.style.left=x+'px';hud.style.top=y+'px';
  // A floating editor can overlap the canvas; never draw this hint over its fields.
  const occluded=[[x+1,y+1],[x+size.width-1,y+1],[x+1,y+size.height-1],[x+size.width-1,y+size.height-1]].some(([px,py])=>!uncovered(px,py));if(hud.hidden!==occluded)hud.hidden=occluded;
 }
 function rotationReason(){if(active<0||!validHeading(headings[active]?.heading))return 'no-direction';if(headings[active].locked)return 'connected';camera.getWorldPosition(cameraPosition);if(cameraPosition.y<=points[active].y+unitAt(points[active])*.01)return 'view-angle';const direction=camera.isOrthographicCamera?camera.getWorldDirection(new THREE.Vector3()):points[active].clone().sub(cameraPosition).normalize();return Math.abs(direction.y)<.035?'view-angle':null;}
 function paint(){for(const marker of group.children)marker.material.color.setHex(marker.userData.index===active?0xffe2a0:marker.userData.locked?0x89959e:0xc87825);}
 function select(index){if(drag&&drag.index!==index)cancelDrag();active=Number.isInteger(index)&&points[index]?index:-1;paint();update();return active;}
 function selectionChanged(index){select(index);onSelect?.(active);}
 function release(ended){controls.enabled=ended.controlsEnabled;restoreCursor();if(canvas.hasPointerCapture?.(ended.pointerId))canvas.releasePointerCapture(ended.pointerId);}
 function stopEvent(event){event.preventDefault();event.stopImmediatePropagation();}
 function suppressClick(){suppressClickUntil=performance.now()+450;}
 function cancelDrag(){
  if(!drag)return;const ended=drag;drag=null;ignoredPointer=ended.pointerId;suppressClick();
  if(ended.type==='rotate'&&headings[ended.index])headings[ended.index].heading=ended.baseHeading;
  if(ended.type==='move'&&points[ended.index]){points[ended.index].copy(ended.base);group.children[ended.index]?.position.copy(ended.base);}
  if(moveArrow)moveArrow.visible=false;release(ended);update();
  if(ended.type==='rotate')onRotate?.(ended.index,ended.baseHeading,{preview:true,cancelled:true});
 }
 function clear(){
  cancelDrag();active=-1;hud.hidden=true;restoreCursor();group.clear();directions.clear();rotation.clear();
  if(moveArrow){scene.remove(moveArrow);moveArrow=null;}for(const resource of owned)resource.dispose();owned.clear();
  points=[];headings=[];ring=knob=null;ringRadius=0;change=onSelect=onRotate=null;
 }
 function show(data,axis,callback,{onSelect:selectPoint,onRotate:rotatePoint}={}){
  clear();if(!Array.isArray(data)||data.some(point=>!Array.isArray(point)||point.length<3||!point.slice(0,3).every(Number.isFinite)))return false;
  points=data.map(point=>new THREE.Vector3(...point.slice(0,3)));mode=axis==='z'?'z':'xy';change=callback;onSelect=selectPoint;onRotate=rotatePoint;
  const geometry=own(new THREE.SphereGeometry(1,12,10));
  for(let index=0;index<points.length;index++){const locked=data[index][3]??index===0,material=own(new THREE.MeshBasicMaterial({color:locked?0x89959e:0xffad46,depthTest:false,depthWrite:false})),marker=new THREE.Mesh(geometry,material);marker.position.copy(points[index]);marker.userData={index,locked};marker.renderOrder=104;group.add(marker);}
  const ringPoints=Array.from({length:96},(_,index)=>{const angle=index/96*Math.PI*2;return new THREE.Vector3(Math.cos(angle),0,-Math.sin(angle));});
  ring=new THREE.LineLoop(own(new THREE.BufferGeometry().setFromPoints(ringPoints)),own(new THREE.LineBasicMaterial({color:0x67efda,depthTest:false,depthWrite:false,transparent:true,opacity:.9})));ring.renderOrder=105;rotation.add(ring);
  knob=new THREE.Mesh(own(new THREE.SphereGeometry(1,12,10)),own(new THREE.MeshBasicMaterial({color:0xffffff,depthTest:false,depthWrite:false})));knob.renderOrder=106;rotation.add(knob);
  moveArrow=makeArrow();moveArrow.setColor(0xffdc70);moveArrow.visible=false;scene.add(moveArrow);rotation.visible=false;paint();update();return true;
 }
 function setDirections(data=[]){
  const mapped=data.length===2&&points.length>2?points.map((_,index)=>index===0?data[0]:index===points.length-1?data[1]:null):data;
  headings=points.map((_,index)=>({heading:validHeading(mapped[index]?.heading)?wrap(mapped[index].heading):null,locked:Boolean(mapped[index]?.locked)}));
  while(directions.children.length>points.length)directions.remove(directions.children.at(-1));
  for(let index=0;index<points.length;index++)if(!directions.children[index]){const helper=makeArrow();helper.name='ShapePointDirection'+index;directions.add(helper);}
  update();
 }
 function update(){
  camera.updateMatrixWorld();for(const marker of group.children)marker.scale.setScalar(unitAt(marker.position)*(marker.userData.index===active?6:5));
  for(let index=0;index<directions.children.length;index++){const helper=directions.children[index],heading=headings[index];helper.visible=Boolean(points[index]&&validHeading(heading?.heading)&&(index===active||index===0||index===points.length-1));if(!helper.visible)continue;const unit=unitAt(points[index]),length=unit*(index===active?53:42);helper.position.copy(points[index]);helper.setDirection(new THREE.Vector3(Math.cos(heading.heading),0,-Math.sin(heading.heading)));helper.setLength(length,length*.22,length*.13);helper.setColor(heading.locked?0x98b4bd:index===active?0x77ffdf:0x50b9ad);}
  const heading=headings[active];rotation.visible=Boolean(points[active]&&validHeading(heading?.heading)&&onRotate);hud.hidden=!rotation.visible;
  if(rotation.visible){const point=points[active],reason=rotationReason(),unit=unitAt(point);ringRadius=unit*ringPixels;rotation.position.copy(point);rotation.scale.setScalar(ringRadius);ring.material.color.setHex(reason?0x91a3ad:0x67efda);knob.position.set(Math.cos(heading.heading),0,-Math.sin(heading.heading));knob.scale.setScalar(5/ringPixels);knob.material.color.setHex(reason?0x91a3ad:0xffffff);const screen=projected(point),text=reason==='connected'?'已连接：方向锁定':reason==='view-angle'?'请抬高视角后旋转':`方向 ${(wrap(heading.heading)*180/Math.PI).toFixed(1)}° · 拖动圆环旋转`;if(hud.textContent!==text)hud.textContent=text;placeHud(screen);}
  group.updateMatrixWorld(true);directions.updateMatrixWorld(true);rotation.updateMatrixWorld(true);
 }
 function ringHit(event){
  if(!rotation.visible)return false;const center=points[active],distance=(a,b)=>Math.hypot(event.clientX-a,event.clientY-b),knobPoint=projected(new THREE.Vector3(center.x+Math.cos(headings[active].heading)*ringRadius,center.y,center.z-Math.sin(headings[active].heading)*ringRadius));if(knobPoint.visible&&distance(knobPoint.x,knobPoint.y)<=9)return true;
  let previous=null;for(let index=0;index<=96;index++){const angle=index/96*Math.PI*2,next=projected(new THREE.Vector3(center.x+Math.cos(angle)*ringRadius,center.y,center.z-Math.sin(angle)*ringRadius));if(previous?.visible&&next.visible){const dx=next.x-previous.x,dy=next.y-previous.y,denominator=dx*dx+dy*dy,t=denominator?Math.max(0,Math.min(1,((event.clientX-previous.x)*dx+(event.clientY-previous.y)*dy)/denominator)):0;if(distance(previous.x+t*dx,previous.y+t*dy)<=6)return true;}previous=next;}return false;
 }
 function planePoint(event,center){if(!cast(event)||Math.abs(ray.ray.direction.y)<.035||ray.ray.origin.y<=center.y)return null;plane.setFromNormalAndCoplanarPoint(up,center);return ray.ray.intersectPlane(plane,planeHit);}
 function startDrag(event,type,index,extra={}){drag={type,index,pointerId:event.pointerId,base:points[index].clone(),x:event.clientX,y:event.clientY,moved:false,controlsEnabled:controls.enabled,...extra};controls.enabled=false;cursor(type==='rotate'?'grabbing':type==='blocked'?'not-allowed':'grabbing');canvas.focus({preventScroll:true});canvas.setPointerCapture?.(event.pointerId);}
 canvas.addEventListener('pointerdown',event=>{
  if(drag||event.button!==0||event.isPrimary===false)return;ignoredPointer=null;suppressClickUntil=0;if(!points.length||!cast(event))return;update();
  const hit=ray.intersectObjects(group.children,false)[0];
  if(!hit&&ringHit(event)){stopEvent(event);const index=active,reason=rotationReason(),point=reason?null:planePoint(event,points[index]);selectionChanged(index);if(!point||point.distanceTo(points[index])<ringRadius*.15){startDrag(event,'blocked',index);return;}startDrag(event,'rotate',index,{baseHeading:headings[index].heading,pointerHeading:Math.atan2(-(point.z-points[index].z),point.x-points[index].x)});return;}
  if(!hit){if(active>=0)selectionChanged(-1);return;}stopEvent(event);const index=hit.object.userData.index;selectionChanged(index);
  if(hit.object.userData.locked){startDrag(event,'blocked',index);return;}
  const base=points[index],planeHitPoint=mode==='xy'?planePoint(event,base):null;if(mode==='xy'&&!planeHitPoint){startDrag(event,'blocked',index);return;}
  startDrag(event,'move',index,{unit:unitAt(base),offset:planeHitPoint?base.clone().sub(planeHitPoint):new THREE.Vector3()});
 },true);
 canvas.addEventListener('pointermove',event=>{
  if(drag){
   if(event.pointerId!==drag.pointerId)return;stopEvent(event);const current=drag;current.moved||=Math.hypot(event.clientX-current.x,event.clientY-current.y)>=3;if(!current.moved||current.type==='blocked')return;
   if(current.type==='rotate'){const hit=planePoint(event,current.base);if(!hit||hit.distanceTo(current.base)<ringRadius*.15)return;const angle=wrap(current.baseHeading+wrap(Math.atan2(-(hit.z-current.base.z),hit.x-current.base.x)-current.pointerHeading));if(Math.abs(wrap(angle-headings[current.index].heading))<1e-8)return;headings[current.index].heading=angle;update();onRotate?.(current.index,angle,{preview:true});return;}
   const point=points[current.index];if(mode==='z')point.y=current.base.y+(current.y-event.clientY)*current.unit;else{const hit=planePoint(event,current.base);if(!hit)return;point.copy(hit).add(current.offset);point.y=current.base.y;}
   group.children[current.index].position.copy(point);const delta=point.clone().sub(current.base),length=delta.length();moveArrow.visible=length>.02;if(moveArrow.visible){moveArrow.position.copy(current.base);moveArrow.setDirection(delta.normalize());moveArrow.setLength(length,Math.min(length*.25,2),Math.min(length*.12,1));}update();return;
  }
  if(!points.length||event.buttons||!cast(event)){restoreCursor();return;}update();if(ringHit(event))cursor(rotationReason()?'not-allowed':'grab');else if(ray.intersectObjects(group.children,false).length)cursor('grab');else restoreCursor();
 },true);
 canvas.addEventListener('pointerup',event=>{
  if(!drag){if(ignoredPointer===event.pointerId){stopEvent(event);ignoredPointer=null;suppressClick();}return;}if(event.pointerId!==drag.pointerId)return;stopEvent(event);const ended=drag;drag=null;suppressClick();if(moveArrow)moveArrow.visible=false;release(ended);update();
  if(ended.type==='rotate'&&ended.moved&&Math.abs(wrap(headings[ended.index].heading-ended.baseHeading))>1e-7)onRotate?.(ended.index,headings[ended.index].heading,{preview:false});
  else if(ended.type==='move'&&points[ended.index].distanceTo(ended.base)>.001)change?.(points.map(point=>point.toArray()));
 },true);
 canvas.addEventListener('pointercancel',event=>{if(drag&&event.pointerId===drag.pointerId){stopEvent(event);cancelDrag();}},true);
 canvas.addEventListener('lostpointercapture',event=>{if(drag&&event.pointerId===drag.pointerId)cancelDrag();},true);
 canvas.addEventListener('pointerleave',()=>{if(!drag)restoreCursor();});
 canvas.addEventListener('click',event=>{if(performance.now()<suppressClickUntil)stopEvent(event);},true);
 canvas.addEventListener('dblclick',event=>{if(points.length&&cast(event)){update();if(ringHit(event)||ray.intersectObjects(group.children,false).length)stopEvent(event);}},true);
 canvas.ownerDocument.addEventListener('keydown',event=>{if(drag&&event.key==='Escape'){stopEvent(event);cancelDrag();}},true);
 function inspect(){const point=points[active],heading=headings[active];return {selectedIndex:active,points:points.map(value=>value.toArray()),directions:headings.map(value=>({...value})),dragging:Boolean(drag),dragType:drag?.type??null,mode,ring:{visible:rotation.visible,radius:ringRadius,radiusPx:ringPixels,reason:rotationReason(),center:point?.toArray()??null,screenCenter:point?projected(point):null,screenKnob:point&&validHeading(heading?.heading)?projected(new THREE.Vector3(point.x+Math.cos(heading.heading)*ringRadius,point.y,point.z-Math.sin(heading.heading)*ringRadius)):null},ownedResources:owned.size};}
 return {show,clear,update,setDirections,select,selectedIndex:()=>active,inspect,setMode(axis){cancelDrag();mode=axis==='z'?'z':'xy';},selectedPoint:()=>active>=0?points[active].toArray():null};
}
