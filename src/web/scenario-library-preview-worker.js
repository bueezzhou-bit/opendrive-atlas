import {readMapStream,sampleViewerRoad} from '/domain/viewer-map.js';
import {furnitureKind} from '/domain/road-furniture.js';
import {exportAdaptedScenario} from '/domain/scenario-export.js';
import {parseXml,child,descendants} from '/domain/xml-lite.js';
import {surfacePoint} from '/domain/viewer-map.js';
import {lanesAt} from '/domain/scenario-road-fit-lanes.js';
import {pointOnRoad} from '/domain/geometry.js';
self.onmessage=async({data})=>{try{
 const shapes=[],signals=[],roads=new Map();let count=0,vertices=0;
 if(data.file)await readMapStream(data.file.stream().pipeThrough(new TextDecoderStream()),road=>{if(++count>256)return;roads.set(road.id,road);const r=sampleViewerRoad(road,Math.max(3,road.length/180),[0,0,0]);vertices+=r.positions.length/3;if(vertices>120000)return;shapes.push({positions:Array.from(r.positions),white:Array.from(r.white),yellow:Array.from(r.yellow)});for(const s of r.signals)if(furnitureKind(s)==='light')signals.push({id:s.id,position:s.p,roadId:road.id,heading:s.heading});},()=>{});
 if(data.file&&!count)throw Error('来源地图没有可解析的 OpenDRIVE 道路');
 const points=data.run?.frames?.[0]?.states?.filter(s=>s.visible!==false).map(s=>({name:s.name,point:s.position,heading:s.heading}))??[],tracks=[],unresolved=[];
 if(data.xml){const root=parseXml(data.xml),values=Object.fromEntries(descendants(root,'ParameterDeclaration').map(n=>[n.attributes.name,n.attributes.value])),number=v=>Number(String(v??0).replace(/^\$(\w+)$/,(_,k)=>values[k]??'NaN')),resolved=new Map(),initial=descendants(child(root,'Storyboard'),'Private');
  for(let pass=0;pass<initial.length;pass++)for(const priv of initial){const name=priv.attributes.entityRef;if(resolved.has(name))continue;const teleport=descendants(priv,'TeleportAction')[0],world=descendants(teleport,'WorldPosition')[0],lane=descendants(teleport,'LanePosition')[0],relative=descendants(teleport,'RelativeRoadPosition')[0];let point,station,heading=0;
   if(world){point=[number(world.attributes.x),number(world.attributes.z),-number(world.attributes.y)];heading=number(world.attributes.h);}
   if(lane){const road=roads.get(lane.attributes.roadId),s=number(lane.attributes.s),match=road&&lanesAt(road,s).find(l=>l.id===number(lane.attributes.laneId));if(match){station={road,s,t:match.center+number(lane.attributes.offset)};point=surfacePoint(road,s,station.t);heading=pointOnRoad(road,s).heading;}}
   if(relative){const anchor=resolved.get(relative.attributes.entityRef)?.station;if(anchor){station={road:anchor.road,s:anchor.s+number(relative.attributes.ds),t:anchor.t+number(relative.attributes.dt)};point=surfacePoint(station.road,station.s,station.t);heading=pointOnRoad(station.road,station.s).heading;}}
   if(point?.every(Number.isFinite)){points.push({name,point,heading});resolved.set(name,{station});}
  }
  for(const object of descendants(child(root,'Entities'),'ScenarioObject'))if(!resolved.has(object.attributes.name))unresolved.push(object.attributes.name);
  for(const [i,polyline]of descendants(root,'Polyline').entries()){const positions=descendants(polyline,'Vertex').flatMap(v=>{const w=descendants(v,'WorldPosition')[0];if(!w)return [];const p=[number(w.attributes.x),number(w.attributes.z),-number(w.attributes.y)];return p.every(Number.isFinite)?[p]:[];});if(positions.length>1)tracks.push({name:'声明轨迹 '+(i+1),points:positions});}
 }
 const preview={shapes,signals,points,tracks,unresolved,label:'来源地图 / 声明位置与轨迹',truncated:count>256||vertices>120000};self.postMessage({preview,xml:data.run?exportAdaptedScenario(data.run,data.file.name,{preserveSamples:true,sourceXml:data.xml,parameters:data.parameters??{}}):undefined});
}catch(error){self.postMessage({error:error.message});}};
