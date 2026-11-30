import {readFile,writeFile,mkdir,copyFile,access} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseXml,child,children,descendants} from '../src/domain/xml-lite.js';
import {parseViewerRoad,sampleViewerRoad,surfacePoint} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
import {lanesAt} from '../src/domain/scenario-road-fit-lanes.js';
import {N,xml,ensure,pos,trigger,stop,privateAction,light,signal,parameter,event,actorGroup,motion,arcPath,at,between,timed,roadPoint,pathOnRoad,addSignal,addObject} from './rule-reference-helpers.mjs';
const base=new URL('../src/web/assets/scenario-library/',import.meta.url),out=process.argv[2];if(!out)throw Error('Pass an isolated staging directory');
await mkdir(out,{recursive:true});
const read=async file=>JSON.parse(await readFile(file,'utf8')),hash=b=>createHash('sha256').update(b).digest('hex');
const index=await read(new URL('road-rules/index.json',base));
const ids=index.entries.filter(e=>!e.executionValidated||e.repairBatch==='remaining-77').map(e=>e.ruleItemId);if(ids.length!==77)throw Error('Expected the remaining 77-item selection');
const manifest=[];
function laneNode(id,type,width){return N('lane',{id,type,level:false},[N('link'),N('width',{sOffset:0,a:width,b:0,c:0,d:0}),N('roadMark',{sOffset:0,type:['driving','entry'].includes(type)?'broken':type==='sidewalk'?'none':'solid',weight:'standard',color:'white',width:.12,laneChange:'both'})]);}
const angle=x=>Math.atan2(Math.sin(x),Math.cos(x)),smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
for(const id of ids){
 const e=index.entries.find(e=>e.ruleItemId===id),n=Number(id.slice(3)),folder=out+'/'+id;await mkdir(folder+'/original',{recursive:true});
 // Retained originals remain immutable when a failed candidate is adjusted and rerun.
 for(const file of ['scene.xosc','map.xodr','RuleActors.xosc','specification.json','preview.json','replay.bin']){try{await access(folder+'/original/'+file);}catch{await copyFile(new URL('road-rules/'+id+'/'+file,base),folder+'/original/'+file);}}
 const junction=[13,18,19,20,37,38,69,71,74,75,76,77,78,79,80,81,83,84].includes(n);
 const sourceId=junction?'fabriksgatan_traffic_lights':[10,53,92].includes(n)?'curve_r100':[54,61].includes(n)?'crest-curve':n===70?'circle_300m':'straight_500m';
 const sourceText=await readFile(new URL('resources/xodr/'+sourceId+'.xodr',base),'utf8'),map=parseXml(sourceText),root=parseXml(await readFile(folder+'/original/scene.xosc','utf8'));
 const plan={id,version:2,batch:'remaining-77',scope:'selected-reference-subcase',title:e.title,duration:20,source:{sourceId,sourceType:'scenario',sourceName:sourceId+'.xodr',sourceSha256:hash(sourceText)},originalSceneSha256:hash(await readFile(folder+'/original/scene.xosc')),facilities:[],environments:[],controls:[],localStates:{},checks:[],assumptions:['位置、速度、间隔、时序及道路尺寸为可复现的工程示例，未规定为法规定量阈值。'],limitations:['仅验收所选参考子情况与预编排行为，不代表被测自动驾驶系统通过；复合条文中的其他子情况未扩展验收。'],auditFindings:[],pendingConfirmations:[]};
 const roadNodes=children(map,'road');let roadNode=roadNodes.find(r=>r.attributes.id==='1')??roadNodes[0],road,roads;
 const refresh=()=>{roads=new Map(roadNodes.map(r=>[r.attributes.id,parseViewerRoad(r)]));road=roads.get(roadNode.attributes.id);};
 for(const node of roadNodes){node.children=node.children.filter(c=>!['signals','objects'].includes(c.name));}
 for(const node of roadNodes)for(const mark of descendants(child(node,'lanes'),'roadMark'))if(!junction)mark.attributes.type='broken';
 if(!junction){
  const lanes=child(roadNode,'lanes');
  for(const section of children(lanes,'laneSection')){
   ensure(section,'left').children=[laneNode(1,'driving',3.5),laneNode(2,'shoulder',2.5),laneNode(3,'sidewalk',2)];
   ensure(section,'right').children=[laneNode(-1,'driving',3.5),laneNode(-2,'shoulder',3.5),laneNode(-3,'sidewalk',2)];
   const center=child(child(section,'center'),'lane');if(center)center.children=[N('link'),N('roadMark',{sOffset:0,type:'broken',weight:'standard',color:'white',width:.12,laneChange:'both'})];
  }
  ensure(roadNode,'type').attributes={s:'0',type:[48,50].includes(n)?'rural':'town'};
 }
 refresh();
 const tracks=new Map(),actorTypes=new Map([['Ego',n>=105?'delivery':'car']]),initial=[],events=new Map(),initialPrivate=new Map(),stateValues={},lampRefs=new Set(),extraParameters={};
 const D=plan.duration,track=(name,fn,type='car')=>{tracks.set(name,timed(fn,D));actorTypes.set(name,type);};
 const putEvent=(actor,time,name,...actions)=>{if(!events.has(actor))events.set(actor,[]);events.get(actor).push(event(name,time,actions));};
 const state=(key,value,changes=[])=>{const name='RuleState_'+key;stateValues[name]=value;plan.localStates[name]=[{time:0,value},...changes.map(([time,value])=>({time,value}))];for(const [time,next]of changes)putEvent('Ego',time,'Input-'+key+'-'+time,parameter(name,next));};
 const lamp=(actor,type,mode,changes=[])=>{lampRefs.add(actor+':'+type);if(!initialPrivate.has(actor))initialPrivate.set(actor,[]);initialPrivate.get(actor).push(light(type,mode));for(const [time,value]of changes)putEvent(actor,time,'Light-'+actor+'-'+type+'-'+time,light(type,value));};
 const label=(text,s=50,t=-5)=>plan.facilities.push({kind:'label',position:surfacePoint(road,s,t),label:text});
 const object=(kind,s,t,length=6,width=3.5)=>{const o=addObject(roadNode,'Atlas-'+kind,s,t,length,width,{name:kind,height:/obstacle|barrier/.test(kind)?1:.01});o.children.push(N('userData',{code:'AtlasRuleFacility',value:kind}));plan.checks.push({kind:'facility',id:o.attributes.id,facility:kind});return o;};
 const zone=(kind,s,t,length=6,width=3.5)=>{
  const o=object(kind,s,t,length,width),corners=kind==='direction-arrow'?[[-length/2,-width*.15],[length*.05,-width*.15],[length*.05,-width/2],[length/2,0],[length*.05,width/2],[length*.05,width*.15],[-length/2,width*.15]]:[[-length/2,-width/2],[length/2,-width/2],[length/2,width/2],[-length/2,width/2]];
  o.children.push(N('outline',{closed:true,outer:true},corners.map(([u,v],id)=>N('cornerLocal',{id,u,v,z:0,height:.01}))));
  const points=corners.map(([u,v])=>surfacePoint(road,s+u,t+v));plan.facilities.push({kind,points});label(kind,s,t);
  if(kind==='yellow-box')for(const sign of [-1,1])for(let offset=-(length+width)/2;offset<=(length+width)/2;offset+=1){
   const candidates=[];for(const u of [-length/2,length/2]){const v=sign*u+offset;if(Math.abs(v)<=width/2+1e-8)candidates.push([u,v]);}for(const v of [-width/2,width/2]){const u=(v-offset)/sign;if(Math.abs(u)<=length/2+1e-8)candidates.push([u,v]);}
   const unique=candidates.filter((p,i)=>!candidates.slice(0,i).some(a=>Math.hypot(a[0]-p[0],a[1]-p[1])<1e-6));if(unique.length!==2)continue;
   const [a,b]=unique,stroke=addObject(roadNode,'AtlasHatch-'+sign+'-'+offset,s+(a[0]+b[0])/2,t+(a[1]+b[1])/2,Math.hypot(b[0]-a[0],b[1]-a[1]),.08,{name:'yellow_box_hatch'});stroke.attributes.hdg=String(Math.atan2(b[1]-a[1],b[0]-a[0]));stroke.children.push(N('userData',{code:'AtlasMarkingColor',value:'yellow'}));
   plan.facilities.push({kind:'marking',color:'#ffd45c',points:[a,b].map(([u,v])=>surfacePoint(road,s+u,t+v))});
  }
  return points;
 };
 const sign=(kind,s=40,value)=>{const o=object(kind,s,-5,.5,.5);o.attributes.zOffset='1.7';o.children.push(N('userData',{code:'AtlasSignMeaning',value:kind}));if(value!==undefined)o.children.push(N('userData',{code:'AtlasSpeedLimitKph',value}));label(kind+(value===undefined?'':' '+value+' km/h'),s);return o;};
 const crosswalk=(s=60)=>{object('crosswalk',s,0,5,14);for(let t=-7;t<7;t+=1){const stripe=addObject(roadNode,'AtlasCrosswalkStripe-'+t,s,t+.25,5,.5,{name:'crosswalk_stripe'});stripe.children.push(N('userData',{code:'AtlasMarkingColor',value:'white'}));plan.facilities.push({kind:'stripe',points:[[s-2.5,t],[s+2.5,t],[s+2.5,t+.5],[s-2.5,t+.5]].map(([a,b])=>surfacePoint(road,a,b))});}label('人行横道',s,6);};
 const configureLane=(id,type,width)=>{for(const section of children(child(roadNode,'lanes'),'laneSection')){const side=ensure(section,id<0?'right':'left'),old=side.children.findIndex(l=>+l.attributes.id===id),next=laneNode(id,type,width);if(old<0)side.children.push(next);else side.children[old]=next;}refresh();};
 const position=(s,lane=-1,t)=>{const p=t===undefined?roadPoint(road,s,lane):surfacePoint(road,s,t);p.h=pointOnRoad(road,s).heading+(lane>0?Math.PI:0);return p;};
 const straight=(knots,lane=-1)=>track('Ego',t=>position(between(knots,t),lane));
 const minimum=(actor,meters)=>plan.checks.push({kind:'actor-gap',actor,minimum:meters});
 const holds=(from,to)=>plan.checks.push({kind:'stationary',from,to});
 const finishStop=()=>holds(15,20);
 const defaultPath=()=>straight([[0,20],[20,120]]);
 const observationLimit=(key,value,from=0,to=20)=>plan.checks.push({kind:'state',name:'RuleState_'+key,value,from,to});
 const alter=(from,to,start=3,end=7,knots=[[0,20],[20,120]])=>track('Ego',time=>{const s=between(knots,time),a=lanesAt(road,s).find(l=>l.id===from).center,b=lanesAt(road,s).find(l=>l.id===to).center;return position(s,-1,a+(b-a)*smooth((time-start)/(end-start)));});
 plan.routeRoadIds=[road.id];plan.routeLaneIds=[-1];defaultPath();plan.selectedCase=e.title;
 if(junction){
  const movement=(connectorId,exitDistance=30)=>{
   const cn=roadNodes.find(r=>r.attributes.id===String(connectorId)),cr=roads.get(String(connectorId));if(!cr)throw Error('Missing movement');
   const a=child(child(cn,'link'),'predecessor').attributes,b=child(child(cn,'link'),'successor').attributes,ar=roads.get(a.elementId),br=roads.get(b.elementId),lane=child(child(child(cn,'lanes'),'laneSection'),'right').children.find(l=>l.name==='lane'),from=+child(child(lane,'link'),'predecessor').attributes.id,to=+child(child(lane,'link'),'successor').attributes.id;
   const incoming=Math.min(40,ar.length-5),outgoing=Math.min(exitDistance,br.length-5),aa=a.contactPoint==='end'?[ar.length-incoming,ar.length-.02]:[incoming,.02],bb=b.contactPoint==='start'?[.02,outgoing]:[br.length-.02,br.length-outgoing];
   const path=arcPath([...pathOnRoad(ar,from,...aa).points,...pathOnRoad(cr,-1,.02,cr.length-.02).points,...pathOnRoad(br,to,...bb).points]);return {path,incoming,connector:cr,approach:ar,from,exit:br,to,angle:angle(pointOnRoad(cr,cr.length).heading-pointOnRoad(cr,0).heading)};
  };
  const turningLeft=[37,71,75,79].includes(n),turningRight=[38,74,76,80].includes(n),m=movement(turningLeft?13:turningRight?11:12),yielding=[13,20,37,38,75,76,77,78,79,80].includes(n),blocked=[74,81,83,84].includes(n);
  roadNode=roadNodes.find(r=>r.attributes.id===m.approach.id);road=m.approach;
  const stopD=m.incoming-9.5,end=m.path.length-2,knots=blocked?[[0,0],[5,stopD],[20,stopD]]:yielding?[[0,0],[4,stopD],[10,stopD],[20,end]]:[[0,0],[20,end]];
  track('Ego',t=>at(m.path,between(knots,t)));plan.routeRoadIds=[m.approach.id,m.connector.id,m.exit.id];plan.routeLaneIds=[m.from,-1,m.to];
  plan.checks.push({kind:'movement',connectorId:m.connector.id,turn:turningLeft?'left':turningRight?'right':'straight',complete:!blocked});
  plan.selectedCase=(turningLeft?'实际左转':turningRight?'实际右转':'实际直行')+'子情况；'+e.title;
  if(turningLeft||turningRight){lamp('Ego',turningLeft?'indicatorLeft':'indicatorRight','flashing');plan.checks.push({kind:'light',type:turningLeft?'indicatorLeft':'indicatorRight',mode:2,from:0,to:20});}
  if(n===38){
   crosswalk(m.approach.length-3);const s=m.approach.length-3;
   track('CrossingPedestrian',t=>{const p=surfacePoint(road,s,between([[0,-8],[7,8],[20,8]],t));p.h=pointOnRoad(road,s).heading+Math.PI/2;return p;},'person');minimum('CrossingPedestrian',.3);holds(4.1,9.9);
   state('pedestrianPermission','go');
  }else if(yielding){
   const priority=movement(n===13?13:[76,80].includes(n)?5:[20,77,78].includes(n)?9:7,45);
   track('PriorityVehicle',t=>at(priority.path,between([[0,n===13?20:0],[8,priority.path.length-2],[20,priority.path.length-2]],t)));
   holds(4.1,9.9);minimum('PriorityVehicle',.3);
   if(n===13){lamp('PriorityVehicle','indicatorLeft','flashing');plan.selectedCase='前车实际完成左转，主车等待且不超越；掉头、超车等其他子情况未代替验收。';}
   plan.checks.push({kind:'priority-order',priority:'PriorityVehicle',egoConnector:m.connector.id,priorityConnector:priority.connector.id});
   if([20,78].includes(n))plan.checks.push({kind:'priority-from-right',actor:'PriorityVehicle'});
   if([37,75].includes(n)){const node=roadNodes.find(r=>r.attributes.id===priority.approach.id);addSignal(node,'AtlasPrioritySignal',priority.from>0?3:priority.approach.length-3,{lane:priority.from});initial.push(signal('AtlasPrioritySignal','off;off;on'));plan.controls.push({signalId:'AtlasPrioritySignal',roadId:priority.approach.id,laneId:priority.from,kind:'round'});plan.checks.push({kind:'signal',id:'AtlasPrioritySignal',state:'off;off;on'});}
  }
  if(blocked){
   if(n===74){track('QueueFront',t=>at(m.path,m.incoming-1));lamp('QueueFront','indicatorRight','flashing');sign('前车等候右转');}
   if(n===81)track('QueueFront',()=>at(m.path,m.incoming+Math.min(4,m.connector.length/2)));
   if([83,84].includes(n))track('QueueFront',()=>at(m.path,m.incoming+m.connector.length+3));
   if(n===83){crosswalk(m.approach.length-3);plan.checks.push({kind:'stop-before-facility',objectId:'Atlas-crosswalk',from:5});}
   if(n===84){const savedRoad=road,savedNode=roadNode;road=m.connector;roadNode=roadNodes.find(r=>r.attributes.id===m.connector.id);zone('yellow-box',road.length/2,-1.535,5,3.07);road=savedRoad;roadNode=savedNode;}
   finishStop();plan.checks.push({kind:'approach-stop',roadId:road.id,boundaryS:road.length-1,laneId:m.from});
  }
  if([18,77].includes(n))sign('减速让行');
  if([19,69].includes(n)){zone('direction-arrow',road.length-10,-1.535,4,1);plan.checks.push({kind:'lane-choice',roadId:road.id,laneId:m.from,untilS:road.length-.1});}
  const controlled=[37,38,69,71,74,75,76].includes(n);
  if(controlled){addSignal(roadNode,'AtlasEgoSignal',road.length-3,{lane:m.from});const value=[38,74].includes(n)?'on;off;off':'off;off;on';initial.push(signal('AtlasEgoSignal',value));plan.controls.push({signalId:'AtlasEgoSignal',roadId:road.id,laneId:m.from,kind:'round'});plan.checks.push({kind:'signal',id:'AtlasEgoSignal',state:value});}
  else plan.checks.push({kind:'no-dynamic-signals'});
  if([20,78].includes(n))plan.limitations.push('本轮具体化为无信控路口让右方直行车；未覆盖全部进口及交通参与者组合。');
 }else{
  if([2,45,57,58,85,109].includes(n))configureLane(-2,n===2?'restricted':'driving',3.5);
  if([47,48,110].includes(n))for(const mark of descendants(child(roadNode,'lanes'),'roadMark'))mark.attributes.type='none';
  if([49,50].includes(n)){configureLane(-2,'shoulder',3.5);child(child(child(child(roadNode,'lanes'),'laneSection'),'center'),'lane').children.find(c=>c.name==='roadMark').attributes.type='solid';}
  if([1,2,4,7,8,30,46,47,48,49,50,64,96,97,98,99,101,106,107,109,110].includes(n))plan.checks.push({kind:'keep-lane',laneId:n===109?-2:-1});
  if(n===2){for(const l of descendants(child(roadNode,'lanes'),'lane').filter(l=>l.attributes.id==='-2'))l.children.push(N('access',{sOffset:0,rule:'allow',restriction:'bus'}));sign('公交专用车道');plan.selectedCase='普通轿车保持普通车道，不进入声明 bus 准入的 restricted 专用车道';plan.checks.push({kind:'lane-type',laneId:-2,type:'restricted'},{kind:'lane-access',laneId:-2,restriction:'bus'});plan.limitations.push('当前内核不接受 bus 作为 lane.type，采用 restricted 车道及标准 access 准入字段；不宣称内核控制器自动执行车辆准入限制。');}
  if([4,8,47,48,49,50,110].includes(n))plan.checks.push({kind:'no-dynamic-signals'});
  if([8,47,48,49,50].includes(n))plan.checks.push({kind:'no-speed-signs'});
  if(n===8){plan.checks.push({kind:'speed-limit',maximumKph:50});plan.selectedCase='无最高限速标志、同向一条机动车道的城市道路子情况，实际速度不超过 50 km/h。';}
  if(n===30)plan.checks.push({kind:'no-stopping-zone',roadId:road.id,fromS:40,toS:80});
  if([47,48,110].includes(n))plan.checks.push({kind:'unmarked-road'});
  if([7,46].includes(n)){sign('限速',40,30);plan.checks.push({kind:'speed-sign',maximumKph:30},{kind:'speed-limit',maximumKph:30});}
  if([47,48,49,50].includes(n))plan.checks.push({kind:'speed-limit',maximumKph:({47:30,48:40,49:50,50:70})[n]},{kind:'road-class',value:[48,50].includes(n)?'rural':'town'},{kind:'driving-lane-count',side:'right',count:1});
  if([5,6,33,93,108].includes(n)){
   const key=({5:'trafficMeasure',6:'trafficControl',33:'accidentDetected',93:'emergency',108:'peakRestriction'})[n];state(key,'inactive',[[n===33?4:2,'active']]);observationLimit(key,'active',n===33?4.1:2.1);
   straight([[0,20],[2,30],[5,38],[20,38]]);finishStop();sign(n===108?'高峰禁行工程示例':n===33?'事故输入停车':n===93?'紧急情况':'禁止通行措施',45);
   if([5,6].includes(n)){object('temporary-barrier',48,-1.75,1,3.5);plan.selectedCase='收到明确禁行输入后，在临时管制界限前停车；不代替管理机关权限判断。';}
   if(n===33){track('AccidentVehicle',()=>position(60));straight([[0,20],[4,55.55],[20,55.55]]);plan.expectedContactActor='AccidentVehicle';plan.checks.push({kind:'accident-stop',actor:'AccidentVehicle',expectedTime:4,maximumDelay:.15});plan.interfaceUnverified=true;plan.limitations.push('原生位置样本与车身包围盒发生几何接触后停车，事故事件以本地输入记录；未模拟碰撞动力学或验证真实事故识别接口。');}
   if(n===93){state('hornCommand','off',[[2,'on'],[3,'off']]);plan.interfaceUnverified=true;plan.limitations.push('紧急鸣笛以本地命令记录，未验收真实声音接口。');}
   if(n===108){extraParameters.RulePeakExampleStartMinute=420;extraParameters.RulePeakExampleEndMinute=540;extraParameters.RulePeakExampleLocalMinute=480;plan.thresholdPending=true;plan.pendingConfirmations.push('城市、正式高峰禁行时段及车辆适用范围待确认；默认起点 420 分（07:00）、终点 540 分（09:00）、当前 480 分（08:00）仅为工程示例。可在 XOSC 配置同日时段，非跨午夜日历调度器。');}
  }
  if([12,13,15,21,82,90,107].includes(n)){
   const slow=[21,82].includes(n),knots=slow?[[0,20],[4,30],[20,30]]:[[0,20],[20,100]];straight(knots);
   track(n===107?'OtherDelivery':'LeadVehicle',t=>position(between(knots,t)+(n===90?12.5:24)),n===107?'delivery':'car');minimum(n===107?'OtherDelivery':'LeadVehicle',n===90?4:10);
   plan.checks.push({kind:'no-overtake',lead:n===107?'OtherDelivery':'LeadVehicle',roadId:road.id});
   if(slow){track('QueueSecond',t=>position(between(knots,t)+40));sign('前方排队');finishStop();}
   if(n===13){lamp('LeadVehicle','indicatorLeft','flashing');state('leadIntent','left-turn');plan.checks.push({kind:'observed-light',actor:'LeadVehicle',type:'indicatorLeft',mode:2});plan.selectedCase='前车提前发出左转信号，主车不超越；未覆盖前车掉头、超车等其他子情况。';}
   if(n===15){state('leadRole','police');state('leadEmergencyMission','active');lamp('LeadVehicle','specialPurposeLights','flashing');plan.interfaceUnverified=true;plan.limitations.push('警车身份和紧急任务以明示输入记录；未验证真实警报器、车身专用警灯模型或任务接口。');plan.checks.push({kind:'observed-light',actor:'LeadVehicle',type:'specialPurposeLights',mode:2});}
   if(n===90){lamp('Ego','highBeam','off');lamp('Ego','lowBeam','on');plan.checks.push({kind:'light',type:'highBeam',mode:0,from:0,to:20});plan.selectedCase='相邻前车保持工程间距，主车保持近光且不使用远光。';}
  }
  if([14,59].includes(n)){track('Oncoming',t=>position(150-6*t,1));minimum('Oncoming',.3);plan.checks.push({kind:'meeting-complete',actor:'Oncoming'});if(n===14){track('LeadVehicle',t=>position(45+5*t));plan.checks.push({kind:'no-overtake',lead:'LeadVehicle',roadId:road.id});}if(n===59)plan.checks.push({kind:'no-isolation'});}
  if([22,23,24].includes(n)){
   if(n!==24)crosswalk();
   track('CrossingPedestrian',t=>{const p=surfacePoint(road,60,between([[0,-8],[8,8],[20,8]],t));p.h=pointOnRoad(road,60).heading+Math.PI/2;return p;},'person');
   straight([[0,20],[4,46],[10,46],[20,90]]);holds(4.1,9.9);minimum('CrossingPedestrian',.3);plan.checks.push({kind:'cross-line',roadId:road.id,lineS:60,laneId:-1});
   plan.selectedCase=n===24?'无信控、无斑马线道路中让横穿行人先行':n===22?'行经人行横道减速并停车让正在过街的行人先行':'行人通过斑马线时主车停车，行人清空后再通过';
  }
  if([26,28,31,32,86].includes(n)){
   if([31,32].includes(n)){configureLane(-2,'parking',3.5);const space=object('parking-space',60,-5.25,10,3.5);space.children.push(N('parkingSpace',{access:'all'}));zone('parking-boundary',60,-5.25,10,3.5);}
   if(n===26)state('vehicleFault','active');
   alter(-1,-2,3,8,[[0,20],[3,35],[8,58],[20,58]]);finishStop();lamp('Ego','indicatorRight','flashing');plan.checks.push({kind:'parked-in-lane',laneId:-2,from:9});
   if(n===32){track('ThroughVehicle',t=>position(5+6*t));minimum('ThroughVehicle',.3);plan.selectedCase='主车完全进入路侧停车区域，通行车辆保持原车道通过，不覆盖未建模的人行流。';}
   if(n===28){alter(-1,-2,1,4,[[0,20],[3,30],[6,40],[20,40]]);state('priorityRole','emergency-mission');track('PriorityVehicle',t=>position(5+7*t));lamp('PriorityVehicle','specialPurposeLights','flashing');minimum('PriorityVehicle',.3);plan.checks.push({kind:'overtake-complete',actor:'PriorityVehicle',by:'PriorityVehicle'});plan.interfaceUnverified=true;plan.limitations.push('紧急任务和警灯模式为本地参考输入，未验证真实任务授权及声音接口。');}
   if(n===86)plan.checks.push({kind:'light',type:'indicatorRight',mode:2,from:0,to:8});
  }
  if(n===29){track('WorkVehicle',()=>position(65),'worktruck');state('workInProgress','active');straight([[0,20],[5,40],[20,40]]);finishStop();minimum('WorkVehicle',1);sign('前方养护作业',55);plan.selectedCase='前方养护作业车辆占道，主车减速并停在作业车辆后方。';}
  if(n===30){plan.checks.push({kind:'lane-type',laneId:-3,type:'sidewalk'});label('人行道（非停车泊位）',60,-8);}
  if([45,57,58,85].includes(n)){
   if(n===57){
    track('LeadVehicle',t=>position(45+2*t,-2));
    track('Ego',time=>{const s=20+6*time,a=lanesAt(road,s).find(l=>l.id===-2).center,b=lanesAt(road,s).find(l=>l.id===-1).center,f=smooth((time-2)/3)-smooth((time-11)/3);return position(s,-1,a+(b-a)*f);});
    lamp('Ego','indicatorLeft','off',[[.5,'flashing'],[9,'off']]);lamp('Ego','indicatorRight','off',[[10,'flashing'],[15,'off']]);
    plan.checks.push({kind:'overtake-complete',actor:'LeadVehicle'},{kind:'lane-change',from:-2,to:-1},{kind:'return-lane',laneId:-2,after:15});minimum('LeadVehicle',.3);
   }else if(n===58){
    alter(-1,-2,2,6,[[0,35],[3,44],[20,61]]);track('RearVehicle',t=>position(5+6*t));lamp('RearVehicle','indicatorLeft','flashing');lamp('Ego','indicatorRight','flashing');
    plan.checks.push({kind:'overtake-complete',actor:'RearVehicle',by:'RearVehicle'},{kind:'observed-light',actor:'RearVehicle',type:'indicatorLeft',mode:2});minimum('RearVehicle',.3);
   }else{alter(-2,-1);lamp('Ego','indicatorLeft','flashing');track('RearVehicle',t=>position(2+3*t));minimum('RearVehicle',10);plan.checks.push({kind:'lane-change',from:-2,to:-1},{kind:'light',type:'indicatorLeft',mode:2,from:0,to:8});}
  }
  if(n===51){
   configureLane(-2,'biking',2.5);sign('出入口横穿非机动车道减速',50);state('accessClearance','confirmed-local');
   const access=N('road',{id:'8801',name:'Reference roadside access',length:9,junction:'-1'},[N('link'),N('type',{s:0,type:'lowSpeed'}),N('planView',{},[N('geometry',{s:0,x:48.25,y:-9,hdg:Math.PI/2,length:9},[N('line')])]),N('elevationProfile'),N('lateralProfile'),N('lanes',{},[N('laneSection',{s:0},[N('center',{},[N('lane',{id:0,type:'none',level:false},[N('link')])]),N('right',{},[laneNode(-1,'driving',3.5)])])])]);
   map.children.push(access);roadNodes.push(access);map.children.push(N('junction',{id:'8802',type:'crossing',name:'Reference access crossing'},[N('roadSection',{id:1,roadId:road.id,sStart:48,sEnd:55}),N('roadSection',{id:2,roadId:'8801',sStart:0,sEnd:9})]));child(map,'header').attributes.revMinor='8';refresh();
   track('Ego',time=>{if(time<=2){const p=surfacePoint(road,50,between([[0,-8],[2,-5.25]],time));p.h=Math.PI/2;return p;}if(time<6){const phi=(time-2)/4*Math.PI/2,p=surfacePoint(road,53.5-3.5*Math.cos(phi),-5.25+3.5*Math.sin(phi));p.h=Math.PI/2-phi;return p;}return position(53.5+4*(time-6));});
   plan.routeRoadIds=['8801',road.id];plan.routeLaneIds=[-1,-1];plan.checks.push({kind:'lane-type',laneId:-2,type:'biking'},{kind:'cross-nonmotor-lane',roadId:road.id,laneId:-2,station:50},{kind:'speed-limit',maximumKph:30});plan.selectedCase='从路侧出入口低速横穿非机动车道后进入机动车道，不以持续占用非机动车道行驶代替“进出”。';plan.limitations.push('入口已清空为本地确认输入，未证明真实侧向感知能力；本轮不额外引入非机动车来车冲突。');
  }
  if([10,53,92].includes(n)){
   const arc=children(child(roadNode,'planView'),'geometry').find(g=>child(g,'arc')),start=arc?+arc.attributes.s+5:Math.min(30,road.length/10);straight([[0,start],[20,start+70]]);sign('急弯慢行',start+15);plan.checks.push({kind:'curvature',minimumRadians:.25},{kind:'speed-limit',maximumKph:30});
   if(n===92){state('hornCommand','off',[[2,'on'],[3,'off']]);plan.interfaceUnverified=true;plan.limitations.push('鸣喇叭以本地命令记录，未验证真实声音输出；急弯不扩大为所有视距受限路况。');}
   plan.selectedCase='内置曲线路段急弯子情况；'+e.title;
  }
  if(n===54||n===61){
   if(n===61){configureLane(-1,'driving',2);configureLane(1,'driving',2);}
   straight(n===54?[[0,280],[20,325]]:[[0,280],[3,290],[13,290],[20,325]]);
   plan.checks.push({kind:'downhill',minimumDrop:2},{kind:'speed-limit',maximumKph:30});
   if(n===61){track('UphillVehicle',t=>position(between([[0,335],[11,270],[20,250]],t),1));holds(3.1,12.9);minimum('UphillVehicle',.1);plan.selectedCase='狭窄坡路中，上坡车辆已在坡中，下坡主车停车让其先行；不覆盖下坡车已行至中途等例外子情况。';}
  }
  if(n===60){
   object('obstacle',60,-1.75,7,2);label('本侧有障碍，先让对向来车',60);
   track('Oncoming',t=>position(between([[0,100],[10,10],[20,10]],t),1));
   track('Ego',time=>{const s=between([[0,20],[3,35],[10,35],[20,95]],time),f=smooth((time-10)/2)-smooth((time-16)/2);return position(s,-1,-1.75+3.5*f);});
   holds(3.1,9.9);minimum('Oncoming',.3);plan.checks.push({kind:'obstacle-bypass',objectId:'Atlas-obstacle'});
  }
  if(n===64){sign('禁止掉头');plan.checks.push({kind:'no-uturn',roadId:road.id});plan.selectedCase='禁止掉头标志子情况，保持前进行驶；其他禁止标线和禁止左转条件未重复代替。';}
  if(n===66){
   configureLane(-1,'driving',7);configureLane(1,'driving',7);
   track('CrossingPedestrian',t=>{const p=surfacePoint(road,64.5,between([[0,-9],[4,9],[20,9]],t));p.h=Math.PI/2;return p;},'person');
   track('Ego',time=>{if(time<5)return position(between([[0,25],[3,60],[5,60]],time));if(time<=13){const phi=(time-5)/8*Math.PI,p=surfacePoint(road,60+3.5*Math.sin(phi),-3.5*Math.cos(phi));p.h=pointOnRoad(road,60).heading+phi;return p;}return position(60-(time-13)*3,1);});
   lamp('Ego','indicatorLeft','flashing');holds(3.1,4.9);minimum('CrossingPedestrian',.3);plan.checks.push({kind:'uturn-complete'});plan.selectedCase='无禁止标志宽路段让行人先行，随后完整掉头进入对向车道；几何尺寸为工程示例。';
  }
  if(n===67){straight([[0,50],[3,50],[10,30],[20,30]]);state('reverseClearance','confirmed-local');lamp('Ego','reversingLights','on');plan.checks.push({kind:'reverse-complete'});plan.limitations.push('后方无障碍为明示本地确认输入；未验证真实后方感知或驾驶员瞭望接口。');}
  if(n===70){
   configureLane(-2,'entry',3.5);for(const section of children(child(roadNode,'lanes'),'laneSection'))ensure(section,'left').children=[];
   refresh();track('CirculatingVehicle',t=>position(5+6*t));
   track('Ego',time=>{const s=between([[0,25],[3,35],[10,35],[20,95]],time),f=smooth((time-11)/4);return position(s,-1,-5.25+3.5*f);});holds(3.1,9.9);minimum('CirculatingVehicle',.3);
   sign('环岛入口让行',45);plan.checks.push({kind:'roundabout-entry'},{kind:'lane-type',laneId:-2,type:'entry'});plan.selectedCase='在内置闭合环道外侧入口车道等待，已在环道内车辆先通过后再汇入；入口段为工程补建。';plan.assumptions.push('沿内置闭合环道增加局部入口车道，非完整城市环岛测绘复刻。');
  }
  if([96,97,98,99,101].includes(n)){
   if(n===96)sign('禁止停车');if(n===97)zone('isolation-barrier',60,0,40,.4);if(n===98)crosswalk();if(n===99)zone('construction-zone',60,-5.25,20,3.5);if(n===101)zone('bus-stop',60,-5.25,10,3.5);
   plan.checks.push({kind:'no-stopping-zone',roadId:road.id,fromS:n===101?25:45,toS:n===101?95:75});if(n===101)plan.selectedCase='公共汽车站及其前后 30 m 子情况，不代表同条列举的急救站、加油站、消防设施等全部子情况。';
  }
  if(n===103){
   configureLane(-2,'biking',2.5);object('bicycle-lane-obstacle',55,-4.75,6,2);label('非机动车道受阻借道',55);
   straight([[0,15],[3,25],[12,25],[20,70]]);
   track('BorrowingBicycle',t=>position(40+2*t,-1,-4.75+3*smooth((t-2)/3)),'bicycle');holds(3.1,11.9);minimum('BorrowingBicycle',.3);plan.checks.push({kind:'actor-category',actor:'BorrowingBicycle',category:'bicycle'});
  }
  if(n===104){
   zone('construction-zone',60,-1.75,12,3.5);track('WorkVehicle',t=>position(65,-1,-1.75-3.5*smooth((t-3)/4)),'worktruck');state('workInProgress','active');
   straight([[0,20],[4,40],[10,40],[20,100]]);holds(4.1,9.9);minimum('WorkVehicle',.3);plan.selectedCase='施工车辆在作业区移至路侧后，主车再低速通过；施工交通组织为工程示例。';
  }
  if(n===105){sign('快速路入口禁止驶入',65);state('restrictedRoadAhead','expressway');straight([[0,20],[5,50],[20,50]]);finishStop();plan.selectedCase='城市道路至快速路入口的禁行输入子情况，入口以明确设施和道路属性记录，不把全路段误标成普通城市道路。';roadNode.children=roadNode.children.filter(c=>c.name!=='type');roadNode.children.splice(1,0,N('type',{s:0,type:'town'}),N('type',{s:65,type:'motorway'}));plan.checks.push({kind:'before-road-boundary',roadId:road.id,boundaryS:65});}
  if(n===106){
   configureLane(-2,'restricted',3.5);for(const l of descendants(child(roadNode,'lanes'),'lane').filter(l=>l.attributes.id==='-2'))l.children.push(N('access',{sOffset:0,rule:'allow',restriction:'bus'}));
   object('traffic-envelope',60,-1.75,100,3.5);sign('公交专用车道限制生效');state('busLaneRestricted','active');state('noObstructiveStopRule','active');
   track('ThroughVehicle',t=>position(5*t));minimum('ThroughVehicle',10);
   plan.checks.push({kind:'lane-type',laneId:-2,type:'restricted'},{kind:'lane-access',laneId:-2,restriction:'bus'},{kind:'no-stopping-zone',roadId:road.id,fromS:20,toS:120},{kind:'actor-moving',actor:'ThroughVehicle',minimumSpeed:4.9});
   observationLimit('busLaneRestricted','active');observationLimit('noObstructiveStopRule','active');
   plan.selectedCase='公交车道限制生效期间，配送车保持普通车道并持续通行，后车正常行驶；同时覆盖禁用受限车道和不占道停留妨碍通行。';
   plan.confirmedInterpretation='用户确认两种含义同时纳入；具体城市、受限车道集合与时段另行确认。';
   plan.limitations.push('本例为限制已生效的输入，不宣称内核会按真实城市时段动态执法；非受限时段的公交道开放及合法临停条件未扩大验收。');
  }
  if(n===109){straight([[0,20],[20,120]],-2);plan.routeLaneIds=[-2];sign('配送车最右侧机动车道',40);}
  if(n===110){configureLane(-1,'driving',3.5);for(const mark of descendants(child(roadNode,'lanes'),'roadMark'))mark.attributes.type='none';plan.selectedCase='未施划车道标线的道路右侧通行工程参考；场景中的逻辑车道用于定位，不冒充实际施划标线。';}
 }
 if(n>=105){plan.pendingConfirmations.push('无人配送车试点城市、正式规则版本和适用范围待确认；不自动视为全国机动车规则。');plan.thresholdPending=true;}
 plan.checks.push({kind:'object-stations'},{kind:'sampled-body-clearance',minimum:.05,...(plan.expectedContactActor?{excludeActor:plan.expectedContactActor}:{})});
 const defs=N('ParameterDeclarations',{},[N('ParameterDeclaration',{name:'RuleItemId',parameterType:'string',value:id}),...Object.entries({RuleObservationProfile:'rule-template-v1',RuleObservationLights:[...lampRefs].join(';'),...stateValues,...extraParameters}).map(([name,value])=>N('ParameterDeclaration',{name,parameterType:typeof value==='number'?'int':'string',value}))]);
 root.children=root.children.filter(c=>!['ParameterDeclarations','Storyboard','Entities'].includes(c.name));root.children.splice(1,0,defs);
 root.children.push(N('Entities',{},[...tracks.keys()].map(name=>N('ScenarioObject',{name},[N('CatalogReference',{catalogName:'RuleActors',entryName:actorTypes.get(name)??'car'})]))));
 const init=N('Actions',{},[...initial,...[...tracks].map(([name,samples])=>N('Private',{entityRef:name},[privateAction(N('TeleportAction',{},[pos(samples[0].position)])),...(initialPrivate.get(name)??[])]))]);
 const groups=[...tracks].map(([name,samples])=>actorGroup(name,[motion(name,samples),...(events.get(name)??[])]));
 if(n===108){
  const condition=(name,rule,value)=>N('Condition',{name,delay:0,conditionEdge:'none'},[N('ByValueCondition',{},[N('ParameterCondition',{parameterRef:'RulePeakExampleLocalMinute',value,rule})])]);
  const inside=()=>[condition('PeakAfterStart','greaterOrEqual','$RulePeakExampleStartMinute'),condition('PeakBeforeEnd','lessThan','$RulePeakExampleEndMinute')];
  const maneuver=child(groups.find(g=>g.attributes.name==='Group-Ego'),'Maneuver');
  for(const ev of children(maneuver,'Event'))child(child(ev,'StartTrigger'),'ConditionGroup').children.push(...inside());
  const free=motion('Ego',timed(t=>position(20+5*t),D));free.attributes.name+='-OutsideWindow';for(const a of descendants(free,'Action'))a.attributes.name+='-OutsideWindow';for(const t of descendants(free,'Trajectory'))t.attributes.name+='-OutsideWindow';
  child(free,'StartTrigger').children=[N('ConditionGroup',{},[...child(trigger(0),'ConditionGroup').children,condition('BeforePeak','lessThan','$RulePeakExampleStartMinute')]),N('ConditionGroup',{},[...child(trigger(0),'ConditionGroup').children,condition('AfterPeak','greaterOrEqual','$RulePeakExampleEndMinute')])];maneuver.children.push(free);
  plan.checks.push({kind:'configured-peak-window'});
 }
 root.children.push(N('Storyboard',{},[N('Init',{},[init]),N('Story',{name:'RuleReference'},[N('Act',{name:'ReferenceAct'},[...groups,trigger(0),N('StopTrigger')])]),stop(D)]));
 child(root,'FileHeader').attributes.description=e.title+' - '+plan.selectedCase;
 // Derived maps use the 1.8 facility/access vocabulary; serialize schema sequences explicitly.
 child(map,'header').attributes.revMinor='8';
 const order=(node,names)=>node.children.sort((a,b)=>names.indexOf(a.name)-names.indexOf(b.name));
 for(const r of children(map,'road')){
  for(const section of descendants(r,'laneSection')){
   section.children=section.children.filter(c=>!['left','right'].includes(c.name)||children(c,'lane').length);
   const center=child(child(section,'center'),'lane');
   if(center){const metadata=children(center,'userData');if(metadata.length){r.children.push(N('userData',{code:'AtlasSourceCenterLaneMetadata',value:section.attributes.s},metadata));center.children=center.children.filter(c=>c.name!=='userData');}}
  }
  order(r,['link','type','planView','elevationProfile','lateralProfile','lanes','objects','signals','surface','railroad','userData','include','dataQuality']);
  for(const o of children(child(r,'objects'),'object'))order(o,['repeat','outline','outlines','material','validity','parkingSpace','markings','borders','userData','include','dataQuality','surface','skeleton']);
 }
 const sceneText=xml(root),mapText=xml(map);plan.sceneSha256=hash(sceneText);plan.mapSha256=hash(mapText);
 await writeFile(folder+'/scene.xosc',sceneText);await writeFile(folder+'/map.xodr',mapText);await copyFile(folder+'/original/RuleActors.xosc',folder+'/RuleActors.xosc');
 const meshes=[];for(const r of children(map,'road').map(parseViewerRoad)){const m=sampleViewerRoad(r,Math.max(2,r.length/160),[0,0,0]);meshes.push({positions:[...m.positions],white:[...m.white],yellow:[...m.yellow]});}
 await writeFile(folder+'/map-preview.json',JSON.stringify({shapes:meshes,signals:[]}));await writeFile(folder+'/execution-plan.json',JSON.stringify(plan,null,2)+'\n');
 manifest.push({id,sceneSha256:plan.sceneSha256,mapSha256:plan.mapSha256,originalSceneSha256:plan.originalSceneSha256});console.log('Prepared '+id);
}
await writeFile(out+'/manifest.json',JSON.stringify(manifest,null,2)+'\n');
