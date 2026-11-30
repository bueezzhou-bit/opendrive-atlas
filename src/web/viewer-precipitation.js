import * as THREE from 'three';
import {windVector} from '/domain/viewer-weather.js';
/** A fixed GPU particle budget; no CPU position updates and no downloaded textures. */
export function createPrecipitation(scene){
 const base=new THREE.PlaneGeometry(1,1),geometry=new THREE.InstancedBufferGeometry();geometry.index=base.index;for(const [key,value]of Object.entries(base.attributes))geometry.setAttribute(key,value);const seeds=new Float32Array(4000*3);let seed=63821;for(let i=0;i<seeds.length;i++){seed=(1664525*seed+1013904223)>>>0;seeds[i]=seed/4294967296;}geometry.setAttribute('aSeed',new THREE.InstancedBufferAttribute(seeds,3));geometry.instanceCount=0;
 const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,fog:true,uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),uTime:{value:0},uSnow:{value:0},uOpacity:{value:0},uAnchor:{value:new THREE.Vector3()},uWind:{value:new THREE.Vector2()}},vertexShader:`
  attribute vec3 aSeed;uniform float uTime;uniform float uSnow;uniform vec3 uAnchor;uniform vec2 uWind;varying vec2 vUv;varying float vAlpha;
  #include <common>
  #include <logdepthbuf_pars_vertex>
  #include <fog_pars_vertex>
  void main(){vUv=uv;float speed=mix(24.0,2.0,uSnow);float phase=mod(aSeed.y*60.0-uTime*speed,60.0);vec3 p=vec3((aSeed.x-.5)*130.0,phase,(aSeed.z-.5)*130.0);p.xz+=uWind*(60.0-phase)/speed;if(uSnow>.5)p.xz+=vec2(sin(uTime+aSeed.x*50.0),cos(uTime*.7+aSeed.z*40.0))*.8;p.xz=mod(p.xz+65.0,130.0)-65.0;p+=uAnchor;vec4 mvPosition=viewMatrix*vec4(p,1.0);mvPosition.xy+=position.xy*mix(vec2(.035,1.5),vec2(.14),uSnow)*( .75+aSeed.y*.6);gl_Position=projectionMatrix*mvPosition;vAlpha=smoothstep(1.0,5.0,-mvPosition.z)*(1.0-smoothstep(50.0,100.0,-mvPosition.z));
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
  }`,fragmentShader:`
  uniform float uSnow;uniform float uOpacity;varying vec2 vUv;varying float vAlpha;
  #include <logdepthbuf_pars_fragment>
  #include <fog_pars_fragment>
  void main(){
  #include <logdepthbuf_fragment>
  float shape=mix((1.0-abs(vUv.x-.5)*2.0)*sin(vUv.y*3.14159),1.0-smoothstep(.2,.5,length(vUv-.5)),uSnow);float alpha=shape*vAlpha*uOpacity;if(alpha<.015)discard;gl_FragColor=vec4(mix(vec3(.6,.74,.88),vec3(.95,.98,1.0),uSnow),alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
  }`});
 const particles=new THREE.Mesh(geometry,material);particles.frustumCulled=false;particles.name='CameraLocalPrecipitation';particles.renderOrder=3;scene.add(particles);let enabled=false;
 return {configure(settings,profile){enabled=['rain','snow'].includes(settings.weather)&&profile.particles>0&&settings.precipitation>0;geometry.instanceCount=enabled?Math.round(profile.particles*(.15+.85*settings.precipitation)):0;material.uniforms.uSnow.value=settings.weather==='snow'?1:0;material.uniforms.uOpacity.value=settings.weather==='snow'?.8:.28;material.uniforms.uWind.value.fromArray(windVector(settings.windDirection)).multiplyScalar(settings.windSpeed*.5);},update(camera,target,time){particles.visible=enabled&&camera.position.y-target.y<150;material.uniforms.uAnchor.value.set(camera.position.x,target.y,camera.position.z);material.uniforms.uTime.value=time/1000;},inspect:()=>({instances:geometry.instanceCount,visible:particles.visible}),dispose(){scene.remove(particles);geometry.dispose();material.dispose();}};
}
