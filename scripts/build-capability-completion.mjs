import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {appendCapabilityRoundaboutExit} from './capability-roundabout.mjs';
import {configureCrossFloor} from './capability-crossfloor.mjs';
import framework from '../src/domain/data/functional-framework.json' with {type:'json'};
import {buildFunctionalReferences} from './build-functional-scenario-matrix.mjs';
import {parseXml,serializeXml,child,children,descendants} from '../src/domain/xml-lite.js';
import {parseViewerRoad} from '../src/domain/viewer-map.js';
import {editRoadShape,roadShapePoints,extendRoadShape} from '../src/domain/viewer-shape.js';
import {LOW_SPEED_BASELINE_MODEL} from '../src/domain/scenario-low-speed-risk.js';

const hash=v=>createHash('sha256').update(v).digest('hex');
const lowUnits=new Set([6,7,19,20,21,22,23,24,42,43]);
const defaults={1:'straight',2:'follow-stop',3:'lane-change',4:'lane-change',5:'lane-change',6:'u-dashed',7:'n-turn',8:'in-lane-avoid',9:'work-bypass',10:'junction',11:'junction',12:'junction',13:'junction',14:'work-bypass',15:'tunnel-stop',16:'ramp-merge',17:'round-yield',18:'gate-pay',19:'park-in',20:'park-out',21:'park-search',22:'park-memory',23:'park-cruise',24:'gate-pay',27:'pull-over',41:'signal-stop',42:'park-memory',43:'park-memory'};
function choose(t){const n=t.capability,u=t.unitNumber;let mode=defaults[u];if(!mode)throw Error('No dedicated recipe: '+t.id);
 if(u===1){if(n.includes('弯道'))mode='curve';if(n.includes('坡'))mode='slope';if(n.includes('静态'))mode='in-lane-avoid';if(n.includes('弱势')||n.includes('中断')||n.includes('限高'))mode='state-stop';}
 if(u===2){if(n.includes('启停'))mode='stop-go';if(n.includes('切入'))mode='cut-in';}
 if([3,4,5].includes(u)&&n.includes('弯道'))mode='curve';
 if(u===5&&n.includes('分流'))mode='ramp-exit';if(u===5&&n.includes('合流'))mode='ramp-merge';
 if(u===6){if(n.includes('开口')||n.includes('左转车道'))mode='u-junction';if(n.includes('禁止'))mode='state-stop';if(n.includes('弱势'))mode='u-pedestrian';}
 if(u===7&&(n.includes('禁止')||n.includes('静态')))mode='n-reject';
 if(u===14){if(n.includes('移动'))mode='work-bypass';if(n.includes('参与者')||n.includes('弱势'))mode='work-pedestrian';}
 if(u===15){if(n.includes('明暗')||n.includes('灯光'))mode='tunnel-dark';if(n.includes('弱势'))mode='tunnel-pedestrian';if(n.includes('博弈'))mode='tunnel-cut-in';}
 if(u===16){if(n.includes('出口'))mode='ramp-exit';if(n.includes('弯道'))mode='ramp-follow';}
 if(u===17){if(n.includes('弱势'))mode='round-pedestrian';if(n.includes('环行'))mode='round-follow';}
 if([18,24].includes(u)){if(n.includes('ETC'))mode='gate-etc';if(n.includes('排队'))mode='gate-queue';}
 if(u===21&&n.includes('跨楼层'))mode='cross-floor';
 if(u===19&&n.includes('自定义'))mode='park-angle';if(u===20&&n.includes('弱势'))mode='park-out-wait';
 return mode;
}

