import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {parseXml,serializeXml,child,children,descendants} from '../src/domain/xml-lite.js';
import {parseViewerRoad,surfacePoint} from '../src/domain/viewer-map.js';
import {lanesAt} from '../src/domain/scenario-road-fit-lanes.js';
import {finalizeLowSpeedCorridors} from './finalize-low-speed-corridors.mjs';
import {LOW_SPEED_BASELINE_MODEL} from '../src/domain/scenario-low-speed-risk.js';

const N=(name,attributes={},children=[])=>({name,attributes:Object.fromEntries(Object.entries(attributes).map(([k,v])=>[k,String(v)])),children,text:''});
const hash=v=>createHash('sha256').update(v).digest('hex');
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const expr=value=>'${'+value+'}';
const trigger=time=>N('StartTrigger',{},[N('ConditionGroup',{},[N('Condition',{name:'HazardTime',delay:0,conditionEdge:'none'},[N('ByValueCondition',{},[N('SimulationTimeCondition',{value:time,rule:'greaterOrEqual'})])])])]);
const world=(x,y,z,h)=>N('Position',{},[N('WorldPosition',{x,y,z,h})]);
const visibility=()=>N('PrivateAction',{},[N('VisibilityAction',{graphics:'$TrafficInterference',traffic:'$TrafficInterference',sensors:'$TrafficInterference'})]);

/** Recover only the observed path and an explicitly sampled continuation on its actual XODR road. */
function knownRoute(run,map,low,plan){
 const dense=[],segments=[];
 const append=p=>{const before=dense.at(-1);if(before&&distance(p.position,before.position)<1e-5)return;const d=(before?.distance??0)+(before?distance(p.position,before.position):0);dense.push({...p,distance:d});const prior=segments.at(-1);if(prior?.roadId===p.roadId&&prior.laneId===p.laneId)prior.to=p.s;else segments.push({roadId:p.roadId,laneId:p.laneId,from:p.s,to:p.s});};
 if(plan.plannedContinuation){for(const point of plan.plannedContinuation.points)append({...point,bank:0});}else for(const f of run.frames){const s=f.states.find(s=>s.name===run.ego);if(!s?.visible||s.jump)throw Error('Discontinuous source route');append({position:s.position,roadId:String(s.sourceRoadId??''),laneId:s.sourceLaneId??0,s:s.sourceS??0,heading:s.heading,bank:0});}
 if(!low){const planned=plan.plannedContinuation?.points.at(-1),last=run.frames.at(-1).states.find(s=>s.name===run.ego),before=plan.plannedContinuation?.points.at(-2),state=planned?{position:planned.position,sourceRoadId:planned.roadId,sourceLaneId:planned.laneId,sourceS:planned.s,sourceT:planned.t,heading:Math.atan2(-(planned.position[2]-before.position[2]),planned.position[0]-before.position[0])}:last,road=children(map,'road').map(parseViewerRoad).find(r=>r.id===String(state.sourceRoadId));if(!road||!Number.isFinite(state.sourceS)||!Number.isFinite(state.sourceT))throw Error('No proven tail road');const a=surfacePoint(road,state.sourceS,state.sourceT),b=surfacePoint(road,Math.min(road.length,state.sourceS+.1),state.sourceT),heading=Math.atan2(-(b[2]-a[2]),b[0]-a[0]),dir=Math.cos(angle(state.heading-heading))>=0?1:-1;
  if(distance(a,state.position)>.1)throw Error('Tail does not agree with XODR');
  const end=dir===1?road.length-.01:.01;for(let s=state.sourceS+dir;s*dir<end*dir;s+=dir)append({position:surfacePoint(road,s,state.sourceT),roadId:road.id,laneId:state.sourceLaneId,s,bank:0});
  if(dense.at(-1).distance-dense.findLast(p=>distance(p.position,state.position)<.05).distance<400)throw Error('Insufficient known forward road');
 }
 return {distance:dense.at(-1).distance,dense,segments,waypoints:dense.filter((p,i)=>i===0||i===dense.length-1||i%20===0),laneChanges:[],speedLimits:[],signalHeads:run.sourceSignals??[],provenance:{model:'native-path-and-explicit-xodr-continuation-v1',lowSpeed:low}};
}

