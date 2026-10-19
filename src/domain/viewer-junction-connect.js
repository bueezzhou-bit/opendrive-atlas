import {spans} from './viewer-delete.js';
import {parseXml,child} from './xml-lite.js';
import {connectViewerXml} from './viewer-connect.js';
import {assignViewerJunction} from './viewer-junction.js';

/** Add another movement without overwriting the other movements in a common junction. */
export function connectViewerJunction(xml,fromId,toId,junctionId,options={}){
 if(!/^[\w.-]{1,80}$/.test(junctionId)||junctionId==='-1')throw Error('请填写有效的普通路口 ID');
 const top=spans(xml,n=>n.path.length===2),roads=top.filter(n=>n.name==='road');
 for(const road of roads.filter(r=>r.attributes.junction===junctionId)){
  const node=parseXml(xml.slice(road.start,road.end)),links=child(node,'link')?.children??[];
  const before=links.find(n=>n.name==='predecessor')?.attributes,after=links.find(n=>n.name==='successor')?.attributes;
  if(before?.elementId===fromId&&before.contactPoint==='end'&&after?.elementId===toId&&after.contactPoint==='start')throw Error('该路口已存在 A 终点到 B 起点的连接段，请编辑已有连接段');
 }
 const edits=[];
 for(const [id,endpoint] of [[fromId,'successor'],[toId,'predecessor']]){
  const road=roads.find(r=>r.attributes.id===id);if(!road)throw Error('找不到所选道路');
  const raw=xml.slice(road.start,road.end),links=spans(raw,n=>n.path.join('/')===`road/link/${endpoint}`);
  if(links.length){const link=links[0];if(link.attributes.elementType!=='junction'||link.attributes.elementId!==junctionId)throw Error('所选端点已连接其他道路或路口，请先处理已有连接');
   edits.push({...road,text:raw.slice(0,link.start)+raw.slice(link.end)});
  }
 }
 let temporary=xml;for(const e of edits.sort((a,b)=>b.start-a.start))temporary=temporary.slice(0,e.start)+e.text+temporary.slice(e.end);
 const connected=connectViewerXml(temporary,fromId,toId,options);
 if(connected.direct)throw Error('重合端点无需路口连接段；请使用普通道路连接');
 const assigned=assignViewerJunction(connected.xml,connected.id,junctionId);
 return {...connected,...assigned,vertices:connected.vertices,length:connected.length,junctionCreated:true};
}
