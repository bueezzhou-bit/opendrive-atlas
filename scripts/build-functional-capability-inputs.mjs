import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import framework from '../src/domain/data/functional-framework.json' with {type:'json'};
import {capabilityCampaignPlan,CAPABILITY_CAMPAIGN_ID,CAPABILITY_MINIMUMS} from '../src/domain/functional-capability-campaign.js';
import {buildFunctionalReferences} from './build-functional-scenario-matrix.mjs';
import {parseXml,serializeXml,descendants,child,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad} from '../src/domain/viewer-map.js';
import {buildRouteGraph,planRoute,snapRoutePoint,laneCenter} from '../src/domain/viewer-route.js';

const hash=value=>createHash('sha256').update(value).digest('hex');
export async function buildCapabilityInputs(output,checklistFile,{trafficInterference=false,unitNumbers=null}={}){
 const checklist=JSON.parse(await readFile(checklistFile,'utf8')),campaign=capabilityCampaignPlan(framework,checklist);
 // Keep unsupported recipes visibly pending. Never rename a generic scene as proof of a capability.
 if(unitNumbers&&(!unitNumbers.length||unitNumbers.some(n=>!Number.isInteger(n)||![25,26,28,37,38,39,40].includes(n))))throw Error('Additional recipes are limited to reviewed stopping, disable, light, local-message and remote-input capabilities');
 const selected=campaign.templates.filter(t=>unitNumbers?unitNumbers.includes(t.unitNumber):t.id==='FC-002-006'||t.unitNumber>=29&&t.unitNumber<=36);
 const localState=t=>{
  const name=t.capability,u=t.unitNumber;
  if(u===25)return {key:'stopRequest',initial:'none',changed:'stop-requested-local'};
  if(u===26)return {key:'vehicleFault',initial:'none',changed:'fault-local'};
  if(u===28)return {key:'disableRequest',initial:'none',changed:name.includes('监测')?'grade-2-warning-request-local':'disable-request-local'};
  if(u===29)return {key:'attention',initial:'attentive',changed:name.includes('疲劳')?'fatigued':name.includes('离位')?'absent':name.includes('脱手')?'hands-off':'distracted'};
  if(u===30)return {key:'fallbackReady',initial:'ready',changed:'not-ready'};
  if(u===31)return {key:'activation',initial:'active',changed:'exit-request'};
  if(u===32)return {key:'intervention',initial:'none',changed:name.includes('横向')?'lateral-local':name.includes('纵向')?'longitudinal-local':'intervention-suppressed-local'};
  if(u===33)return {key:'override',initial:'none',changed:name.includes('横向')?'lateral':'longitudinal'};
  if(u===34)return {key:'takeover',initial:'requested',changed:'confirmed'};
  if(u===35)return {key:'display',initial:'idle',changed:name.includes('导航')?'navigation-path-local':'yield-decision-local'};
  if(u===37)return {key:'light',initial:'off',changed:name.includes('转向')?'indicatorLeft':name.includes('标识')?'specialPurposeLights':name.includes('危险')?'warningLights':name.includes('雾灯')?'fogLights':'lowBeam'};
  if(u===38)return {key:'roadMessage',initial:'none',changed:name.includes('上传')?'sent-local':'received-local'};
  if(u===39)return {key:'vehicleMessage',initial:'none',changed:name.includes('上传')?'sent-local':'received-local'};
  if(u===40)return {key:'remoteAssist',initial:'requested-local',changed:name.includes('操作')?'remote-stop-authorized-local':'assistance-received-local'};
  return {key:'warning',initial:'none',changed:name.includes('环境')?'obstacle':name.includes('操作')?'operation-prompt-local':'system-fault-local'};
 };
 const cases=selected.map(t=>t.id==='FC-002-006'?({id:t.id,unit:t.unitNumber,group:'高速公路通行',title:t.unit+' · '+t.capability,mode:'follow-stop',speedKmh:30,capabilityIds:t.capabilityIds,capabilityName:t.capability,
  patch({actors,on,track,state,plan,roadNodes,roads}){
   const road=roadNodes[0];road.attributes.length='1800';child(road,'planView').children[0].attributes.length='1800';roads.set(road.attributes.id,parseViewerRoad(road));
   const obstacle=actors.find(a=>a.name==='Lead');obstacle.name='StaticObstacle';obstacle.fn=()=>on(track,100);
   state('capabilityInput','静态障碍物输入','stationary-vehicle-on-ego-lane',[]);
   plan.capabilityContract={id:t.id,capabilityIds:t.capabilityIds,requiredActors:['StaticObstacle'],stationaryActors:['StaticObstacle'],sourceRows:t.sourceRows};
   plan.assumptions.push('高速公路静止车辆输入；泛化速度30–120 km/h、初始纵向距离40–200 m为工程探索范围，不是能力清单给定阈值。');
  }}):({id:t.id,unit:t.unitNumber,group:framework.units[t.unitNumber-1].category,title:t.unit+' · '+t.capability,mode:t.unitNumber===26?'lane-emergency':t.unitNumber===28?t.capability.includes('监测')?'disable-warning':'disable-lock':'state-stop',state:localState(t),...(t.unitNumber===37?{light:localState(t).changed}:{}),inputOnly:true,capabilityIds:t.capabilityIds,capabilityName:t.capability,
   patch({state,plan,actors,on,track,roadNodes,roads,c,events,N,object,ego,parameters}){
    const label=t.capability;
    state('capabilitySource','能力输入来源',t.capabilityIds.join(';'),[]);
    if(t.unitNumber===28){
     const definition={schema:'atlas-engineering-disable-input-v1',violationCount:3,observationWindowSeconds:30,grade:2,engineeringExample:true,pendingConfirmation:true};
     parameters.push(N('ParameterDeclaration',{name:'FunctionalDisableDefinition',parameterType:'string',value:JSON.stringify(definition)}));
     state('violationCount','违规次数工程输入','0',[[2,'1'],[3,'2'],[4,'3']]);state('violationGrade','违规等级工程输入','grade-0',[[4,'grade-2-engineering-example']]);plan.requestRelativeTimes=[2,3];
     plan.disableDefinition=definition;plan.assumptions.push('30秒内3次、等级2仅为待确认的分级禁用工程示例，不是清单或标准给定策略；真实禁用接口未接入。');
     if(!label.includes('监测')){
      const disabledAt=label.includes('过渡')?10.8:10.2,transition=plan.localStates.RuleState_systemAvailability.find(e=>e.time===5);transition.time=disabledAt;
      for(const event of events)if(descendants(event.action,'ParameterAction').some(a=>a.attributes.parameterRef==='RuleState_systemAvailability'))event.time=disabledAt;
      plan.safeDisableTime=disabledAt;plan.synchronizedTimes=[10.2,10.8];
      if(label.includes('过渡'))state('transitionStage','安全过渡参考阶段','automated-local',[[5,'decelerating-reference'],[10.2,'stopped-reference'],[10.8,'disabled-local']]);
     }
    }
    if(t.unitNumber===30)state('fallbackObservation','后援用户状态输入','ready-example',[[5,label.includes('姿态')?'leaning-away-example':label.includes('分心')?'distracted-example':label.includes('疲劳')?'fatigued-example':label.includes('离位')?'absent-example':'hands-off-example']]);
    if(t.unitNumber===31)state('exitCause','退出原因输入','none',[[4,label.includes('ODC')?'ODC-boundary-example':label.includes('故障')?'diagnosed-fault-example':'system-failure-example']]);
    if(t.unitNumber===34){state('takeoverRequest','接管请求输入','none',[[4,'requested-local']]);state('takeoverValidity','接管有效性输入','pending',[[5,'occupant-present-attentive-confirmed-example']]);}
    if(t.unitNumber===35)state('displayPayload','显示载荷输入','none',[[5,label.includes('导航')?'road-0/lane--1/route-reference':'decision-yield/target-ahead']]);
    if(t.unitNumber===36&&label.includes('故障'))state('systemFault','本地故障输入','none',[[4,'sensor-link-unavailable-example']]);
    if(t.unitNumber===36&&label.includes('环境'))state('environmentPayload','环境显示输入','road-map-loaded',[[5,'static-truck-ahead/on-ego-lane']]);
    if(t.unitNumber===36&&label.includes('环境')&&!actors.some(a=>a.name==='WarningObstacle'))actors.push({name:'WarningObstacle',kind:'truck',fn:()=>on(track,95)});
    if(t.unitNumber===37){
     if(label.includes('雾灯')){plan.environments[0].visibility=60;plan.environments[0].fog=true;}
     if(label.includes('标识')){state('automatedDrivingIndicator','自动驾驶标识灯工程映射','off',[[5,'special-purpose-light-local']]);plan.assumptions.push('自动驾驶标识灯使用XOSC specialPurposeLights作为工程灯态映射，未指定真实车辆灯具颜色、接口或法规要求。');}
     if(label.includes('远近')){
      c.lightSequence=[{time:9,type:'lowBeam',mode:'off'},{time:9,type:'highBeam',mode:'on'},{time:13,type:'highBeam',mode:'off'},{time:13,type:'lowBeam',mode:'on'}];
      for(const [time,value]of [[9,'highBeam'],[13,'lowBeam']]){plan.localStates.RuleState_light.push({time,value});events.push({time,name:'BeamInput',action:N('GlobalAction',{},[N('ParameterAction',{parameterRef:'RuleState_light'},[N('SetAction',{value})])])});}
      actors.push({name:'NightOncoming',kind:'car',fn:t=>{const p=on(track,500-12*t);return {...p,y:p.y+3.5,h:Math.PI};}});
      state('beamRequest','远近光切换条件输入','none',[[9,'clear-ahead-high-beam-example'],[13,'oncoming-near-dip-example']]);
      plan.assumptions.push('夜间先近光、远处对向车时切远光、对向车接近后恢复近光；9/13秒与对向车12m/s为工程参考，不代表量产灯光控制策略。');
     }
     state('lightingDemand','灯光触发条件输入','none',[[4,label.includes('转向')?'left-direction-request-local':label.includes('标识')?'automation-active-local':label.includes('危险')?'emergency-stop-request-local':label.includes('雾灯')?'visibility-60m-engineering-example':'low-illumination-night-example']]);
    }
    if(t.unitNumber>=38&&t.unitNumber<=40){
     const payload={schema:'atlas-local-message-v1',sourceUnit:t.unitId,capability:t.capability,sequence:1,timeMode:'native-trigger-time',transport:'local-engineering-input',realInterfaceVerified:false};
     if(label.includes('数据获取'))Object.assign(payload,{message:'road-state',sender:'EngineeringRSU',roadId:roadNodes[0].attributes.id,speedLimitKmh:40});
     else if(label.includes('上传'))Object.assign(payload,{message:'vehicle-state',sender:'Ego',recipient:'EngineeringRSU',stateSource:'actor-at-native-trigger'});
     else if(label.includes('盲区')){Object.assign(payload,{message:'occluded-object',object:'OccludedPedestrian',occluder:'OccludingTruck'});actors.push({name:'OccludingTruck',kind:'truck',fn:()=>{const p=on(track,80);return {...p,y:p.y+3.5,h:Math.PI};}},{name:'OccludedPedestrian',kind:'person',fn:()=>{const p=on(track,90);return {...p,y:p.y+4.25};}});plan.assumptions.push('路侧遮挡车辆和遮挡后行人均有实体输入；不声明已验证真实传感器遮挡或V2X感知接口。');}
     else if(label.includes('管制')){Object.assign(payload,{message:'lane-closed',roadId:roadNodes[0].attributes.id,laneId:-1,fromStation:300});for(const offset of [-.3,-1.5,-2.8])object(300,offset,.3,.3,'Road closure cone','construction-zone');}
     else if(label.includes('基础状态'))Object.assign(payload,{message:'neighbor-state',actor:'MessageLead',stateSource:'actor-at-native-trigger'});
     else if(label.includes('驾驶意图'))Object.assign(payload,{message:'braking-intent',actor:'MessageLead',referenceBrakingStart:5});
     else if(label.includes('特种')){Object.assign(payload,{message:'priority-request',actor:'PriorityVehicle',role:'emergency-engineering-example'});actors.push({name:'PriorityVehicle',kind:'worktruck',fn:t=>{const p=on(track,10+12*t);return {...p,y:p.y-3.5};}});state('priorityRole','优先车辆工程输入','none',[[5,'emergency-engineering-example']]);}
     else if(label.includes('列队')){Object.assign(payload,{message:'platoon-braking',leader:'MessageLead',members:['Ego','PlatoonFollower'],followerGap:35});actors.push({name:'PlatoonFollower',kind:'car',fn:t=>{const p=ego(t);return {...p,x:p.x-35};}});}
     else if(label.includes('操作'))Object.assign(payload,{message:'remote-stop-command',operator:'EngineeringRemoteOperator',authorization:'local-example-only'});
     else Object.assign(payload,{message:'remote-assistance-response',operator:'EngineeringRemoteOperator',recommendation:'hold-and-stop-local'});
     if(t.unitNumber===38){object(25,6,1,1,'EngineeringRSU','roadside-unit');state('rsuIdentity','路侧单元工程身份','EngineeringRSU',[]);}
     if(label.includes('数据获取')){const road=roadNodes[0];road.children=road.children.filter(n=>n.name!=='type');road.children.push(N('type',{s:0,type:'town'},[N('speed',{max:40,unit:'km/h'})]));}
     parameters.push(N('ParameterDeclaration',{name:'FunctionalMessageDefinition',parameterType:'string',value:JSON.stringify(payload)}));
     state('messagePayload','本地消息载荷','none',[[5,JSON.stringify({message:payload.message,actor:payload.actor??payload.sender??payload.object??'Ego',definition:'FunctionalMessageDefinition'})]]);
     plan.localMessage={...payload,externalTransportVerified:false,externalResponseVerified:false};
     plan.assumptions.push('消息载荷以XOSC ParameterAction写入并由原生参数观察器记录，时间以实际触发帧为准；发送、接收、授权状态仅为本地工程输入。');
    }
    plan.capabilityContract={id:t.id,capabilityIds:t.capabilityIds,sourceRows:t.sourceRows,localInputOnly:true,realInterfaceVerified:false};
    plan.assumptions.push(t.unitNumber<=28?'停车请求、故障、违规等级和禁用状态为显式本地工程注入；只验收字段、参考停车与状态顺序，不验证真实控制或违规识别接口。':t.unitNumber>=38?'消息、V2X状态和远程授权为显式本地工程注入；只验收XOSC字段、事件顺序与参考回放，不验证真实传输或操作接口。':'人体、控制权、DMS和HMI状态为显式本地工程注入；只验收XOSC字段、事件顺序与参考回放，不等同真实接口或系统响应通过。');
    if(trafficInterference){
     const road=roadNodes[0];road.attributes.length='1800';child(road,'planView').children[0].attributes.length='1800';roads.set(road.attributes.id,parseViewerRoad(road));
     const existing=actors.find(a=>a.name==='WarningObstacle'||t.unitNumber===39&&a.name==='MessageLead'),actor=existing?.name??'StaticObstacle',moving=actor==='MessageLead';
     if(moving){const original=existing.fn;existing.fn=t=>{const p=original(t);return {...p,x:p.x+15};};}
     if(!existing)actors.push({name:actor,kind:'car',fn:()=>on(track,100)});
     plan.trafficInterference={actor,type:moving?'braking-lead-vehicle':'stationary-vehicle',defaultDistance:moving?80:existing?95:100,engineeringExample:true,originalStateInputsRetained:true};
     plan.capabilityContract.requiredActors=[actor];plan.capabilityContract.stationaryActors=moving?[]:[actor];
     plan.assumptions.push(moving?'前车制动作为可执行交通干扰，初始间距可泛化，前车制动过程保持；危险类别来自实际双制动评估。':'经确认增加本车道静止车辆作为交通干扰；危险类别来自实际双制动评估，不将本地状态或接口标签当作危险结论。');
    }
   }}));
 const built=await buildFunctionalReferences(cases,output,{collection:'functional-capabilities',prefix:'FC'});
 for(const entry of built.entries){
  const t=selected.find(t=>t.id===entry.standardCaseId),folder=path.join(output,t.id),root=parseXml(await readFile(path.join(folder,'scene.xosc'),'utf8')),declarations=child(root,'ParameterDeclarations');
  const speed=declarations.children.find(p=>p.attributes.name==='EgoSpeed'),baseSpeed=Number(speed.attributes.value);speed.attributes.name='SpeedFactor';speed.attributes.value='1';
  const physical=t.id==='FC-002-006';
  const interference=trafficInterference&&!physical;
  declarations.children.push({name:'ParameterDeclaration',attributes:{name:physical?'ObstacleDistance':'InputOnset',parameterType:'double',value:physical?'100':'5'},children:[],text:''});
  const authoredPlan=JSON.parse(await readFile(path.join(folder,'execution-plan.json'),'utf8'));
  if(interference)declarations.children.push({name:'ParameterDeclaration',attributes:{name:'ObstacleDistance',parameterType:'double',value:String(authoredPlan.trafficInterference.defaultDistance)},children:[],text:''});
  // All vertices and Init agree; this changes the actual executable actor location.
  const storyboard=child(root,'Storyboard');
  for(const speed of descendants(storyboard,'AbsoluteTargetSpeed'))if(speed.attributes.value==='$EgoSpeed')speed.attributes.value='${'+baseSpeed+' * $SpeedFactor}';
  for(const group of descendants(storyboard,'ManeuverGroup').filter(g=>descendants(g,'EntityRef').some(e=>e.attributes.entityRef==='Ego'))){
   for(const timing of descendants(group,'Timing'))timing.attributes.scale='1';
   for(const vertex of descendants(group,'Vertex'))vertex.attributes.time='${'+vertex.attributes.time+' / $SpeedFactor}';
  }
  const obstacle=authoredPlan.trafficInterference?.actor??'StaticObstacle';
  const relocate=world=>{const delta=authoredPlan.trafficInterference?.type==='braking-lead-vehicle'?Number(world.attributes.x)-40-authoredPlan.trafficInterference.defaultDistance:0;world.attributes.x='${40 + $ObstacleDistance'+(delta?' + '+delta:'')+'}';};
  for(const p of descendants(storyboard,'Private').filter(p=>p.attributes.entityRef===obstacle))for(const world of descendants(p,'WorldPosition'))relocate(world);
  for(const group of descendants(storyboard,'ManeuverGroup').filter(g=>descendants(g,'EntityRef').some(e=>e.attributes.entityRef===obstacle)))for(const world of descendants(group,'WorldPosition'))relocate(world);
  if(!physical)for(const condition of descendants(storyboard,'SimulationTimeCondition')){
   const time=Number(condition.attributes.value),coupled=interference||[25,26,28].includes(t.unitNumber);if(coupled&&authoredPlan.synchronizedTimes?.includes(time))condition.attributes.value='${'+time+' / $SpeedFactor}';else if(coupled&&authoredPlan.requestRelativeTimes?.includes(time))condition.attributes.value='${($InputOnset - '+(5-time)+') / $SpeedFactor}';else if(time>=4&&time<=5.2)condition.attributes.value=coupled?'${('+ (time===5?'$InputOnset':'$InputOnset '+(time<5?'- 1':'+ 0.2'))+') / $SpeedFactor}':time===5?'$InputOnset':'${$InputOnset '+(time<5?'- 1':'+ 0.2')+'}';
  }
  const xml=serializeXml(root),plan=JSON.parse(await readFile(path.join(folder,'execution-plan.json'),'utf8'));plan.sceneSha256=hash(xml);
  plan.generalization={dimensions:[{id:'parameter:SpeedFactor',min:1,max:physical?4:2.5,step:.05,distribution:'uniform'},physical?{id:'parameter:ObstacleDistance',min:40,max:200,step:.05,distribution:'uniform'}:{id:'parameter:InputOnset',min:2,max:8,step:.05,distribution:'uniform'}],labels:{'parameter:SpeedFactor':'主车速度倍率（基准30 km/h，实际速度30×倍率 km/h）',...(physical?{'parameter:ObstacleDistance':'障碍物初始纵向距离（m）'}:{'parameter:InputOnset':'本地状态变化时刻（秒）'})},minimums:CAPABILITY_MINIMUMS};
  Object.assign(entry,{capabilityCampaign:{id:CAPABILITY_CAMPAIGN_ID,capabilityIds:t.capabilityIds,sourceRows:t.sourceRows,priority:t.priority},generationRequirements:{...CAPABILITY_MINIMUMS},description:physical?'高速公路本车道前方存在静止车辆，主车参考轨迹减速停车。可泛化主车速度与静止障碍物初始距离，并保留实际双制动评估。参数为工程示例，未接入被测系统。':t.capability+'：XOSC显式记录本地状态、触发条件及事件顺序，主车按参考轨迹减速停车。可调整输入时刻与轨迹速度倍率。人体状态、控制权与HMI接口为工程注入，真实接口未验证。',tags:[...entry.tags,t.capability,...(physical?['静止车辆','初始间距','高速公路']:['本地状态与事件','真实接口未验证'])],semanticRevision:'20261115-capability-v1'});
  if(interference){
   plan.generalization.dimensions.push({id:'parameter:ObstacleDistance',min:80,max:200,step:.05,distribution:'uniform'});
   plan.generalization.labels['parameter:ObstacleDistance']=plan.trafficInterference.type==='braking-lead-vehicle'?'制动前车初始纵向间距（m）':'本车道静止车辆初始纵向距离（m）';
   plan.generalization.labels['parameter:InputOnset']='参考状态时刻（秒；实际时刻按速度倍率同步缩放）';
   Object.assign(entry,{semanticRevision:'20261115-traffic-v2',trafficInterference:plan.trafficInterference,description:entry.description+'典型交通干扰为本车道静止车辆；状态时刻与参考运动同步缩放，原功能输入保留。',tags:[...entry.tags,'静止车辆交通干扰','原始功能输入保留']});
  }
  if(t.unitNumber===37){entry.description=t.capability+'：XOSC同时记录触发条件、功能状态与原生LightStateAction；回放观察灯态切换。'+(t.capability.includes('雾灯')?'输入能见度60m；':t.capability.includes('远近')?'夜间近光→远光→对向车接近后恢复近光；':'')+'时刻、亮度及标识灯映射为工程示例，真实控制接口未验证。'+(interference?'本车道静止车辆干扰保留，风险类别按实际双制动评估。':'');entry.tags.push('原生灯态轨道',...(t.capability.includes('雾灯')?['低能见度','工程能见度60m']:t.capability.includes('远近')?['夜间','低照明','对向来车','远近光切换']:[]));}
  if(t.unitNumber>=38&&t.unitNumber<=40){const moving=plan.trafficInterference?.type==='braking-lead-vehicle';entry.description=t.capability+'：XOSC记录带功能来源、参与者引用和本地传输声明的结构化消息，原生回放保留实际触发时刻与载荷。'+(t.unitNumber===38?'含路侧单元工程设施及对应道路输入；':t.unitNumber===39?'含可观察的前车制动、相关交通参与者与状态引用；':'含远程请求、工程授权或建议及停车参考轨迹；')+(interference?moving?'前车间距可泛化，制动轨迹保留。':'本车道静止车辆干扰保留。':'独立功能消息输入保留。')+'参数均为工程示例，V2X传输、云端及远程操作真实接口未验证。';entry.tags=entry.tags.filter(tag=>!['静止车辆交通干扰','本地状态与事件'].includes(tag));entry.tags.push('本地结构化消息',...(interference?[moving?'前车制动交通干扰':'静止车辆交通干扰']:[]),'真实传输接口未验证');}
  if([25,26,28].includes(t.unitNumber)){
   const onset=plan.generalization.dimensions.find(d=>d.id==='parameter:InputOnset');onset.max=5;
   if(t.unitNumber===28)onset.min=4;
   entry.description=t.capability+'：保留停车请求或故障／违规等级输入，主车沿本车道参考轨迹减速停车。'+(plan.safeDisableTime?'停车后再记录禁用状态，状态时刻与速度倍率同步。':'')+(t.unitNumber===28?'违规次数3、观察窗口30秒、等级2为待确认工程示例。':'')+'本车道静止车辆提供独立交通干扰，风险按实际双制动结果分类；真实制动控制与系统禁用接口未验证。';
   entry.tags=entry.tags.filter(tag=>tag!=='本地状态与事件');entry.tags.push('本车道停车参考','真实控制接口未验证',...(t.unitNumber===28?['分级禁用工程输入','策略阈值待确认']:[]));
   plan.assumptions.push('请求时刻范围2–5秒（随速度倍率缩放），保持请求先于参考制动启动；不是实车控制响应时延验收。');
  }
  const roadXml=parseXml(await readFile(path.join(folder,'map.xodr'),'utf8')),road=children(roadXml,'road').map(parseViewerRoad)[0],graph=buildRouteGraph([road],[]),from=laneCenter(road,0,-1,.01),to=laneCenter(road,0,-1,road.length-.01),route=planRoute(graph,[snapRoutePoint(graph,road.id,from),snapRoutePoint(graph,road.id,to)]);
  await writeFile(path.join(folder,'route.json'),JSON.stringify(route));
  await writeFile(path.join(folder,'scene.xosc'),xml);await writeFile(path.join(folder,'execution-plan.json'),JSON.stringify(plan,null,2));
 }
 await writeFile(path.join(output,'index.json'),JSON.stringify({version:1,entries:built.entries},null,2));
 await writeFile(path.join(output,'campaign.json'),JSON.stringify({...campaign,templates:campaign.templates.map(t=>({...t,inputStatus:selected.some(s=>s.id===t.id)?'staged-unverified':'recipe-pending'})),complete:false},null,2));
 return {templates:built.templates,sourceRows:campaign.sourceRows,pending:campaign.templates.length-built.templates};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(await buildCapabilityInputs(process.argv[2],process.argv[3],{trafficInterference:process.argv.includes('--traffic'),unitNumbers:process.argv.find(a=>a.startsWith('--units='))?.slice(8).split(',').map(Number)})));
