import {child,children,descendants,parseXml} from '/domain/xml-lite.js';
import {readScenarioRoadContext} from '/domain/scenario-road-context.js';
import {lanesAt,roadTypes} from '/domain/scenario-road-fit-lanes.js';
import {surfacePoint} from '/domain/viewer-map.js';
import {pointOnRoad} from '/domain/geometry.js';

/** The reference aids editing. It never adds an action to the imported scenario. */
export async function sourceReferenceRoute(run,ego,file,xml,parameters={},catalogs=[]){
 const dense=[];
 function add(position,roadId,laneId){
  const previous=dense.at(-1),step=previous?Math.hypot(...position.map((x,i)=>x-previous.position[i])):0;
  if(previous&&step<.05)return;
  dense.push({position,roadId,laneId,distance:(previous?.distance??0)+step});
 }
 const samples=run.frames.map(frame=>frame.states.find(state=>state.name===ego)).filter(s=>s&&s.visible!==false&&s.position?.every(Number.isFinite));
 const first=samples[0];if(!first)return null;
 let basis='xosc-executed-path';
 for(const s of samples){if(s.jump&&dense.length)break;add(s.position,s.sourceRoadId,s.sourceLaneId);}
 if(dense.length<2&&xml){
  const root=parseXml(xml);
  const egoScopes=[...descendants(root,'Private').filter(n=>n.attributes.entityRef===ego),...descendants(root,'ManeuverGroup').filter(n=>children(child(n,'Actors'),'EntityRef').some(ref=>ref.attributes.entityRef===ego))];
  const assignments=egoScopes.flatMap(scope=>descendants(scope,'AssignRouteAction'));
  const routes=assignments.flatMap(action=>{
   const route=child(action,'Route');if(route)return [route];
   const ref=child(action,'CatalogReference');if(!ref)return [];
   return catalogs.flatMap(c=>{const catalog=child(parseXml(c.xml),'Catalog');return catalog?.attributes.name===ref.attributes.catalogName?children(catalog,'Route').filter(r=>r.attributes.name===ref.attributes.entryName):[];});
  });
  if(routes.length===1){
   const positions=children(routes[0],'Waypoint').map(w=>child(w,'Position')?.children?.[0]);
   const number=value=>Number(typeof value==='string'&&value.startsWith('$')?parameters[value.slice(1)]:value);
   const ids=new Set(positions.map(p=>p?.attributes.roadId).filter(id=>id!==undefined));
   const {roads}=await readScenarioRoadContext(file,ids,{hops:0});
   const points=positions.map(p=>{
    const a=p?.attributes??{};
    if(p?.name==='WorldPosition')return {position:[number(a.x),number(a.z??0),-number(a.y)]};
    const road=roads.find(r=>String(r.id)===a.roadId),s=number(a.s),laneId=number(a.laneId);
    if(!road||!Number.isFinite(s)||s<0||s>road.length)return null;
    if(p.name==='RoadPosition')return {position:surfacePoint(road,s,number(a.t??0)),roadId:road.id};
    const lane=p.name==='LanePosition'&&lanesAt(road,s).find(l=>l.id===laneId);
    return lane?{position:surfacePoint(road,s,lane.center+number(a.offset??0)),roadId:road.id,laneId}:null;
   });
   if(points.length>=2&&points.every(p=>p?.position.every(Number.isFinite))){dense.length=0;for(const p of points)add(p.position,p.roadId,p.laneId);basis='xosc-declared-route';}
  }
 }
 if(dense.length<2&&first.sourceRoadId!=null&&Number.isFinite(first.sourceS)&&first.sourceLaneId){
  const {roads}=await readScenarioRoadContext(file,new Set([first.sourceRoadId]),{hops:0});
  const road=roads[0];if(!road)return null;
  const heading=pointOnRoad(road,first.sourceS).heading;
  if(!Number.isFinite(heading)||!Number.isFinite(first.heading))return null;
  const sign=Math.cos(first.heading-heading)>=0?1:-1;
  const available=sign>0?road.length-first.sourceS:first.sourceS;
  const length=Math.min(50,available);if(length<.5)return null;
  for(let offset=1;offset<=Math.ceil(length);offset++){
   const s=first.sourceS+Math.min(offset,length)*sign;
   const lane=lanesAt(road,s).find(l=>l.id===first.sourceLaneId&&roadTypes.has(l.type));if(!lane)break;
   add(surfacePoint(road,s,lane.center+(first.sourceLaneOffset??0)),road.id,lane.id);
  }
  basis='init-lane-extension';
 }
 if(dense.length<2)return null;
 return {dense,distance:dense.at(-1).distance,waypoints:[dense[0],dense.at(-1)],segments:[],signalHeads:[],geometryEdited:true,sourcePreview:basis};
}
