import {egoReferencePath as sourcePath,localEgoStates} from './scenario-local/ego-path.js';
import {simplifyTimedStates} from './scenario-export.js';
import {fitScenarioVehicles} from './scenario-road-fit.js';
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const angle=value=>Math.atan2(Math.sin(value),Math.cos(value));
function routeFrame(route,station){
 const p=route.dense;let lo=0,hi=p.length-1;if(station<=p[0].distance)hi=1;else if(station>=p.at(-1).distance)lo=hi-1;else while(lo+1<hi){const mid=(lo+hi)>>1;if(p[mid].distance<=station)lo=mid;else hi=mid;}
 const a=p[lo],b=p[hi],span=b.distance-a.distance,t=(station-a.distance)/Math.max(span,1e-8),position=a.position.map((v,i)=>v+(b.position[i]-v)*t),before=p[Math.max(0,lo-1)].position,after=p[Math.min(p.length-1,hi+1)].position,ha=Math.atan2(-(b.position[2]-before[2]),b.position[0]-before[0]),hb=Math.atan2(-(after[2]-a.position[2]),after[0]-a.position[0]),h=ha+angle(hb-ha)*Math.max(0,Math.min(1,t));return {position,h,bank:(a.bank??0)*(1-t)+(b.bank??0)*t,roadId:t<.5?a.roadId:b.roadId,surfaceRoads:[...new Set([...(a.surfaceRoads??[a.roadId]),...(b.surfaceRoads??[b.roadId])])]};
}

