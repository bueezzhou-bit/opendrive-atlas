import {sameLODValues,topVisibleLOD} from '/domain/viewer-lod-cache.js';
import {trafficLightState} from './viewer-traffic-light-state.js';
import {trafficLightTexture} from './viewer-traffic-light-texture.js';
import {projectedDiameter,detailLevel} from '/domain/viewer-detail.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const catalog={
 poles:['community/furniture/support-pole.glb'],cones:['community/furniture/traffic-cone.glb'],
 buildings:['lod/modular_urban_apartments_facade/apartment-2-far.glb','lod/modular_urban_apartments_facade/apartment-4-far.glb','lod/polyhaven-buildings/factory-hall-far.glb','lod/polyhaven-buildings/brick-offices-far.glb','lod/polyhaven-buildings/brick-campus-far.glb'],
 pavilions:['lod/community/pavilion-far.glb'],
 residentialBuildings:['lod/community/residential-block-far.glb'],
 roadLamps:['community/road-lamps/urban.glb','community/road-lamps/highway.glb','community/road-lamps/residential.glb','polyhaven/street_lamp_01/street_lamp_01_1k.gltf'],
 traditionalBuildings:['lod/community/chinese-house-far.glb','lod/community/chinese-store-far.glb','lod/community/chinese-restaurant-far.glb'],
 benches:['polyhaven/painted_wooden_bench/painted_wooden_bench_1k.gltf'],aircons:['polyhaven/exterior_aircon_unit/exterior_aircon_unit_1k.gltf'],
 trees:['lod/tree_small_02/tree_small_02_1k-far.glb','lod/shrub_02/shrub_02_1k-far.glb','polyhaven/fern_02/fern_02_1k.gltf','polyhaven/shrub_sorrel_01/shrub_sorrel_01_1k.gltf'],
 lamps:['polyhaven/street_lamp_01/street_lamp_01_1k.gltf'],signals:['traffic-realistic/traffic-head.glb'],signs:['vrspace/sign-neutral-2k.glb'],stopSigns:['vrspace/sign-stop-2k.glb'],guardrails:['opengameart/guardrail/guardrail.glb'],barriers:['polyhaven/concrete_road_barrier/concrete_road_barrier_1k.gltf'],obstacles:[]
};
/** Small far meshes load first; visible instances request finer geometry and textures. */
export async function loadEnvironmentAssets(renderer){
 const loader=new GLTFLoader(),templates={},failures=[],records=[];
 let lightingMode='day',modelRevision=0;const lodStats={passes:0,reused:0,tested:0,sorted:0,comparisons:0,matrixWrites:0,signalColorWrites:0};
 function updateEmission(mesh,kind){if(kind==='roadLamps'&&mesh.material.emissive?.getHex())mesh.material.emissiveIntensity=lightingMode==='night'?3:lightingMode==='sunset'?.7:0;}
 async function read(file,normalize){
  const {scene}=await loader.loadAsync(`/assets/${file}`);scene.updateMatrixWorld(true);scene.traverse(node=>{for(const material of (Array.isArray(node.material)?node.material:[node.material]).filter(Boolean))for(const value of Object.values(material))if(value?.isTexture)value.anisotropy=Math.min(16,renderer?.capabilities.getMaxAnisotropy()||4);});
  const box=new THREE.Box3().setFromObject(scene,true),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
  if(!normalize){if(Math.min(size.x,size.y,size.z)<=0)throw Error('Empty model bounds');normalize=new THREE.Matrix4().makeScale(1/size.x,1/size.y,1/size.z).multiply(new THREE.Matrix4().makeTranslation(-center.x,-center.y,-center.z));}
  const grouped=new Map();
  scene.traverse(node=>{if(!node.isMesh)return;const geometry=node.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(normalize,node.matrixWorld)),material=node.material;if(!grouped.has(material.uuid))grouped.set(material.uuid,{material,geometries:[]});grouped.get(material.uuid).geometries.push(geometry);});
  const parts=[...grouped.values()].map(({material,geometries})=>{const geometry=mergeGeometries(geometries);geometries.forEach(g=>g.dispose());return {geometry,material};});
  scene.traverse(node=>node.geometry?.dispose());return {file,parts,normalize,size,center};
 }
 await Promise.all(Object.entries(catalog).map(async([kind,files])=>{templates[kind]=(await Promise.all(files.map(async file=>{try{const far=await read(file);return {file,levels:{far},pending:{},normalize:far.normalize};}catch(error){failures.push(`${file}: ${error.message}`);return null;}}))).filter(Boolean);}));
 function request(model,level){if(level==='far'||!model.file.startsWith('lod/')||model.levels[level]||model.pending[level])return;model.pending[level]=read(model.file.replace('-far.glb',`-${level}.glb`),model.normalize).then(value=>{modelRevision++;model.levels[level]=value;return value;}).catch(error=>failures.push(`${model.file} ${level}: ${error.message}`));}
 function meshesFor(record,level){
  if(record.meshes[level])return record.meshes[level];const model=record.model.levels[level];if(!model)return null;
  return record.meshes[level]=model.parts.map(part=>{const mesh=new THREE.InstancedMesh(part.geometry.clone(),part.material.clone(),record.capacity);mesh.count=0;mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=true;mesh.userData.asset=model.file;mesh.userData.lod=level;if(record.kind==='signals'&&['Red','Yellow','Green'].includes(part.material.name)){const color=part.material.name.toLowerCase();mesh.material.dispose();mesh.material=new THREE.MeshBasicMaterial({map:trafficLightTexture(record.signalShape),toneMapped:false});mesh.userData.signalColor=color;mesh.userData.ownedTexture=true;const position=mesh.geometry.getAttribute('position'),box=new THREE.Box3(),vertex=new THREE.Vector3();for(const index of mesh.geometry.index?.array??Array.from({length:position.count},(_,i)=>i))box.expandByPoint(vertex.fromBufferAttribute(position,index));const uv=new THREE.BufferAttribute(new Float32Array(position.count*2),2);for(let i=0;i<position.count;i++)uv.setXY(i,.5-(position.getZ(i)-(box.min.z+box.max.z)/2)/(box.max.z-box.min.z), (position.getY(i)-box.min.y)/(box.max.y-box.min.y));mesh.geometry.setAttribute('uv',uv);}updateEmission(mesh,record.kind);record.group.add(mesh);return mesh;});
 }
 return {inspect:()=>({...lodStats,records:records.length,modelRevision}),setLighting(mode){lightingMode=mode;for(const record of records)for(const meshes of Object.values(record.meshes))for(const mesh of meshes)updateEmission(mesh,record.kind);},failures,count:Object.values(templates).reduce((n,a)=>n+a.length,0),catalog,has:kind=>Boolean(templates[kind]?.length),place(kind,group,items){
  const models=templates[kind];if(!models?.length)return false;
  models.forEach((model,variant)=>{const subset=items.filter((item,i)=>(item.variant??i%models.length)===variant).map(item=>{
   if(!item.height)return item;
   const scale=item.height/model.levels.far.size.y,result={...item,s:model.levels.far.size.toArray().map(v=>v*scale)};
   if(item.anchor){const c=model.levels.far.center.clone().multiplyScalar(scale),a=item.r??0;result.p=[item.anchor[0]+Math.cos(a)*c.x+Math.sin(a)*c.z,item.anchor[1]+c.y,item.anchor[2]-Math.sin(a)*c.x+Math.cos(a)*c.z];}
   return result;
  });if(!subset.length)return;
   const totalItems=subset.length;let signalBudget=256;const partitions=kind==='signals'?[...new Set(subset.map(item=>trafficLightState(item.signal??{}).shape))].map(shape=>({shape,items:subset.filter(item=>trafficLightState(item.signal??{}).shape===shape)})):[{items:subset}];for(const partition of partitions){const subset=partition.items,signalCapacity=Math.min(subset.length,Math.max(1,Math.floor(256*subset.length/totalItems)),signalBudget);if(kind==='signals'){if(!signalCapacity)continue;signalBudget-=signalCapacity;}const record={signalShape:partition.shape,model,group,subset,kind,meshes:{},capacity:kind==='signals'?signalCapacity:Math.min(subset.length,kind==='traditionalBuildings'?24:kind==='buildings'?64:kind==='trees'?96:kind==='guardrails'?768:256),maxDistance:kind==='buildings'?1400:kind==='trees'?600:kind==='guardrails'?350:500};meshesFor(record,'far');records.push(record);}
  });return true;
 },updateLOD(camera,viewportHeight=800){
  camera.updateMatrixWorld();const cameraKey=[...camera.matrixWorld.elements,...camera.projectionMatrix.elements,viewportHeight,modelRevision],frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)),sphere=new THREE.Sphere(),dummy=new THREE.Object3D();
  for(let i=records.length-1;i>=0;i--){const record=records[i];if(!record.meshes.far[0].parent){records.splice(i,1);continue;}if(!record.group.visible){record.lodKey=null;continue;}
   record.group.updateWorldMatrix(true,false);const key=[...cameraKey,...record.group.matrixWorld.elements];let bins=record.lodBins;
   if(sameLODValues(record.lodKey,key)){lodStats.reused++;}
   else{
    lodStats.passes++;record.lodKey=key;
    const visible=topVisibleLOD(record.subset,record.capacity,item=>{sphere.center.set(...item.p).applyMatrix4(record.group.matrixWorld);sphere.radius=Math.hypot(...item.s)/2;const distance=camera.position.distanceTo(sphere.center),pixels=projectedDiameter(sphere.radius,distance,camera.fov,viewportHeight);return pixels>=2&&frustum.intersectsSphere(sphere)?pixels:-Infinity;},lodStats);
    bins=record.lodBins={near:[],mid:[],far:[]};const allocated={near:0,mid:0};
    for(const entry of visible){let level=detailLevel(entry.pixels,entry.item.detailLevel);entry.item.detailLevel=level;
     if(level==='near'&&allocated.near>=(['trees','traditionalBuildings'].includes(record.kind)?4:12))level='mid';
     if(level==='mid'&&allocated.mid>=(record.kind==='traditionalBuildings'?8:record.kind==='trees'?12:24))level='far';
     if(level!=='far')allocated[level]++;request(record.model,level);bins[record.model.levels[level]?level:'far'].push(entry.item);}
    for(const level of ['near','mid','far']){const meshes=bins[level].length?meshesFor(record,level):record.meshes[level];if(!meshes)continue;for(const mesh of meshes){mesh.count=bins[level].length;mesh.visible=mesh.count>0;}
     bins[level].forEach((item,index)=>{if(item.matrix)dummy.matrix.fromArray(item.matrix);else{dummy.position.set(...item.p);dummy.scale.set(...item.s);dummy.rotation.set(0,item.r??0,0);dummy.updateMatrix();}for(const mesh of meshes){mesh.setMatrixAt(index,dummy.matrix);lodStats.matrixWrites++;}});for(const mesh of meshes)mesh.instanceMatrix.needsUpdate=true;
    }
   }
   // Playback and flashing colors remain live even when geometric LOD is unchanged.
   if(record.kind==='signals')for(const level of ['near','mid','far']){const meshes=record.meshes[level];if(!meshes)continue;let changed=false;for(const mesh of meshes)if(mesh.userData.signalColor){const color=mesh.userData.signalColor,states=bins[level].map(item=>Boolean(trafficLightState(item.signal??{})[color]));if(sameLODValues(mesh.userData.signalStates,states))continue;mesh.userData.signalStates=states;for(let index=0;index<states.length;index++){mesh.setColorAt(index,new THREE.Color(states[index]?({red:0xff1508,yellow:0xffba00,green:0x00ee66})[color]:({red:0x321008,yellow:0x302309,green:0x09331b})[color]));lodStats.signalColorWrites++;}if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;changed=true;}if(changed)record.lastColorUpdate=performance.now();}
  }

 }};
}