function mapPatch(t,c){return ({map,N})=>{
 if(t.unitNumber===17)c.roundaboutExit=appendCapabilityRoundaboutExit(map,N);
 if(t.capability.includes('非对齐')){const id=c.turn==='right'?'0':c.turn==='left'?'2':'1',points=roadShapePoints(serializeXml(map),id).map(p=>({...p,x:p.x+4})),result=editRoadShape(serializeXml(map),id,points);Object.assign(map,parseXml(result.xml));c.offsetIntersectionMetres=4;}
 if([10,11,12,13].includes(t.unitNumber)&&t.capability.includes('多类型')){
  const drop=[12,13].includes(t.unitNumber)?'1':'0',removed=new Set([drop]);
  for(const road of children(map,'road'))if(['predecessor','successor'].some(k=>child(child(road,'link'),k)?.attributes.elementType==='road'&&child(child(road,'link'),k)?.attributes.elementId===drop))removed.add(road.attributes.id);
  map.children=map.children.filter(n=>n.name!=='road'||!removed.has(n.attributes.id));for(const junction of children(map,'junction'))junction.children=junction.children.filter(n=>n.name!=='connection'||!removed.has(n.attributes.incomingRoad)&&!removed.has(n.attributes.connectingRoad));
  const connector=children(map,'road').find(r=>child(child(r,'link'),'predecessor')?.attributes.elementId==='2'&&child(child(r,'link'),'successor')?.attributes.elementId===(drop==='0'?'1':'0'));
  if(!connector)throw Error('T junction lacks the required crossing movement');const incoming=parseViewerRoad(children(map,'road').find(r=>r.attributes.id==='2'));
  for(const node of children(map,'road'))if(node.attributes.junction==='-1')try{Object.assign(map,parseXml(extendRoadShape(serializeXml(map),node.attributes.id,800,'end').xml));}catch{}
  c.crossingParts=[['2',-1,incoming.length-30,incoming.length-.01],[connector.attributes.id,-1],[drop==='0'?'1':'0',-1,.01,300]];c.engineeringIntersection='three-arm-tee';
 }
};}

