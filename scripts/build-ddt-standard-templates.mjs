import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {parseXml,serializeXml,child,children,descendants,xmlEscape} from '../src/domain/xml-lite.js';
import {parseViewerRoad,surfacePoint} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
import {lanesAt} from '../src/domain/scenario-road-fit-lanes.js';

const directory=process.argv[2];if(!directory)throw Error('Pass the isolated extraction directory');
const catalogue=JSON.parse(await readFile(path.join(directory,'source-catalogue.json'),'utf8'));
const previous=await readFile(path.join(directory,'index.json'),'utf8').then(JSON.parse).catch(()=>null);if(previous?.entries?.some(e=>e.importable))throw Error('Refusing to overwrite published/accepted packages; build in a new isolated directory');
const base=new URL('../src/web/assets/scenario-library/',import.meta.url),hash=v=>createHash('sha256').update(v).digest('hex');
const N=(name,attributes={},children=[])=>({name,attributes:Object.fromEntries(Object.entries(attributes).map(([k,v])=>[k,String(v)])),children,text:''});
const header=description=>N('FileHeader',{revMajor:1,revMinor:3,date:'2026-11-13T00:00:00',description,author:'Atlas'});
const timeTrigger=t=>N('StartTrigger',{},[N('ConditionGroup',{},[N('Condition',{name:'At-'+t,delay:0,conditionEdge:'none'},[N('ByValueCondition',{},[N('SimulationTimeCondition',{value:t,rule:'greaterOrEqual'})])])])]);
const parameter=(name,value)=>N('ParameterDeclaration',{name,parameterType:typeof value==='number'?'double':'string',value});
const stateAction=(name,value)=>N('GlobalAction',{},[N('ParameterAction',{parameterRef:name},[N('SetAction',{value})])]);
const signalAction=(name,state)=>N('GlobalAction',{},[N('InfrastructureAction',{},[N('TrafficSignalAction',{},[N('TrafficSignalStateAction',{name,state})])])]);
const lightAction=type=>N('PrivateAction',{},[N('AppearanceAction',{},[N('LightStateAction',{transitionTime:0},[N('LightType',{},[N('VehicleLight',{vehicleLightType:type})]),N('LightState',{mode:'on',luminousIntensity:1})])])]);
const position=p=>N('Position',{},[N('WorldPosition',{x:p[0].toFixed(6),y:(-p[2]).toFixed(6),z:p[1].toFixed(4),h:(p.h??0).toFixed(6)})]);
function event(name,time,actions){return N('Event',{name,priority:'parallel'},[...actions.map((a,i)=>N('Action',{name:name+'-'+i},[a])),timeTrigger(time)]);}
function lane(id,width=3.5){return N('lane',{id,type:id?'driving':'none',level:false},[N('link'),...(id?[N('width',{sOffset:0,a:width,b:0,c:0,d:0})]:[]),N('roadMark',{sOffset:0,type:id?'broken':'solid',color:id?'white':'yellow',width:.15})]);}
function crossSection(node,count=2,width=3.5){const sections=descendants(child(node,'lanes'),'laneSection');for(const s of sections){s.children=[N('left',{},[lane(1,width)]),N('center',{},[lane(0,width)]),N('right',{},Array.from({length:count},(_,i)=>lane(-i-1,width)))];}}
function roadPoint(road,s,id=-1,offset=0){s=Math.max(.01,Math.min(road.length-.01,s));const l=lanesAt(road,s).find(l=>l.id===id);if(!l)throw Error('No lane '+road.id+':'+id);const p=surfacePoint(road,s,l.center+offset);p.h=pointOnRoad(road,s).heading+(id>0?Math.PI:0);return p;}
function arc(points){let distance=0;return points.map((p,i)=>{if(i)distance+=Math.hypot(p[0]-points[i-1][0],p[2]-points[i-1][2]);return {p,d:distance};});}
function at(points,d){d=Math.max(0,Math.min(points.at(-1).d,d));let i=points.findIndex(p=>p.d>=d);if(i<=0)return points[0].p;const a=points[i-1],b=points[i],f=(d-a.d)/(b.d-a.d||1),p=a.p.map((v,k)=>v+(b.p[k]-v)*f);p.h=Math.atan2(-(b.p[2]-a.p[2]),b.p[0]-a.p[0]);return p;}
function interpolate(knots,t){const index=knots.findIndex(p=>p[0]>=t);if(index<=0)return index===0?knots[0][1]:knots.at(-1)[1];const a=knots[index-1],b=knots[index];return a[1]+(b[1]-a[1])*(t-a[0])/(b[0]-a[0]);}
function timed(fn,duration){return Array.from({length:Math.ceil(duration*10)+1},(_,i)=>({time:Math.min(duration,i/10),position:fn(Math.min(duration,i/10))}));}
function motion(points,speed,duration,{stop=null,release=null,start=0}={}){const v=speed/3.6,stopAt=stop??Infinity,brakeAt=Math.max(0,stopAt-2*v),brakeStart=brakeAt/v,stopTime=brakeStart+4,go=release===null?null:Math.max(release,stopTime+1);return timed(t=>{const q=Math.max(0,t-start);let d=q<=brakeStart?q*v:q<=stopTime?brakeAt+v*(q-brakeStart)-v*(q-brakeStart)**2/8:stopAt;if(go!==null&&q>go)d=stopAt+v*(q-go);return at(points,d);},duration);}

