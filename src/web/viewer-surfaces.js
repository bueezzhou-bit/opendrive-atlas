import * as THREE from 'three';
export function surfaceMaterial(name,color,renderer){
  const loader=new THREE.TextureLoader(),textures={};
  for(const [slot,type] of [['map','diff'],['normalMap','nor_gl'],['roughnessMap','rough']]){
    const t=loader.load(`/assets/surfaces/${name}_${type}.jpg`);
    t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(16,renderer.capabilities.getMaxAnisotropy());
    if(slot==='map')t.colorSpace=THREE.SRGBColorSpace;textures[slot]=t;
  }
  const material=new THREE.MeshStandardMaterial({color,roughness:1,normalScale:new THREE.Vector2(.15,.15),...textures,side:THREE.DoubleSide});
  const road=name==='asphalt_02';
  material.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP
    vec4 texel = texture2D(map, vMapUv);
    ${road?'diffuseColor.rgb *= vec3(0.75) + texel.rgb * 0.9;':'diffuseColor.rgb *= mix(vec3(1.0), texel.rgb * 1.5, 0.65 * (1.0 - smoothstep(100.0, 550.0, length(vViewPosition))));'}
    #endif`);};
  material.customProgramCacheKey=()=>road?'road-surface':'ground-surface';
  return material;
}
export function surfaceUV(geometry,metres){
 const p=geometry.attributes.position,uv=new Float32Array(p.count*2);
 for(let i=0;i<p.count;i++){uv[i*2]=p.getX(i)/metres;uv[i*2+1]=p.getZ(i)/metres;}
 geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
}
