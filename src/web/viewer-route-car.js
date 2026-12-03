import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {loadBundledGLTF} from './viewer-model-loader.js';
import {routeCarFile} from '/domain/bundled-assets.js';
let sourcePromise;
function batchStaticMeshes(root,owned){
 root.updateWorldMatrix(true,true);const inverse=root.matrixWorld.clone().invert(),groups=new Map();
 root.traverse(o=>{if(!o.isMesh||o.isSkinnedMesh||o.children.length||Array.isArray(o.material)||!o.visible)return;
  const signature=o.material.uuid+':'+Boolean(o.geometry.index)+':'+Object.entries(o.geometry.attributes).sort().map(([k,a])=>k+'/'+a.itemSize+'/'+a.normalized+'/'+a.array.constructor.name).join(',');
  if(!groups.has(signature))groups.set(signature,[]);groups.get(signature).push(o);
 });
 for(const meshes of groups.values()){if(meshes.length<2)continue;const geometries=meshes.map(o=>o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse,o.matrixWorld))),merged=mergeGeometries(geometries);for(const g of geometries)g.dispose();if(!merged)continue;
  owned.push(merged);const mesh=new THREE.Mesh(merged,meshes[0].material);mesh.receiveShadow=true;root.add(mesh);for(const o of meshes)o.removeFromParent();
 }
}
export async function loadRouteCar(car,{length=4.694}={}){
 const owned=[];
 sourcePromise??=loadBundledGLTF('/assets/'+routeCarFile).catch(error=>{sourcePromise=null;throw error;});
 const model=(await sourcePromise).scene.clone(true);
 const names=['WheelFrontL','WheelFrontR','WheelRearL','WheelRearR'],wheels=names.map(name=>model.getObjectByName(name));if(wheels.some(w=>!w))throw Error('车型素材缺少独立四轮节点');
 model.updateMatrixWorld(true);const centers=wheels.map(w=>new THREE.Box3().setFromObject(w,true).getCenter(new THREE.Vector3())),front=centers[0].clone().add(centers[1]).multiplyScalar(.5),rear=centers[2].clone().add(centers[3]).multiplyScalar(.5),direction=front.sub(rear),wrapper=new THREE.Group();wrapper.add(model);wrapper.rotation.y=-Math.atan2(direction.x,direction.z);wrapper.updateMatrixWorld(true);
 const sourceSize=new THREE.Box3().setFromObject(wrapper,true).getSize(new THREE.Vector3()),factor=(Number.isFinite(length)&&length>.5?length:4.694)/sourceSize.z;wrapper.scale.setScalar(factor);wrapper.updateMatrixWorld(true);
 const boxes=wheels.map(w=>new THREE.Box3().setFromObject(w,true)),middle=boxes.reduce((v,b)=>v.add(b.getCenter(new THREE.Vector3())),new THREE.Vector3()).multiplyScalar(.25),bottom=Math.min(...boxes.map(b=>b.min.y));wrapper.position.set(-middle.x,-bottom,-middle.z);car.add(wrapper);car.updateMatrixWorld(true);
 const layout=wheels.map((wheel,i)=>{const box=new THREE.Box3().setFromObject(wheel,true),center=box.getCenter(new THREE.Vector3()),pivot=new THREE.Group(),spin=new THREE.Group();pivot.name=names[i];wheel.name=names[i]+'Mesh';pivot.position.copy(center);pivot.add(spin);car.add(pivot);spin.attach(wheel);return {name:names[i],front:i<2,pivot,spin,base:center.clone(),radius:(box.max.y-box.min.y)/2,contact:new THREE.Vector3(center.x,box.min.y,center.z),steer:0};});
 for(const [i,name] of ['hub_lf','hub_rf','hub_lb','hub_rb'].entries()){const hub=model.getObjectByName(name);if(hub)layout[i].pivot.attach(hub);}
 let brake=0;const brakeMaterials=new Set(),glass=new Map();car.traverse(o=>{if(!o.isMesh)return;o.castShadow=false;o.receiveShadow=true;let m=o.material;const rearCover=/tembus_red/.test(m.name)&&new THREE.Box3().setFromObject(o,true).getCenter(new THREE.Vector3()).z<-.5;if(rearCover||/breaklight|rear_light/.test(m.name)){m=m.clone();owned.push(m);o.material=m;m.emissiveMap=null;m.toneMapped=false;if(rearCover){m.depthWrite=false;m.userData.lensOpacity=m.opacity;}brakeMaterials.add(m);}if(m.transmission>0){if(!glass.has(m.uuid))glass.set(m.uuid,new THREE.MeshStandardMaterial({name:m.name,color:m.color,map:m.map,normalMap:m.normalMap,transparent:true,opacity:.35,metalness:.1,roughness:.15,depthWrite:false}));o.material=glass.get(m.uuid);}});
 batchStaticMeshes(model,owned);for(const wheel of wheels)batchStaticMeshes(wheel,owned);owned.push(...glass.values());
 const modelBounds=new THREE.Box3().setFromObject(wrapper,true);for(const w of layout)modelBounds.union(new THREE.Box3().setFromObject(w.pivot,true));const wheelbase=Math.abs(layout[0].base.z-layout[2].base.z);
 return {kind:'sedan',owned,layout,wheelbase,bounds:modelBounds.getSize(new THREE.Vector3()).toArray(),source:'Tesla Model 3 · Ameer Studio · CC BY 4.0',inspectBrake:()=>({on:brake>0,materials:brakeMaterials.size}),setBrake(value){brake=Math.max(0,Math.min(1,Number(value)||0));for(const m of brakeMaterials){m.emissive.setRGB(1,.008,.002);m.emissiveIntensity=brake*2.5;if(m.userData.lensOpacity!==undefined)m.opacity=brake?.97:m.userData.lensOpacity;}}};
}
