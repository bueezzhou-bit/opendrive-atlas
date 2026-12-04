import {parseXml,serializeXml,child} from './xml-lite.js';
import {spans} from './viewer-delete.js';
import {mapCoordinateFrame,sameCoordinateFrame} from './viewer-map-registration.js';

const significant=new Set(['road','junction','controller']);
const groups=new Set(['atlas.map.group','atlas.map.name','atlas.map.sourceFrame']);
const kinds={link:'topology',lanes:'lanes',planView:'geometry',elevationProfile:'geometry',lateralProfile:'geometry',signals:'signals'};
function sections(node){
 const result=new Map();
 const properties=Object.fromEntries(Object.entries(node.attributes).filter(([key])=>key!=='name').sort());
 result.set('attributes',JSON.stringify(properties));
 for(const part of node.children){
  if(part.name==='userData'&&groups.has(part.attributes.code))continue;
  const key=kinds[part.name]??'other';
  const values=result.get(key)??[];
  values.push(serializeXml(part));result.set(key,values);
 }
 return result;
}

export function mapDraftImpact(original,draft){
 const scan=xml=>new Map(spans(xml,node=>node.path.length===2&&significant.has(node.name))
  .map(node=>[JSON.stringify([node.name,node.attributes.id]),node]));
 const before=scan(original),after=scan(draft),changes=[];
 const frame=xml=>{
  const match=spans(xml,node=>node.path.length===2&&node.name==='header')[0];
  const header=match?parseXml(xml.slice(match.start,match.end),{namespaces:match.namespaces}):null;
  return mapCoordinateFrame({georeference:header&&child(header,'geoReference')?.text,offset:header&&child(header,'offset')?.attributes});
 };
 const geoChanged=!sameCoordinateFrame(frame(original),frame(draft));
 for(const key of new Set([...before.keys(),...after.keys()])){
  const a=before.get(key),b=after.get(key),node=b??a;
  if(!a||!b){changes.push({id:node.attributes.id,entity:node.name,kinds:[a?'removed':'added']});continue;}
  const previous=original.slice(a.start,a.end),next=draft.slice(b.start,b.end);
  if(previous===next)continue;
  const first=sections(parseXml(previous,{namespaces:a.namespaces})),second=sections(parseXml(next,{namespaces:b.namespaces}));
  const changed=[...new Set([...first.keys(),...second.keys()])].filter(name=>JSON.stringify(first.get(name))!==JSON.stringify(second.get(name)));
  if(changed.length)changes.push({id:node.attributes.id,entity:node.name,kinds:changed});
 }
 return {geoChanged,changes};
}

export function mapImpactOnRoute(impact,route){
 if(!route)return {status:'absent',roads:[]};
 const ids=new Set();
 for(const key of ['dense','waypoints','segments','legs','signalHeads'])for(const point of route[key]??[]){
  if(point?.roadId!=null)ids.add(String(point.roadId));
 }
 const roads=impact.changes.filter(x=>x.entity==='road'&&ids.has(x.id)).map(x=>x.id);
 const unresolved=impact.changes.some(x=>x.entity!=='road'||x.kinds.includes('signals'));
 return {roads,status:roads.length||impact.geoChanged?'affected':!ids.size||unresolved?'unknown':'no-reference-change'};
}
