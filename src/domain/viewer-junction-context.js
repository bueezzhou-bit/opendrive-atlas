import {parseXml,child,children} from './xml-lite.js';
import {spans} from './viewer-delete.js';

/** Read actual junction references; never infer membership from road proximity. */
export function readJunctionContext(xml,id){
 const top=spans(xml,n=>n.path.length===2&&['road','junction'].includes(n.name));
 const junction=top.find(n=>n.name==='junction'&&n.attributes.id===id);
 const entries=top.filter(n=>n.name==='road').map(n=>parseXml(xml.slice(n.start,n.end)));
 const roads=new Map(entries.map(n=>[n.attributes.id,n])),arms=new Map(),warnings=[];
 const add=(roadId,end)=>{const r=roads.get(roadId);if(!r){warnings.push(`道路 ${roadId} 不存在`);return;}if(r.attributes.junction!=='-1')return;if(!['start','end'].includes(end)){warnings.push(`道路 ${roadId} 缺少有效接入端点`);return;}arms.set(roadId+':'+end,{roadId,end,name:r.attributes.name||roadId});};
 for(const road of entries){
  const links=child(road,'link');
  for(const link of links?.children||[]){const a=link.attributes;
   if(road.attributes.junction==='-1'&&a.elementType==='junction'&&a.elementId===id)add(road.attributes.id,link.name==='predecessor'?'start':'end');
   if(road.attributes.junction===id&&a.elementType==='road')add(a.elementId,a.contactPoint);
  }
 }
 const connections=junction?children(parseXml(xml.slice(junction.start,junction.end)),'connection'):[];
 for(const c of connections)if(![...arms.values()].some(a=>a.roadId===c.attributes.incomingRoad))warnings.push(`入口道路 ${c.attributes.incomingRoad} 的端点无法确认，请手动选择`);
 return {id,exists:!!junction,arms:[...arms.values()],connectorIds:entries.filter(r=>r.attributes.junction===id).map(r=>r.attributes.id),warnings:[...new Set(warnings)]};
}
