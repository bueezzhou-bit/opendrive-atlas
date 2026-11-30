import * as THREE from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';

/** One bounded local plane; sloped/dense maps retain the environment-map fallback. */
export function createPuddleReflections({scene,renderer,camera,controls,surfaceAt,uniforms}){
 const fallback=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1);fallback.needsUpdate=true;uniforms.reflectionMap.value=fallback;
 const captureCamera=new THREE.PerspectiveCamera(),inverse=new THREE.Matrix4();let reflector=null,size=0,captures=0,lastCapture=-Infinity,lastSignature='',reason='display-profile',dirty=true,settings=null,profile=null,dense=false;
 function release(){uniforms.reflectionEnabled.value=0;uniforms.reflectionMap.value=fallback;if(reflector){reflector.geometry.dispose();reflector.dispose();reflector=null;}size=0;lastSignature='';}
 return {
  configure(values,budget,isDense){settings=values;profile=budget;dense=isDense;dirty=true;if(!budget.puddleReflectionSize||values.puddles<.015||isDense)release();},
  invalidate(){dirty=true;},
  update(time,effectTime){
   if(!profile?.puddleReflectionSize||dense||settings.puddles<.015){reason=dense?'dense-map':!profile?.puddleReflectionSize?'display-profile':'dry-surface';return;}
   const p=controls.target.toArray(),hit=surfaceAt(p);if(hit?.status!=='inside'||!Number.isFinite(hit.height)){reason='no-local-road-plane';release();return;}
   const height=hit.height+.015;if(camera.position.y-height<.1||camera.position.y-height>80){reason='camera-height';release();return;}
   for(const [dx,dz]of [[2,0],[-2,0],[0,2],[0,-2]]){const sample=surfaceAt([p[0]+dx,p[1],p[2]+dz]);if(sample?.status==='inside'&&Math.abs(sample.height-hit.height)>.08){reason='sloped-road';release();return;}}
   if(!reflector){size=profile.puddleReflectionSize;reflector=new Reflector(new THREE.PlaneGeometry(1,1),{textureWidth:size,textureHeight:size,clipBias:.003,multisample:0});reflector.rotation.x=-Math.PI/2;dirty=true;}
   const signature=[...camera.position.toArray().map(v=>v.toFixed(4)),...camera.quaternion.toArray().map(v=>v.toFixed(5)),height.toFixed(4),effectTime].join(':');if(time-lastCapture<200||(!dirty&&signature===lastSignature))return;
   reflector.position.set(0,height,0);reflector.updateMatrixWorld(true);camera.updateMatrixWorld();captureCamera.copy(camera,false);captureCamera.far=Math.min(camera.far,220);captureCamera.updateProjectionMatrix();captureCamera.updateMatrixWorld();
   const target=renderer.getRenderTarget(),xr=renderer.xr.enabled,shadowAuto=renderer.shadowMap.autoUpdate,precipitation=scene.getObjectByName('CameraLocalPrecipitation'),wasVisible=precipitation?.visible,sky=scene.getObjectByName('ProceduralAtmosphere'),skyPosition=sky?.position.clone();
   // The capture must never sample its own attached texture, even behind a zero-strength uniform.
   uniforms.reflectionEnabled.value=0;uniforms.reflectionMap.value=fallback;if(precipitation)precipitation.visible=false;
   if(sky)sky.position.set(camera.position.x,2*height-camera.position.y,camera.position.z);
   try{reflector.onBeforeRender(renderer,scene,captureCamera);inverse.copy(reflector.matrixWorld).invert();uniforms.reflectionMatrix.value.copy(reflector.material.uniforms.textureMatrix.value).multiply(inverse);uniforms.reflectionMap.value=reflector.getRenderTarget().texture;uniforms.planeHeight.value=height;uniforms.reflectionEnabled.value=1;captures++;lastCapture=time;lastSignature=signature;dirty=false;reason='local-plane';}
   finally{renderer.xr.enabled=xr;renderer.shadowMap.autoUpdate=shadowAuto;renderer.setRenderTarget(target);if(precipitation)precipitation.visible=wasVisible;if(sky)sky.position.copy(skyPosition);}
  },
  inspect:()=>({active:uniforms.reflectionEnabled.value===1,resolution:size,captures,reason,planeHeight:uniforms.planeHeight.value,maxCaptureFps:5,maxDistance:220}),
  dispose(){release();fallback.dispose();}
 };
}
