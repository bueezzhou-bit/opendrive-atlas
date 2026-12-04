import * as THREE from 'three';
import { furnitureKind, furnitureOmission, dimension } from '/domain/road-furniture.js';

/** Batch locally generated model parts by material and shape, independently per source layer. */
export function drawFurniture(group,sources,near,limit=10000,grounded=true) {
  const batches=new Map(),stats={sources:0,instances:0,detailed:0,fallback:0,omitted:0,truncated:0,unsupported:0};
  const metal=0x98a5ad,dark=0x242c32;
  function part(shape,color,p,size,rotation){
    const key=shape+':'+color;
    if(!batches.has(key))batches.set(key,{shape,color,items:[]});
    batches.get(key).items.push({p,size,rotation});
  }
  function model(o){
    const kind=furnitureKind(o),h=dimension(o.height,kind==='light'?1.1:1),w=dimension(o.width,kind==='light'?.4:.8);
    const l=dimension(o.length,.15),yaw=Number(o.heading)||0,z=Number(o.zOffset)||0;
    const base=[o.p[0],(grounded&&Number.isFinite(o.groundY)?o.groundY:o.p[1])+z,o.p[2]],q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw);
    const add=(shape,color,x,y,z,sx,sy,sz)=>{
      const p=new THREE.Vector3(x,y,z).applyQuaternion(q).add(new THREE.Vector3(...base));
      part(shape,color,p.toArray(),[sx,sy,sz],q);
    };
    if(o.end){
      const end=[o.end.p[0],(grounded&&Number.isFinite(o.end.groundY)?o.end.groundY:o.end.p[1])+Number(o.end.zOffset||0),o.end.p[2]],eh=dimension(o.end.height,h);
      const beam=(fraction,thickness)=>{
        const a=new THREE.Vector3(...base),b=new THREE.Vector3(...end);a.y+=h*fraction;b.y+=eh*fraction;
        const vector=b.clone().sub(a),length=vector.length();
        if(length>0)part('box',metal,a.add(b).multiplyScalar(.5).toArray(),[length,thickness,dimension(o.width,.12)],new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1,0,0),vector.normalize()));
      };
      if(kind==='guardrail'||(kind==='barrier'&&w<.5)){
        beam(.65,Math.max(.04,h*.18));beam(.85,Math.max(.04,h*.18));
        add('box',metal,0,h/2,0,.1,h,.1);
        add('box',0xd5d6cd,0,h*.83,.08,.07,.1,.03);
      }else beam(.5,h);
    }else if(kind==='guardrail'){
      const length=dimension(o.length,3);
      add('box',metal,0,h*.65,0,length,h*.18,Math.min(w,.18));
      add('box',metal,0,h*.85,0,length,h*.18,Math.min(w,.18));
      for(const x of [-length*.4,length*.4])add('box',metal,x,h/2,0,.1,h,.1);
    }else if(kind==='sign'){
      add('box',metal,0,h/2,0,.09,h,w);
      add('box',0xe0e4df,.051,h/2,0,.02,h*.96,w*.96);
      add('box',0x326383,.065,h/2,0,.012,h*.86,w*.88);
      for(const y of [.25,.75])add('box',dark,-.07,h*y,0,.05,.045,w*.8);
    }else if(kind==='light'){
      add('box',dark,0,h/2,0,.25,h,w);
      for(const [i,color] of [0x612b2c,0x72602c,0x244c3c].entries()){
        const y=h*(.8-i*.3),r=Math.min(w*.36,h*.12);
        add('lens',0x10171b,.14,y,0,.03,r*2.2,r*2.2);
        add('lens',color,.161,y,0,.025,r*1.8,r*1.8);
        add('box',dark,.24,y+r,0,.2,.035,r*2.3);
      }
      add('box',metal,-.16,h*.5,0,.07,h*.7,.08);
    }else if(kind==='cone'){
      add('box',dark,0,h*.035,0,w,h*.07,l);
      add('cone',0xe98723,0,h*.52,0,w*.7,h*.96,l*.7);
    }else if(kind==='garageBeam'){
      add('box',0xb4b2a7,0,h/2,0,l,h,w);
    }else if(kind==='garageColumn'){
      add('box',0xb4b2a7,0,h/2,0,l,h,w);
      add('box',0x333c40,0,.45,0,l+.012,.9,w+.012);
      add('box',0xf3c44d,0,.69,0,l+.016,.15,w+.016);
    }else if(kind==='pole'){
      const diameter=dimension(Number(o.radius)*2,Math.max(.1,Math.min(w,l)));
      add('cylinder',metal,0,h/2,0,diameter,h,diameter);
      add('box',dark,0,.04,0,diameter*1.8,.08,diameter*1.8);
    }
    stats.instances++;if(kind==='unknown')stats.fallback++;else stats.detailed++;
  }
  for(const source of sources){
    const repeat=source.renderRepeat;
    if(repeat?.truncated)stats.truncated++;
    if(repeat?.unsupported)stats.unsupported++;
    const placements=repeat&&(repeat.placements.length||repeat.truncated)?repeat.placements:[source];let shown=false,omitted=false;
    for(const o of placements){
      if(!near(o.p)&&!(o.end&&near(o.end.p)))continue;
      if(furnitureOmission(o)){omitted=true;continue;}
      if(stats.instances>=limit){stats.truncated++;break;}
      model(o);shown=true;
    }
    if(shown)stats.sources++;
    if(omitted)stats.omitted++;
  }
  for(const {shape,color,items} of batches.values()){
    const geometry=shape==='box'?new THREE.BoxGeometry(1,1,1):new THREE.CylinderGeometry(shape==='cone'?.05:.5,.5,1,24);
    if(shape==='lens'){geometry.rotateZ(-Math.PI/2);}
    const mesh=new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.55,metalness:color===metal?.55:0}),items.length);
    const matrix=new THREE.Matrix4();items.forEach((item,i)=>{matrix.compose(new THREE.Vector3(...item.p),item.rotation,new THREE.Vector3(...item.size));mesh.setMatrixAt(i,matrix);});
    mesh.computeBoundingSphere();mesh.receiveShadow=true;mesh.userData.furniture=true;group.add(mesh);
  }
  return stats;
}