/** Spatial projection retains time, longitudinal metres and lateral offsets, not absolute world curvature. */
export function adaptScenario(run,route,{ego,mode='route',fit=false,models={},sourceRoads=[],targetRoads=[],sourceJunctions=[],targetJunctions=[]}={}){
 if(!route?.dense?.length||route.dense.length<2)throw Error('请先规划当前地图的主车路线');if(!run?.frames?.length||run.frames.length>4000)throw Error('场景采样数据无效或过长');fit=fit&&mode==='route';ego??=run.entities.find(e=>!e.referenceOnly)?.name;route={...route,dense:route.dense.filter((p,i,all)=>!i||p.distance>all[i-1].distance+1e-8)};
 const source=sourcePath(run,ego),start=source[0],targetStart=routeFrame(route,0),length=Math.max(...source.map(p=>p.distance)),scale=fit&&length>0?route.distance/length:1,rotation=targetStart.h-start.heading,cos=Math.cos(rotation),sin=Math.sin(rotation),diagnostics=[...(run.diagnostics??[])],escaped=new Set();
 if(mode==='route'&&!fit&&length>route.distance+.1)throw Error(`场景主车需要 ${length.toFixed(1)} m，所选路线仅 ${route.distance.toFixed(1)} m。请延长路线、缩短时长，或选择“缩放至路线全长”。`);
 const cells=new Map(),cellSize=25;
 for(let i=0;i<source.length-1;i++){const a=source[i].position,b=source[i+1].position;if(Math.abs(a[0]-b[0])>500||Math.abs(a[2]-b[2])>500)continue;for(let x=Math.floor(Math.min(a[0],b[0])/cellSize);x<=Math.floor(Math.max(a[0],b[0])/cellSize);x++)for(let z=Math.floor(Math.min(a[2],b[2])/cellSize);z<=Math.floor(Math.max(a[2],b[2])/cellSize);z++){const key=x+','+z;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(i);}}
 function project(state,index){let best=null;const candidates=new Set(),x=Math.floor(state.position[0]/cellSize),z=Math.floor(state.position[2]/cellSize);for(let r=0;r<=6;r++){for(let dx=-r;dx<=r;dx++)for(let dz=-r;dz<=r;dz++)if(Math.abs(dx)===r||Math.abs(dz)===r)for(const i of cells.get((x+dx)+','+(z+dz))??[])candidates.add(i);if(candidates.size&&r>=1)break;}
  candidates.add(Math.max(0,index-1));candidates.add(Math.min(source.length-2,index));
  for(const i of candidates){const a=source[i],b=source[i+1];if(!b)continue;const vx=b.position[0]-a.position[0],vz=b.position[2]-a.position[2],vv=vx*vx+vz*vz;if(vv<1e-8)continue;const t=Math.max(0,Math.min(1,((state.position[0]-a.position[0])*vx+(state.position[2]-a.position[2])*vz)/vv)),p=a.position.map((v,j)=>v+(b.position[j]-v)*t),gap=Math.hypot(state.position[0]-p[0],state.position[2]-p[2]),timeGap=Math.abs(i+t-index),h=a.heading+angle(b.heading-a.heading)*t;
   if(!best||gap<best.gap-1e-6||Math.abs(gap-best.gap)<1e-6&&timeGap<best.timeGap)best={gap,timeGap,distance:a.distance+(b.distance-a.distance)*t,position:p,h};
  }
  // Extend endpoint tangents for actors preceding the route start or beyond the captured ego path.
  for(const a of [source[0],source.at(-1)]){const dx=state.position[0]-a.position[0],dz=state.position[2]-a.position[2],forward=dx*Math.cos(a.heading)-dz*Math.sin(a.heading);if(a===source[0]&&forward>=0||a===source.at(-1)&&forward<=0)continue;const position=[a.position[0]+Math.cos(a.heading)*forward,a.position[1],a.position[2]-Math.sin(a.heading)*forward],gap=Math.hypot(state.position[0]-position[0],state.position[2]-position[2]);if(!best||gap<best.gap)best={gap,distance:a.distance+forward,position,h:a.heading};}
  best??={distance:source[index].distance,position:source[index].position,h:source[index].heading};const dx=state.position[0]-best.position[0],dz=state.position[2]-best.position[2];return {...best,lateral:-dx*Math.sin(best.h)-dz*Math.cos(best.h),height:state.position[1]-best.position[1]};
 }
 let frames=run.frames.map((frame,index)=>({...frame,states:frame.states.map(state=>{
  if(mode==='rigid'){const dx=state.position[0]-start.position[0],dz=state.position[2]-start.position[2];return {...state,airborne:true,position:[targetStart.position[0]+cos*dx+sin*dz,targetStart.position[1]+state.position[1]-start.position[1],targetStart.position[2]-sin*dx+cos*dz],heading:state.heading+rotation,roadId:route.dense[0].roadId};}
  const projected=state.name===ego?{distance:source[index].distance,lateral:source[index].localLateral,height:0,h:source[index].heading}:project(state,index),station=projected.distance*scale,target=routeFrame(route,station),lateral=projected.lateral;if(station<0||station>route.distance)escaped.add(state.name);
  return {...state,airborne:Math.abs(projected.height)>1,position:[target.position[0]-Math.sin(target.h)*lateral,target.position[1]+projected.height+lateral*Math.sin(target.bank),target.position[2]-Math.cos(target.h)*lateral],heading:target.h+Math.atan2(Math.sin(state.heading-projected.h)/(fit?scale:1),Math.cos(state.heading-projected.h)),pitch:0,roll:0,distance:station,roadId:target.roadId,surfaceRoads:[...new Set([...target.surfaceRoads,...routeFrame(route,station-6).surfaceRoads,...routeFrame(route,station+6).surfaceRoads])],speed:state.speed*scale};
 })}));
 if(source.some(p=>p.speed<-.001))diagnostics.push('源场景包含倒车；路线起点之前使用端点切线，需检查地图覆盖。');
 if(fit&&Math.abs(scale-1)>.001)diagnostics.push(`已按 ${scale.toFixed(4)} 倍缩放纵向距离和速度；主车横向偏移及模型尺寸不缩放，请核对车间距及道路覆盖。动作触发时刻保留。`);
 diagnostics.push(mode==='rigid'?'刚性适配保留世界轨迹形状，需检查是否与新道路重合。':'沿路线适配保留动作触发时刻及相对运动；弯曲变化后的欧氏距离/碰撞条件不等价，导出为执行结果轨迹。');
 for(let i=1;i<frames.length;i++){const previous=new Map(run.frames[i-1].states.map(s=>[s.name,s])),dt=frames[i].time-frames[i-1].time;for(const s of frames[i].states){const p=previous.get(s.name),raw=run.frames[i].states.find(v=>v.name===s.name);if(p&&distance(p.position,raw.position)>Math.max(2,Math.max(Math.abs(p.speed),Math.abs(raw.speed))*dt*3))s.jump=true;}}
 // Free route geometry retains road stations only as provenance. Feeding those
 // stations to the exact lane fitter would overwrite the user's edited curve.
 const referenceOnlyRoute=route.geometryEdited===true&&route.provenanceMode==='reference-only';
 const reason='路线已自由编辑，道路和车道站点仅为原规划参考；保留沿新路线的相对映射，未进行精确车道适配';
 const roadFit=mode==='route'?(referenceOnlyRoute?{frames,diagnostics:[reason+'，请核对参与者道路覆盖。'],roadFit:{fitted:[],unresolved:run.entities.filter(entity=>entity.name!==ego&&!entity.referenceOnly).map(entity=>({actor:entity.name,reasons:[reason]})),skipped:'reference-only-route'}}:fitScenarioVehicles(run,frames,route,{ego,fit,scale,sourceRoads,targetRoads,sourceJunctions,targetJunctions})):null;if(roadFit){frames=roadFit.frames;diagnostics.push(...roadFit.diagnostics);}
 if(roadFit)for(const fitted of roadFit.roadFit.fitted)if(!roadFit.roadFit.unresolved.some(item=>item.actor===fitted.actor))escaped.delete(fitted.actor);
 if(escaped.size)diagnostics.push('以下参与者超出所选路线覆盖，端点附近沿切线延伸：'+[...escaped].join('、'));
 const egoStates=localEgoStates(frames,ego);if(mode==='route')for(let i=0;i<egoStates.length;i++){const a=egoStates[Math.max(0,i-1)],b=egoStates[Math.min(egoStates.length-1,i+1)],s=egoStates[i];if((s.localSteering||a.localSteering||b.localSteering)&&distance(a.position,b.position)>.001)s.heading=Math.atan2(-(b.position[2]-a.position[2]),b.position[0]-a.position[0])+(s.speed<0?Math.PI:0);const frame=frames.find(f=>f.time===s.time),live=frame.states.find(p=>p.name===ego);live.heading=s.heading;}const maxOffset=Math.max(0,...egoStates.map(s=>Math.abs(s.localLateral??0)));if(mode==='route'&&maxOffset>.05)diagnostics.push('已保留主车局部横向动作；全局路线不变，请核对目标道路车道及边界。');
 const egoLocalRoute={globalRouteUnchanged:true,maxLateralOffset:maxOffset,waypoints:simplifyTimedStates(egoStates).map(s=>({time:s.time,position:s.position,heading:s.heading,distance:s.distance,speed:s.speed,roadId:s.roadId}))};
 return {...run,ego,frames,egoLocalRoute,entities:run.entities.map(e=>({...e,displayModel:models[e.name]??(/suv|q7|tucson|duster|crossover|hummer/i.test(e.model)?'suv':e.category==='car'?'sedan':e.category==='van'?'truck':e.category)})),adaptation:{mode,scale,sourceOrigin:start.position,targetOrigin:targetStart.position,sourceHeading:start.heading,targetHeading:targetStart.h,...(roadFit?{roadFit:roadFit.roadFit}:{})},diagnostics};
}
// Last recorded frame at or before the requested time, clamped to the replay.
export function scenarioFrameIndex(frames,time){
 let lo=0,hi=frames.length;
 while(lo+1<hi){const mid=(lo+hi)>>1;if(frames[mid].time<=time)lo=mid;else hi=mid;}
 return lo;
}
export function sampleScenario(run,time){
 const {frames}=run;
 const i=scenarioFrameIndex(frames,time),a=frames[i],b=frames[i+1];
 if(!b)return a.states;
 const t=Math.max(0,Math.min(1,(time-a.time)/Math.max(1e-9,b.time-a.time)));
 let byName;
 return a.states.map((s,index)=>{
  const candidate=b.states[index];
  const next=candidate?.name===s.name?candidate:(byName??=new Map(b.states.map(state=>[state.name,state]))).get(s.name);
  if(!next||next.jump)return s;
  return {...s,position:s.position.map((v,i)=>v+(next.position[i]-v)*t),heading:s.heading+angle(next.heading-s.heading)*t,
   speed:s.speed+(next.speed-s.speed)*t,distance:s.distance!==undefined?s.distance+(next.distance-s.distance)*t:undefined,
   steer:s.steer+(next.steer-s.steer)*t,wheel:s.wheel+(next.wheel-s.wheel)*t};
 });
}