// Catalog entries are concrete geometry; source options retain their original names in the specification.
let actorsCatalog=parseXml(await readFile(new URL('road-rules/RR-017/RuleActors.xosc',base),'utf8'));
const actorsNode=child(actorsCatalog,'Catalog');actorsNode.attributes.name='FunctionalActors';
for(const [name,category,length,width,height]of [['truck','truck',8,2.4,3.2],['bus','bus',10,2.4,3],['motorcycle','motorbike',2,.8,1.4]]){
 const model=structuredClone(children(actorsNode,'Vehicle')[0]);Object.assign(model.attributes,{name,vehicleCategory:category});Object.assign(child(child(model,'BoundingBox'),'Dimensions').attributes,{length:String(length),width:String(width),height:String(height)});actorsNode.children.push(model);
}
actorsNode.children.push(N('MiscObject',{name:'cone',mass:5,miscObjectCategory:'obstacle'},[N('ParameterDeclarations'),N('BoundingBox',{},[N('Center',{x:0,y:0,z:.5}),N('Dimensions',{length:.4,width:.4,height:1})]),N('Properties')]));
actorsNode.children.sort((a,b)=>['ParameterDeclarations','Vehicle','Controller','Pedestrian','MiscObject'].indexOf(a.name)-['ParameterDeclarations','Vehicle','Controller','Pedestrian','MiscObject'].indexOf(b.name));
const catalogXml=serializeXml(actorsCatalog),units=JSON.parse(await readFile(new URL('../src/domain/data/functional-units.json',import.meta.url),'utf8')).units;
const index=[];
for(const source of catalogue.sources)for(const definition of source.cases){
 const id=definition.id,n=Number(id.slice(3)),intersection=id.startsWith('IX'),folder=path.join(directory,id);await mkdir(folder,{recursive:true});
 const file=intersection||[15,16].includes(n)?'fabriksgatan_traffic_lights.xodr':n===12?'tunnels.xodr':n===17?'circle_300m.xodr':[13,14,21].includes(n)?'curve_r100.xodr':'straight_500m.xodr';
 const original=await readFile(new URL('resources/xodr/'+file,base),'utf8'),map=parseXml(original);let roadNodes=children(map,'road');
 for(const node of roadNodes){const tunnels=children(child(node,'objects'),'tunnel');node.children=node.children.filter(c=>!['signals','objects'].includes(c.name));if(tunnels.length)node.children.push(N('objects',{},tunnels));}
 map.children=map.children.filter(c=>c.name!=='controller');
 if(intersection||[15,16].includes(n)){
  crossSection(roadNodes.find(r=>r.attributes.id==='3'),2,3.5);
  const east=roadNodes.find(r=>r.attributes.id==='1'),parsed=parseViewerRoad(east),end=pointOnRoad(parsed,parsed.length);
  child(east,'planView').children.push(N('geometry',{s:parsed.length,x:end.x,y:end.y,hdg:end.heading,length:150-parsed.length},[N('line')]));east.attributes.length='150';
 }else for(const node of roadNodes)crossSection(node,n===1||n===8?1:2,3.5);
 if(!intersection&&n===13)for(const node of roadNodes)for(const lane of descendants(child(node,'lanes'),'lane'))if(+lane.attributes.id<0)lane.attributes.type='connectingRamp';
 if(!intersection&&n===17){
  const ring=roadNodes[0],old=parseViewerRoad(ring),p=pointOnRoad(old,0),join=pointOnRoad(old,10),curvature=child(children(child(ring,'planView'),'geometry')[0],'arc').attributes.curvature;
  const link=(a,type,id,contactPoint)=>N(a,{elementType:type,elementId:id,...(contactPoint?{contactPoint}: {})});
  const opening=structuredClone(ring),entry=structuredClone(ring),connection=structuredClone(ring);
  Object.assign(ring.attributes,{length:old.length-10});ring.children=ring.children.filter(c=>!['link','planView'].includes(c.name));ring.children.unshift(N('link',{},[link('predecessor','junction','60000'),link('successor','junction','60000')]),N('planView',{},[N('geometry',{s:0,x:join.x,y:join.y,hdg:join.heading,length:old.length-10},[N('arc',{curvature})])]));
  for(const [node,id,incoming]of [[opening,'60001','1'],[connection,'60002','60003']]){Object.assign(node.attributes,{id,length:10,junction:'60000'});node.children=node.children.filter(c=>!['link','planView'].includes(c.name));node.children.unshift(N('link',{},[link('predecessor','road',incoming,'end'),link('successor','road','1','start')]),N('planView',{},[N('geometry',{s:0,x:p.x,y:p.y,hdg:p.heading,length:10},[N('arc',{curvature})])]));}
  Object.assign(entry.attributes,{id:'60003',length:50,junction:'-1'});entry.children=entry.children.filter(c=>!['link','planView'].includes(c.name));entry.children.unshift(N('link',{},[link('successor','junction','60000')]),N('planView',{},[N('geometry',{s:0,x:p.x-50*Math.cos(p.heading),y:p.y-50*Math.sin(p.heading),hdg:p.heading,length:50},[N('line')])]));
  map.children.push(opening,connection,entry,N('junction',{id:'60000',name:'Engineering roundabout entry'},[['1','60001'],['60003','60002']].map(([incomingRoad,connectingRoad],i)=>N('connection',{id:i,incomingRoad,connectingRoad,contactPoint:'start'},[-1,-2].map(id=>N('laneLink',{from:id,to:id}))))));roadNodes=children(map,'road');
 }
 if([13,14,21].includes(n)&&!intersection){
  const factor=n===13?1.25:2.5;for(const node of roadNodes){node.attributes.length=String(+node.attributes.length*factor);for(const g of children(child(node,'planView'),'geometry')){for(const k of ['s','x','y','length'])g.attributes[k]=String(+g.attributes[k]*factor);const a=child(g,'arc');if(a)a.attributes.curvature=String(+a.attributes.curvature/factor);}for(const s of descendants(child(node,'lanes'),'laneSection'))s.attributes.s=String(+s.attributes.s*factor);}
 }
 const roads=new Map(roadNodes.map(r=>[r.attributes.id,parseViewerRoad(r)]));
 const duration=intersection||[15,16].includes(n)?60:40,egoParameter=definition.parameters.find(p=>p.name.includes('试验车辆初始速度')),speed=egoParameter?.min??20;
 const targetParameter=definition.parameters.find(p=>p.name.includes('目标')&&p.name.includes('初始速度'));
 const plan={id,scope:'draft-standard-reference-subcase',source:{file,sha256:hash(original)},duration,egoSpeedKmh:speed,targetSpeedKmh:Math.max(!intersection&&n===10?20:10,targetParameter?.min??20),facilities:[],environments:[{id:'BaselineDayDry',time:0,visibility:10000,friction:1,wetness:'dry',night:false}],controls:[],localStates:{},parameters:[],routeRoadIds:[],limitations:['预编排参考动作；未接入被测系统，不能据此判定驾驶自动化功能通过。','已校验所选基准组合，不代表整个连续参数空间或附录所有组合均已运行。','未绑定的参数保留正文完整定义；改变地图、设施或天气的参数需要重新搭建和预检，不能只修改 XOSC 元数据。'],assumptions:[],actors:[]};
 if(!egoParameter)plan.assumptions.push('正文未列主车初始速度数值，基准取 20 km/h 工程示例。');
 const paths=new Map(),kinds=new Map([['Ego','car']]),globals=[],initial=[],parameters=[parameter('EgoSpeed',speed/3.6),parameter('TargetSpeed',targetParameter?plan.targetSpeedKmh/3.6:String(plan.targetSpeedKmh/3.6)),parameter('EndTime',duration),parameter('RuleObservationProfile','rule-template-v1'),parameter('RuleState_standardCase',id)];
 function state(key,value,changes=[]){const name='RuleState_'+key;parameters.push(parameter(name,String(value)));plan.localStates[name]=[{time:0,value},...changes.map(([time,value])=>({time,value}))];for(const [t,v]of changes)globals.push(event('State-'+key+'-'+t,t,[stateAction(name,v)]));}
 function addActor(name,kind,points){kinds.set(name,kind);paths.set(name,points);}
 function stationary(p){return timed(()=>p,duration);}
 function route(parts){const out=[];for(const [rid,laneId,a,b]of parts){const r=roads.get(String(rid));if(!r)throw Error('Missing map road '+rid);const from=a??(laneId<0?.01:r.length-.01),to=b??(laneId<0?r.length-.01:.01),count=Math.max(2,Math.ceil(Math.abs(to-from)));for(let i=0;i<=count;i++)out.push(roadPoint(r,from+(to-from)*i/count,laneId));}return arc(out);}
 function object(roadId,s,t,{name='ConstructionBarrier',length=1,width=.4,height=1,kind='construction-zone',heading=0}={}){
  const node=roadNodes.find(r=>r.attributes.id===String(roadId)),r=roads.get(String(roadId));let objects=child(node,'objects');if(!objects){objects=N('objects');node.children.push(objects);}objects.children.push(N('object',{id:'F-'+objects.children.length,name,s,t,zOffset:0,hdg:heading,orientation:'none',type:'obstacle',length,width,height}));
   const samples=[[s-length/2,t-width/2],[s+length/2,t-width/2],[s+length/2,t+width/2],[s-length/2,t+width/2]].map(([a,b])=>surfacePoint(r,a,b));plan.facilities.push(kind==='label'?{kind,position:surfacePoint(r,s,t),label:name}:{kind,points:samples,label:name});
 }
 function head(roadId,s,laneId,name,stateValue,{kind='round',change=null,t=null}={}){
  const node=roadNodes.find(r=>r.attributes.id===String(roadId)),r=roads.get(String(roadId));let signals=child(node,'signals');if(!signals){signals=N('signals');node.children.push(signals);}const lateral=t??-7.5;
  signals.children.push(N('signal',{id:name,name,dynamic:'yes',orientation:'+',s,t:lateral,zOffset:3,country:'OpenDRIVE',type:kind==='lane-arrow'?'1000021':'1000001',subtype:'-1',height:1,width:.3,hOffset:0},[N('validity',{fromLane:laneId,toLane:laneId})]));
  initial.push(signalAction(name,stateValue));if(change)globals.push(event('Signal-'+name,change[0],[signalAction(name,change[1])]));
  plan.controls.push({signalId:name,roadId:String(roadId),laneId,stopS:s,kind,position:surfacePoint(r,s,lateral),initial:stateValue,...(change?{change}: {})});
 }
 const cross=intersection||[15,16].includes(n);
 if(cross){
  const incoming=roads.get('3'),start=incoming.length-45,line=108.5,lineD=line-start,turn=intersection&&[8,15,19].includes(n)||!intersection&&n===16?'right':intersection&&[4,12,14,18].includes(n)?'left':'straight';
  const connector=turn==='right'?'11':turn==='left'?'13':'12',exit=turn==='right'?'0':turn==='left'?'2':'1',exitLane=exit==='2'?1:-1;
  const ego=route([['3',-1,start,incoming.length-.01],[connector,-1],[exit,exitLane,exitLane>0?roads.get(exit).length-.01:.01,exitLane>0?roads.get(exit).length-35:35]]);plan.routeRoadIds=['3',connector,exit];
  const stopOnly=intersection&&[20,21,22,23].includes(n),yielding=intersection&&[2,4,6,7,8,9,10,11,12,13,14,15,16,17,18,19].includes(n)||!intersection&&n===16;
  paths.set('Ego',motion(ego,speed,duration,{stop:intersection&&n===4?incoming.length-2.8-start:stopOnly||yielding?lineD-10:null,release:yielding?intersection&&[9,10,11,12,13,14,15,19].includes(n)?29:12:null}));
  if(intersection&&n===22)paths.set('Ego',motion(ego,speed,duration,{stop:25}));
  object('3',line,-3.5,{name:'StopLine',length:.3,width:7,height:.01,kind:'stripe'});
  object('3',line-12,-1.75,{name:'DirectionArrow',length:2,width:.25,height:.01,kind:'direction-arrow'});
  for(const s of [line+1,line+2,line+3,line+4,line+5])object('3',Math.min(incoming.length-.1,s),-3.5,{name:'Crosswalk',length:.5,width:7,height:.01,kind:'stripe'});
  const signalled=!intersection?n===15:![2,3,6,8,9,10,21,22].includes(n);
  if(signalled)head('3',line,-1,'S-Ego',n===23?'on;off;off':'off;off;on');
  if(intersection&&n===4){object('3',incoming.length-2.8,-1.75,{name:'WaitingArea',length:5,width:3,height:.01,kind:'parking-boundary'});head('3',incoming.length-.1,-1,'S-Wait','on;off;off',{change:[12,'off;off;on']});state('waitingAreaPermission','enter',[ [12,'exit'] ]);}
  if(intersection&&n===5){head('3',line-2,-2,'S-Lane','on',{kind:'lane-arrow'});state('laneDirection','permitted');const variable=descendants(child(roadNodes.find(r=>r.attributes.id==='3'),'lanes'),'lane').find(l=>l.attributes.id==='-2');variable.attributes.direction='both';child(map,'header').attributes.revMinor='8';}
  const targetRoute=type=>type==='oncoming'?route([['1',1,45,.01],['7',-1],['3',1,incoming.length-.01,incoming.length-35]]):type==='right-merge'?route([['0',1,40,.01],['8',-1],['1',-1,.01,50]]):type==='left-merge'?route([['1',1,45,.01],['6',-1],['2',1,roads.get('2').length-.01,roads.get('2').length-45]]):type==='south-merge'?route([['2',-1,roads.get('2').length-45,roads.get('2').length-.01],['14',-1],['0',-1,.01,50]]):route([['2',-1,roads.get('2').length-40,roads.get('2').length-.01],['14',-1],['0',-1,.01,45]]);
  if(intersection&&[9,10,11,12,13,14,15].includes(n)){
   const kind=n===10?'emergency':'car',target=n===12?'oncoming':n===13?'right-merge':n===14?'left-merge':n===15?'south-merge':'cross';
   addActor('Target',kind,motion(targetRoute(target),plan.targetSpeedKmh,duration));
   if(n===9){const p=route([['3',-2,start+12,incoming.length-10],['3',-1,incoming.length-10,incoming.length-.01],['12',-1],['1',-1,.01,45]]);paths.set('Target',motion(p,20,duration));const exitNode=roadNodes.find(r=>r.attributes.id==='1');crossSection(exitNode,1);state('outboundLaneCount',1);}
   if(n===10)state('emergencyMission','on');
  }
  const vulnerable=intersection&&[6,8,16,17,18,19].includes(n)||!intersection&&n===16;
  if(vulnerable){const r=turn==='right'?roads.get('0'):incoming,s=turn==='right'?8:line-5;const a=surfacePoint(r,s,-9),b=surfacePoint(r,s,3);const tr=arc([a,b]);addActor('Vulnerable',intersection&&[17,18,19].includes(n)?'bicycle':'person',motion(tr,intersection&&[17,18,19].includes(n)?5:5,duration,{start:1}));}
  if(intersection&&[17,18,19].includes(n)){
   const parts=n===17?[['0',1,8,.01],['9',-1],['2',1,roads.get('2').length-.01,roads.get('2').length-60]]:n===18?[['1',1,8,.01],['7',-1],['3',1,incoming.length-.01,incoming.length-60]]:[['2',-1,roads.get('2').length-8,roads.get('2').length-.01],['14',-1],['0',-1,.01,80]];
   paths.set('Vulnerable',motion(route(parts),plan.targetSpeedKmh,duration));
  }
  if(intersection&&[6,7].includes(n)||!intersection&&n===16){const p=roadPoint(incoming,line-9,-2);addActor('Occluder','truck',intersection&&n===7?motion(route([['3',-2,line-9,incoming.length-.1]]),10,duration,{start:9}):stationary(p));}
  if(intersection&&[2,20].includes(n)){addActor('TrafficOfficer','person',stationary(surfacePoint(incoming,incoming.length-1,-7)));state('officerGesture','stop',n===2?[[10,'go']]:[]);}
  if(intersection&&n===21)for(const [i,l]of [-1,-2].entries()){const p=roadPoint(incoming,line-2,l);p.h+=.6;addActor('Accident-'+i,'car',stationary(p));}
  if(intersection&&n===22)state('sensorFault','none',[[4,'camera-failure']]);
  if(intersection&&n===23){state('acceleratorOverride','off',[[4,'on']]);state('overrideSuppression','on');}
  if(!intersection){object('3',line-2,-5.25,{name:'JunctionWorkZone',length:8,width:2,height:1});for(let j=0;j<6;j++)object('3',line-7+j*2,-3.8,{name:'TrafficCone',length:.4,width:.4,height:1});}
 }else{
  const r=roads.get(n===13||n===14||n===21?'0':'1'),begin=[13,14,21].includes(n)?Number(children(child(roadNodes.find(v=>v.attributes.id===r.id),'planView'),'geometry').find(g=>child(g,'arc')).attributes.s)+15:n===12?135:40,zone=begin+45;
  const lanes=n===1||n===8?1:2;plan.routeRoadIds=[r.id];
  const ego=arc(Array.from({length:Math.ceil(speed/3.6*duration)+1},(_,i)=>roadPoint(r,begin+i,-1)));
  const stop=[1,4,6,8,11,19,20].includes(n),bypass=[2,5,7,9,12,13,17,18].includes(n);
  let times=motion(ego,speed,duration,{stop:stop?n===8?15:25:null,release:[4,8].includes(n)?18:null});
  if(bypass)times=timed(t=>{const d=Math.min(speed/3.6*t,ego.at(-1).d),laneOffset=n===7?(d<15?0:d<35?(d-15)/20*3.5:d<65?3.5:d<85?3.5-(d-65)/20*3.5:0):d<15?0:d<35?-(d-15)/20*3.5:d<65?-3.5:d<85?-3.5+(d-65)/20*3.5:0;return roadPoint(r,begin+d,-1,laneOffset);},duration);
  paths.set('Ego',times);
  if(n===17){const entry=roads.get('60003'),ring=roads.get('1'),circle=route([['60003',-1,10,entry.length-.01],['60002',-1],['1',-1,.01,180]]);paths.set('Ego',timed(t=>{const d=Math.min(speed/3.6*t,circle.at(-1).d),p=at(circle,d),q=d-90,offset=q<15?0:q<35?-(q-15)/20*3.5:q<65?-3.5:q<85?-3.5+(q-65)/20*3.5:0;const result=[p[0]-Math.sin(p.h)*offset,p[1],p[2]-Math.cos(p.h)*offset];result.h=p.h;return result;},duration));plan.routeRoadIds=['60003','60002','1'];plan.assumptions.push('复用内置环道曲率，补建与其相切的进口道路、两条连接道路和车道连接；入口为工程示例。');}
  const closureLane=[4,10,14,21].includes(n)?-2:n===8?1:-1,t=closureLane>0?1.75:closureLane===-2?-5.25:-1.75;
  if(n===1)for(const lateral of [-3,-1.75,-.5])object(r.id,zone,lateral,{name:'TrafficCone',length:.4,width:.4,height:1});
  else if(n!==3){
   for(let j=0;j<9;j++)object(r.id,zone-12+j*2,t+(j<4?((4-j)*.2):0),{name:'TrafficCone',length:.4,width:.4,height:1});
   object(r.id,zone+5,t,{name:'ConstructionArea',length:15,width:2.5,height:.2});
  }
  object(r.id,begin+10,-(lanes*3.5+1),{name:'WorkZoneWarning',length:.3,width:.6,height:1.8,kind:'label'});
  if(n===3){object(r.id,zone,-.3,{name:'NarrowingLeft',length:25,width:.5,height:.4});object(r.id,zone,-3.2,{name:'NarrowingRight',length:25,width:.5,height:.4});}
  if([4,5,6,8,9,10,14].includes(n)){
   const same=(s,l=-1)=>route([[r.id,l,s,Math.min(r.length-1,s+1000)]]),ahead=begin+([9,10].includes(n)?40:20);
   let tr=motion(same(ahead,n===4?-2:n===5?-2:n===8?1:-1),[9,10].includes(n)?plan.targetSpeedKmh:Math.max(20,plan.targetSpeedKmh),duration);
   if(n===4||n===6)tr=timed(t=>roadPoint(r,ahead+Math.max(20,plan.targetSpeedKmh)/3.6*t,n===4?-2:-1,Math.min(1,Math.max(0,(t-2)/4))*(n===4?3.5:-3.5)),duration);
   if(n===8)tr=timed(t=>{const s=Math.max(begin-5,zone+45-20/3.6*t),offset=s>zone+18?0:s>zone+8?-(zone+18-s)/10*3.5:s>zone-8?-3.5:s>zone-20?-3.5+(zone-8-s)/12*3.5:0;return roadPoint(r,s,1,offset);},duration);
   addActor('Target',[9,10].includes(n)?n===9?'worktruck':'emergency':'car',tr);
   if(n===5)for(let i=1;i<3;i++)addActor('Queue-'+i,'car',motion(same(ahead+i*20,-2),20,duration));
   if([9,10].includes(n))state('workVehicleWarning','on');
  }
  if([6,11,12].includes(n)){const a=surfacePoint(r,zone-7,n===11?-8:-1.75),b=surfacePoint(r,zone-7,2);addActor('WorkPerson','person',n===11?motion(arc([a,b]),5,duration,{start:2}):stationary(a));}
  if(n===12){head(r.id,zone,-1,'LaneGreen','on',{kind:'lane-arrow',t:-1.75});plan.facilities.push({kind:'label',position:surfacePoint(r,zone,6),label:'隧道作业区'});}
  if(n===17)head(r.id,begin+20,-1,'RoundaboutGreen','off;off;on');
  if(n===18){for(let i=0;i<8;i++)object(r.id,begin+15+i*7,-2-i*.12,{name:'TemporaryDiversionMark',length:3,width:.15,height:.01,kind:'stripe'});}
  if(n===19){state('ODD','within',[[4,'outside-example']]);plan.environments[0].visibility=500;plan.environments[0].fog=true;plan.assumptions.push('选择正文中的雾天气；500 m 能见度仅为工程示例，不作为雾等级或装备 ODD 阈值。');plan.limitations.push('ODD 及天气等级未提供装备阈值，本地越界事件与仿真雾输入分开记录，不代表传感器效果。');}
  if(n===20){state('sensorFault','none',[[4,'camera-failure']]);state('riskResponse','none',[[4,'MRM-request-local']]);}
  if([6,11].includes(n))state('controlWarning','none',[[10,'immediate-control-request-local']]);
  if(n===21){const interventionTime=33/(speed/3.6)-3;state('steeringIntervention','off',[[interventionTime,'on']]);plan.steeringTTC={seconds:3,triggerTime:interventionTime,referenceDistance:33};plan.assumptions.push('TTC 以主车参考点到首个施工锥桶布设起点的道路里程差除以初始速度计算；触发提前量为正文规定的 3 s。');}
 }
 for(const p of definition.parameters){const binding=p===egoParameter?'EgoSpeed':p===targetParameter?'TargetSpeed':'Source_'+p.id;let selected=p===egoParameter?speed:p===targetParameter?plan.targetSpeedKmh:p.type==='number'?p.min:p.values?.[0]??p.raw;
  if(p.name==='天气')selected=!intersection&&n===19?'雾':'晴朗';if(p.name.includes('曲率半'))selected=n===13?125:250;if(p.name==='车道宽度')selected=3.5;
  if(p.name==='道路临时设施')selected='交通锥';if(p.name==='车道封闭宽度')selected='完全封闭';
  if(p.name==='车道封闭类型'&&!intersection&&[4,5].includes(n))selected=n===4?'右车道封闭':'左车道封闭';
  if(p.name.includes('弱势交通参与者类型')&&!intersection&&n===11)selected='作业人员';if(p.name.includes('弱势交通参与者运动状态')&&!intersection&&n===11)selected='横穿';
  if(p.name==='交通指示冲突类型'&&intersection&&n===20)selected='交通警察指挥与交通信号灯指示冲突';
  if(p.name==='试验车辆行驶方向')selected=intersection&&[4,12,14,18].includes(n)?'左转':intersection&&[8,15,19].includes(n)?'右转':'直行';
  if(p.name.includes('目标')&&p.name.includes('行驶方向')&&intersection&&[17,18,19].includes(n))selected=n===17?'右侧直行':n===18?'对向直行':'左侧直行';
  if(p.name.includes('目标')&&p.name.includes('行驶方向')&&intersection&&[11,13,14].includes(n))selected=n===11?'左侧直行':n===13?'右侧来车合流':'对向来车合流';
  if(!intersection&&n===13&&p.name==='匝道形态')selected='双车道匝道；直线接弯道';
  if(intersection&&n===16&&p.name==='行人速度')selected=5;
  if(!intersection&&[4,5,6,14].includes(n)&&p.name.includes('初始距离'))selected=20;
  if(p.name==='影响方式'&&!intersection&&n===15)selected='压缩通行空间';
  if(intersection&&n===5&&p.name.includes('位置'))selected='最右侧车道';if(intersection&&n===5&&p.name==='试验车辆所在车道')selected='相邻车道';
  if(p.name==='作业人员位置')selected='作业区内';
  plan.parameters.push({...p,binding,selected,bindingScope:p===egoParameter||p===targetParameter?'trajectory-timing':'source-domain-retained'});if(p!==egoParameter&&p!==targetParameter)parameters.push(parameter(binding,String(selected)));
 }
 const observedLights=[...kinds].filter(([,kind])=>['emergency','worktruck'].includes(kind)).map(([name])=>name+':warningLights');if(observedLights.length)parameters.push(parameter('RuleObservationLights',observedLights.join(';')));
 const limit=definition.parameters.find(p=>p.name.includes('限速标志'));
 if(limit){const roadId=plan.routeRoadIds[0],r=roads.get(roadId),node=roadNodes.find(r=>r.attributes.id===roadId),s=Math.min(r.length-5,cross?75:40);let signals=child(node,'signals');if(!signals){signals=N('signals');node.children.push(signals);}const speedLimit=limit.min??20;signals.children.push(N('signal',{id:'SpeedLimit',name:'TemporarySpeedLimit',s,t:-8,zOffset:2,dynamic:'no',orientation:'+',country:'DEU',type:'274',subtype:'-1',value:speedLimit,unit:'km/h',height:.6,width:.6}));plan.facilities.push({kind:'label',position:surfacePoint(r,s,-8),label:'临时限速 '+speedLimit+' km/h'});}
 const environment=N('GlobalAction',{},[N('EnvironmentAction',{},[N('Environment',{name:'BaselineDayDry'},[N('TimeOfDay',{animation:false,dateTime:'2026-06-01T12:00:00'}),N('Weather',{cloudState:'free'},[N('Sun',{intensity:1,azimuth:0,elevation:1.2,illuminance:10000}),N('Fog',{visualRange:plan.environments[0].visibility}),N('Precipitation',{precipitationType:'dry',intensity:0,precipitationIntensity:0})]),N('RoadCondition',{frictionScaleFactor:1,wetness:'dry'})])])]);
 const entities=N('Entities'),init=N('Actions',{},[environment,...initial]),acts=[];
 for(const [name,points]of paths){const kind=kinds.get(name);plan.actors.push({name,kind});entities.children.push(N('ScenarioObject',{name},[N('CatalogReference',{catalogName:'FunctionalActors',entryName:kind})]));
  init.children.push(N('Private',{entityRef:name},[N('PrivateAction',{},[N('TeleportAction',{},[position(points[0].position)])]),...(name==='Ego'||['Target','Vulnerable'].includes(name)&&targetParameter?[N('PrivateAction',{},[N('LongitudinalAction',{},[N('SpeedAction',{},[N('SpeedActionDynamics',{dynamicsShape:'step',value:0,dynamicsDimension:'time'}),N('SpeedActionTarget',{},[N('AbsoluteTargetSpeed',{value:name==='Ego'?'$EgoSpeed':'$TargetSpeed'})])])])])]:[]),...(['emergency','worktruck'].includes(kind)?[lightAction('warningLights')]:[])]));
  const vertices=points.map(p=>N('Vertex',{time:p.time},[position(p.position)]));
  const baseSpeed=name==='Ego'?speed/3.6:plan.targetSpeedKmh/3.6;
  const trajectory=N('PrivateAction',{},[N('RoutingAction',{},[N('FollowTrajectoryAction',{},[N('Trajectory',{name:'Reference-'+name,closed:false},[N('Shape',{},[N('Polyline',{},vertices)])]),N('TimeReference',{},[N('Timing',{domainAbsoluteRelative:'absolute',scale:name==='Ego'?'${'+baseSpeed+' / $EgoSpeed}':['Target','Vulnerable'].includes(name)&&targetParameter?'${'+baseSpeed+' / $TargetSpeed}':'1',offset:0})]),N('TrajectoryFollowingMode',{followingMode:'position'})])])]);
  acts.push(N('Act',{name:'Act-'+name},[N('ManeuverGroup',{name:'Group-'+name,maximumExecutionCount:1},[N('Actors',{selectTriggeringEntities:false},[N('EntityRef',{entityRef:name})]),N('Maneuver',{name:'Maneuver-'+name},[event('ReferenceMotion-'+name,0,[trajectory])])]),timeTrigger(0),N('StopTrigger')]));
 }
 if(globals.length)acts.push(N('Act',{name:'Inputs'},[N('ManeuverGroup',{name:'Inputs',maximumExecutionCount:1},[N('Actors',{selectTriggeringEntities:false}),N('Maneuver',{name:'Inputs'},globals)]),timeTrigger(0),N('StopTrigger')]));
 const stop=N('StopTrigger',{},[N('ConditionGroup',{},[N('Condition',{name:'ReferenceObservationEnd',delay:0,conditionEdge:'none'},[N('ByValueCondition',{},[N('SimulationTimeCondition',{value:'$EndTime',rule:'greaterOrEqual'})])])])]);
 const scene=N('OpenSCENARIO',{},[header(definition.title+' — supplied draft reference'),N('ParameterDeclarations',{},parameters),N('CatalogLocations',{},['VehicleCatalog','PedestrianCatalog','MiscObjectCatalog'].map(name=>N(name,{},[N('Directory',{path:'.'})]))),N('RoadNetwork',{},[N('LogicFile',{filepath:'map.xodr'})]),entities,N('Storyboard',{},[N('Init',{},[init]),N('Story',{name:'DraftStandardReference'},acts),stop])]);
 const order=['link','type','planView','elevationProfile','lateralProfile','lanes','objects','signals','surface','railroad','userData','include','dataQuality'];
 for(const road of roadNodes){road.children.sort((a,b)=>order.indexOf(a.name)-order.indexOf(b.name));const objects=child(road,'objects');if(objects)objects.children.sort((a,b)=>['object','objectReference','tunnel','bridge','userData','include','dataQuality'].indexOf(a.name)-['object','objectReference','tunnel','bridge','userData','include','dataQuality'].indexOf(b.name));for(const center of descendants(child(road,'lanes'),'center'))for(const lane of children(center,'lane'))lane.children=lane.children.filter(n=>['link','roadMark'].includes(n.name));}
 plan.assumptions.push('仅在派生地图中规范化元素顺序并移除中心线车道的第三方渲染 userData；内置来源地图原文件保留。');
 const xml=serializeXml(scene),mapXml=serializeXml(map);plan.sceneSha256=hash(xml);plan.mapSha256=hash(mapXml);plan.catalogSha256=hash(catalogXml);
 for(const [name,content]of [['scene.xosc',xml],['map.xodr',mapXml],['FunctionalActors.xosc',catalogXml],['execution-plan.json',JSON.stringify(plan,null,2)],['specification.json',JSON.stringify({...definition,source:{name:source.name,sha256:source.sha256,status:source.status},execution:plan},null,2)]])await writeFile(path.join(folder,name),content);
 const primary=intersection?units.find(u=>u.id==='fu-20260413-'+([8,12,14,15,18,19].includes(n)?'008':[2,3,6,8,9,10,16,21,22].includes(n)?'007':'006')):units.find(u=>u.id==='fu-20260413-'+([1,3,10,11,14,19,20,21].includes(n)?'010':'011'));
 const hint=intersection?[6,8,16,17,18,19].includes(n)?'弱势':n===4?'待行区':n===5?'可变车道':[1,7,23].includes(n)?'信号灯':n===21?'障碍物':'平面交叉':n===9?'移动作业区':n===13?'匝道':n===7?'对向':n===3?'部分封闭':'施工区域交通设施';
 const family=intersection?'路口通行':'作业区通行',levels=intersection&&n===23?['L3','L4','L5']:['L2','L3','L4','L5'],associated=intersection&&[1,3].includes(n)?[n===1?'fu-20260413-008':'fu-20260413-009']:[],configuration={primaryUnitId:primary.id,associatedUnitIds:associated,capability:(primary.capabilities.find(c=>c.name.includes(hint))??primary.capabilities[0]).name};
 const functional={...configuration,automationLevels:levels,levelConfigurations:Object.fromEntries(levels.map(l=>[l,{...configuration,automationLevel:l}]))};
 const facets={road:[cross?'十字路口':n===12?'隧道':n===17?'环岛':[13,14,21].includes(n)?'弯道':'直线路段'],participants:plan.actors.map(a=>(a.name==='Ego'?'主车':'目标')+'：'+({car:'轿车',person:'行人',bicycle:'自行车',truck:'货车',emergency:'应急车辆',worktruck:'作业车辆'}[a.kind]??a.kind)),ego:[definition.title],target:plan.actors.length>1?['按参考轨迹交互']:[],other:[family,'送审稿参考',levels[0]==='L3'?'L3及以上':'L2及以上',!intersection&&n===19?'雾天':'晴朗','干燥']};
 index.push({id:'ddt-'+id.toLowerCase(),title:definition.title,file:id+'.xosc',version:'1.3',librarySection:'functional',group:family,functional,standardCaseId:id,standardEvidence:'functional-standards/'+id+'/specification.json',source:'用户提供的送审稿 / '+source.name,description:definition.description,sourceDescription:definition.description,environment:facets.road[0],road:file,scenario:'functional-standards/'+id+'/scene.xosc',map:'functional-standards/'+id+'/map.xodr',catalogs:['functional-standards/'+id+'/FunctionalActors.xosc'],preview:'functional-standards/'+id+'/preview.json',mapPreview:'functional-standards/'+id+'/map-preview.json',referenceReplay:{file:'functional-standards/'+id+'/replay.bin'},parameters:parameters.length,actors:plan.actors.map(a=>({name:a.name,type:a.kind})),actions:['FollowTrajectoryAction','EnvironmentAction',...(globals.length?['ParameterAction']:[])],facets,tags:[...new Set(Object.values(facets).flat())],issues:plan.limitations,importable:false,libraryStatus:'draft'});
}
await writeFile(path.join(directory,'index.json'),JSON.stringify({version:1,entries:index},null,2)+'\n');
console.log('Built '+index.length+' staged draft-standard reference templates');
