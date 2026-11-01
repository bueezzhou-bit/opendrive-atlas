import {pointOnRoad} from './geometry.js';
import {surfacePoint} from './viewer-map.js';
import {roadTypes,direction,lanesAt,connectedLanes} from './scenario-road-fit-lanes.js';
import {createTopologyRoadMatcher,sourceTrackAlignment} from './scenario-road-fit-match.js';

const vehicles=new Set(['car','van','bus','truck','motorbike','motorcycle']);
const angle=value=>Math.atan2(Math.sin(value),Math.cos(value));
const gap=(a,b)=>Math.hypot(...a.map((value,index)=>value-b[index]));
const id=state=>state?.sourceRoadId===undefined?null:String(state.sourceRoadId);

function routePoint(route,station,roads){
 const points=route.dense;let lo=0,hi=points.length-1;
 if(station<=points[0].distance)hi=1;else if(station>=points.at(-1).distance)lo=hi-1;else while(lo+1<hi){const middle=(lo+hi)>>1;if(points[middle].distance<=station)lo=middle;else hi=middle;}
 const a=points[lo],b=points[hi],u=Math.max(0,Math.min(1,(station-a.distance)/Math.max(1e-8,b.distance-a.distance)));let nearest=u<.5?a:b,s=nearest.s;
 if(a.roadId===b.roadId)s=a.s+(b.s-a.s)*u;
 else{
  const first=roads.get(String(a.roadId)),second=roads.get(String(b.roadId));
  if(first&&second){
   const end=direction(first,a.laneId)>0?first.length:0,start=direction(second,b.laneId)>0?0:second.length,left=Math.abs(end-a.s),right=Math.abs(b.s-start),split=left/Math.max(1e-8,left+right);
   // A route drops duplicate seam points. Interpolate on the correct side of
   // that seam rather than holding either road's nearest sampled station.
   if(u<=split&&split>1e-8){nearest=a;s=a.s+(end-a.s)*u/split;}
   else{nearest=b;s=start+(b.s-start)*(u-split)/Math.max(1e-8,1-split);}
  }
 }
 return {...nearest,s,position:a.position.map((value,index)=>value+(b.position[index]-value)*u)};
}

function continuousTracks(run,name){
 const tracks=[];let previous=null;
 for(const [frameIndex,frame]of run.frames.entries()){
  const state=frame.states.find(value=>value.name===name);
  if(!state){previous=null;continue;}
  const jump=state.jump||previous&&gap(previous.state.position,state.position)>Math.max(2,Math.max(Math.abs(previous.state.speed),Math.abs(state.speed))*(frame.time-previous.time)*3);
  if(!previous||jump||Boolean(state.visible)!==Boolean(previous.state.visible))tracks.push([]);
  const sample={state,time:frame.time,frameIndex};tracks.at(-1).push(sample);previous=sample;
 }
 return tracks;
}

function velocity(samples,index){
 const current=samples[index],previous=samples[index-1],next=samples[index+1];
 if(!previous&&!next)return [0,0,0];
 if(!previous)return next.position.map((value,axis)=>(value-current.position[axis])/(next.time-current.time));
 if(!next)return current.position.map((value,axis)=>(value-previous.position[axis])/(current.time-previous.time));
 const a=current.time-previous.time,b=next.time-current.time;
 return current.position.map((value,axis)=>(value-previous.position[axis])/a*b/(a+b)+(next.position[axis]-value)/b*a/(a+b));
}

