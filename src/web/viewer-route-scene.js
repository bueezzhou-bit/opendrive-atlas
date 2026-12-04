import {actorDisplayModel} from '/domain/actor-model-scale.js';
import {setupEgoPath} from '/domain/scenario-local/ego-path.js';
import {createRouteSpeedProfile,sampleRouteSpeedProfile} from '/domain/route-speed.js';
import * as THREE from 'three';
import {setupRouteDiagnostics} from './viewer-route-diagnostics.js';
import {loadRouteCar} from './viewer-route-car.js';
import {setupScenarioActors,loadScenarioActor,poseScenarioActor} from './viewer-scenario-actors.js';
import {sampleScenario,scenarioFrameIndex} from '/domain/scenario-adapt.js';
import {routeSignalBindings,boundSignalStates} from '/domain/scenario-signal-binding.js';
import {setPreviewTrafficLights} from './viewer-traffic-light-state.js';
import {wheelSupportPlane,followBlend,wheelSteering,routeCurvature,createStopProfile,sampleStopProfile} from '/domain/route-vehicle.js';
import {futureScenarioHeading,futureRouteHeading,isPreviewCar} from '/domain/vehicle-preview-lighting.js';
export function setupRouteScene(scene,camera,controls,prepareSurface){
 const diagnostics=setupRouteDiagnostics(scene,camera);const group=new THREE.Group();scene.add(group);const pathGroup=new THREE.Group(),markers=new THREE.Group();group.add(pathGroup,markers);const showEgoPath=setupEgoPath(THREE,group,()=>origin);
 const car=new THREE.Group();group.add(car);car.visible=false;
 const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=64;const ctx=shadowCanvas.getContext('2d'),gradient=ctx.createRadialGradient(32,32,8,32,32,32);gradient.addColorStop(0,'rgba(0,0,0,0.32)');gradient.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);const shadow=new THREE.Mesh(new THREE.PlaneGeometry(2.5,4.5),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));shadow.name='ContactShadow';shadow.rotation.x=-Math.PI/2;shadow.position.y=.006;car.add(shadow);

 const actors=setupScenarioActors(scene);let scenarioRun=null,routeBindings=[],assetKind='sedan',lastState=null,odometer=0,signalCursor=0;
 let asset=null,assetPromise=null,follow=true,savedView=null,surface=null,playToken=0,contactErrors=[],groundMisses=0;
 let settling=false,heading=0,statusAt=0;const cameraOffset=new THREE.Vector3(),cameraShift=new THREE.Vector3(),cameraTarget=new THREE.Vector3(),yawAxis=new THREE.Vector3(0,1,0);
 controls.addEventListener('start',()=>{settling=false;});
 const forward=new THREE.Vector3(0,0,1),up=new THREE.Vector3(0,1,0),right=new THREE.Vector3(),basis=new THREE.Matrix4();
 function restoreCamera(){if(!savedView)return;camera.position.copy(savedView.position);camera.up.copy(savedView.up);controls.target.copy(savedView.target);controls.enabled=savedView.enabled;controls.update();savedView=null;}
 function beginFollow(){if(!follow||savedView)return;savedView={position:camera.position.clone(),up:camera.up.clone(),target:controls.target.clone(),enabled:controls.enabled};controls.enabled=true;settling=true;heading=Math.atan2(forward.x,forward.z);}
 function pose(dt=0){if(points.length<2||!asset)return;while(cursor<points.length-2&&points[cursor+1].distance<=at)cursor++;const a=points[cursor],b=points[cursor+1],t=Math.max(0,Math.min(1,(at-a.distance)/Math.max(1e-9,b.distance-a.distance))),p=new THREE.Vector3(...a.position.map((v,i)=>v+(b.position[i]-v)*t-origin[i]));
 const before=points[Math.max(0,cursor-1)],after=points[Math.min(points.length-1,cursor+2)];forward.set(...a.position.map((v,i)=>(b.position[i]-before.position[i])*(1-t)+(after.position[i]-v)*t));if(forward.lengthSq()<1e-10)forward.set(0,0,1);forward.normalize();up.set(0,1,0);right.crossVectors(up,forward).normalize();up.crossVectors(forward,right).normalize();car.quaternion.setFromRotationMatrix(basis.makeBasis(right,up,forward));car.position.copy(p);
 const ids=[...new Set(points.slice(Math.max(0,cursor-5),Math.min(points.length,cursor+7)).flatMap(q=>q.surfaceRoads??[q.roadId]))];groundMisses=0;
 for(let pass=0;pass<2;pass++){const hits=asset.layout.map(w=>{const c=w.contact.clone().applyQuaternion(car.quaternion).add(car.position),y=surface?.(c.x,c.z,ids,c.y);return y===null||y===undefined?null:[c.x,y,c.z];});const valid=hits.filter(Boolean),plane=wheelSupportPlane(valid,p.toArray());if(plane){up.fromArray(plane.normal);forward.addScaledVector(up,-forward.dot(up)).normalize();right.crossVectors(up,forward).normalize();car.quaternion.setFromRotationMatrix(basis.makeBasis(right,up,forward));car.position.y=plane.height;}}
 const curvature=routeCurvature(points,at);contactErrors=[];for(const w of asset.layout){const c=w.contact.clone().applyQuaternion(car.quaternion).add(car.position),y=surface?.(c.x,c.z,ids,c.y);w.pivot.position.copy(w.base);if(y!==null&&y!==undefined){const correction=(y-c.y)/Math.max(.1,up.y);w.pivot.position.y+=correction;contactErrors.push(c.y+correction*up.y-y);}else groundMisses++;w.steer+=(wheelSteering(curvature,asset.wheelbase,w.base.x,w.front)-w.steer)*(dt?followBlend(dt,10):1);w.pivot.rotation.set(0,w.steer,0);w.spin.rotation.x=at/w.radius;}
 }
 function updateCamera(dt){if(!follow||!savedView||!car.visible)return;
 const yaw=Math.atan2(forward.x,forward.z),delta=Math.atan2(Math.sin(yaw-heading),Math.cos(yaw-heading))*followBlend(dt,6);heading+=delta;
 cameraTarget.copy(car.position);cameraTarget.y+=1;
 const blend=followBlend(dt,8);cameraShift.copy(cameraTarget).sub(controls.target).multiplyScalar(blend);
 cameraOffset.copy(camera.position).sub(controls.target).applyAxisAngle(yawAxis,delta);
 controls.target.add(cameraShift);camera.position.copy(controls.target).add(cameraOffset);
 if(settling){cameraOffset.set(-Math.sin(heading)*10,4,-Math.cos(heading)*10).add(controls.target);camera.position.lerp(cameraOffset,followBlend(dt,4));if(camera.position.distanceToSquared(cameraOffset)<.01)settling=false;}
 camera.up.set(0,1,0);camera.lookAt(controls.target);
 }
 let points=[],origin=[0,0,0],running=false,at=0,cursor=0,last=0,speed=8,callback=null,profile=null,elapsed=0,currentSpeed=0,arrived=false,playbackReady=false,playbackLoading=false,playbackRate=1;
 // Visibility is authored scene state; only a fully started playback session may resume.
 const canPause=()=>playbackReady&&!playbackLoading&&!arrived;
 const canStop=()=>playbackReady||playbackLoading;
 function dispose(g){for(const o of [...g.children]){o.geometry?.dispose();o.material?.dispose();g.remove(o);}}
 function stop(){lastState=null;odometer=0;signalCursor=0;actors.hide();setPreviewTrafficLights();markers.visible=true;playToken++;restoreCamera();running=false;playbackReady=playbackLoading=false;at=0;cursor=0;elapsed=0;currentSpeed=0;arrived=false;asset?.setBrake(0);car.visible=false;callback?.('已停止');}
 function showRoute(route=null,o=origin){stop();dispose(pathGroup);origin=o;showEgoPath();scenarioRun=null;actors.clear();routeBindings=route?routeSignalBindings(route):[];points=route?.dense||[];surface=points.length?prepareSurface(new Set(points.flatMap(p=>p.surfaceRoads??[p.roadId]))):null;if(points.length){const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points.map(p=>new THREE.Vector3(...p.position.map((v,i)=>v-origin[i]+(i===1?.12:0))))),new THREE.LineBasicMaterial({color:0x00f0d0}));pathGroup.add(line);}}
 function showStops(stops,o){dispose(markers);for(const [i,p]of stops.entries()){if(!p)continue;const marker=new THREE.Mesh(new THREE.SphereGeometry(.65,12,8),new THREE.MeshBasicMaterial({color:i===0?0x63ff8d:i===stops.length-1?0xff6655:0xffda65}));marker.position.fromArray(p.position.map((v,j)=>v-o[j]+(j===1?1:0)));markers.add(marker);}}
 function scenarioPose(dt){
  const states=sampleScenario(scenarioRun,elapsed),state=states.find(s=>s.name===scenarioRun.ego);const actorStatus=actors.update(states.filter(s=>s.name!==scenarioRun.ego),origin,surface,elapsed,camera);if(!state){car.visible=false;return;}car.visible=state.visible;at=state.distance??0;currentSpeed=state.speed;
  const moved=lastState?Math.hypot(...state.position.map((v,i)=>v-lastState.position[i])):0,curvature=moved>.001&&moved<20?Math.atan2(Math.sin(state.heading-lastState.heading),Math.cos(state.heading-lastState.heading))/moved*Math.sign(state.speed||1):0;
  if(dt>0&&moved<20&&!state.jump)odometer+=moved*Math.sign(state.speed);asset.animate?.(lastState&&dt>0&&moved<Math.max(2,Math.abs(state.speed)*dt*3)&&!state.jump?moved/dt:Math.abs(state.speed),dt,{reset:!lastState||Boolean(state.jump)});if(asset.kind==='pedestrian'&&asset.groundContacts?.length)shadow.position.y=Math.min(...asset.groundContacts.map(p=>p.y))+.006;const result=poseScenarioActor(car,asset,state,origin,surface,curvature,odometer);contactErrors=result.errors;groundMisses=result.misses+(actorStatus?.misses??0);shadow.visible=['grounded','partial'].includes(result.support.status);forward.set(0,0,1).applyQuaternion(car.quaternion);asset.setBrake(lastState&&dt>0&&(lastState.speed-state.speed)/dt>.25?1:0);lastState=state;
  while(signalCursor<scenarioRun.frames.length-1&&scenarioRun.frames[signalCursor+1].time<=elapsed)signalCursor++;setPreviewTrafficLights(boundSignalStates(scenarioRun,scenarioRun.frames[signalCursor],scenarioRun.bindings??[],elapsed),scenarioRun,elapsed);
 }
 function update(time){diagnostics.update(time);const dt=last?Math.min(.5,(time-last)/1000):0;last=time;
  if(running&&(scenarioRun?.frames?.length||points.length>=2)){const advance=dt*playbackRate;elapsed=Math.min(elapsed+advance,playbackDuration());if(scenarioRun){scenarioPose(advance);if(time-statusAt>=200){statusAt=time;callback?.(`场景 ${elapsed.toFixed(1)} / ${scenarioRun.duration.toFixed(1)} 秒 · ${(currentSpeed*3.6).toFixed(0)} km/h${groundMisses?' · 部分参与者需核对道路覆盖':''}`);}if(elapsed>=scenarioRun.duration){running=false;arrived=true;callback?.('动态场景预览结束');}}
   else{const motion=profile.intervals?sampleRouteSpeedProfile(profile,elapsed):sampleStopProfile(profile,elapsed);at=motion.distance;currentSpeed=motion.speed;asset.setBrake(motion.braking?1:0);pose(advance);if(time-statusAt>=200){statusAt=time;callback?.(`预览 ${at.toFixed(1)} / ${points.at(-1).distance.toFixed(1)} m · ${(currentSpeed*3.6).toFixed(0)} km/h${motion.braking?' · 制动':''}${groundMisses?' · 部分轮胎超出道路边界':''}`);}if(motion.done){running=false;arrived=true;callback?.('已到达终点');}}
  }updateCamera(dt);
 }
 const playbackDuration=()=>scenarioRun?.duration??(playbackReady?profile?.duration:0)??0;
 function playbackProgress(){return {elapsed,duration:playbackDuration(),enabled:playbackReady&&!playbackLoading};}
 function seek(seconds){
  if(!playbackProgress().enabled||!Number.isFinite(seconds))return false;
  const duration=playbackDuration();elapsed=Math.min(duration,Math.max(0,seconds));
  running=false;arrived=elapsed>=duration;cursor=0;signalCursor=scenarioRun?scenarioFrameIndex(scenarioRun.frames,elapsed):0;lastState=null;odometer=0;
  if(scenarioRun){actors.resetMotion();scenarioPose(0);}
  else{const motion=profile.intervals?sampleRouteSpeedProfile(profile,elapsed):sampleStopProfile(profile,elapsed);at=motion.distance;currentSpeed=motion.speed;asset.setBrake(motion.braking?1:0);pose(0);}
  callback?.(arrived?'已定位到预览终点':'已定位 · '+elapsed.toFixed(1)+' 秒');return true;
 }
 async function play(kmh,onStatus){if(!scenarioRun?.frames?.length&&points.length<2)return;stop();const token=playToken;callback=onStatus;playbackLoading=true;callback?.('正在加载参与者模型…');try{
  const entity=scenarioRun?.entities.find(e=>e.name===scenarioRun.ego),kind=entity?actorDisplayModel(entity):'sedan',key=entity?kind+JSON.stringify([entity.dimensions,entity.center]):'sedan';if(key!==assetKind){assetKind=key;for(const value of asset?.owned??[])value.dispose();assetPromise=null;asset=null;car.clear();shadow.position.set(0,.006,0);car.add(shadow);}car.position.set(0,0,0);car.quaternion.identity();
  shadow.visible=true;assetPromise??=entity?loadScenarioActor(car,entity):loadRouteCar(car);asset=await assetPromise;if(token!==playToken)return;
  if(scenarioRun){const valid=await actors.load(scenarioRun.entities.filter(e=>e.name!==scenarioRun.ego));if(token!==playToken||!valid)return;actors.show();}
 if(token!==playToken)return;
 speed=Math.max(1,Math.min(120,Number(kmh)||30))/3.6;
 if(!scenarioRun){profile=points.every(p=>Number.isFinite(p.speedLimitKmh))?createRouteSpeedProfile(points):createStopProfile(points.at(-1).distance,speed);setPreviewTrafficLights(boundSignalStates(null,null,routeBindings));}
 elapsed=0;currentSpeed=profile?.speed??0;arrived=false;at=cursor=0;markers.visible=false;car.visible=true;if(scenarioRun)scenarioPose(0);else pose();beginFollow();playbackLoading=false;playbackReady=running=true;callback?.('正在预览…');
 }catch(error){if(token!==playToken)return;assetPromise=null;stop();callback?.('场景预览启动失败：'+error.message);}
 }

 function lightingState(){
  const entity=scenarioRun?.entities.find(value=>value.name===scenarioRun.ego),state=scenarioRun&&lastState?{...lastState,visible:car.visible}:{heading:Math.atan2(-forward.z,forward.x),speed:currentSpeed,visible:car.visible};
  const vehicles=[{name:scenarioRun?.ego??'Ego',ego:true,kind:entity?actorDisplayModel(entity):asset?.kind??'sedan',object:car,asset,entity,state} ,...actors.lightingActors()];
  for(const vehicle of vehicles)vehicle.futureHeading=vehicle.state&&vehicle.state.visible&&isPreviewCar(vehicle.kind)?scenarioRun?futureScenarioHeading(scenarioRun.frames,vehicle.name,elapsed):futureRouteHeading(points,at,currentSpeed):null;
  return {time:elapsed,scenarioRun,ended:arrived,playing:running,revision:scenarioRun??points,vehicles};
 }
 function scenarioSurfaceRoads(run){
  const ids=new Set();
  for(const point of points)for(const id of point.surfaceRoads??[point.roadId])ids.add(id);
  for(const frame of run?.frames??[])for(const state of frame.states)for(const id of state.surfaceRoads??[state.roadId])ids.add(id);
  return ids;
 }
 return {update,lightingState,playbackProgress,seek,setPlaybackRate(rate){if(Number.isFinite(rate)&&rate>=.25&&rate<=4)playbackRate=rate;},setScenario:run=>{stop();actors.clear();scenarioRun=run;surface=(points.length||run?.frames?.length)?prepareSurface(scenarioSurfaceRoads(run)):null;showEgoPath(run);},showRoute,showStops,setPathVisible:value=>{pathGroup.visible=Boolean(value);},stop,canPause,canStop,showIssues:(items,o)=>diagnostics.show(items,o),setIssuesVisible:value=>diagnostics.setVisible(value),highlightIssue:item=>diagnostics.focus(item),pickIssue:ray=>diagnostics.pick(ray),play,pause(){if(!canPause())return false;running=!running;callback?.(running?'继续预览':'已暂停');return true;},clear(){showRoute();dispose(markers);diagnostics.clear();},setFollow:value=>{follow=value;if(!follow)restoreCamera();else if(car.visible)beginFollow();},inspect:()=>({pathVisible:pathGroup.visible,diagnostics:diagnostics.inspect(),playback:{status:playbackLoading?'loading':playbackReady?arrived?'arrived':running?'running':'paused':'stopped',canPause:canPause(),canStop:canStop()},scenario:scenarioRun?{time:elapsed,duration:scenarioRun.duration,actors:actors.inspect(),signals:boundSignalStates(scenarioRun,scenarioRun.frames[signalCursor],scenarioRun.bindings??[],elapsed)}:null,model:asset?.source,brake:asset?.inspectBrake?.(),bounds:asset?.bounds,modelScale:asset?.modelScale,motion:asset?.inspectMotion?.(),contactErrors,groundMisses,speed:currentSpeed,arrived,steering:asset?.layout.map(w=>({name:w.name,angle:w.steer,roll:w.spin.rotation.x})),following:Boolean(savedView),camera:camera.position.toArray(),quaternion:car.quaternion.toArray(),running,distance:at,position:car.position.toArray(),visible:car.visible})};
}



