import * as THREE from 'three';
export function surfaceWeatherUniforms(){return {wetness:{value:0},puddles:{value:0},snow:{value:0},time:{value:0},reflectionMap:{value:null},reflectionMatrix:{value:new THREE.Matrix4()},reflectionEnabled:{value:0},planeHeight:{value:0}};}

const surfaceShader=/* glsl */`
uniform float atlasWetness,atlasPuddles,atlasSnow,atlasTime,atlasReflectionEnabled,atlasPlaneHeight;
uniform sampler2D atlasReflectionMap;
uniform mat4 atlasReflectionMatrix;
varying vec3 atlasWorldPosition;
float atlasSurfaceHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float atlasSurfaceNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(atlasSurfaceHash(i),atlasSurfaceHash(i+vec2(1,0)),f.x),mix(atlasSurfaceHash(i+vec2(0,1)),atlasSurfaceHash(i+vec2(1)),f.x),f.y);}
`;
export function surfaceMaterial(name,color,renderer){
  const loader=new THREE.TextureLoader(),textures=new Set();let disposed=false;
  const material=new THREE.MeshStandardMaterial({color,roughness:1,normalScale:new THREE.Vector2(.15,.15),side:THREE.DoubleSide});
  material.userData.surfaceTextures={};
  material.addEventListener('dispose',()=>{disposed=true;for(const texture of textures)texture.dispose();textures.clear();});
  for(const [slot,type] of [['map','diff'],['normalMap','nor_gl'],['roughnessMap','rough']]){
    const url=`/assets/surfaces/${name}_${type}.jpg`,state={url,status:'loading'};material.userData.surfaceTextures[slot]=state;
    // An empty normal sampler is black, not a neutral normal: never bind it before decoding succeeds.
    const t=loader.load(url,loaded=>{if(disposed){loaded.dispose();return;}state.status='loaded';material[slot]=loaded;material.needsUpdate=true;},undefined,()=>{state.status='failed';textures.delete(t);t.dispose();});
    t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(16,renderer.capabilities.getMaxAnisotropy());
    if(slot==='map')t.colorSpace=THREE.SRGBColorSpace;textures.add(t);
  }
  const road=name==='asphalt_02';
  material.onBeforeCompile=shader=>{const weather=material.userData.weatherUniforms??surfaceWeatherUniforms();for(const [key,value]of Object.entries(weather))shader.uniforms['atlas'+key[0].toUpperCase()+key.slice(1)]=value;
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 atlasWorldPosition;').replace('#include <begin_vertex>','#include <begin_vertex>\natlasWorldPosition=(modelMatrix*vec4(transformed,1.0)).xyz;');
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+surfaceShader).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor=mix(roughnessFactor,${road?'.38':'.65'},atlasWetness);
    roughnessFactor=mix(roughnessFactor,.045,atlasWaterMask);
    roughnessFactor=mix(roughnessFactor,.96,atlasSnowMask);`);
   shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP
    vec4 texel = texture2D(map, vMapUv);
    ${road?'diffuseColor.rgb *= vec3(0.75) + texel.rgb * 0.9;':'diffuseColor.rgb *= mix(vec3(1.0), texel.rgb * 1.5, 0.65 * (1.0 - smoothstep(100.0, 550.0, length(vViewPosition))));'}
    #endif
    vec3 atlasGeometricNormal=normalize(cross(dFdx(atlasWorldPosition),dFdy(atlasWorldPosition)));
    float atlasUp=smoothstep(.65,.98,abs(atlasGeometricNormal.y));
    float atlasPatch=.7*atlasSurfaceNoise(atlasWorldPosition.xz*.28)+.3*atlasSurfaceNoise(atlasWorldPosition.xz*.9);
    float atlasWaterMask=smoothstep(1.0-atlasPuddles*.78,1.12-atlasPuddles*.78,atlasPatch)*atlasUp*${road?'1.0':'.35'};
    float atlasSnowMask=smoothstep(1.02-atlasSnow*1.25,1.18-atlasSnow*1.25,atlasPatch)*atlasUp;
    diffuseColor.rgb*=mix(1.0,${road?'.68':'.82'},atlasWetness);`);
   // Road vertex colors describe dry asphalt; snow must replace them after color multiplication.
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.86,.91)*( .94+.06*atlasSurfaceNoise(atlasWorldPosition.xz*38.0)),atlasSnowMask);`);
   shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    vec3 atlasSmoothNormal=normalize(vNormal);
    normal=normalize(mix(normal,atlasSmoothNormal,atlasWaterMask*.97));`);
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec4 atlasReflectionUV=atlasReflectionMatrix*vec4(atlasWorldPosition,1.0);
    if(atlasReflectionEnabled>.5&&atlasReflectionUV.w>0.0&&abs(atlasWorldPosition.y-atlasPlaneHeight)<.14){
     vec2 reflectionUV=atlasReflectionUV.xy/atlasReflectionUV.w;
     reflectionUV+=vec2(sin(atlasWorldPosition.z*18.0+atlasTime*4.0),cos(atlasWorldPosition.x*17.0+atlasTime*3.0))*.0007*atlasWetness;
     if(all(greaterThan(reflectionUV,vec2(.002)))&&all(lessThan(reflectionUV,vec2(.998)))){
      float fresnel=.035+.72*pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),5.0);
      outgoingLight=mix(outgoingLight,texture2D(atlasReflectionMap,reflectionUV).rgb,atlasWaterMask*fresnel);
     }
    }
    #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>road?'road-weather-surface-v2':'ground-weather-surface-v2';
  return material;
}
export function surfaceUV(geometry,metres){
 const p=geometry.attributes.position,uv=new Float32Array(p.count*2);
 for(let i=0;i<p.count;i++){uv[i*2]=p.getX(i)/metres;uv[i*2+1]=p.getZ(i)/metres;}
 geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
}
