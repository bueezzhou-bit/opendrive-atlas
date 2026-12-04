import {readFile,writeFile,mkdir,readdir,copyFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {parseXml,descendants,child,children} from '../src/domain/xml-lite.js';
import {inspectScenario,unusedControllerCatalog} from '../src/domain/scenario-import.js';
import {parseViewerRoad,sampleViewerRoad,surfacePoint} from '../src/domain/viewer-map.js';
import {lanesAt} from '../src/domain/scenario-road-fit-lanes.js';
import {pointOnRoad} from '../src/domain/geometry.js';
import {describeLibraryScenario} from '../src/domain/scenario-library-metadata.js';
import {furnitureKind} from '../src/domain/road-furniture.js';

// Bundle only declared XML dependencies, retaining source bytes and their hashes.
const input=path.resolve(process.argv[2]??'');
if(!process.argv[2])throw Error('Usage: node scripts/import-scenario-library.mjs <esmini resources directory>');
const output=fileURLToPath(new URL('../src/web/assets/scenario-library/',import.meta.url));
await mkdir(output,{recursive:true});
const exists=async p=>{try{return (await stat(p)).isFile();}catch{return false;}};
const copied=new Map();
async function bundle(file){
 const relative=path.relative(input,file);if(relative.startsWith('..')||path.isAbsolute(relative))throw Error('Dependency outside selected resource root');
 const url='resources/'+relative.replaceAll('\\','/');if(copied.has(url))return url;
 const data=await readFile(file),target=path.join(output,url);await mkdir(path.dirname(target),{recursive:true});await copyFile(file,target);
 copied.set(url,{file:url,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});return url;
}
const titles={'cut-in_simple':'切入后制动','cut-in':'基础切入','slow-lead-vehicle':'前方慢车','lane_change':'车辆换道','lane_change_simple':'基础换道','highway_merge':'道路汇入','highway_merge_advanced':'多车汇入','pedestrian':'行人交互','pedestrian_collision':'行人碰撞示例','traffic_lights':'信号灯交互','parking_demo':'停车场交互','speed-profile':'速度曲线','routing-test':'路径跟随'};
Object.assign(titles,{'acc-test':'自适应巡航控制器','alks-test':'自动车道保持控制器','alks_r157_cut_in_quick_brake':'切入后急制动','bicycle_fall_over':'自行车侧倒','controller_test':'控制器示例','cut-in_interactive':'交互式切入','cut-in_parameter_set':'切入参数集合','cut-in_sumo':'交通流切入','cut-in_visibility':'切入可见性','distance_test':'距离控制','drop-bike':'自行车掉落','follow_ghost':'影子轨迹跟随','follow_reference':'参考路径跟随','lane_change_crest':'坡顶换道','lane-change_clothoid_based_trajectory':'缓和曲线换道','left-hand-traffic_by_heading':'左侧通行 · 朝向','left-hand-traffic_using_road_rule':'左侧通行 · 道路规则','light_state':'车辆灯态','ltap-od':'对向左转交互','parking_lot':'停车场','sumo-test':'交通流控制器','swarm':'群体交通流','synch_with_steady_state':'稳态同步','synchronize':'到达同步','trailer_connect':'挂车连接','trailers':'多挂车','trajectory-test':'轨迹跟随示例','truck_with_rotating_axle':'转向车轴货车','tunnels':'隧道通行','two_plus_one_road':'二加一道路'});
const actionLabels={SpeedAction:'调速',LaneChangeAction:'换道',LaneOffsetAction:'车道偏移',FollowTrajectoryAction:'轨迹跟随',AssignRouteAction:'路线跟随',TrafficSignalStateAction:'信号切换',LongitudinalDistanceAction:'距离保持',SynchronizeAction:'同步到达',LightStateAction:'车辆灯光'};
const entries=[];
for(const file of (await readdir(path.join(input,'xosc'))).filter(f=>f.endsWith('.xosc')).sort()){
 const source=path.join(input,'xosc',file),xml=await readFile(source,'utf8'),root=parseXml(xml),header=child(root,'FileHeader')?.attributes??{},id=file.slice(0,-5);
 const actors=children(child(root,'Entities'),'ScenarioObject').map(n=>({name:n.attributes.name,type:child(n,'Pedestrian')?'行人':child(n,'MiscObject')?'地物':child(n,'Vehicle')?'车辆':'目录实体',reference:child(n,'CatalogReference')?.attributes.entryName??'',catalog:child(n,'CatalogReference')?.attributes.catalogName??''}));
 const actions=Object.entries(actionLabels).filter(([tag])=>descendants(root,tag).length).map(([,label])=>label);
 const group=actions.includes('信号切换')||actors.some(a=>a.type==='行人')?'行人与信控':id.includes('merge')?'道路汇入':actions.includes('换道')?'换道与切入':actions.includes('调速')?'跟驰与调速':'其他示例';
 const scenario=await bundle(source),roadPath=descendants(root,'LogicFile')[0]?.attributes.filepath,mapFile=roadPath?path.resolve(path.dirname(source),roadPath):null;
 const map=mapFile&&await exists(mapFile)?await bundle(mapFile):null,catalogs=[],issues=[];
 if(!map)issues.push(roadPath?'来源地图缺失':'未声明来源地图');
 const unused=unusedControllerCatalog(root);
 for(const dir of (child(root,'CatalogLocations')?.children??[]).filter(item=>item!==unused).flatMap(item=>descendants(item,'Directory'))){
  const location=path.resolve(path.dirname(source),dir.attributes.path??'');let files=[];try{files=(await readdir(location)).filter(f=>f.endsWith('.xosc'));}catch{}
  if(!files.length)issues.push('目录缺失：'+dir.attributes.path);
  for(const f of files){const url=await bundle(path.join(location,f));if(!catalogs.includes(url))catalogs.push(url);}
 }
 const rootValues=Object.fromEntries(children(child(root,'ParameterDeclarations'),'ParameterDeclaration').map(n=>[n.attributes.name,n.attributes.value]));
 for(const url of catalogs){const catalog=child(parseXml(await readFile(path.join(output,url),'utf8')),'Catalog');for(const actor of actors){if(actor.catalog!==catalog?.attributes.name)continue;const reference=actor.reference.startsWith('$')?rootValues[actor.reference.slice(1)]:actor.reference,entry=catalog.children.find(n=>n.attributes.name===reference);if(entry){actor.type=({Vehicle:'车辆',Pedestrian:'行人',MiscObject:'地物'})[entry.name]??actor.type;actor.category=entry.attributes.vehicleCategory??entry.attributes.pedestrianCategory;}}}
 let blocked='';try{inspectScenario(xml);}catch(error){blocked=error.message;}
 if(blocked)issues.push(blocked);
 let preview=null,environment='地图未声明';
 if(map){try{
  const mapRoot=parseXml(await readFile(mapFile,'utf8')),roads=children(mapRoot,'road').map(parseViewerRoad),shapes=[],signals=[];let vertices=0;
  environment=roads.some(r=>r.junction!=='-1')?'含路口路网':roads.every(r=>r.geometrySegments.every(g=>g.type==='line'))?'直线路网':'曲线路网';
  for(const road of roads){const sampled=sampleViewerRoad(road,Math.max(4,road.length/180),[0,0,0]);vertices+=sampled.positions.length/3;if(vertices>60000)break;
   shapes.push({positions:Array.from(sampled.positions),white:Array.from(sampled.white),yellow:Array.from(sampled.yellow)});for(const s of sampled.signals)if(furnitureKind(s)==='light')signals.push({id:s.id,position:s.p,heading:s.heading,roadId:road.id});
  }
  const values=Object.fromEntries(children(child(root,'ParameterDeclarations'),'ParameterDeclaration').map(n=>[n.attributes.name,n.attributes.value]));
  const number=v=>Number(String(v??0).startsWith('$')?values[String(v).slice(1)]:v??0),points=[],resolved=new Map();
  const initial=descendants(child(child(root,'Storyboard'),'Init'),'Private');
  // Resolve only explicit initial placements; never invent event-time trajectories.
  for(let pass=0;pass<initial.length;pass++)for(const priv of initial){
   const name=priv.attributes.entityRef;if(resolved.has(name))continue;
   const teleport=descendants(priv,'TeleportAction')[0],world=descendants(teleport,'WorldPosition')[0],lane=descendants(teleport,'LanePosition')[0],relative=descendants(teleport,'RelativeRoadPosition')[0];let p,station;
   if(world)p=[number(world.attributes.x),number(world.attributes.z),-number(world.attributes.y)];
   if(lane){const road=roads.find(r=>r.id===lane.attributes.roadId),s=number(lane.attributes.s);if(road){const match=lanesAt(road,s).find(l=>l.id===number(lane.attributes.laneId));if(match){station={road,s,t:match.center+number(lane.attributes.offset)};p=surfacePoint(road,s,station.t);}}}
   if(relative){const anchor=resolved.get(relative.attributes.entityRef)?.station;if(anchor){const s=anchor.s+number(relative.attributes.ds),t=anchor.t+number(relative.attributes.dt);if(s>=0&&s<=anchor.road.length){station={road:anchor.road,s,t};p=surfacePoint(station.road,s,t);}}}
   if(p&&p.every(Number.isFinite)){const heading=station?pointOnRoad(station.road,station.s).heading:number(world?.attributes.h);resolved.set(name,{station});points.push({name,point:p,heading});}
  }
  preview='previews/'+id+'.json';await mkdir(path.join(output,'previews'),{recursive:true});await writeFile(path.join(output,preview),JSON.stringify({shapes,signals,points,unresolved:actors.filter(a=>!resolved.has(a.name)).map(a=>a.name),label:'来源地图与初始位置 · 非执行轨迹'}));
 }catch(error){issues.push('地图示意不可用：'+error.message);}}
 entries.push({id:'esmini-'+id,title:titles[id]??id,description:`${actors.length} 个参与者；${actions.join('、')||'以源文件配置为准'}。`,sourceDescription:header.description,file,scenario,map,catalogs,preview,environment,actors,actions,group,version:header.revMajor+'.'+header.revMinor,parameters:children(child(root,'ParameterDeclarations'),'ParameterDeclaration').length,road:roadPath?path.basename(roadPath):'未声明地图',issues,importable:!blocked&&Boolean(map)&&!issues.some(i=>i.startsWith('目录缺失')),source:'esmini v3.3.1',validation:'待运行验证'});
}
// Retain the previous ASAM example as well as all discovered esmini source files.
entries.unshift({id:'asam-t',title:'信控 T 路口',description:'ASAM 官方信号控制 T 路口示例。',file:'Signalized_T_Intersection.xosc',scenario:'/assets/scenarios/asam-t/scene.xosc',executionScenario:'/assets/scenarios/asam-t/atlas-scene.xosc',map:'/assets/scenarios/asam-t/map.xodr',catalogs:[],actors:[{name:'源文件参与者',type:'查看详情'}],actions:['信号切换'],group:'行人与信控',version:'1.4',parameters:null,road:'Signalized_T_Intersection.xodr',issues:[],importable:true,source:'ASAM OpenX Examples',validation:'待运行验证'});
const asam=entries[0],asamRoot=parseXml(await readFile(new URL('../src/web/assets/scenarios/asam-t/scene.xosc',import.meta.url),'utf8'));
asam.environment='含路口路网';
asam.actors=children(child(asamRoot,'Entities'),'ScenarioObject').map(n=>({name:n.attributes.name,type:child(n,'Pedestrian')?'行人':child(n,'Vehicle')?'车辆':'地物',category:child(n,'Vehicle')?.attributes.vehicleCategory}));
asam.parameters=children(child(asamRoot,'ParameterDeclarations'),'ParameterDeclaration').length;
asam.actions=Object.entries(actionLabels).filter(([tag])=>descendants(asamRoot,tag).length).map(([,label])=>label);
const asamRoads=children(parseXml(await readFile(new URL('../src/web/assets/scenarios/asam-t/map.xodr',import.meta.url),'utf8')),'road').map(parseViewerRoad),asamSignals=[];
const asamShapes=asamRoads.map(road=>{const r=sampleViewerRoad(road,3,[0,0,0]);for(const s of r.signals)if(furnitureKind(s)==='light')asamSignals.push({id:s.id,position:s.p,roadId:road.id,heading:s.heading});return {positions:Array.from(r.positions),white:Array.from(r.white),yellow:Array.from(r.yellow)};});
const asamPoints=[];for(const priv of descendants(child(asamRoot,'Storyboard'),'Private')){const lane=descendants(descendants(priv,'TeleportAction')[0],'LanePosition')[0];if(!lane)continue;const road=asamRoads.find(r=>r.id===lane.attributes.roadId),s=Number(lane.attributes.s),match=road&&lanesAt(road,s).find(l=>l.id===Number(lane.attributes.laneId));if(match)asamPoints.push({name:priv.attributes.entityRef,point:surfacePoint(road,s,match.center+Number(lane.attributes.offset??0)),heading:pointOnRoad(road,s).heading});}
asam.preview='previews/asam-t.json';await writeFile(path.join(output,asam.preview),JSON.stringify({shapes:asamShapes,signals:asamSignals,points:asamPoints,label:'来源地图 · 非执行轨迹'}));
await copyFile(path.join(input,'..','LICENSE'),path.join(output,'ESMINI-LICENSE'));
entries.sort((a,b)=>Number(b.importable)-Number(a.importable));
for(const entry of entries){const xml=entry.id==='asam-t'?await readFile(new URL('../src/web/assets/scenarios/asam-t/scene.xosc',import.meta.url),'utf8'):await readFile(path.join(output,entry.scenario),'utf8');Object.assign(entry,describeLibraryScenario(xml,entry));}
await writeFile(path.join(output,'index.json'),JSON.stringify({version:1,entries,files:[...copied.values()]},null,2)+'\n');
console.log(JSON.stringify({templates:entries.length,files:copied.size,importable:entries.filter(e=>e.importable).length}));