function recipe(t){const n=t.capability,u=t.unitNumber,low=lowUnits.has(u),c={id:t.id,unit:u,title:t.unit+' · '+n,capabilityName:n,capabilityIds:t.capabilityIds,group:framework.units[u-1].family,mode:choose(t),inputOnly:false,...(!low?{speedKmh:30}:u===6&&n.includes('禁止')?{speedKmh:10}:{}),...(u>=19&&u<=24||u>=42?{environment:'地下停车场'}:{}),...([10,12].includes(u)?{light:true}:{}),...([12,13].includes(u)?{turn:n.includes('渠化')?'right':'left'}:{}),...(n.includes('大曲率')?{radius:120}:n.includes('弯道')?{radius:300}:{}),duration:u===17?70:u===21&&n.includes('跨楼层')?50:u===6&&n.includes('对向')?70:40};
 c.mapPatch=mapPatch(t,c);
 c.patch=({N,map,roadNodes,roads,roadId,plan,actors,on,track,ego,setEgo,addActor,state,object,signal,parameters,progress,rp,events,duration,shape,route})=>{
  const features=[],feature=(name,detail)=>features.push({name,detail});state('capabilitySource','能力输入来源',t.capabilityIds.join(';'),[]);
  const here=d=>track?on(track,d):ego(Math.min(12,d/5));if(u===7&&(n.includes('对向')||n.includes('博弈')))for(const lane of descendants(map,'lane'))if(lane.attributes.id==='-1')lane.attributes.type='bidirectional';
  if([3,4,5].includes(u)&&c.mode==='curve'){const old=ego;setEgo(time=>{const p=old(time),d=30/3.6*time,f=Math.max(0,Math.min(1,(d-20)/25));return {...p,x:p.x+Math.sin(p.h)*3.5*f,y:p.y-Math.cos(p.h)*3.5*f};});feature('curved-lane-change','S形真实道路几何与沿道路法向偏移的换道参考轨迹');}
  if(n.includes('限高')){object(115,-3.5,1,7,'限高横梁（工程2.8m）','label');const o=children(child(roadNodes[0],'objects'),'object').at(-1);Object.assign(o.attributes,{zOffset:'2.8',height:'.3'});state('clearance','净空工程输入','height-2.8m/width-3.2m',[]);feature('clearance-gantry','XODR横梁zOffset=2.8m及宽度限制输入');}
  if(n.includes('速度自适应')){const r=roadNodes[0];r.children=r.children.filter(e=>e.name!=='type');r.children.push(N('type',{s:0,type:'town'},[N('speed',{max:40,unit:'km/h'})]));state('speedLimit','限速输入','40km/h-engineering',[[5,'30km/h-engineering']]);const old=ego;setEgo(time=>{const d=time<5?time*30/3.6:5*30/3.6+(time-5)*20/3.6;return on(track,d);});feature('speed-adaptation','道路限速与30→20km/h的速度调整参考');}
  if(n.includes('边缘识别')){object(110,-7.2,50,.2,'右侧道路边缘/路缘输入','label');state('roadEdge','道路边缘输入','curb-and-solid-edge-mark',[]);feature('road-edge','实体路缘及边缘标线');}
  if(n.includes('中断')||n.includes('封闭')||n.includes('改道')){for(const d of [110,115,120]){const p=here(d);addActor('ClosureCone-'+d,'cone',()=>p);}state('laneClosure','车道中断输入','closed-ahead-engineering',[]);feature('lane-closure','三处锥桶与封闭事件');}
  if(n.includes('静态')&&!actors.some(a=>/Obstacle|Lead|Cone|Parked/.test(a.name))){const p=u===17?rp('1',175,-2):here(95);if(u===17){const q=rp('1',175.1,-2);p.h=Math.atan2(q.y-p.y,q.x-p.x);}addActor('FeatureObstacle','car',()=>({...p,y:p.y-([3,4,5,17].includes(u)?0:3.5)}));if([10,11,12,13].includes(u)){plan.plannedContinuation={points:track.map(p=>({position:[p.x,p.z,-p.y],roadId:p.roadId,laneId:p.laneId,s:p.s,t:p.t})),provenance:'authored-unblocked-route-before-obstacle-hold'};const original=ego;setEgo(time=>original(Math.min(time,6)));state('obstacleWait','障碍阻塞参考','hold-before-junction',[]);}feature('static-object','路侧静止车辆输入，主车预编排避让或等待');}
  if(n.includes('弱势')&&!actors.some(a=>/Pedestrian|Vulnerable/.test(a.name))){const p=u===7?ego(5):here(75);if(u===7){const original=ego;setEgo(time=>original(Math.max(0,time-5)));for(const key of ['RuleState_gear']){for(const event of plan.localStates[key]??[])if(event.time>0)event.time+=5;for(const event of events)if(event.name==='Input-gear')event.time+=5;}}addActor('FeaturePedestrian','person',time=>{const lateral=-7+Math.min(14,Math.max(0,time-.1)*(u===7?5:2));return {...p,x:p.x-Math.sin(p.h)*lateral,y:p.y+Math.cos(p.h)*lateral,h:p.h+Math.PI/2};});feature('vulnerable-crossing','可观察的行人横穿轨迹');}
  if(n.includes('博弈')){const existing=actors.find(a=>['Traffic','MainTraffic','Circulating','CutIn','Lead','WorkTruck','ParkingPedestrian'].includes(a.name));if(!existing)addActor('NegotiatingVehicle','car',time=>{if(u===7)return {x:80-Math.min(75,time*3),y:-1.75,z:0,h:Math.PI};if(u===6)return {x:180-Math.min(160,time*3),y:1.75,z:0,h:Math.PI};if(u>=19&&u<=23)return {x:80+Math.min(120,time*3),y:-12,z:0,h:0};const q=on(track,(u===24?160:120)+30/3.6*time),lateral=-3.5;return {...q,x:q.x-Math.sin(q.h)*lateral,y:q.y+Math.cos(q.h)*lateral};});state('interaction','交互参考输入','scripted-yield-and-merge',[]);feature('scripted-interaction',(existing?'使用原始'+existing.name+'的实体交互路径；':'沿真实同向相邻车道或对向车道行驶；')+'预编排交通交互，不是闭环博弈算法');}
  if(n.includes('切出')){const lead=actors.find(a=>a.name==='Lead');const p=here(55);if(lead)lead.fn=time=>{const d=5*time,l=-3.5*Math.max(0,Math.min(1,(time-4)/3));return {...p,x:p.x+Math.cos(p.h)*d-Math.sin(p.h)*l,y:p.y+Math.sin(p.h)*d+Math.cos(p.h)*l};};feature('lead-cut-out','前车4–7秒驶离本车道，暴露前方区域');}
  if(n.includes('拨杆')||n.includes('语音')||n.includes('确认')||n.includes('提醒')||n.includes('自主判断')){const channel=n.includes('语音')?'voice-left-request-local':n.includes('拨杆')?'indicator-lever-request-local':n.includes('确认')?'driver-confirmed-local':n.includes('提醒')?'bypass-warning-local':'system-decision-local';state('requestChannel','指令/确认输入','none',[[2,channel]]);feature('request-channel',channel+'；真实输入接口未接入');}
  if(n.includes('转向灯')){c.lightSequence=[{time:2,type:'indicatorLeft',mode:'flashing'},{time:28,type:'indicatorLeft',mode:'off'}];state('indicatorRequest','转向灯请求','off',[[2,'indicatorLeft'],[28,'off']]);feature('native-indicator','LightStateAction原生闪烁与关闭');}
  if(n.includes('开口')){object(90,0,8,.1,'中央隔离带开口','label');state('medianOpening','开口输入','opening-engineering-example',[]);feature('median-opening','中央开口及可执行掉头参考');}
  if(n.includes('左转车道')){state('turnLaneUse','借用车道许可','left-turn-lane-u-turn-example',[]);feature('left-turn-lane','左转车道和掉头许可工程输入');}
  if(n.includes('禁止掉头')){state('uTurnPermission','掉头禁令输入','prohibited-example',[]);object(65,2,1,1,'禁止掉头标志（工程输入）','label');feature('no-u-turn','禁令和中止掉头参考，不执行违反禁令的完整掉头');}
  if(n.includes('对向来车')){const p=u===7?{x:80,y:-1.75,z:0,h:0}:u===6?{x:180,y:1.75,z:0,h:0}:here(180);addActor('OncomingInput','car',time=>({...p,x:p.x-Math.min(u===7?75:150,3*time)*Math.cos(p.h),y:p.y-Math.min(u===7?75:150,3*time)*Math.sin(p.h)+([6,7].includes(u)?0:7),h:p.h+Math.PI}));feature('oncoming-traffic','对向交通参与者及让行输入');}
  if(n.includes('待行区')){const r=roads.get('3'),s=r.length-25;object(s,-1.75,12,3,'待行区边界','parking-boundary');state('waitingAreaPermission','待行区许可输入','permitted-engineering-example',[]);feature('waiting-area','12m待行区与等待后驶出参考，许可为工程输入');}
  if(n.includes('潮汐')||n.includes('可变车道')){const lane=descendants(child(roadNodes.find(r=>r.attributes.id==='3'),'lanes'),'lane').find(l=>l.attributes.id==='-1');if(lane)lane.attributes.type='bidirectional';state('laneDirection','可变车道方向输入','ego-direction-permitted',[[32,'opposite-direction-after-clearance']]);feature('reversible-lane','可变车道属性及清空后方向变化');}
  if(n.includes('非对齐'))feature('offset-junction','出口平移4m并联动连接道，保留真实错位几何');
  if(n.includes('多类型'))feature('tee-junction','真实删除一个支路及对应连接，保留三岔拓扑；同单元其他模板提供四岔输入');
  if(n.includes('渠化')){object(roads.get('3').length-5,-8,3,2,'右转渠化岛','label');feature('channelized-right-turn','右转连接弧线及渠化岛');}
  if(u===14){if(n.includes('标志')){object(100,-7,2,1,'施工告示牌','label');state('workSign','临时交通组织输入','work-zone-speed-30kmh',[]);feature('work-signs','告示牌、锥桶及临时限速输入');}if(n.includes('移动')){addActor('MobileWorkTruck','worktruck',time=>on(track,120+30/3.6*time));state('mobileWorkZone','移动作业区输入','moving-work-truck',[]);feature('moving-work-zone','实际移动作业车辆');}if(n.includes('多场景'))feature('bypass-layout','施工封闭与相邻车道绕行几何');}
  if(u===15){if(n.includes('通讯')){state('communication','隧道通信输入','available-local',[[5,'weak-local--105dBm-example'],[20,'recovered-local']]);feature('weak-communication','隧道实体与弱信号/恢复本地状态，真实通信未接入');}if(n.includes('路肩')){object(140,-7.5,35,3,'紧急停车带（工程区域）','parking-boundary');state('shoulder','路肩输入','narrow-shoulder/emergency-bay-example',[]);feature('emergency-bay','窄路肩与紧急停车带工程区域');}if(n.includes('灯光')||n.includes('明暗')){c.lightSequence=[{time:2,type:'lowBeam',mode:'on'}];feature('tunnel-light','实际隧道覆盖区、低照明及原生近光灯');}}
  if(u===16&&n.includes('交替')){state('mergeOrder','交替通行输入','main-vehicle-first',[[18,'ego-next-local']]);setEgo(time=>{const dt=Math.max(0,time-18),speed=30/3.6;return on(track,progress(time,{stop:110})+(dt<2?speed*dt*dt/4:speed*(dt-1)));});feature('alternating-merge','主路车先行、主车等待后进入真实汇入口');}
  if(u===16&&n.includes('类型'))feature('physical-ramp-type','真实合流匝道、主路及连接段');
  if(u===17){const exit=n.includes('出口'),parts=exit?[['1',-1,150,289.99],['60004',-1],['60005',-1,.01,390]]:[['60003',-1,10,49.99],['60002',-1],['1',-1,.01,289.99],['60004',-1],['60005',-1,.01,390]],own=route(parts),traffic=route([['1',-1,100,289.99],['60004',-1],['60005',-1,.01,390]]),speed=30/3.6;setEgo(time=>{const dt=Math.max(0,time-14),d=exit||!['round-yield','round-pedestrian'].includes(c.mode)?speed*time:progress(time,{stop:25})+(dt<2?speed*dt*dt/4:speed*(dt-1));return on(own,d);});const car=actors.find(a=>a.name==='Circulating');if(car)car.fn=time=>on(traffic,speed*time);plan.routeRoadIds=parts.map(p=>p[0]);plan.roundaboutExit=c.roundaboutExit;}
  if(u===17&&n.includes('出口')){state('roundExit','环岛出口选择','selected-exit-engineering',[]);feature('roundabout-exit','实体环道、切向出口连接道和出口道路；实际参考轨迹驶出环岛');}
  if(u===17&&n.includes('信号')){signal('60003',45,-1,'RoundEntrySignal');state('roundEntry','信控环岛输入','wait-then-enter',[]);feature('round-entry-signal','环岛进口真实信号及放行时序');}
  if([18,24].includes(u)){state('tollLaneType','收费车道工程输入',c.mode==='gate-etc'?'ETC':c.mode==='gate-queue'?'queue':'manual-self-service',[]);feature('toll-facilities','收费车道、栏杆实体与支付/开闸本地状态');if(n.includes('布局')||n.includes('广场')){for(const x of [100,110,120])object(x,-7.5,2,1,'收费岛-'+x,'label');feature('toll-plaza','收费广场及多收费岛输入');}}
  
 if(u===19&&n.includes('自定义')){state('customBay','自定义泊位工程输入','x81/y-4.5/heading45deg',[]);feature('custom-parking-bay','斜列自定义目标泊位及泊入参考');}
  if(u===19&&n.includes('多类型'))feature('parking-types','平行/垂直/斜列标线输入；本模板执行垂直泊入参考');
  if(n.includes('泊入方式')||n.includes('泊车方向')){state('parkingChoice','泊车方式/方向输入',u===20?'reverse-out-then-forward':'perpendicular-entry',[]);feature('parking-choice','带挡位和方向的实际泊入/泊出轨迹');}
  if(u===21&&n.includes('跨楼层')){configureCrossFloor({N,map,roadNodes,roads,plan,setEgo,addActor,state,shape});feature('physical-multi-level-parking','上下两层实体停车场、80m连接坡道和上层泊位，净高3m/坡度3.75%为工程输入');}
  if(u===22)feature('memory-path','实际保存并重放的记忆路径工程输入，未接真实定位学习');
  if(u===27)feature('shoulder-stop','本车道驶向路肩并停车的实际参考轨迹');
  if(u===41){state('greenWaveMessage','信号时序本地消息','none',[[3,'signal-id=GreenWaveSignal/red-until=12s/valid-local']]);feature('signal-timing-message','实体信号时序与带灯组ID的本地消息');if(n.includes('规划')){setEgo(time=>on(track,progress(time,{stop:65,release:14,velocity:20/3.6})));state('greenWavePlan','绿波速度计划','20kmh-engineering',[[3,'confirmed-local']]);feature('green-wave-plan','限速内速度规划工程输入，真实协同规划接口未接入');}}
  if(u===42||u===43){const payload={schema:'local-resource-input-v1',unit:t.unitId,capabilityIds:t.capabilityIds,transport:'local-only-no-network',resource:u===42?'bay-80':'charging-bay-80',state:u===42?'reserved':'allocated',realInterfaceVerified:false};parameters.push(N('ParameterDeclaration',{name:'FunctionalResourceDefinition',parameterType:'string',value:JSON.stringify(payload)}));state(u===42?'parkingResource':'chargingResource','资源/指令本地输入','requested-local',[[4,u===42?'reserved-local':'allocated-local'],[6,n.includes('指令')?'park-command-local':n.includes('触发')?'charging-trigger-local':'resource-confirmed-local']]);feature('resource-message',JSON.stringify(payload));}
  if(!features.length)feature('dedicated-manoeuvre',c.mode+'的实体地图、参与者和参考路径');
  parameters.push(N('ParameterDeclaration',{name:'FunctionalCapabilityDefinition',parameterType:'string',value:JSON.stringify({id:t.id,unit:t.unitId,capability:n,sourceRows:t.sourceRows,features,engineeringExample:true,realInterfaceVerified:false})}));
  plan.capabilityContract={id:t.id,capabilityIds:t.capabilityIds,sourceRows:t.sourceRows,features,requiredActors:actors.map(a=>a.name),originalTemplatePreserved:true};
  plan.sourceRecipe={version:'capability-completion-v1',priority:t.priority,lowSpeedModel:low,kinematicScale:u>=19&&u<=24||u>=42?3:1};
  plan.assumptions.push('本模板补齐指定能力的专门场景输入和预编排参考行为；覆盖状态仍为partial-capability-coverage，未宣称该能力所有组合或真实接口通过。');
 };
 return c;
}

