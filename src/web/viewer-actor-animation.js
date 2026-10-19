import * as THREE from 'three';
import {createActorLocomotion} from '/domain/actor-locomotion.js';

function footSampler(model,parent){
 const vertices=[],inverse=new THREE.Matrix4(),point=new THREE.Vector3();
 const matrices=()=>{parent.updateMatrixWorld(true);inverse.copy(parent.matrixWorld).invert();model.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.update();});};
 const local=(mesh,index)=>mesh.getVertexPosition(index,point).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
 matrices();model.traverse(mesh=>{if(!mesh.isSkinnedMesh)return;for(let index=0;index<mesh.geometry.attributes.position.count;index++){const p=local(mesh,index);vertices.push({mesh,index,x:p.x,y:p.y,z:p.z});}});
 if(!vertices.length)return ()=>[];
 let low=Infinity,high=-Infinity,left=Infinity,right=-Infinity;for(const v of vertices){low=Math.min(low,v.y);high=Math.max(high,v.y);left=Math.min(left,v.x);right=Math.max(right,v.x);}const center=(left+right)/2,depth=Math.max(.04,(high-low)*.08),sole=vertices.filter(v=>v.y<low+depth),selected=[];
 // Sole support extrema cover heel/toe roll as well as a flat stance, without skinning the whole character each frame.
 for(const side of [-1,1]){const foot=sole.filter(v=>(v.x<center?-1:1)===side);if(!foot.length)continue;const minX=Math.min(...foot.map(v=>v.x)),minZ=Math.min(...foot.map(v=>v.z)),width=Math.max(.001,Math.max(...foot.map(v=>v.x))-minX),length=Math.max(.001,Math.max(...foot.map(v=>v.z))-minZ),bins=new Map();for(const v of foot){const cell=Math.min(3,Math.floor((v.x-minX)/width*4))+','+Math.min(7,Math.floor((v.z-minZ)/length*8));for(const dx of [-2,0,2])for(const dz of [-2,0,2]){const key=cell+','+dx+','+dz,score=v.y+dx*v.x+dz*v.z;if(!bins.has(key)||score<bins.get(key).score)bins.set(key,{vertex:v,score});}}selected.push([...new Set([...bins.values()].map(entry=>entry.vertex))]);}
 return ()=>{matrices();return selected.map(foot=>{const contact=new THREE.Vector3(0,Infinity,0);for(const v of foot){const p=local(v.mesh,v.index);if(p.y<contact.y)contact.copy(p);}return contact;});};
}

/** Each instance owns its mixer and gait clock; paused previews do not advance either. */
export function setupActorAnimation(model,clips,kind,parent,{gaitCycles=1}={}){
 const mixer=clips.length?new THREE.AnimationMixer(model):null,motion=createActorLocomotion(kind),tracks=new Map(),find=pattern=>clips.find(c=>pattern.test(c.name));
 const choose=kind==='pedestrian'?{idle:find(/idle|stand/i),walk:find(/walk/i)??clips[0],run:find(/run|jog/i)}:kind==='bicycle'?{ride:find(/ride|pedal|cycle/i)??clips[0]}:{idle:find(/idle|ride/i)??clips[0]};
 if(kind==='pedestrian'&&(!choose.idle||!choose.walk||!choose.run))throw Error('人物资源缺少站立、步行或奔跑动作，请检查完整模型资源');
 for(const [key,clip]of Object.entries(choose))if(clip&&mixer){const action=mixer.clipAction(clip);action.play();tracks.set(key,{action,clip});}
 // Evaluate the reference stance before choosing sole vertices.
 for(const [key,{action}]of tracks)action.setEffectiveWeight(key==='idle'||!choose.idle&&key==='walk'?1:0);mixer?.update(0);
 const contacts=kind==='pedestrian'?footSampler(model,parent):()=>[];
 let current=motion.step(0,0);
 return {mixer,animate(speed,dt,options={}){current=motion.step(speed,dt,options);for(const [key,{action,clip}]of tracks){const repeats=kind==='pedestrian'&&['walk','run'].includes(key)?gaitCycles:1,phase=current.phase[key]*(key==='ride'?clip.duration:1)/repeats;action.time=phase%Math.max(.001,clip.duration);action.setEffectiveWeight(current.weights[key]);}mixer?.update(0);return {motion:current,groundContacts:contacts()};},inspect:()=>({gait:current.gait,speed:current.speed,weights:{...current.weights},phase:{...current.phase},gaitCycles,clips:Object.fromEntries([...tracks].map(([key,v])=>[key,v.clip.name]))})};
}
