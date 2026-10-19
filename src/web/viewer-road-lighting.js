import * as THREE from 'three';
/** Bounded, camera-local lights. No per-lamp shadow maps on large road networks. */
export function createRoadLighting(scene){
 const group=new THREE.Group();group.name='road-light-pool';scene.add(group);
 const pool=Array.from({length:8},()=>{
  const light=new THREE.SpotLight(0xffead2,0,45,Math.PI*.32,.7,2);
  light.castShadow=false;group.add(light,light.target);return light;
 });
 let fixtures=[],mode='day';
 return {
  setMode(value){mode=value;},
  setFixtures(items){fixtures=items.flatMap(item=>{
   const reach=[1.97,2.67,1.27,0][item.variant],a=item.r,base=item.anchor;
   return (item.variant===1?[1,-1]:[1]).map(sign=>({height:item.height,power:sign===1?1:.4,p:new THREE.Vector3(base[0]+Math.cos(a)*reach*sign,base[1]+item.height-.16,base[2]-Math.sin(a)*reach*sign),target:new THREE.Vector3(base[0]+Math.cos(a)*(reach+item.height*.6)*sign,base[1],base[2]-Math.sin(a)*(reach+item.height*.6)*sign)}));
  });},
  update(camera,visible){
   const strength=mode==='night'?1:mode==='sunset'?.18:0;
   group.visible=visible&&strength>0;
   if(!group.visible)return;
   const nearby=fixtures.map(f=>({f,d:f.p.distanceToSquared(camera.position)})).filter(x=>x.d<200*200).sort((a,b)=>a.d-b.d).slice(0,pool.length);
   pool.forEach((light,i)=>{const entry=nearby[i];light.intensity=entry?strength*entry.f.height**2*3.5*entry.f.power:0;if(entry){light.position.copy(entry.f.p);light.target.position.copy(entry.f.target);light.distance=entry.f.height*3.5;}});
  }
 };
}
