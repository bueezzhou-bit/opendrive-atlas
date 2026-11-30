import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {parseXml,serializeXml,child,children,descendants} from '../src/domain/xml-lite.js';
import {parseViewerRoad} from '../src/domain/viewer-map.js';
import {buildRouteGraph,snapRoutePoint,planRoute} from '../src/domain/viewer-route.js';

const [auditFile,stage]=process.argv.slice(2),audit=JSON.parse(await readFile(auditFile,'utf8')),entry=audit.rows.find(r=>r.entry.standardCaseId==='FM-057').entry;
const source=path.resolve('src/web/assets/scenario-library',path.dirname(entry.scenario)),folder=path.join(stage,entry.standardCaseId),raw={};
for(const name of ['scene.xosc','map.xodr','FunctionalActors.xosc','replay.bin','native-validation.json'])raw[name]=await readFile(path.join(source,name));
const hash=v=>createHash('sha256').update(v).digest('hex'),root=parseXml(raw['scene.xosc'].toString()),map=parseXml(raw['map.xodr'].toString()),run=JSON.parse(gunzipSync(raw['replay.bin'])),storyboard=child(root,'Storyboard'),declarations=child(root,'ParameterDeclarations');
const expr=v=>'${'+v+'}',inner=v=>String(v).startsWith('${')?String(v).slice(2,-1):String(v);
for(const [name,parameterType,value]of [['AtlasSpeedFactor','double',1],['AtlasFollowerSpeedFactor','double',1.1],['AtlasInitialGap','double',14],['AtlasTrafficInterference','boolean',false]])declarations.children.push({name:'ParameterDeclaration',attributes:{name,parameterType,value:String(value)},children:[],text:''});
declarations.children.push({name:'ParameterDeclaration',attributes:{name:'FunctionalRiskModel',parameterType:'string',value:'unbraked-route-v1'},children:[],text:''});
for(const vertex of descendants(storyboard,'Vertex'))vertex.attributes.time=expr('('+inner(vertex.attributes.time)+') / $AtlasSpeedFactor');
for(const timing of descendants(storyboard,'Timing'))timing.attributes.offset=expr('('+inner(timing.attributes.offset??0)+') / $AtlasSpeedFactor');
for(const condition of descendants(storyboard,'SimulationTimeCondition'))condition.attributes.value=expr('('+inner(condition.attributes.value)+') / $AtlasSpeedFactor');
for(const speed of descendants(storyboard,'AbsoluteTargetSpeed'))speed.attributes.value=expr('('+inner(speed.attributes.value)+') * $AtlasSpeedFactor');
// Observe both independently timed trajectories to completion, within the native 180 s limit.
for(const condition of descendants(child(storyboard,'StopTrigger'),'SimulationTimeCondition'))condition.attributes.value=expr('60 / $AtlasSpeedFactor');
const graph=buildRouteGraph(children(map,'road').map(parseViewerRoad),children(map,'junction')),egoFrames=run.frames.map(f=>f.states.find(s=>s.name==='Ego')),tail=egoFrames.at(-1),start=snapRoutePoint(graph,String(tail.sourceRoadId),tail.position);
if(start.distance>.05)throw Error('Recorded ramp tail does not agree with the declared lane');
const continuations=[];
for(const node of graph.nodes.values())if(node.road.id==='0')try{const target={node:node.id,roadId:node.road.id,laneId:node.lane.id,section:node.index,s:node.end-node.dir*.01},route=planRoute(graph,[start,target]);if(route.distance>=1100)continuations.push(route);}catch{}
const continuation=continuations.sort((a,b)=>b.distance-a.distance)[0];if(!continuation)throw Error('No connected, declared main-road continuation');
const dense=[],append=p=>{const prior=dense.at(-1),gap=prior?Math.hypot(...p.position.map((v,i)=>v-prior.position[i])):0;if(prior&&gap<1e-5)return;dense.push({...p,distance:(prior?.distance??0)+gap});};
for(const s of egoFrames)append({position:s.position,roadId:String(s.sourceRoadId),laneId:s.sourceLaneId,s:s.sourceS,bank:0});
for(const p of continuation.dense)append(p);
const route={...continuation,dense,distance:dense.at(-1).distance,waypoints:dense.filter((_,i)=>i===0||i===dense.length-1||i%20===0),provenance:{model:'recorded-ramp-path-and-explicit-connected-main-road',originalTailDistanceFromLaneM:start.distance}};
const N=(name,attributes={},nodes=[])=>({name,attributes:Object.fromEntries(Object.entries(attributes).map(([k,v])=>[k,String(v)])),children:nodes,text:''});
const actor='AtlasRampFollowingVehicle',first=egoFrames[0],baseSpeed=8.333333333333396;
if(first.sourceS<17)throw Error('Following gap is not covered by the source approach');
child(root,'Entities').children.push(N('ScenarioObject',{name:actor},[N('CatalogReference',{catalogName:'FunctionalActors',entryName:'car'})]));
const roadPose=u=>N('Position',{},[N('RoadPosition',{roadId:first.sourceRoadId,s:expr(first.sourceS+' - $AtlasInitialGap * '+(1-u)),t:first.sourceT},[N('Orientation',{type:'relative',h:0,p:0,r:0})])]);
child(child(storyboard,'Init'),'Actions').children.push(N('Private',{entityRef:actor},[N('PrivateAction',{},[N('TeleportAction',{},[roadPose(0)])]),N('PrivateAction',{},[N('VisibilityAction',{graphics:'$AtlasTrafficInterference',traffic:'$AtlasTrafficInterference',sensors:'$AtlasTrafficInterference'})])]));
const vertices=[];for(let i=0;i<=16;i++){const u=i/16;vertices.push(N('Vertex',{time:i===0?0:expr('$AtlasInitialGap * '+u+' / ('+baseSpeed+' * $AtlasFollowerSpeedFactor * $AtlasSpeedFactor)')},[roadPose(u)]));}
let indexAt=1;for(let distance=1;distance<=160;distance++){while(dense[indexAt].distance<distance)indexAt++;const a=dense[indexAt-1],b=dense[indexAt],u=(distance-a.distance)/(b.distance-a.distance),position=a.position.map((v,i)=>v+(b.position[i]-v)*u),h=Math.atan2(-(b.position[2]-a.position[2]),b.position[0]-a.position[0]);vertices.push(N('Vertex',{time:expr('($AtlasInitialGap + '+distance+') / ('+baseSpeed+' * $AtlasFollowerSpeedFactor * $AtlasSpeedFactor)')},[N('Position',{},[N('WorldPosition',{x:position[0],y:-position[2],z:position[1],h})])]));}
const trigger=N('StartTrigger',{},[N('ConditionGroup',{},[N('Condition',{name:'AtlasFollowerStart',delay:0,conditionEdge:'none'},[N('ByValueCondition',{},[N('SimulationTimeCondition',{value:0,rule:'greaterOrEqual'})])])])]);
const action=N('PrivateAction',{},[N('RoutingAction',{},[N('FollowTrajectoryAction',{},[N('Trajectory',{name:actor,closed:false},[N('Shape',{},[N('Polyline',{},vertices)])]),N('TimeReference',{},[N('Timing',{domainAbsoluteRelative:'absolute',scale:1,offset:0})]),N('TrajectoryFollowingMode',{followingMode:'position'})])])]);
child(storyboard,'Story').children.push(N('Act',{name:actor},[N('ManeuverGroup',{name:actor,maximumExecutionCount:1},[N('Actors',{selectTriggeringEntities:false},[N('EntityRef',{entityRef:actor})]),N('Maneuver',{name:actor},[N('Event',{name:actor,priority:'parallel'},[N('Action',{name:actor},[action]),structuredClone(trigger)])])]),structuredClone(trigger),N('StopTrigger')]));
const dimensions=[{id:'parameter:AtlasSpeedFactor',min:.8,max:1.2,step:.05,distribution:'uniform'},{id:'parameter:AtlasFollowerSpeedFactor',min:.8,max:1.4,step:.05,distribution:'uniform'},{id:'parameter:AtlasInitialGap',min:10,max:16,step:.1,distribution:'uniform'}],xml=serializeXml(root),mapXml=raw['map.xodr'].toString();
const plan={version:1,templateId:entry.id,title:entry.title,sourceScenario:entry.scenario,sourceSceneSha256:hash(raw['scene.xosc']),sourceMapSha256:hash(raw['map.xodr']),sceneSha256:hash(xml),mapSha256:hash(mapXml),catalogSha256:hash(raw['FunctionalActors.xosc']),duration:60,maximumObservedSpeedMps:Math.max(...egoFrames.map(s=>Math.abs(s.speed))),riskOptions:{baselineModel:'unbraked-route-v1',deceleration:6,reactionTime:.2,comparisonDeceleration:3,comparisonModel:'dual-braking-v1'},generalization:{dimensions,parameters:{AtlasTrafficInterference:true},labels:{'parameter:AtlasSpeedFactor':'原匝道场景同步时序倍率','parameter:AtlasFollowerSpeedFactor':'后车相对自车的行驶速度倍率','parameter:AtlasInitialGap':'匝道上已核实道路内的后车初始间距（m）'}},minimums:{nominalCount:30,danger:10,edge:10},assumptions:['保留原来两条空间路径、参与者和汇入等待状态，新增沿已记录匝道路径接近的后车；每个采样值实际改变后车速度或间距','延长观察窗口，等待全部动作自然完成；后续路线只使用地图已有车道连接','参数范围为工程输入；风险模型不证明真实车辆动力学或被测系统能力'],originalNativeProof:JSON.parse(raw['native-validation.json']).passed};
await mkdir(folder,{recursive:true});
for(const [name,value]of [['scene.xosc',xml],['map.xodr',mapXml],['FunctionalActors.xosc',raw['FunctionalActors.xosc']],['execution-plan.json',JSON.stringify(plan,null,2)],['route.json',JSON.stringify(route)],['original-reference.xosc',raw['scene.xosc']],['original-map.xodr',raw['map.xodr']]])await writeFile(path.join(folder,name),value);
const index=JSON.parse(await readFile(path.join(stage,'index.json'),'utf8'));index.entries=index.entries.filter(e=>e.id!==entry.id);index.entries.push({...entry,preparedDirectory:folder,generationRequirements:plan.minimums,automaticPreset:{...plan.generalization,riskOptions:plan.riskOptions}});await writeFile(path.join(stage,'index.json'),JSON.stringify(index,null,2));
console.log(JSON.stringify({caseId:entry.standardCaseId,routeDistance:route.distance,dimensions}));