export async function buildCompletionInputs(stage,pendingFile,{ids=[]}={}){
 const pending=JSON.parse(await readFile(pendingFile,'utf8')),selected=pending.filter(t=>!ids.length||ids.includes(t.id));if(!selected.length)throw Error('No pending capability selected');
 const result=await buildFunctionalReferences(selected.map(recipe),stage,{collection:'functional-capabilities',prefix:'FC'});
 for(const entry of result.entries){const t=selected.find(t=>t.id===entry.standardCaseId),dir=path.join(stage,t.id),plan=JSON.parse(await readFile(path.join(dir,'execution-plan.json'),'utf8')),scale=plan.sourceRecipe.kinematicScale,root=parseXml(await readFile(path.join(dir,'scene.xosc'),'utf8'));
  await writeFile(path.join(dir,'original-reference.xosc'),serializeXml(root));
  if(scale!==1){for(const v of descendants(child(root,'Storyboard'),'Timing'))v.attributes.scale='1';for(const v of descendants(child(root,'Storyboard'),'Vertex'))v.attributes.time=String(Number(v.attributes.time)*scale);for(const v of descendants(child(root,'Storyboard'),'SimulationTimeCondition'))v.attributes.value=String(Number(v.attributes.value)*scale);const p=children(child(root,'ParameterDeclarations'),'ParameterDeclaration').find(p=>p.attributes.name==='EgoSpeed');p.attributes.value=String(Number(p.attributes.value)/scale);plan.duration*=scale;plan.egoSpeedKmh/=scale;plan.referenceSpeedKmh/=scale;for(const values of Object.values(plan.localStates))for(const e of values)e.time*=scale;for(const c of plan.controls)if(c.change)c.change[0]*=scale;for(const c of plan.lightSequence??[])c.time*=scale;for(const c of plan.environments)c.time*=scale;}
  let mapXml=await readFile(path.join(dir,'map.xodr'),'utf8');plan.roadExtensions=[];plan.vendorAppearanceMetadata=[];const appearanceMap=parseXml(mapXml);for(const lane of descendants(appearanceMap,'lane')){for(const data of children(lane,'userData').filter(d=>d.attributes.code==='viStyleDef'))plan.vendorAppearanceMetadata.push({roadAppearance:serializeXml(data),reason:'preserved vendor material metadata; omitted from generated engineering map to permit safe station extension'});lane.children=lane.children.filter(d=>d.name!=='userData'||d.attributes.code!=='viStyleDef');}if(plan.vendorAppearanceMetadata.length)mapXml=serializeXml(appearanceMap);
  if(!plan.sourceRecipe.lowSpeedModel)for(const road of children(parseXml(mapXml),'road'))if(road.attributes.junction==='-1')for(const endpoint of ['start','end'])try{const a=extendRoadShape(mapXml,road.attributes.id,800,endpoint);mapXml=a.xml;plan.roadExtensions.push({roadId:road.attributes.id,endpoint,metres:800});}catch(error){plan.roadExtensions.push({roadId:road.attributes.id,endpoint,skipped:error.message});}
  if(plan.plannedContinuation)for(const p of plan.plannedContinuation.points)p.s+=plan.roadExtensions.filter(e=>e.roadId===p.roadId&&e.endpoint==='start'&&e.metres).reduce((sum,e)=>sum+e.metres,0);
  const xml=serializeXml(root);plan.sceneSha256=hash(xml);plan.mapSha256=hash(mapXml);plan.sourceRows=t.sourceRows;plan.originalReference={file:'original-reference.xosc',sha256:hash(await readFile(path.join(dir,'original-reference.xosc')))};
  Object.assign(entry,{capabilityCampaign:{id:t.campaignId,capabilityIds:t.capabilityIds,sourceRows:t.sourceRows,priority:t.priority},generationRequirements:{...t.minimums},description:t.capability+'。'+plan.capabilityContract.features.map(f=>f.detail).join('；')+'。工程参数与本地接口输入，不代表真实系统能力验收。',tags:[...entry.tags,t.capability,...(plan.sourceRecipe.lowSpeedModel?['独立低速带方向制动模型']:['前向不减速风险基准'])],semanticRevision:'20261116-completion-v1'});
  await writeFile(path.join(dir,'scene.xosc'),xml);await writeFile(path.join(dir,'map.xodr'),mapXml);await writeFile(path.join(dir,'execution-plan.json'),JSON.stringify(plan,null,2));
 }
 await writeFile(path.join(stage,'index.json'),JSON.stringify({version:1,entries:result.entries},null,2));return {templates:result.templates,priorityOne:selected.filter(t=>t.priority===1).length};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(await buildCompletionInputs(process.argv[2],process.argv[3],{ids:process.argv.find(a=>a.startsWith('--ids='))?.slice(6).split(',')??[]})));