const [stage,...argumentsList]=process.argv.slice(2),ids=argumentsList.filter(a=>!a.startsWith('--')),tolerant=argumentsList.includes('--continue-on-error'),outcomes=[],index=JSON.parse(await readFile(path.join(stage,'index.json'),'utf8'));
for(const entry of index.entries.filter(e=>!ids.length||ids.includes(e.standardCaseId))){try{
 const dir=path.join(stage,entry.standardCaseId),plan=JSON.parse(await readFile(path.join(dir,'execution-plan.json'),'utf8'));
 if(plan.generalization){entry.trafficInterference=plan.trafficInterference;entry.riskModel=plan.riskOptions.baselineModel;outcomes.push({id:entry.standardCaseId,status:'already-augmented'});continue;}
 if(plan.pendingConditions?.length)throw Error('Unresolved dedicated input: '+entry.standardCaseId);
 const proof=JSON.parse(await readFile(path.join(dir,'native-validation.json'),'utf8'));if(!proof.passed)throw Error('Source probe failed: '+entry.standardCaseId);
 const run=JSON.parse(gunzipSync(await readFile(path.join(dir,'replay.bin'))));run.ego='Ego';
 const low=plan.sourceRecipe.lowSpeedModel,map=parseXml(await readFile(path.join(dir,'map.xodr'),'utf8')),route=knownRoute(run,map,low,plan),root=parseXml(await readFile(path.join(dir,'scene.xosc'),'utf8')),storyboard=child(root,'Storyboard'),declarations=child(root,'ParameterDeclarations');
 // Synchronize all authored participants and local inputs; the resource observation limit stays fixed.
 const p=declarations.children.find(n=>n.attributes.name==='EgoSpeed'),speed=Number(p.attributes.value);for(const v of descendants(storyboard,'AbsoluteTargetSpeed'))if(v.attributes.value==='$EgoSpeed')v.attributes.value=expr(speed+' * $SpeedFactor');declarations.children=declarations.children.filter(n=>n.attributes.name!=='EgoSpeed');
 declarations.children.push(N('ParameterDeclaration',{name:'SpeedFactor',parameterType:'double',value:1}),N('ParameterDeclaration',{name:'TrafficInterference',parameterType:'boolean',value:false}),N('ParameterDeclaration',{name:'FunctionalRiskModel',parameterType:'string',value:low?LOW_SPEED_BASELINE_MODEL:'unbraked-route-v1'}));
 for(const timing of descendants(storyboard,'Timing'))timing.attributes.scale='1';
 for(const vertex of descendants(storyboard,'Vertex'))vertex.attributes.time=expr(vertex.attributes.time+' / $SpeedFactor');
 for(const condition of descendants(child(storyboard,'Story'),'SimulationTimeCondition'))condition.attributes.value=expr(condition.attributes.value+' / $SpeedFactor');
 const name='CapabilityTrafficInterference',kind='car';
 child(root,'Entities').children.push(N('ScenarioObject',{name},[N('CatalogReference',{catalogName:'FunctionalActors',entryName:kind})]));
 let position,motion=null,interference;
 const dimensions=[{id:'parameter:SpeedFactor',min:low?(plan.matrixCase.unit===6||plan.crossFloor?1:plan.matrixCase.unit===7?.65:.9):1,max:low?1.25:2.5,step:.05,distribution:'uniform'}],labels={'parameter:SpeedFactor':low?'低速参考时序倍率（保留挡位及方向；最大4.2m/s）':'原参考场景时序倍率（主车、原参与者和本地事件同步）'};
 if(low){
  const roads=new Map(children(map,'road').map(n=>[n.attributes.id,parseViewerRoad(n)])),eligible=f=>{const state=f.states.find(s=>s.name==='Ego'),road=roads.get(String(state?.sourceRoadId)),lane=road&&lanesAt(road,state.sourceS).find(l=>l.id===state.sourceLaneId);return f.time>1&&f.time<run.duration-4&&Math.abs(state?.speed??0)>.5&&road&&lane?.width>=2.8&&state.sourceS>16&&state.sourceS<road.length-16;},candidates=run.frames.filter(eligible),f=candidates[Math.floor(candidates.length*.45)];if(!f)throw Error('No proven on-road low-speed conflict corridor');
  const state=f.states.find(s=>s.name==='Ego'),road=roads.get(String(state.sourceRoadId)),lane=lanesAt(road,state.sourceS).find(l=>l.id===state.sourceLaneId),next=surfacePoint(road,state.sourceS+.1,lane.center),here=surfacePoint(road,state.sourceS,lane.center),roadHeading=Math.atan2(-(next[2]-here[2]),next[0]-here[0]),direction=Math.cos(angle(state.heading-roadHeading))>=0?1:-1,extent=Math.floor(Math.min(30,state.sourceS-8,road.length-state.sourceS-8)*100)/100,lateral=Math.floor(Math.min(3,(lane.width-1.8)/2-.1)*20)/20;
  if(extent<8||lateral<.05)throw Error('Intruding vehicle does not fit the retained road corridor');
  const pose=l=>N('Position',{},[N('RoadPosition',{roadId:road.id,s:state.sourceS+direction*l,t:expr(lane.center+' + $IntrusionOffset')},[N('Orientation',{type:'relative',h:direction>0?Math.PI:0,p:0,r:0})])]);position=pose(extent);
  const vertices=[[0,extent],[expr('$IntrusionTime - 6'),extent],[expr('$IntrusionTime + 6'),-extent],[plan.duration,-extent]].map(([time,l])=>N('Vertex',{time},[pose(l)]));
  motion=N('PrivateAction',{},[N('RoutingAction',{},[N('FollowTrajectoryAction',{},[N('Trajectory',{name,closed:false},[N('Shape',{},[N('Polyline',{},vertices)])]),N('TimeReference',{},[N('Timing',{domainAbsoluteRelative:'absolute',scale:1,offset:0})]),N('TrajectoryFollowingMode',{followingMode:'position'})])])]);
  const time=Math.max(8,Math.min(plan.duration-8,Math.round(f.time*20)/20)),speedMin=dimensions[0].min;declarations.children.push(N('ParameterDeclaration',{name:'IntrusionTime',parameterType:'double',value:time}),N('ParameterDeclaration',{name:'IntrusionOffset',parameterType:'double',value:0}));
  dimensions.push({id:'parameter:IntrusionTime',min:Math.max(8,Math.floor(time/1.25)-5),max:Math.min(plan.duration-8,Math.ceil(time/speedMin)+5),step:.05,distribution:'uniform'},{id:'parameter:IntrusionOffset',min:-lateral,max:lateral,step:.05,distribution:'uniform'});
  Object.assign(labels,{'parameter:IntrusionTime':'对向车辆侵入操作走廊的时刻（秒；工程交通干扰）','parameter:IntrusionOffset':'侵入车辆在保留道路走廊内的横向偏移（m）'});
  interference={type:'opposing-vehicle-intrusion',actor:name,referenceDefault:false,anchor:{time:f.time,position:state.position,heading:state.heading,roadId:road.id,laneId:lane.id,s:state.sourceS,t:lane.center},extent,lateral,speedMps:extent/6,engineering:true,assumption:'额外对向车辆侵入主车操作走廊，不将该交通违法行为归属于被测主车；仅在已确认的原地图内运动'};
 }else{
  const planned=plan.plannedContinuation?.points.at(-1),prior=plan.plannedContinuation?.points.at(-2),s=planned?{position:planned.position,heading:Math.atan2(-(planned.position[2]-prior.position[2]),planned.position[0]-prior.position[0]),sourceRoadId:planned.roadId,sourceLaneId:planned.laneId,sourceS:planned.s,sourceT:planned.t,sourceLaneOffset:0}:run.frames.at(-1).states.find(s=>s.name==='Ego'),road=children(map,'road').map(parseViewerRoad).find(r=>r.id===String(s.sourceRoadId)),forward=surfacePoint(road,s.sourceS+.1,s.sourceT),direction=Math.cos(angle(s.heading-Math.atan2(-(forward[2]-s.position[2]),forward[0]-s.position[0])))>=0?1:-1;
  const maxGap=Math.min(650,direction===1?road.length-s.sourceS-10:s.sourceS-10);if(maxGap<400)throw Error('Road too short for traffic interference');
  position=N('Position',{},[N('LanePosition',{roadId:road.id,laneId:s.sourceLaneId,s:expr(s.sourceS+' + '+direction+' * $HazardGap'),offset:s.sourceLaneOffset??0})]);
  declarations.children.push(N('ParameterDeclaration',{name:'HazardGap',parameterType:'double',value:maxGap}));dimensions.push({id:'parameter:HazardGap',min:20,max:Math.floor(maxGap),step:.05,distribution:'uniform'});labels['parameter:HazardGap']='原参考末位后、同一真实道路上的静止车间距（m）';
  interference={type:'tail-lane-static-vehicle',actor:name,referenceDefault:false,roadId:road.id,laneId:s.sourceLaneId,tailS:s.sourceS,direction,engineering:true};
 }
 child(child(storyboard,'Init'),'Actions').children.push(N('Private',{entityRef:name},[N('PrivateAction',{},[N('TeleportAction',{},[position])]),visibility()]));
 if(motion)child(storyboard,'Story').children.push(N('Act',{name},[N('ManeuverGroup',{name,maximumExecutionCount:1},[N('Actors',{selectTriggeringEntities:false},[N('EntityRef',{entityRef:name})]),N('Maneuver',{name},[N('Event',{name,priority:'parallel'},[N('Action',{name},[motion]),trigger(0)])])]),trigger(0),N('StopTrigger')]));
 plan.trafficInterference=interference;plan.generalization={dimensions,labels,parameters:{TrafficInterference:true},minimums:entry.generationRequirements};plan.riskOptions={baselineModel:low?LOW_SPEED_BASELINE_MODEL:'unbraked-route-v1',deceleration:6,reactionTime:.2,comparisonDeceleration:3,comparisonModel:'dual-braking-v1'};
 plan.actors.push({name,kind,visibility:'optional-traffic-interference'});plan.assumptions.push('原功能参考默认关闭独立交通干扰；批量泛化快照显式启用该参与者，风险类别只按实际双制动结果判定。');
 const xml=serializeXml(root);plan.sceneSha256=hash(xml);entry.trafficInterference=interference;entry.riskModel=plan.riskOptions.baselineModel;entry.tags.push(low?'对向车辆侵入操作走廊（工程交通干扰）':'末段车道静止车干扰');entry.description+='原功能参考与独立交通干扰分别记录，具体场景按实际双制动结果归类。';
 await writeFile(path.join(dir,'scene.xosc'),xml);await writeFile(path.join(dir,'execution-plan.json'),JSON.stringify(plan,null,2));await writeFile(path.join(dir,'route.json'),JSON.stringify(route));console.log(JSON.stringify({id:entry.standardCaseId,model:plan.riskOptions.baselineModel,route:route.distance,dimensions}));outcomes.push({id:entry.standardCaseId,status:'augmented'});
}catch(error){outcomes.push({id:entry.standardCaseId,status:'pending',error:error.message});console.error(entry.standardCaseId+': '+error.message);if(!tolerant)throw error;}finally{await writeFile(path.join(stage,'index.json'),JSON.stringify(index,null,2));await writeFile(path.join(stage,'augmentation-results.json'),JSON.stringify(outcomes,null,2));}
}
await writeFile(path.join(stage,'index.json'),JSON.stringify(index,null,2));

await finalizeLowSpeedCorridors(stage);