/** Prefer exact source-corridor fitting; unresolved tracks require a continuous target-lane explanation. */
export function fitScenarioVehicles(raw,frames,route,{ego,fit=false,scale=1,sourceRoads=[],targetRoads=[],sourceJunctions=[],targetJunctions=[]}={}){
 const result={frames,diagnostics:[],roadFit:{fitted:[],unresolved:[]}};
 if(!targetRoads.length||!sourceRoads.length)return result;
 const sources=new Map(sourceRoads.map(road=>[String(road.id),road])),targets=new Map(targetRoads.map(road=>[String(road.id),road]));
 const egoSamples=[];let cumulative=0,previous=null;
 for(const [index,frame]of raw.frames.entries()){
  const state=frame.states.find(value=>value.name===ego);if(!state)continue;
  const h=state.referenceHeading??state.heading,lateral=state.localLateral??0,position=[state.position[0]+Math.sin(h)*lateral,state.position[1],state.position[2]+Math.cos(h)*lateral];
  if(previous)cumulative+=gap(previous.position,position)*(state.speed<-.001?-1:1);
  egoSamples.push({state,index,distance:cumulative,position});previous={position};
 }
 const visitsByRoad=new Map();
 for(const reference of egoSamples){
  const roadId=id(reference.state);if(!visitsByRoad.has(roadId))visitsByRoad.set(roadId,[]);
  const visits=visitsByRoad.get(roadId);if(!visits.length||reference.index!==visits.at(-1).at(-1).index+1)visits.push([]);visits.at(-1).push(reference);
 }
 for(const visits of visitsByRoad.values())for(const visit of visits)visit.byStation=[...visit].sort((a,b)=>a.state.sourceS-b.state.sourceS);
 function nearestReference(visit,station){
  const values=visit.byStation;let lo=0,hi=values.length-1;
  while(lo+1<hi){const mid=(lo+hi)>>1;if(values[mid].state.sourceS<=station)lo=mid;else hi=mid;}
  return Math.abs(values[lo].state.sourceS-station)<=Math.abs(values[hi].state.sourceS-station)?values[lo]:values[hi];
 }
 const patches=new Map(),fitted=new Map(),unresolved=new Map(),prepared=[],cohorts=new Map();
 const match=createTopologyRoadMatcher({raw,sourceRoads,targetRoads,sourceJunctions,targetJunctions,ego});
 let repairAttempts=0,repairSamples=0;
 const refuse=(name,reason)=>{if(!unresolved.has(name))unresolved.set(name,new Set());unresolved.get(name).add(reason);};
 function applyMapped(entity,mapped,{actorScale=1,adjusted=false,method='source-corridor',wrongWayPreserved=false,maxCorrection=0}={}){
  for(const [index,sample]of mapped.entries()){
   const v=velocity(mapped,index),speed=mapped.length===1?Math.abs(sample.state.speed*scale*actorScale):Math.hypot(...v),reverse=sample.state.speed<0,heading=Math.hypot(v[0],v[2])>1e-8?angle(Math.atan2(-v[2],v[0])+(reverse?Math.PI:0)):sample.heading;
   if(!patches.has(sample.frameIndex))patches.set(sample.frameIndex,new Map());
   const original=frames[sample.frameIndex].states.find(value=>value.name===entity.name);
   patches.get(sample.frameIndex).set(entity.name,{...original,position:sample.position,heading,speed:speed<1e-8?0:speed*(reverse?-1:1),distance:sample.station,roadId:sample.roadId,laneId:sample.laneId,surfaceRoads:[sample.roadId],airborne:false,pitch:0,roll:0});
  }
  const summary=fitted.get(entity.name)??{actor:entity.name,segments:0,samples:0,adjusted:false,laneConstrained:false,method};summary.segments++;summary.samples+=mapped.length;summary.adjusted ||= adjusted;summary.laneConstrained ||= mapped.some(value=>value.constrained);summary.wrongWayPreserved ||= wrongWayPreserved;if(method==='topology-map-match'){summary.method=method;summary.maxCorrection=Math.max(summary.maxCorrection??0,maxCorrection);}fitted.set(entity.name,summary);
 }
 function repair(entity,track,reason){
  repairAttempts++;const recovered=match(track,frames,entity);
  if(!recovered.mapped){refuse(entity.name,reason+'；自动匹配未完成：'+recovered.reason);return;}
  repairSamples+=recovered.mapped.length;applyMapped(entity,recovered.mapped,recovered);
  result.diagnostics.push(`${entity.name} 已通过连续车道路径重新匹配 ${recovered.mapped.length} 个轨迹点，最大路面修正 ${recovered.maxCorrection.toFixed(2)} m；保留源时间戳、主车及地图拓扑。`);
 }
 for(const entity of raw.entities){
  if(entity.name===ego||entity.referenceOnly||!vehicles.has(entity.category))continue;
  for(const track of continuousTracks(raw,entity.name)){
   if(!track.length||!track[0].state.visible)continue;
   const projected=[],alignment=sourceTrackAlignment(track,sources);let reason=null;
   for(const sample of track){
    const state=sample.state,roadId=id(state),source=sources.get(roadId),visits=visitsByRoad.get(roadId);
    if(!source||!visits?.length){reason=roadId?'来源支路或层级不在主车来源走廊内，未猜测目标道路':'缺少来源道路定位信息';break;}
    if(!Number.isFinite(state.sourceS)||!Number.isFinite(state.sourceT)||!Number.isInteger(state.sourceLaneId)){reason='来源车道坐标无效';break;}
    // Repeated visits to a road can indicate a loop or teleport; time-local evidence must select one continuous visit.
    const timeGap=visit=>Math.max(visit[0].index-sample.frameIndex,0,sample.frameIndex-visit.at(-1).index),visit=visits.reduce((best,value)=>!best||timeGap(value)<timeGap(best)?value:best,null);
    if(visits.filter(value=>timeGap(value)===timeGap(visit)).length>1){reason='来源道路被重复经过，当前时间无法唯一匹配走廊';break;}
    const reference=nearestReference(visit,state.sourceS),baseline=visit[0].state;
    if(!Number.isInteger(baseline.sourceLaneId)){reason='主车来源车道信息不完整';break;}
    const dir=direction(source,baseline.sourceLaneId),lane=lanesAt(source,state.sourceS).find(value=>value.id===state.sourceLaneId),sourceFrame=pointOnRoad(source,state.sourceS);
    if(!lane||!roadTypes.has(lane.type)||lane.width<.5||lane.direction&&lane.direction!=='standard'){reason='来源不是可匹配的标准方向机动车行驶车道';break;}
    if(!lanesAt(source,state.sourceS).some(value=>roadTypes.has(value.type)&&direction(source,value.id)===direction(source,lane.id)&&state.sourceT>=value.low-.15&&state.sourceT<=value.high+.15)){reason='来源车辆有意驶离车行区域，保留离路轨迹';break;}
    const laneHeading=sourceFrame.heading+(direction(source,lane.id)<0?Math.PI:0);
    if(Math.abs(angle(state.heading-laneHeading))>Math.PI/3&&!alignment.wrongWayPreserved){reason='车辆含横穿或独立转向，保留原运动以免压平交叉轨迹';break;}
    const surface=surfacePoint(source,state.sourceS,state.sourceT),height=state.position[1]-surface[1]-lane.height;
    if(Math.hypot(state.position[0]-surface[0],state.position[2]-surface[2])>.75){reason='来源道路定位与世界坐标不一致，未强制吸附';break;}
    if(Math.abs(height)>.65||state.airborne){reason='来源轨迹离地或层级不明确，未吸附到其他路面';break;}
    projected.push({...sample,source,reference:baseline,lane,height,station:(reference.distance+(state.sourceS-reference.state.sourceS)*dir)*scale,dir});
   }
   if(reason){if(reason.startsWith('来源支路')||reason==='主车来源车道信息不完整')repair(entity,track,reason);else refuse(entity.name,reason);continue;}
   // Vehicles sharing a source corridor, direction and uninterrupted frame interval must share one transform.
   // Independent endpoint fits can erase their separation even when each trajectory looks valid on its own.
   const corridor=[];for(const sample of projected){const next=JSON.stringify([sample.source.id,sample.reference.sourceLaneId,direction(sample.source,sample.lane.id)]);if(corridor.at(-1)!==next)corridor.push(next);}
   const key=JSON.stringify([projected[0].frameIndex,projected.at(-1).frameIndex,corridor]);
   let cohort=cohorts.get(key);if(!cohort){cohort={low:Infinity,high:-Infinity,actors:new Set()};cohorts.set(key,cohort);}
   cohort.low=Math.min(cohort.low,...projected.map(value=>value.station));cohort.high=Math.max(cohort.high,...projected.map(value=>value.station));cohort.actors.add(entity.name);
   prepared.push({entity,projected,cohort,alignment});
  }
 }
 const reported=new Set();
 for(const {entity,projected,cohort,alignment}of prepared){
   let reason=null;const {low,high}=cohort;let actorScale=1,shift=0;
   if(low<-.001||high>route.distance+.001){
    if(!fit){refuse(entity.name,'轨迹超出所选路线，需延长路线或启用缩放；保留端点延伸');continue;}
    if(high-low>route.distance){actorScale=route.distance/(high-low);shift=-low*actorScale;}
    else shift=low<0?-low:route.distance-high;
   }
   const mapped=[];
   for(const sample of projected){
    const station=sample.station*actorScale+shift,targetPoint=routePoint(route,station,targets),target=targets.get(String(targetPoint.roadId));
    if(!target||!Number.isFinite(targetPoint.s)||!Number.isInteger(targetPoint.laneId)){reason='目标路线缺少精确车道定位信息';break;}
    const targetLanes=lanesAt(target,targetPoint.s),anchor=targetLanes.find(value=>value.id===targetPoint.laneId),sourceLanes=lanesAt(sample.source,sample.state.sourceS),sourceAnchor=sourceLanes.find(value=>value.id===sample.reference.sourceLaneId);
    if(!anchor||!sourceAnchor){reason='来源或目标参考车道在该站点缺失';break;}
    const targetDir=direction(target,anchor.id),same=direction(sample.source,sample.lane.id)===sample.dir,wantedDir=same?targetDir:-targetDir;
    const available=connectedLanes(target,targetLanes,wantedDir,same?anchor.id:null,anchor.center).sort((a,b)=>a.center*targetDir-b.center*targetDir);
    const originals=connectedLanes(sample.source,sourceLanes,same?sample.dir:-sample.dir,same?sourceAnchor.id:null,sourceAnchor.center).sort((a,b)=>a.center*sample.dir-b.center*sample.dir);
    if(!available.length){reason=same?'目标道路没有同向可用车道':'目标道路没有反向可用车道，未把对向车改成同向车';break;}
    if(!originals.some(value=>value.id===sample.lane.id)){reason='来源车道被非行驶区域分隔，未跨越隔离带匹配';break;}
    const nearestIndex=(lanes,center)=>lanes.reduce((best,lane,index)=>Math.abs(lane.center-center)<Math.abs(lanes[best].center-center)?index:best,0);
    const sourceAnchorIndex=same?originals.findIndex(value=>value.id===sourceAnchor.id):nearestIndex(originals,sourceAnchor.center),targetAnchorIndex=same?available.findIndex(value=>value.id===anchor.id):nearestIndex(available,anchor.center);
    if(sourceAnchorIndex<0||targetAnchorIndex<0){reason='无法确定目标车道的相对次序';break;}
    const centerFor=lane=>available[Math.max(0,Math.min(available.length-1,targetAnchorIndex+originals.findIndex(value=>value.id===lane.id)-sourceAnchorIndex))];
    const targetLane=centerFor(sample.lane),sourceIndex=originals.findIndex(value=>value.id===sample.lane.id),sourceT=sample.state.sourceT;
    let lateral=targetLane.center+(sourceT-sample.lane.center)/sample.lane.width*targetLane.width;
    const neighbor=originals[sourceIndex+(sourceT>sample.lane.center?sample.dir:-sample.dir)];
    if(neighbor&&(sourceT-sample.lane.center)*(sourceT-neighbor.center)<=0){const fraction=(sourceT-sample.lane.center)/(neighbor.center-sample.lane.center);lateral=targetLane.center+(centerFor(neighbor).center-targetLane.center)*fraction;}
    const roadFrame=pointOnRoad(target,targetPoint.s),routeT=-(targetPoint.position[0]-roadFrame.x)*Math.sin(roadFrame.heading)+(-targetPoint.position[2]-roadFrame.y)*Math.cos(roadFrame.heading);
    if(same)lateral+=routeT-anchor.center;
    const width=Number(entity.dimensions?.width??1.8),margin=Math.max(0,width/2);
    const lowBound=Math.min(...available.map(value=>value.low))+margin,highBound=Math.max(...available.map(value=>value.high))-margin;
    if(lowBound>highBound+.001){reason='目标车道宽度不足以容纳当前模型';break;}
    const bounded=Math.max(lowBound,Math.min(highBound,lateral)),position=surfacePoint(target,targetPoint.s,bounded);position[1]+=targetLane.height+sample.height;
    mapped.push({...sample,time:sample.time,position,station,s:targetPoint.s,roadId:String(target.id),laneId:targetLane.id,heading:roadFrame.heading+(wantedDir<0?Math.PI:0)+(alignment.wrongWayPreserved?Math.PI:0),constrained:Math.abs(bounded-lateral)>.001||targetLane.id!==available[targetAnchorIndex+sourceIndex-sourceAnchorIndex]?.id});
   }
   if(!reason&&mapped.some((sample,index)=>index&&(sample.roadId!==mapped[index-1].roadId||sample.laneId!==mapped[index-1].laneId)))reason=match.validate(mapped,alignment.wrongWayPreserved);
   if(reason){if(['目标路线缺少精确车道定位信息','来源或目标参考车道在该站点缺失','目标道路没有同向可用车道','目标道路没有反向可用车道，未把对向车改成同向车'].includes(reason))repair(entity,projected,reason);else refuse(entity.name,reason);continue;}
   const adjusted=Math.abs(actorScale-1)>.001||Math.abs(shift)>.001;applyMapped(entity,mapped,{actorScale,adjusted,wrongWayPreserved:alignment.wrongWayPreserved});
   if(adjusted&&!reported.has(cohort)){reported.add(cohort);result.diagnostics.push(`${[...cohort.actors].join('、')} 的同走廊连续轨迹共用 ${actorScale.toFixed(4)} 倍纵向缩放、${shift.toFixed(2)} m 平移以适配所选路线；目标间纵向次序及间距比例保留，相对主车的间距及速度已改变，动作时刻不变。`);}
 }
 result.frames=frames.map((frame,index)=>patches.has(index)?{...frame,states:frame.states.map(state=>patches.get(index).get(state.name)??state)}:frame);
 result.roadFit.fitted=[...fitted.values()];result.roadFit.unresolved=[...unresolved].map(([actor,reasons])=>({actor,reasons:[...reasons]}));
 if(repairAttempts)result.roadFit.repair={method:'topology-map-match',attemptedTracks:repairAttempts,fittedSamples:repairSamples};
 if(fitted.size)result.diagnostics.push('已按目标路线的实际车道、宽度与路面高程匹配目标车辆；主车和全局路线保持不变，未检查车辆间碰撞。');
 for(const item of result.roadFit.fitted)if(item.laneConstrained)result.diagnostics.push(`${item.actor} 的可用车道数或宽度与来源不同，已约束在当前方向的车道范围内；请核对并行车辆间距。`);
 for(const item of result.roadFit.fitted)if(item.wrongWayPreserved)result.diagnostics.push(`${item.actor} 的连续位置与道路站程证实沿车道逆向运动；已保留逆向危险行为及原车道侧，未将其纠正为顺向行驶。`);
 for(const item of result.roadFit.unresolved)result.diagnostics.push(`${item.actor} 未完成道路匹配：${item.reasons.join('；')}。可调整路线或手工重绘目标轨迹。`);
 return result;
}
