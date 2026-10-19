// Sample in world space so independently aligned GIS and terrain layers agree.
export function drapeBuildings(THREE,data,gis,terrain){
  terrain.updateMatrixWorld(true);gis.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(terrain),ray=new THREE.Raycaster();
  return {...data,buildings:data.buildings.map(b=>{
    const ring=b.rings[0];if(!ring?.length)return b;
    const x=ring.reduce((v,p)=>v+p[0],0)/ring.length,z=ring.reduce((v,p)=>v+p[1],0)/ring.length;
    const world=gis.localToWorld(new THREE.Vector3(x,b.base,z));
    ray.set(new THREE.Vector3(world.x,box.max.y+100,world.z),new THREE.Vector3(0,-1,0));
    const hit=ray.intersectObjects(terrain.children,true)[0];
    if(!hit)return b;
    return {...b,base:gis.worldToLocal(hit.point.clone()).y};
  })};
}
