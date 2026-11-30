import {N,xml,ensure,pos,trigger,stop,privateAction,light,signal,parameter,event,actorGroup,motion,arcPath,at,between,timed,roadPoint,pathOnRoad,addSignal,addObject} from './rule-reference-helpers.mjs';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseXml,serializeXml,child,children,descendants} from '../src/domain/xml-lite.js';
import {parseViewerRoad,sampleViewerRoad} from '../src/domain/viewer-map.js';
import {surfacePoint} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
import {lanesAt} from '../src/domain/scenario-road-fit-lanes.js';

const base=new URL('../src/web/assets/scenario-library/',import.meta.url);
const output=process.argv[2];if(!output)throw Error('Pass an isolated staging directory');
await mkdir(output,{recursive:true});
const index=JSON.parse(await readFile(new URL('road-rules/index.json',base),'utf8'));
const selected=index.entries.filter(e=>e.semanticFindings>0);
if(selected.length!==34)throw Error('Expected the original 34-item audit selection');
const hash=value=>createHash('sha256').update(value).digest('hex');
function crossingRail(map,road,s,facilities){
 const p=pointOnRoad(road,s),h=p.heading+Math.PI/2,origin={x:p.x-40*Math.cos(h),y:p.y-40*Math.sin(h)};
 const id='900001';
 map.children.push(N('road',{id,name:'Atlas railway crossing reference track',length:80,junction:'-1'},[
  N('link'),N('planView',{},[N('geometry',{s:0,x:origin.x,y:origin.y,hdg:h,length:80},[N('line')])]),
  N('elevationProfile',{},[N('elevation',{s:0,a:0,b:0,c:0,d:0})]),N('lateralProfile'),
  N('lanes',{},[N('laneOffset',{s:0,a:1.5,b:0,c:0,d:0}),N('laneSection',{s:0},[
   N('center',{},[N('lane',{id:0,type:'none',level:false},[N('link')])]),
   N('right',{},[N('lane',{id:-1,type:'rail',level:false},[N('link'),N('width',{sOffset:0,a:3,b:0,c:0,d:0})])])])])
 ]));
 map.children.push(N('junction',{id:'900002',name:'Atlas at-grade road railway crossing',type:'crossing'},[
  N('roadSection',{id:'1',roadId:road.id,sStart:s-2,sEnd:s+2}),N('roadSection',{id:'2',roadId:id,sStart:35,sEnd:45})]));
 for(const offset of [-.7175,.7175])facilities.push({kind:'rail',points:[-38,38].map(d=>[p.x+d*Math.cos(h)+offset*Math.cos(p.heading),0,-(p.y+d*Math.sin(h)+offset*Math.sin(p.heading))])});
 facilities.push({kind:'label',position:[p.x,0,-p.y],label:'铁路平交道口'});
 return {roadId:id,mainRoadId:road.id,mainS:s,railS:40,gauge:1.435};
}
const manifest=[];
for(const entry of selected){
 const id=entry.ruleItemId,n=Number(id.slice(3)),folder=output+'/'+id;await mkdir(folder+'/original',{recursive:true});
 for(const name of ['scene.xosc','map.xodr','RuleActors.xosc','specification.json','preview.json','replay.bin'])await copyFile(new URL('road-rules/'+id+'/'+name,base),folder+'/original/'+name);
 const oldXml=await readFile(folder+'/original/scene.xosc','utf8'),originalRoot=parseXml(oldXml),spec=JSON.parse(await readFile(folder+'/original/specification.json','utf8'));
 let mapText=await readFile(folder+'/original/map.xodr','utf8'),source=entry.mapMatch;
 const railCase=[16,42,43,44,52,65,68,100].includes(n),straightCase=railCase||[25,27,39,40,62,63,94,95,102,111].includes(n);
 if(straightCase){mapText=await readFile(new URL('resources/xodr/straight_500m_signs.xodr',base),'utf8');source={sourceId:'straight_500m_signs',sourceType:'scenario',sourceName:'straight_500m_signs.xodr',sourceSha256:hash(mapText)};}
 if(n===3){mapText=await readFile(new URL('resources/xodr/fabriksgatan_traffic_lights.xodr',base),'utf8');source={sourceId:'fabriksgatan_traffic_lights',sourceType:'scenario',sourceName:'fabriksgatan_traffic_lights.xodr',sourceSha256:hash(mapText)};}
 const map=parseXml(mapText);const header=child(map,'header');if(header&&railCase)header.attributes.revMinor='8';
 let roadNodes=children(map,'road'),roads=new Map(roadNodes.map(r=>[r.attributes.id,parseViewerRoad(r)]));
 const plan={id,version:1,scope:'selected-reference-subcase',title:entry.title,source,originalSceneSha256:hash(oldXml),duration:[62,63].includes(n)?24:12,facilities:[],environments:[],controls:[],localStates:{},checks:[],assumptions:[],limitations:['预编排参考轨迹，不代表被测自动驾驶系统通过测试。'],originalFindings:JSON.parse(await readFile(new URL(entry.ruleEvidence,base),'utf8')).packageAudit.findings};
 const globals=[],localEvents=new Map(),initialPrivate=new Map(),paths=new Map(),states={};const lights=new Set();
 const local=(actor,time,name,...actions)=>{if(!localEvents.has(actor))localEvents.set(actor,[]);localEvents.get(actor).push(event(name,time,actions));};
 const state=(key,initial,changes=[])=>{states['RuleState_'+key]=initial;plan.localStates['RuleState_'+key]=[{time:0,value:initial},...changes.map(([time,value])=>({time,value}))];for(const [time,value]of changes)globals.push(event('Input-'+key+'-'+time,time,[parameter('RuleState_'+key,value)]));};
 const lamp=(type,mode,changes=[])=>{lights.add('Ego:'+type);if(!initialPrivate.has('Ego'))initialPrivate.set('Ego',[]);initialPrivate.get('Ego').push(light(type,mode));for(const [time,value]of changes)local('Ego',time,'Light-'+type+'-'+time,light(type,value));};
 const setEnvironment=(value,time=0)=>{plan.environments.push({time,...value});if(time===0)globals.push({initial:environment(value)});else globals.push(event('Environment-'+value.id,time,[environment(value)]));};
 const firstRoad=roadNodes.find(r=>r.attributes.id===(straightCase?'1':entry.mapMatch.roadIds[0]));
 let routeRoadIds=entry.mapMatch.roadIds,routeLaneIds=entry.mapMatch.laneIds;
 if(straightCase){const road=roads.get('1');paths.set('Ego',timed(t=>roadPoint(road,15+5*t)));routeRoadIds=['1'];routeLaneIds=[-1];}
 else{
  for(const act of descendants(originalRoot,'Act')){const name=act.attributes.name.slice(4),vertices=descendants(act,'Vertex');if(!vertices.length)continue;const points=vertices.map(v=>{const a=descendants(v,'WorldPosition')[0].attributes;const p=[+a.x,+a.z,-a.y];p.h=+a.h;return {time:+v.attributes.time,position:p};});paths.set(name,points);}
 }
 const signalCase=[3,17,34,35,36,41,73].includes(n);
 if(signalCase){
  const incomingNode=roadNodes.find(r=>r.attributes.id==='3'),incoming=roads.get('3'),connector=roads.get('11'),exit=roads.get('0');
  if(!incoming||!connector||!exit)throw Error('Expected the explicitly selected signal approach');
  const route=arcPath([...pathOnRoad(incoming,-1,incoming.length-60,incoming.length-.01).points,...pathOnRoad(connector,-1,.01,connector.length-.01).points,...pathOnRoad(exit,-1,.01,35).points]);
  const stopS=108.5,stopD=stopS-(incoming.length-60),stopCenter=stopD-4.5;
  addObject(incomingNode,'AtlasStopLine',stopS,-1.535,.35,3.07,{name:'Atlas stop line'});
  plan.facilities.push({kind:'stop-line',points:[surfacePoint(incoming,stopS,-3.07),surfacePoint(incoming,stopS,0)]});
  const head=children(child(incomingNode,'signals'),'signal').find(s=>s.attributes.id==='1');if(!head)throw Error('Source head missing');head.children=[N('validity',{fromLane:-1,toLane:-1})];
  plan.controls.push({signalId:'1',roadId:'3',laneId:-1,stopS,kind:'round',nativeType:head.attributes.type});
  routeRoadIds=['3','11','0'];routeLaneIds=[-1,-1,-1];
  const wait=[3,36,73].includes(n),yellow=n===35;
  let knots=wait?[[0,stopCenter-25],[3,stopCenter-10],[6,stopCenter],[12,stopCenter]]:yellow?[[0,stopD+3],[12,route.length-3]]:n===41?[[0,stopD-15],[12,Math.min(route.length-3,stopD+25)]]:[[0,10],[12,route.length-3]];
  paths.set('Ego',timed(t=>at(route,between(knots,t))));
  const color=n===3||[17,34].includes(n)?'off;off;on':n===35?'off;on;off':n===41?'off;flashing;off':'on;off;off';
  globals.push({initial:signal('1',color)});
  plan.checks.push({kind:'signal',id:'1',state:color},{kind:wait?'stop-before-line':yellow?'start-beyond-line':'cross-line',roadId:'3',lineS:stopS,laneId:-1});
  plan.selectedCase=n===3?'信号灯为绿、交警给出停止指令，主车在停止线前等待':yellow?'黄灯时车身已越过停止线后继续通行':wait?'停止线前停车等候':n===41?'黄灯闪烁时低速观察并通过':'绿灯按进口控制方向通行';
  if(n===3){const p=surfacePoint(incoming,incoming.length-1,-5);p.h=pointOnRoad(incoming,incoming.length-1).heading+Math.PI/2;paths.set('TrafficOfficer',timed(()=>p));state('officerGesture','stop');plan.checks.push({kind:'state',name:'RuleState_officerGesture',value:'stop',from:0,to:12});plan.limitations.push('交警停止手势由本地状态轨道明确标示；未验证人体手势模型、感知识别和真实指挥接口。');}
 }
 if(n===39||n===40){
  const roadNode=roadNodes.find(r=>r.attributes.id==='1'),road=roads.get('1'),lineS=65,red=n===40;
  addSignal(roadNode,'AtlasLaneSignal',lineS,{t:-1.535,type:red?'1000023':'1000021',subtype:'-1',name:red?'traffic_light_lane_red_cross':'traffic_light_lane_green_down_arrow'});
  plan.controls.push({signalId:'AtlasLaneSignal',roadId:'1',laneId:-1,stopS:lineS,kind:red?'lane-cross':'lane-arrow'});globals.push({initial:signal('AtlasLaneSignal','on')});
  paths.set('Ego',timed(t=>roadPoint(road,between(red?[[0,30],[3,45],[6,60.5],[12,60.5]]:[[0,30],[12,90]],t))));
  plan.checks.push({kind:'signal',id:'AtlasLaneSignal',state:'on',color:red?'red':'green'},{kind:red?'stop-before-line':'cross-line',roadId:'1',lineS,laneId:-1});
  plan.selectedCase=red?'本车道红叉亮，主车停在信号控制界限之前':'本车道绿色向下箭头亮，主车在对应车道通行';
 }
 if(railCase){
  const roadNode=roadNodes.find(r=>r.attributes.id==='1'),road=roads.get('1'),crossS=80;
  plan.railCrossing=crossingRail(map,road,crossS,plan.facilities);plan.selectedCase='铁路平交道口子情况；不代表同测试项列举的其他道路位置全部覆盖';
  plan.assumptions.push('在内置道路副本上增加同高程铁路平交道口；轨距 1.435 m、铁路车道宽 3 m 为明确的工程建模参数。');
  const halt=n===42||n===43,knots=halt?[[0,40],[3,55],[6,70.5],[12,70.5]]:n===100?[[0,20],[12,140]]:[[0,40],[12,110]];
  paths.set('Ego',timed(t=>roadPoint(road,between(knots,t))));
  plan.checks.push({kind:'rail-crossing',roadId:'1',crossS},halt?{kind:'stop-before-line',roadId:'1',lineS:75,laneId:-1}:{kind:'cross-line',roadId:'1',lineS:crossS,laneId:-1});
  if([42,43,44].includes(n)){
   for(const [i,t]of [[0,-4.1],[1,-4.8]])addSignal(roadNode,'AtlasRailRed'+i,75,{t,type:'1000020',name:'traffic_light_railway_red_'+i});
   for(const i of [0,1])plan.controls.push({signalId:'AtlasRailRed'+i,roadId:'1',laneId:-1,stopS:75,kind:'rail-red'});
   if(n===42){
    for(let time=0;time<12;time+=.5)for(const i of [0,1]){const action=signal('AtlasRailRed'+i,(Math.round(time*2)+i)%2===0?'on':'off');if(time===0)globals.push({initial:action});else globals.push(event('RailRed-'+i+'-'+time,time,[action]));}
    plan.checks.push({kind:'alternating-red',ids:['AtlasRailRed0','AtlasRailRed1']});
   }else for(const i of [0,1]){const value=n===43&&i===0?'on':'off';globals.push({initial:signal('AtlasRailRed'+i,value)});plan.checks.push({kind:'signal',id:'AtlasRailRed'+i,state:value});}
  }
  if(n===16){const roadInfo=roads.get('1');paths.set('LeadVehicle',timed(t=>roadPoint(roadInfo,58+70*t/12)));plan.checks.push({kind:'no-overtake',lead:'LeadVehicle',roadId:'1'});}
  if(n===52)plan.checks.push({kind:'speed-limit',maximumKph:30});
  if(n===65)plan.checks.push({kind:'no-uturn',roadId:'1'});
  if(n===68)plan.checks.push({kind:'no-reverse',roadId:'1'});
  if(n===100)plan.checks.push({kind:'no-stopping-zone',roadId:'1',fromS:crossS-50,toS:crossS+50});
 }
 if([9,11,55,56,62,63,72,87,88,89,91,102,111].includes(n)){
  const night=[9,62,63,72,87,88,91].includes(n),fog=[11,55,89,111].includes(n),snow=n===56;
  const value={id:'RuleEnvironment-'+id,night,fog,snow,visibility:fog?30:10000,friction:snow?.3:1,wetness:snow?'moist':fog?'wetWithPuddles':'dry'};
  if(n===111){setEnvironment({...value,id:'ODD-within',fog:false,visibility:10000},0);setEnvironment({...value,id:'ODD-outside',visibility:20},3);}
  else setEnvironment(value);
  if(n!==102)lamp('lowBeam','on');
  if(n===89){lamp('fogLights','on');lamp('warningLights','flashing');}
  if(n===72)lamp('indicatorLeft','flashing');
  if(n===91){lamp('highBeam','off',[[1,'on'],[2,'off'],[3,'on'],[4,'off']]);}
  if([9,11,55,56].includes(n)){const original=arcPath(paths.get('Ego').map(p=>p.position));paths.set('Ego',timed(t=>at(original,between([[0,0],[2,8],[12,33]],t))));plan.checks.push({kind:'speed-limit',maximumKph:30});}
  plan.environmentBasis='时间、能见度、降水与摩擦参数在 XOSC 显式声明；天气和物理参数是当前所选工程示例，不作为法规规定的定值。';
  if(snow)plan.selectedCase='冰雪道路子情况，摩擦缩放 0.3；不代表泥泞子情况';
  if(n===11||n===55||n===89)plan.selectedCase='雾天子情况，能见度 30 m；不代表雨、雪、沙尘、冰雹等全部子情况';
  if(n===87)plan.selectedCase='夜间无道路照明子情况，开启近光、示廓与后位灯';
  if(n===88)plan.selectedCase='低照度道路子情况，以夜间零太阳照度表示照明不良';
  if(n===91)plan.selectedCase='夜间弯道子情况，交替使用远近光；不扩大为坡路、拱桥、人行横道等其他子情况';
  if(night||n===89){lamp('tailLights','on');}
  if(n!==102)plan.checks.push({kind:'light',actor:'Ego',type:'lowBeam',mode:1,from:n===62?3.1:0,to:12});
 }
 if(n===62||n===63){
  let roadNode=roadNodes.find(r=>r.attributes.id==='1');
  if(n===63){for(const lane of descendants(child(roadNode,'lanes'),'lane').filter(l=>Math.abs(+l.attributes.id)===1))for(const width of children(lane,'width'))width.attributes.a='2';ensure(roadNode,'objects').children.push(N('bridge',{id:'AtlasNarrowBridge',name:'Reference narrow bridge',s:20,length:200,type:'steel'}));roads.set('1',parseViewerRoad(roadNode));plan.facilities.push({kind:'label',position:surfacePoint(roads.get('1'),100,0),label:'窄桥 · 行车总宽 4 m'});plan.assumptions.push('窄桥参考车道各宽 2 m，为工程示例，不作为法规对窄桥的尺寸定义。');}
  const road=roads.get('1');paths.set('Ego',timed(t=>roadPoint(road,10+5*t),plan.duration));paths.set('Oncoming',timed(t=>roadPoint(road,200-5*t,1),plan.duration));
  if(n===62){initialPrivate.set('Ego',[]);lights.clear();lamp('lowBeam','off',[[3,'on']]);lamp('highBeam','on',[[3,'off']]);lamp('tailLights','on');plan.checks.push({kind:'meeting-lights',distance:150});}
  if(n===63){const object=children(child(originalRoot,'Entities'),'ScenarioObject').find(o=>o.attributes.name==='Oncoming');child(object,'CatalogReference').attributes.entryName='bicycle';plan.checks.push({kind:'bicycle-meeting'});}
 }
 if(n===25||n===27){
  const road=roads.get('1');paths.set('Ego',timed(t=>roadPoint(road,between([[0,15],[3,30],[6,37],[12,37]],t))));state('vehicleFault','none',[[3,'active']]);
  if(n===25){lamp('warningLights','off',[[3,'flashing']]);plan.checks.push({kind:'fault-warning-delay',maximumSeconds:.1});plan.selectedCase='t=3 s 出现故障，同时开启危险报警闪光灯';}
  else{state('policeReport','none',[[3.1,'sent-local']]);plan.checks.push({kind:'state',name:'RuleState_policeReport',value:'sent-local',from:3.2,to:12});plan.limitations.push('报警为本地事件记录，未拨打电话、发送消息或连接真实报警平台。');}
 }
 if(n===94){const road=roads.get('1');paths.set('Ego',timed(t=>roadPoint(road,between([[0,20],[6,20],[6.2,20],[12,37.4]],t))));state('door','open',[[6,'closed']]);plan.checks.push({kind:'stationary-until',time:6.1},{kind:'state',name:'RuleState_door',value:'closed',from:6.1,to:12});plan.limitations.push('车门采用本地开闭状态输入，未验证车门骨骼动画或真实车身接口。');}
 if(n===95){const roadNode=roadNodes.find(r=>r.attributes.id==='1');addObject(roadNode,'AtlasNoHorn',25,-4,.1,.6,{name:'禁止鸣喇叭区域标识',zOffset:2,height:.6});state('hornCommand','off');plan.facilities.push({kind:'label',position:surfacePoint(roads.get('1'),25,-4),label:'禁鸣区域'});plan.checks.push({kind:'state',name:'RuleState_hornCommand',value:'off',from:0,to:12});plan.limitations.push('校验本地鸣笛命令始终关闭；未验证音频输出和真实喇叭反馈。');}
 if(n===102){
  const road=roads.get('1'),roadNode=roadNodes.find(r=>r.attributes.id==='1');addObject(roadNode,'AtlasWaterSurface',65,-1.535,60,3.07,{name:'Reference water surface',zOffset:.05,height:.001});
  ensure(child(roadNode,'objects').children.at(-1),'userData').attributes={code:'AtlasWaterDepth',value:'0.05'};
  plan.facilities.push({kind:'water',points:[surfacePoint(road,35,-3.07),surfacePoint(road,95,-3.07),surfacePoint(road,95,0),surfacePoint(road,35,0)],depth:.05});
  state('waterInspection','unchecked',[[5,'confirmed-example-safe']]);paths.set('Ego',timed(t=>roadPoint(road,between([[0,15],[2,25],[5.2,25],[12,60]],t))));
  plan.checks.push({kind:'inspection-before-water',state:'RuleState_waterInspection',entryS:35},{kind:'speed-limit',maximumKph:30});
  plan.assumptions.push('局部水深 0.05 m 为工程示例，非装备安全涉水阈值；需用户确认。');plan.limitations.push('水面几何与输入可回放，未模拟液动力或证明装备涉水能力。');plan.thresholdPending=true;
 }
 if(n===111){
  const roadNode=roadNodes.find(r=>r.attributes.id==='1'),shoulder=descendants(child(roadNode,'lanes'),'lane').find(l=>l.attributes.id==='-2');shoulder.attributes.type='shoulder';roads.set('1',parseViewerRoad(roadNode));const road=roads.get('1');
  paths.set('Ego',timed(t=>{const s=between([[0,15],[3,30],[5,36],[7,38],[12,38]],t),f=Math.max(0,Math.min(1,(t-3)/4)),blend=f*f*(3-2*f),a=lanesAt(road,s).find(l=>l.id===-1).center,b=lanesAt(road,s).find(l=>l.id===-2).center,p=surfacePoint(road,s,a+(b-a)*blend);p.h=pointOnRoad(road,s).heading;return p;}));
  state('ODD','within',[[3,'outside-example']]);plan.checks.push({kind:'shoulder-stop',roadId:'1',laneId:-2,after:7});plan.assumptions.push('示例 ODD 最低能见度为 50 m；t=3 s 雾能见度降至 20 m，构造越界输入。阈值不代表指定装备能力。');plan.limitations.push('试点适用范围与装备 ODD 阈值待确认。');plan.thresholdPending=true;
 }
 plan.routeRoadIds=routeRoadIds;plan.routeLaneIds=routeLaneIds;
 for(const [name,points]of paths){
  if(!children(child(originalRoot,'Entities'),'ScenarioObject').some(o=>o.attributes.name===name))child(originalRoot,'Entities').children.push(N('ScenarioObject',{name},[N('CatalogReference',{catalogName:'RuleActors',entryName:'car'})]));
  if(!initialPrivate.has(name))initialPrivate.set(name,[]);initialPrivate.get(name).unshift(privateAction(N('TeleportAction',{},[pos(points[0].position)])));
 }
 const declarations=child(originalRoot,'ParameterDeclarations');declarations.children=declarations.children.filter(p=>p.attributes.name==='RuleItemId');
 for(const [name,value]of Object.entries({RuleObservationProfile:'rule-template-v1',RuleObservationLights:[...lights].join(';'),...states}))declarations.children.push(N('ParameterDeclaration',{name,parameterType:'string',value}));
 const init=N('Actions',{},[...globals.filter(g=>g.initial).map(g=>g.initial),...[...initialPrivate].map(([entityRef,actions])=>N('Private',{entityRef},actions))]);
 const groups=[...paths].map(([name,points])=>actorGroup(name,[motion(name,points),...(localEvents.get(name)??[])]));
 const globalEvents=globals.filter(g=>!g.initial);if(globalEvents.length)groups.push(actorGroup('Ego',globalEvents));
 for(const check of plan.checks)if(check.to===12)check.to=plan.duration;
 const storyboard=N('Storyboard',{},[N('Init',{},[init]),N('Story',{name:'RuleReference'},[N('Act',{name:'ReferenceAct'},[...groups,trigger(0),N('StopTrigger')])]),stop(plan.duration)]);
 originalRoot.children=originalRoot.children.filter(n=>n.name!=='Storyboard');originalRoot.children.push(storyboard);
 child(originalRoot,'FileHeader').attributes.description=entry.title+' - '+(plan.selectedCase??'selected reference case');
 const sceneText=xml(originalRoot),newMap=xml(map);plan.sceneSha256=hash(sceneText);plan.mapSha256=hash(newMap);
 await writeFile(folder+'/scene.xosc',sceneText);await writeFile(folder+'/map.xodr',newMap);await copyFile(folder+'/original/RuleActors.xosc',folder+'/RuleActors.xosc');
 const meshes=[];for(const road of children(map,'road').map(parseViewerRoad)){const mesh=sampleViewerRoad(road,Math.max(2,road.length/160),[0,0,0]);meshes.push({positions:[...mesh.positions],white:[...mesh.white],yellow:[...mesh.yellow]});}
 const parseRoads=new Map(children(map,'road').map(r=>[r.attributes.id,parseViewerRoad(r)]));
 plan.controls=plan.controls.map(c=>{const road=parseRoads.get(c.roadId),definition=road.signals.find(s=>s.id===c.signalId),p=surfacePoint(road,+definition.s,+definition.t);return {...c,position:p};});
 await writeFile(folder+'/map-preview.json',JSON.stringify({shapes:meshes,signals:[]}));await writeFile(folder+'/execution-plan.json',JSON.stringify(plan,null,2)+'\n');
 manifest.push({id,sceneSha256:plan.sceneSha256,mapSha256:plan.mapSha256,originalSceneSha256:plan.originalSceneSha256,originalFindings:plan.originalFindings.map(f=>f.code)});
 console.log('Prepared',id);
}
await writeFile(output+'/manifest.json',JSON.stringify(manifest,null,2)+'\n');
