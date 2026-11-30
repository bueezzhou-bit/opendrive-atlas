import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {parseXml,serializeXml,child,children,descendants} from '../src/domain/xml-lite.js';
import {parseViewerRoad,surfacePoint} from '../src/domain/viewer-map.js';
import {lanesAt} from '../src/domain/scenario-road-fit-lanes.js';
const output=process.argv[2];if(!output)throw Error('Pass isolated output directory');
const previous=await readFile(path.join(output,'index.json'),'utf8').then(JSON.parse).catch(()=>null);if(previous?.entries?.some(e=>e.importable))throw Error('Refusing to overwrite accepted references; build a new isolated version');
const base=new URL('../src/web/assets/scenario-library/',import.meta.url),hash=s=>createHash('sha256').update(s).digest('hex'),N=(name,attributes={},children=[])=>({name,attributes:Object.fromEntries(Object.entries(attributes).map(([k,v])=>[k,String(v)])),children,text:''});
const units=JSON.parse(await readFile(new URL('../src/domain/data/functional-units.json',import.meta.url),'utf8')).units;
const references=[
 ['FR-001','高速公路通行','直线路段车道保持','001','WZ-002',90,20],
 ['FR-002','城市快速路通行','城市快速路车道保持','001','WZ-002',60,25],
 ['FR-003','隧道通行','低照明隧道通行参考','016','WZ-012',40,35],
 ['FR-004','匝道通行','曲线匝道通行参考','017','WZ-013',40,20],
 ['FR-005','环岛通行','环岛驶入与环行参考','018','WZ-017',20,35],
 ['FR-006','掉头通行','U型掉头参考','012',null,10,16]
];
const entries=[];await mkdir(output,{recursive:true});
for(const [id,group,title,unitNumber,seed,speed,duration] of references){
 const folder=path.join(output,id);await mkdir(folder,{recursive:true});
 const seedFolder=new URL('functional-standards/'+(seed??'WZ-002')+'/',base),seedMap=await readFile(new URL('map.xodr',seedFolder),'utf8');let map=parseXml(seedMap);
 for(const r of children(map,'road')){const o=child(r,'objects');if(o)o.children=o.children.filter(x=>x.name==='tunnel');r.children=r.children.filter(x=>x.name!=='signals');}
 let parts=[];
 if(id==='FR-001'||id==='FR-002'){
  const r=children(map,'road')[0];r.attributes.length='1200';child(r,'planView').children=[N('geometry',{s:0,x:0,y:0,hdg:0,length:1200},[N('line')])];parts=[[r.attributes.id,-1,20,1100]];
  r.children.splice(1,0,N('type',{s:0,type:id==='FR-001'?'motorway':'town'},[N('speed',{max:speed,unit:'km/h'})]));
 }else if(id==='FR-003')parts=[['1',-1,20,550]];
 else if(id==='FR-004')parts=[['0',-1,515,900]];
 else if(id==='FR-005')parts=[['60003',-1,10,49.99],['60002',-1,.01,9.99],['1',-1,.01,220]];
 else{
  const r=children(map,'road')[0];r.attributes.length=String(Math.PI*12);child(r,'planView').children=[N('geometry',{s:0,x:0,y:0,hdg:0,length:Math.PI*12},[N('arc',{curvature:1/12})])];map.children=map.children.filter(x=>x.name==='header'||x===r);parts=[[r.attributes.id,-1,.01,Math.PI*12-.01]];
 }
 const roads=new Map(children(map,'road').map(r=>[r.attributes.id,parseViewerRoad(r)])),points=[];
 for(const [rid,laneId,start,end] of parts){const r=roads.get(rid);for(let s=start;s<=end;s+=.5){const l=lanesAt(r,s).find(x=>x.id===laneId),p=surfacePoint(r,s,l.center);if(points.length){const q=points.at(-1);p.d=q.d+Math.hypot(p[0]-q[0],p[2]-q[2]);}else p.d=0;points.push(p);}}
 const at=d=>{d=Math.min(d,points.at(-1).d);let i=points.findIndex(p=>p.d>=d);if(i<=0)return points[0];const p=points[i-1],q=points[i],f=(d-p.d)/(q.d-p.d);return p.map((v,k)=>v+f*(q[k]-v));};
 const durationValue=id==='FR-006'?Math.ceil(points.at(-1).d/(speed/3.6))+2:duration;
 const samples=Array.from({length:durationValue*10+1},(_,i)=>({t:i/10,p:at(speed/3.6*i/10)}));
 const pose=p=>N('Position',{},[N('WorldPosition',{x:p[0],y:-p[2],z:p[1]})]);
 const privateAction=N('PrivateAction',{},[N('RoutingAction',{},[N('FollowTrajectoryAction',{},[N('Trajectory',{name:id,closed:false},[N('Shape',{},[N('Polyline',{},samples.map(s=>N('Vertex',{time:s.t},[pose(s.p)])))])]),N('TimeReference',{},[N('Timing',{domainAbsoluteRelative:'absolute',scale:'${'+speed/3.6+' / $EgoSpeed}',offset:0})]),N('TrajectoryFollowingMode',{followingMode:'position'})])])]);
 const trigger=(tag,t)=>N(tag,{},[N('ConditionGroup',{},[N('Condition',{name:tag,delay:0,conditionEdge:'none'},[N('ByValueCondition',{},[N('SimulationTimeCondition',{value:t,rule:'greaterOrEqual'})])])])]);
 const environment=N('GlobalAction',{},[N('EnvironmentAction',{},[N('Environment',{name:'ReferenceEnvironment'},[N('TimeOfDay',{animation:false,dateTime:id==='FR-003'?'2026-06-01T21:00:00':'2026-06-01T12:00:00'}),N('Weather',{cloudState:'free'},[N('Sun',{azimuth:0,elevation:id==='FR-003'?-.2:1,illuminance:id==='FR-003'?0:10000}),N('Fog',{visualRange:10000}),N('Precipitation',{precipitationType:'dry',precipitationIntensity:0})]),N('RoadCondition',{frictionScaleFactor:1,wetness:'dry'})])])]);
 const xml=serializeXml(N('OpenSCENARIO',{},[N('FileHeader',{revMajor:1,revMinor:3,date:'2026-11-14T00:00:00',description:title+' — engineering reference',author:'Atlas'}),N('ParameterDeclarations',{},[N('ParameterDeclaration',{name:'EgoSpeed',parameterType:'double',value:speed/3.6})]),N('CatalogLocations',{},[N('VehicleCatalog',{},[N('Directory',{path:'.'})])]),N('RoadNetwork',{},[N('LogicFile',{filepath:'map.xodr'})]),N('Entities',{},[N('ScenarioObject',{name:'Ego'},[N('CatalogReference',{catalogName:'FunctionalActors',entryName:'car'})])]),N('Storyboard',{},[N('Init',{},[N('Actions',{},[environment,N('Private',{entityRef:'Ego'},[N('PrivateAction',{},[N('TeleportAction',{},[pose(samples[0].p)])]),N('PrivateAction',{},[N('LongitudinalAction',{},[N('SpeedAction',{},[N('SpeedActionDynamics',{dynamicsShape:'step',value:0,dynamicsDimension:'time'}),N('SpeedActionTarget',{},[N('AbsoluteTargetSpeed',{value:'$EgoSpeed'})])])])])])])]),N('Story',{name:'EngineeringReference'},[N('Act',{name:'Drive'},[N('ManeuverGroup',{name:'Reference',maximumExecutionCount:1},[N('Actors',{selectTriggeringEntities:false},[N('EntityRef',{entityRef:'Ego'})]),N('Maneuver',{name:'Drive'},[N('Event',{name:'Follow',priority:'parallel'},[N('Action',{name:'Follow'},[privateAction]),trigger('StartTrigger',0)])])]),trigger('StartTrigger',0),N('StopTrigger')])]),trigger('StopTrigger',durationValue)])]));
 const mapXml=serializeXml(map),catalog=await readFile(new URL('FunctionalActors.xosc',seedFolder),'utf8');
 const plan={id,scope:'engineering-reference',source:{file:seed??'derived-u-turn',sha256:hash(seedMap)},egoSpeedKmh:speed,duration:durationValue,facilities:[],controls:[],actors:[{name:'Ego',kind:'car'}],localStates:{},environments:[{time:0,night:id==='FR-003',visibility:10000,friction:1}],routeRoadIds:parts.map(p=>p[0]),parameters:[],assumptions:['速度、观察窗口与派生道路尺寸为工程示例，不是标准指定值。'],limitations:['预编排参考动作；未接入被测系统。','本包只验证所选几何与输入，不代表完整功能单元通过或全部标准场景覆盖。',...(id==='FR-003'?['低照明仅记录夜间环境与隧道结构，不模拟真实传感器明暗适应。']:[])],sceneSha256:hash(xml),mapSha256:hash(mapXml),catalogSha256:hash(catalog)};
 if(id==='FR-003')for(const node of children(map,'road'))for(const tunnel of children(child(node,'objects'),'tunnel')){
  const r=roads.get(node.attributes.id),start=+tunnel.attributes.s,end=Math.min(r.length,start+Number(tunnel.attributes.length)),stations=Array.from({length:Math.ceil((end-start)/5)+1},(_,i)=>Math.min(end,start+i*5));
  plan.facilities.push({kind:'tunnel',label:'隧道区间',points:[...stations.map(s=>surfacePoint(r,s,4)),...stations.reverse().map(s=>surfacePoint(r,s,-7.5))]});
 }
 for(const [file,value]of [['scene.xosc',xml],['map.xodr',mapXml],['FunctionalActors.xosc',catalog],['execution-plan.json',JSON.stringify(plan,null,2)]])await writeFile(path.join(folder,file),value);
 const unit=units.find(u=>u.id.endsWith('-'+unitNumber)),functional={primaryUnitId:unit.id,associatedUnitIds:[],capability:unit.capabilities[0].name};functional.levelConfigurations=Object.fromEntries(['L2','L3','L4','L5'].map(l=>[l,{...functional,automationLevel:l}]));
 entries.push({id:'functional-road-'+id.toLowerCase(),standardCaseId:id,title,description:group+'的几何与预编排参考轨迹。'+plan.assumptions[0],file:id+'.xosc',version:'1.3',librarySection:'functional',group,functional,source:'工程参考；公开测试规程与用户素材提供测试方向，参数不宣称来自正式条款',scenario:'functional-expansion/'+id+'/scene.xosc',map:'functional-expansion/'+id+'/map.xodr',catalogs:['functional-expansion/'+id+'/FunctionalActors.xosc'],preview:'functional-expansion/'+id+'/preview.json',mapPreview:'functional-expansion/'+id+'/map-preview.json',referenceReplay:{file:'functional-expansion/'+id+'/replay.bin'},actions:['FollowTrajectoryAction','EnvironmentAction'],actors:[{name:'Ego',type:'car'}],facets:{road:[group],ego:['参考轨迹'],other:['工程示例']},tags:[group,unit.name,'工程示例'],issues:plan.limitations,importable:false,libraryStatus:'draft'});
}
for(const entry of entries)entry.referenceSources=[{name:'现有功能单元目录及本轮工程设计',scope:'所选几何与输入参考；不是完整功能验收，也不是全部43项覆盖'},...(entry.standardCaseId==='FR-003'?[{name:'隧道通行第2部分征求意见稿，6.6',scope:'低照明输入方向参考；未验证明暗适应、真实接管及全部通过要求'}]:entry.standardCaseId==='FR-005'?[{name:'智能网联汽车自动驾驶功能测试规程（试行，2018），环形路口通行',scope:'测试方向参考；不是本包速度和几何尺寸的出处',url:'https://www.caa.org.cn/Public/FCKuploads/tong.pdf'}]:[{name:'标准场景集.xlsx',scope:'应用场景参考；384条来源记录独立保留，不宣称均已转为可执行模板'}])];
await writeFile(path.join(output,'index.json'),JSON.stringify({version:1,entries},null,2));await writeFile(path.join(output,'manifest.json'),JSON.stringify(references.map(r=>({id:r[0]}))));console.log('Built '+entries.length+' engineering references');
