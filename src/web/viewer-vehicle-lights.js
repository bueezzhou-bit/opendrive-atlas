import * as THREE from 'three';
import {isPreviewCar,previewVehicleLighting} from '/domain/vehicle-preview-lighting.js';

const maxVehicles=24,maxLitVehicles=2;
/** Local +Z is forward; named left-wheel coordinates resolve each asset's lamp side. */
function localBounds(object,asset){
 object.updateWorldMatrix(true,true);const inverse=object.matrixWorld.clone().invert(),box=new THREE.Box3(),point=new THREE.Vector3();
 object.traverse(mesh=>{if(!mesh.isMesh||mesh.name==='ContactShadow'||mesh.userData.vehicleLamp)return;const geometry=mesh.geometry;if(!geometry.boundingBox)geometry.computeBoundingBox();const bounds=geometry.boundingBox;if(!bounds)return;const transform=new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z])box.expandByPoint(point.set(x,y,z).applyMatrix4(transform));});
 if(box.isEmpty()){const [width=2,height=1.5,length=4.7]=asset.bounds??[];box.set(new THREE.Vector3(-width/2,0,-length/2),new THREE.Vector3(width/2,height,length/2));}return box;
}

// Use the asset's actual lamp shells when available. A global vehicle box also
// includes mirrors and cannot locate a tapered front or rear body surface.
function shellMeshes(object,materialName){
 const meshes=[];object.traverse(mesh=>{if(mesh.isMesh&&!mesh.userData.vehicleLamp&&!Array.isArray(mesh.material)&&mesh.material.name===materialName)meshes.push(mesh);});return meshes;
}
function attachShell(parent,object,meshes,material,front,owned){
 const inverse=object.matrixWorld.clone().invert(),box=new THREE.Box3(),covers=[],projectionMaterial=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
 object.traverse(source=>{if(!source.isMesh||source.userData.vehicleLamp||Array.isArray(source.material)||!/^tembus/i.test(source.material.name))return;const cover=new THREE.Mesh(source.geometry,projectionMaterial);cover.matrixWorld.copy(source.matrixWorld);covers.push(cover);});
 const ray=new THREE.Raycaster(),direction=new THREE.Vector3(0,0,front?-1:1).transformDirection(object.matrixWorld),point=new THREE.Vector3();
 for(const source of meshes){
  const transform=new THREE.Matrix4().multiplyMatrices(inverse,source.matrixWorld),geometry=source.geometry.clone().applyMatrix4(transform),positions=geometry.attributes.position;geometry.computeBoundingBox();const shellHeight=geometry.boundingBox.max.y-geometry.boundingBox.min.y,shellY=(geometry.boundingBox.max.y+geometry.boundingBox.min.y)/2;
  // The named bulbs sit behind a tinted outer cover. Project their existing
  // silhouette onto that cover, rather than drawing through the car body.
  if(covers.length){for(let index=0;index<positions.count;index++){point.fromBufferAttribute(positions,index);if(!front&&shellHeight>0&&shellHeight<.045)point.y=shellY+(point.y-shellY)*.045/shellHeight;const start=new THREE.Vector3(point.x,point.y,front?100:-100).applyMatrix4(object.matrixWorld);ray.set(start,direction);const hit=ray.intersectObjects(covers,false)[0];if(hit){const surface=hit.point.clone().applyMatrix4(inverse);if(Math.abs(surface.z-point.z)<.5)point.z=surface.z+(front ? .004 : -.004);}positions.setXYZ(index,point.x,point.y,point.z);}positions.needsUpdate=true;}
  geometry.computeBoundingBox();owned.push(geometry);const overlay=new THREE.Mesh(geometry,material);overlay.name='VehicleLampShell';overlay.userData.vehicleLamp=true;parent.add(overlay);box.union(geometry.boundingBox);
 }
 projectionMaterial.dispose();
 return {position:box.getCenter(new THREE.Vector3()).toArray(),source:'asset-shell',bounds:[...box.min.toArray(),...box.max.toArray()]};
}
function surfaceAnchor(object,box,sign,front,height){
 const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),meshes=[],ray=new THREE.Raycaster(),direction=new THREE.Vector3(0,0,front?-1:1).transformDirection(object.matrixWorld),inverse=object.matrixWorld.clone().invert();
 object.traverse(mesh=>{if(!mesh.isMesh||mesh.name==='ContactShadow'||mesh.userData.vehicleLamp)return;for(let node=mesh;node&&node!==object;node=node.parent)if(/^Wheel/i.test(node.name))return;meshes.push(mesh);});
 // Test the desired section first, then nearby body sections for tall cabs.
 for(const y of [height,height+size.y*.1,height-size.y*.1,box.min.y+size.y*.55])for(const fraction of [.32,.26,.2]){
  const start=new THREE.Vector3(center.x+sign*size.x*fraction,y,front?box.max.z+1:box.min.z-1);ray.set(start.applyMatrix4(object.matrixWorld),direction);const hit=ray.intersectObjects(meshes,false)[0];if(!hit)continue;
  const point=hit.point.clone().applyMatrix4(inverse),relative=new THREE.Matrix4().multiplyMatrices(inverse,hit.object.matrixWorld),normal=hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(relative));if(normal.z*(front?1:-1)<0)normal.negate();point.addScaledVector(normal,.009);return {position:point.toArray(),normal:normal.toArray(),source:'body-surface'};
 }
 return {position:[center.x+sign*size.x*.28,height,front?box.max.z+.009:box.min.z-.009],normal:[0,0,front?1:-1],source:'box-fallback'};
}
function makeRig(entry){
 const box=localBounds(entry.object,entry.asset),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),root=new THREE.Group(),head=new THREE.Group(),left=new THREE.Group(),right=new THREE.Group(),owned=[];
 root.name='VehiclePreviewLamps';root.userData.vehicleLamp=true;root.add(head,left,right);entry.object.add(root);
 const geometry=new THREE.BoxGeometry(1,1,1),white=new THREE.MeshBasicMaterial({color:0xffffe0,toneMapped:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),amber=new THREE.MeshBasicMaterial({color:0xffa517,toneMapped:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});owned.push(geometry,white,amber);
 const canvas=document.createElement('canvas');canvas.width=canvas.height=32;const ctx=canvas.getContext('2d'),gradient=ctx.createRadialGradient(16,16,0,16,16,16);gradient.addColorStop(0,'rgba(255,255,255,.9)');gradient.addColorStop(.2,'rgba(255,255,255,.35)');gradient.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,32,32);
 const map=new THREE.CanvasTexture(canvas),glowWhite=new THREE.SpriteMaterial({map,color:0xffffdc,transparent:true,opacity:.4,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}),glowAmber=new THREE.SpriteMaterial({map,color:0xffa517,transparent:true,opacity:.5,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});owned.push(map,glowWhite,glowAmber);
 const frontY=box.min.y+Math.max(.45,Math.min(1.3,size.y*.4)),rearY=box.min.y+Math.max(.45,Math.min(1.4,size.y*.55)),front=[],rear=[],placements=[],namedLeft=entry.asset.layout?.find(wheel=>/^WheelFrontL$|Left/i.test(wheel.name)),leftSideSign=namedLeft?Math.sign(namedLeft.base.x-center.x)||1:1;
 function lens(parent,anchor,material,glow,width,height){const mesh=new THREE.Mesh(geometry,material);mesh.userData.vehicleLamp=true;mesh.position.fromArray(anchor.position);mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),new THREE.Vector3(...anchor.normal));mesh.scale.set(width,height,.018);parent.add(mesh);const sprite=new THREE.Sprite(glow);sprite.position.fromArray(anchor.position);sprite.scale.set(width*1.6,height*2,1);parent.add(sprite);}
 function place(parent,name,sign,isFront,y,material,glow,width,height){const meshes=shellMeshes(entry.object,name);if(meshes.length)return attachShell(parent,entry.object,meshes,material,isFront,owned);const anchor=surfaceAnchor(entry.object,box,sign,isFront,y);lens(parent,anchor,material,glow,width,height);return anchor;}
 for(const [index,sign] of [leftSideSign,-leftSideSign].entries()){
  const side=index===0?left:right,letter=index===0?'l':'r',headlamp=place(head,index===0?'left_front_light':'right_front_light',sign,true,frontY,white,glowWhite,Math.max(.18,Math.min(.3,size.x*.12)),.06),frontTurn=place(side,'indicator_'+letter+'f',sign,true,frontY,amber,glowAmber,.11,.055),backTurn=place(side,'indicator_'+letter+'r',sign,false,rearY,amber,glowAmber,.12,.055);
  front.push(headlamp.position);rear.push(backTurn.position);placements.push({side:index===0?'left':'right',head:headlamp,frontTurn,rearTurn:backTurn});
 }
 return {root,head,left,right,front,rear,placements,box,leftSideSign,centerX:center.x,asset:entry.asset,name:entry.name,kind:entry.kind,indicator:'off',state:null,dispose(){root.removeFromParent();for(const resource of owned)resource.dispose();}};
}

