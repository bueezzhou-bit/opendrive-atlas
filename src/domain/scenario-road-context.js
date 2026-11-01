import {readMapStream} from './viewer-map.js';
import {children} from './xml-lite.js';

/** Read only bounded declared neighbors; geometry is retained only in this scope. */
export async function readScenarioRoadContext(file,ids,{hops=2,limit=4096}={}){
 if(!file||!ids.size)return {roads:[],junctions:[]};
 if(ids.size>limit)throw Error('场景道路匹配范围过大，请使用更短路线或地图分区');
 const selected=new Set([...ids].map(String)),metadata=new Map(),initial=new Map(),junctions=[],edges=new Map();
 const join=(a,b)=>{a=String(a);b=String(b);if(!edges.has(a))edges.set(a,new Set());if(!edges.has(b))edges.set(b,new Set());edges.get(a).add(b);edges.get(b).add(a);};
 const strip=road=>{road.objects=[];road.signals=[];road.signalReferences=[];return road;};
 await readMapStream(file.stream().pipeThrough(new TextDecoderStream()),road=>{
  metadata.set(String(road.id),{links:road.links,junction:String(road.junction)});
  for(const link of road.links)if(link.elementType==='road')join(road.id,link.elementId);
  if(selected.has(String(road.id)))initial.set(String(road.id),strip(road));
 },()=>{},()=>{},junction=>{junctions.push(junction);for(const connection of children(junction,'connection')){const {incomingRoad,connectingRoad,linkedRoad}=connection.attributes,target=connectingRoad??linkedRoad;if(incomingRoad!==undefined&&target!==undefined)join(incomingRoad,target);}});
 let frontier=[...selected];for(let depth=0;depth<hops;depth++){const next=[];for(const id of frontier)for(const neighbor of edges.get(id)??[]){if(!metadata.has(neighbor)||selected.has(neighbor))continue;if(selected.size>=limit)throw Error('场景相连道路超过 4096 条，请缩小地图分区');selected.add(neighbor);next.push(neighbor);}frontier=next;if(!frontier.length)break;}
 if([...selected].some(id=>!initial.has(id)&&metadata.has(id)))await readMapStream(file.stream().pipeThrough(new TextDecoderStream()),road=>{if(selected.has(String(road.id))&&!initial.has(String(road.id)))initial.set(String(road.id),strip(road));});
 const neededJunctions=new Set();for(const id of selected){const road=metadata.get(id);if(!road)continue;if(road.junction!=='-1')neededJunctions.add(road.junction);for(const link of road.links)if(link.elementType==='junction')neededJunctions.add(String(link.elementId));}
 return {roads:[...initial.values()],junctions:junctions.filter(junction=>neededJunctions.has(String(junction.attributes.id))||children(junction,'connection').some(connection=>selected.has(String(connection.attributes.incomingRoad))&&selected.has(String(connection.attributes.connectingRoad??connection.attributes.linkedRoad))))};
}
