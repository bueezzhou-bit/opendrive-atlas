import * as THREE from 'three';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
/** Local photographic HDR panoramas. A serial guard prevents stale preset loads. */
export function createSky(scene,renderer,onDirection=()=>{}){
 const cache=new Map(),pending=new Map(),pmrem=new THREE.PMREMGenerator(renderer);let serial=0;
 const material=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,depthTest:false,uniforms:{panorama:{value:null},intensity:{value:1},tint:{value:new THREE.Color(1,1,1)},yaw:{value:0}},vertexShader:'varying vec3 direction; void main(){direction=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.0); gl_Position=p.xyww;}',fragmentShader:`uniform sampler2D panorama; uniform float intensity; uniform vec3 tint; uniform float yaw; varying vec3 direction;
 void main(){vec3 d=normalize(direction); vec2 uv=vec2(atan(d.z,d.x)*0.159154943091895+0.5,asin(max(0.015,d.y))*0.318309886183791+0.5);
 uv.x=fract(uv.x+yaw); vec3 horizon=(texture2D(panorama,vec2(0.125,0.51)).rgb+texture2D(panorama,vec2(0.375,0.51)).rgb+texture2D(panorama,vec2(0.625,0.51)).rgb+texture2D(panorama,vec2(0.875,0.51)).rgb)*0.25;
 vec3 sky=mix(horizon,texture2D(panorama,uv).rgb,smoothstep(-0.08,0.025,d.y));gl_FragColor=vec4(sky*intensity*tint,1.0);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
 // Pure-sky panoramas may mirror the sky below the horizon; never expose that underside around a finite map.
 const dome=new THREE.Mesh(new THREE.SphereGeometry(1,32,16),material);dome.frustumCulled=false;dome.renderOrder=-1000;dome.visible=false;scene.add(dome);
 const directions={day:[.4,.75,.35],dawn:[-.8,.15,-.3],sunset:[0,.11,-1],night:[-.4,.65,.3]};
 const files={day:'day.hdr',dawn:'dawn-4k.hdr',sunset:'sunset-4k.hdr',night:'night-clouds-4k.hdr'};
 function load(mode){if(cache.has(mode))return Promise.resolve(cache.get(mode));if(pending.has(mode))return pending.get(mode);
  const promise=new RGBELoader().loadAsync('/assets/skies/'+files[mode]).then(texture=>{texture.mapping=THREE.EquirectangularReflectionMapping;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearFilter;const environment=pmrem.fromEquirectangular(texture);const result={texture,environment};cache.set(mode,result);pending.delete(mode);return result;}).catch(error=>{pending.delete(mode);throw error;});pending.set(mode,promise);return promise;
 }
 return {update(){},set(mode){if(!Object.hasOwn(directions,mode))mode='day';const token=++serial,direction=new THREE.Vector3(...directions[mode]).normalize(),status=document.getElementById('skyStatus');if(status)status.textContent='正在加载实拍天空…';
  dome.visible=false;
  load(mode).then(({texture,environment})=>{if(token!==serial)return;material.uniforms.panorama.value=texture;material.uniforms.intensity.value=mode==='night'?.035:mode==='sunset'?.35:mode==='dawn'?.7:1;material.uniforms.tint.value.setRGB(...(mode==='night'?[.38,.55,.86]:mode==='sunset'?[1,.66,.48]:[1,1,1]));material.uniforms.yaw.value=mode==='sunset'?.35:0;dome.visible=true;scene.environment=environment.texture;scene.environmentIntensity=mode==='night'?.06:mode==='sunset'?.25:.45;onDirection(direction);if(status)status.textContent='实拍 HDR 天空 · '+({day:'晴天',dawn:'清晨',sunset:'黄昏',night:'云层夜景（暮色摄影调色）'}[mode])+' · Poly Haven CC0';}).catch(()=>{if(token===serial&&status)status.textContent='实拍天空加载失败，请重新选择光照重试。';});return direction;
 }};
}