/** Four persistent, shadow-free lights bound the GPU cost independently of actor count. */
export function createVehicleLighting(scene){
 const group=new THREE.Group();group.name='VehicleHeadlightPool';scene.add(group);const pool=Array.from({length:maxLitVehicles*2},()=>{const light=new THREE.SpotLight(0xfff2d8,0,50,.26,.65,2);light.castShadow=false;group.add(light,light.target);return light;});
 const rigs=new Map();let mode='day',lastTime=null,revision=null,snapshot={time:0,actors:[],spots:[]};
 function clear(){for(const rig of rigs.values())rig.dispose();rigs.clear();for(const light of pool)light.intensity=0;group.visible=false;lastTime=null;revision=null;snapshot={time:0,actors:[],spots:[]};}
 function update(playback,camera){
  const time=Number(playback?.time)||0,reset=revision!==playback?.revision||lastTime!==null&&(time<lastTime||time-lastTime>2);revision=playback?.revision;lastTime=time;
  const candidates=(playback?.vehicles??[]).filter(entry=>{if(!entry.asset||!entry.state||!isPreviewCar(entry.kind)||entry.state.visible===false)return false;for(let object=entry.object;object;object=object.parent)if(!object.visible)return false;return true;}).map(entry=>({...entry,distance:entry.object.getWorldPosition(new THREE.Vector3()).distanceToSquared(camera.position)})).filter(entry=>entry.ego||entry.distance<200*200).sort((a,b)=>Number(Boolean(b.ego))-Number(Boolean(a.ego))||a.distance-b.distance).slice(0,maxVehicles);
  const present=new Set(candidates.map(entry=>entry.object));for(const [object,rig]of rigs)if(!present.has(object)||rig.asset!==candidates.find(entry=>entry.object===object)?.asset||rig.root.parent!==object){rig.dispose();rigs.delete(object);}
  const actors=[];for(const entry of candidates){let rig=rigs.get(entry.object);if(!rig){rig=makeRig(entry);rigs.set(entry.object,rig);}if(reset)rig.indicator='off';const value=previewVehicleLighting({state:entry.state,mode,time,futureHeading:entry.futureHeading,previousIndicator:rig.indicator,ended:playback.ended});rig.indicator=value.indicator;rig.state=value;rig.head.visible=value.headlights;rig.left.visible=value.blinkOn&&['left','hazard'].includes(value.indicator);rig.right.visible=value.blinkOn&&['right','hazard'].includes(value.indicator);rig.root.visible=value.headlights||rig.left.visible||rig.right.visible;entry.object.updateWorldMatrix(true,true);
   actors.push({name:entry.name,kind:entry.kind,ego:Boolean(entry.ego),visible:true,...value,leftSideSign:rig.leftSideSign,front:rig.front.map(position=>entry.object.localToWorld(new THREE.Vector3(...position)).toArray()),rear:rig.rear.map(position=>entry.object.localToWorld(new THREE.Vector3(...position)).toArray()),placements:rig.placements,localBounds:[...rig.box.min.toArray(),...rig.box.max.toArray()],object:entry.object,rig});
  }
  const lit=actors.filter(actor=>actor.headlights).slice(0,maxLitVehicles),spots=[];group.visible=lit.length>0;
  pool.forEach((light,index)=>{const actor=lit[Math.floor(index/2)];light.intensity=actor?2500:0;if(actor){const side=index%2,position=actor.front[side],local=actor.rig.front[side],target=actor.object.localToWorld(new THREE.Vector3(actor.rig.centerX+(local[0]-actor.rig.centerX)*.8,actor.rig.box.min.y-.12,actor.rig.box.max.z+18));light.position.fromArray(position);light.target.position.copy(target);spots.push({active:true,vehicle:actor.name,intensity:light.intensity,position:[...position],target:target.toArray()});}else spots.push({active:false,vehicle:null,intensity:0,position:light.position.toArray(),target:light.target.position.toArray()});});
  snapshot={time,actors:actors.map(({object,rig,...actor})=>actor),spots};
 }
 return {setMode(value){mode=value;},update,clear,dispose(){clear();group.removeFromParent();},inspect:()=>structuredClone({mode,...snapshot,vehicleCount:rigs.size,allocatedLights:pool.length,activeLights:snapshot.spots.filter(spot=>spot.active).length,limits:{vehicles:maxVehicles,litVehicles:maxLitVehicles,spotLights:pool.length}})};
}
