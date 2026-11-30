import {Sky} from 'three/addons/objects/Sky.js';
import * as THREE from 'three';
import {sunDirection,windVector} from '/domain/viewer-weather.js';

const atmosphereExtension=/* glsl */`
uniform float uTime;
uniform float uDay;
uniform float uClouds;
uniform float uWind;
uniform vec2 uWindDirection;
uniform int uCloudSteps;
uniform float uEnvCapture;
uniform float uVisibility;
uniform float uNightBrightness;
uniform vec3 uFogColor;
float atlasHash(vec3 p){p=fract(p*.3183099+vec3(.11,.23,.47));p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float atlasNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(mix(atlasHash(i),atlasHash(i+vec3(1,0,0)),f.x),mix(atlasHash(i+vec3(0,1,0)),atlasHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(atlasHash(i+vec3(0,0,1)),atlasHash(i+vec3(1,0,1)),f.x),mix(atlasHash(i+vec3(0,1,1)),atlasHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float atlasFbm(vec3 p){float n=0.0,a=.52;for(int j=0;j<4;j++){n+=a*atlasNoise(p);p=p*2.03+vec3(3.7,8.1,1.4);a*=.5;}return n;}
vec3 atlasWeatherSky(vec3 color,vec3 ray){
 float horizon=smoothstep(-.06,.06,ray.y);
 vec3 night=mix(vec3(.012,.02,.036),vec3(.0018,.0035,.012),pow(max(ray.y,0.0),.35));
 vec2 starGrid=vec2(atan(ray.z,ray.x)/6.2831853+.5,asin(clamp(ray.y,-1.0,1.0))/3.14159265+.5)*vec2(512.0,256.0);
 vec2 cell=floor(starGrid),local=fract(starGrid);float chance=atlasHash(vec3(cell,17.0));
 vec2 center=vec2(atlasHash(vec3(cell,29.0)),atlasHash(vec3(cell,53.0)))*.6+.2;
 float distanceToStar=length(local-center),radius=.025+.035*atlasHash(vec3(cell,79.0)),aa=max(fwidth(distanceToStar),.015);
 float selected=step(1.0-.0035*sqrt(max(0.0,1.0-ray.y*ray.y)),chance);
 float stars=selected*(1.0-smoothstep(radius,radius+aa,distanceToStar))*smoothstep(.03,.25,ray.y)*smoothstep(800.0,20000.0,uVisibility);
 stars*=.2+.55*pow(atlasHash(vec3(cell,101.0)),3.0);
 vec3 moonDir=-vSunDirection;float moon=smoothstep(.99994,.99997,dot(ray,moonDir));
 night*=1.0+.5*uNightBrightness;night+=mix(vec3(.7,.8,1.0),vec3(1.0,.88,.72),atlasHash(vec3(cell,131.0)))*stars+vec3(.55,.64,.81)*moon*1.8;
 color=mix(night,color,uDay);
 if(uCloudSteps>0&&uClouds>.005&&ray.y>.005){
  float trans=1.0,lit=0.0;vec2 wind=uWindDirection*uTime*uWind*.000025;
  int steps=uEnvCapture>.5?1:uCloudSteps;
  for(int i=0;i<8;i++){
   if(i>=steps)break;
   float layer=(float(i)+.5)/float(steps),height=.65+layer*.18;
   vec3 p=ray*(height/max(ray.y,.055))*3.0;p.xz+=wind;
   float n=atlasFbm(p),shape=smoothstep(.70-uClouds*.65-.10,.70-uClouds*.65+.15,n);
   float density=shape*(steps>1?sin(layer*3.14159):1.0)*smoothstep(.025,.18,ray.y);
   float alpha=1.0-exp(-density*4.0/float(steps));
   float edge=pow(max(dot(ray,vSunDirection),0.0),18.0),illum=mix(.34,1.0,layer)+edge*.45;
   lit+=trans*alpha*illum;trans*=1.0-alpha;
  }
  vec3 daylight=mix(vec3(.16,.19,.24),vec3(.96,.97,1.0),smoothstep(-.08,.5,vSunDirection.y));
  daylight=mix(daylight,vec3(.96,.56,.32),.45*(1.0-smoothstep(.0,.22,abs(vSunDirection.y))));
  vec3 sunny=daylight*3.0;vec3 overcast=vec3(.24,.28,.34);vec3 cloudColor=mix(vec3(.018,.024,.04),mix(sunny,overcast,smoothstep(.55,1.0,uClouds)),uDay);
  color=color*trans+cloudColor*lit;
 }
 float haze=mix(1.0,exp(-3.0*1200.0/(uVisibility*max(.1,ray.y))),1.0-smoothstep(5000.0,12000.0,uVisibility));color=mix(uFogColor,color,haze);return mix(color*.25,color,horizon);
}
`;
/** Analytic Rayleigh/Mie atmosphere from the locked Three.js Sky, with procedural clouds/night. */
export function createSky(scene,renderer){
 const sky=new Sky(),material=sky.material;sky.name='ProceduralAtmosphere';sky.scale.setScalar(1000);sky.frustumCulled=false;sky.renderOrder=-1000;material.depthTest=false;
 Object.assign(material.uniforms,{uTime:{value:0},uDay:{value:1},uClouds:{value:.25},uWind:{value:3},uWindDirection:{value:new THREE.Vector2(1,0)},uCloudSteps:{value:1},uEnvCapture:{value:0},uNightBrightness:{value:1},uVisibility:{value:30000},uFogColor:{value:new THREE.Color(0x9eafb8)}});
 material.vertexShader=material.vertexShader.replace('vBetaR = totalRayleigh * rayleighCoefficient;','vBetaR = totalRayleigh * max(0.02, rayleighCoefficient);');
 material.fragmentShader=material.fragmentShader.replace('void main() {',atmosphereExtension+'\nvoid main() {').replace('gl_FragColor = vec4( retColor, 1.0 );','gl_FragColor = vec4( atlasWeatherSky(retColor, direction), 1.0 );');
 scene.add(sky);const probeScene=new THREE.Scene(),probe=sky.clone();probe.material=material;probe.position.set(0,0,0);probeScene.add(probe);
 const pmrem=new THREE.PMREMGenerator(renderer);let target=null,pending=false,lastBake=-Infinity,settingsKey='',profile=null,bakeCount=0;
 return {
  configure(settings,nextProfile){profile=nextProfile;sky.visible=settings.displayMode!=='engineering';const u=material.uniforms;u.sunPosition.value.fromArray(sunDirection(settings.sunElevation,settings.sunAzimuth)).multiplyScalar(450000);u.turbidity.value=settings.turbidity;u.rayleigh.value=settings.rayleigh;u.mieCoefficient.value=.003+settings.clouds*.009;u.mieDirectionalG.value=.8;u.uNightBrightness.value=settings.nightBrightness;u.uVisibility.value=settings.visibility;u.uFogColor.value.set(settings.sunElevation< -6?0x1e2a3c:0x9eafb8);u.uDay.value=THREE.MathUtils.smoothstep(settings.sunElevation,-8,4);u.uClouds.value=settings.clouds;u.uWind.value=settings.windSpeed;u.uWindDirection.value.fromArray(windVector(settings.windDirection));u.uCloudSteps.value=nextProfile.cloudSteps;
   const key=[Math.round(settings.sunElevation),Math.round(settings.sunAzimuth),settings.clouds,settings.turbidity,settings.rayleigh,settings.visibility,settings.nightBrightness,settings.displayMode].join(':');if(key!==settingsKey){settingsKey=key;pending=true;}if(!nextProfile.reflections){scene.environment=null;if(target){target.dispose();target=null;}}else if(target)scene.environment=target.texture;
  },
  update(camera,time,animationTime=time){sky.position.copy(camera.position);material.uniforms.uTime.value=animationTime/1000;
   if(pending&&profile?.reflections&&time-lastBake>1200){pending=false;lastBake=time;const exposure=renderer.toneMappingExposure;material.uniforms.uEnvCapture.value=1;let next;
    try{renderer.toneMappingExposure=1;next=pmrem.fromScene(probeScene,0,.1,5000,{size:64});scene.environment=next.texture;const old=target;target=next;old?.dispose();bakeCount++;}
    finally{material.uniforms.uEnvCapture.value=0;renderer.toneMappingExposure=exposure;}
   }
  },
  inspect:()=>({model:'three-r179-preetham-rayleigh-mie',procedural:true,cloudSteps:material.uniforms.uCloudSteps.value,environmentBakes:bakeCount,environmentTexture:Boolean(target),visible:sky.visible}),
  dispose(){scene.remove(sky);scene.environment=null;target?.dispose();pmrem.dispose();sky.geometry.dispose();material.dispose();}
 };
}
