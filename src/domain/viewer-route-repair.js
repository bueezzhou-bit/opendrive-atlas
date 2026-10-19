import {parseXml,xmlEscape} from './xml-lite.js';
import {spans} from './viewer-delete.js';
import {parseViewerRoad} from './viewer-map.js';
import {editSingleRoadShape} from './viewer-shape.js';
import {buildRouteGraph,routeIssueRepairability,planRouteIssueRepair,routeRepairAligned as aligned,routeRepairReferenceCompatible as referenceCompatible} from './viewer-route.js';

export {routeIssueRepairability} from './viewer-route.js';
const identity=d=>JSON.stringify([d.code,d.roadId,d.section,d.laneId,d.source?.side,d.targetRoadId,d.targetSection,d.targetLaneId,d.junctionId,d.connectionId]);
const check=(value,message)=>{if(!value)throw Error(message);};
const tag=(name,a)=>`<${name} ${Object.entries(a).map(([k,v])=>`${k}="${xmlEscape(v)}"`).join(' ')}/>`;

function snapshot(xml){
 check(typeof xml==='string'&&!/<!DOCTYPE|<!ENTITY/i.test(xml),'地图 XML 无效或含不支持的 DTD');
 const entries=spans(xml,n=>n.path.length===2&&['road','junction'].includes(n.name)),roads=new Map(),junctions=new Map();
 for(const span of entries){const raw=xml.slice(span.start,span.end),node=parseXml(raw),id=node.attributes.id,map=span.name==='road'?roads:junctions;check(!map.has(id),'地图含重复道路或路口 ID');map.set(id,{span,raw,node,...(span.name==='road'?{road:parseViewerRoad(node)}:{})});}
 const graph=buildRouteGraph([...roads.values()].map(x=>x.road),[...junctions.values()].map(x=>x.node));
 check(graph.issueCount===graph.diagnostics.filter(d=>d.severity==='error').length,'连接问题超出完整复查范围，请先分区或人工处理后重新检查');
 return {xml,roads,junctions,graph};
}
function directLink(raw,type,attributes){
 const block=spans(raw,n=>n.path.length===2&&n.name==='link');check(block.length<=1,'同一对象存在多个 link，不能自动修复');
 if(!block.length){const head=/^<(?:[^>"']|"[^"]*"|'[^']*')*>/.exec(raw)?.[0];check(head&&!/\/\s*>$/.test(head),'缺少可编辑的对象标签');return raw.slice(0,head.length)+`<link>${tag(type,attributes)}</link>`+raw.slice(head.length);}
 const part=block[0],before=raw.slice(part.start,part.end),links=spans(before,n=>n.path.length===2&&n.name===type);check(links.length<=1,'同一端口存在多个连接，不能自动修复');
 let after;if(links.length)after=before.slice(0,links[0].start)+tag(type,attributes)+before.slice(links[0].end);else if(/\/\s*>$/.test(before))after=before.replace(/\/\s*>$/,`>${tag(type,attributes)}</link>`);else after=before.replace('</link>',tag(type,attributes)+'</link>');
 return raw.slice(0,part.start)+after+raw.slice(part.end);
}
function laneLink(entry,section,laneId,type,id){
 const sections=spans(entry.raw,n=>n.path.join('/')==='road/lanes/laneSection'),part=sections[section];check(part,'车道段已不存在');
 const raw=entry.raw.slice(part.start,part.end),lanes=spans(raw,n=>n.name==='lane'&&n.path.length===3&&Number(n.attributes.id)===laneId);check(lanes.length===1,'车道缺失或 ID 重复');
 const lane=lanes[0],updated=directLink(raw.slice(lane.start,lane.end),type,{id});
 const sectionText=raw.slice(0,lane.start)+updated+raw.slice(lane.end);entry.raw=entry.raw.slice(0,part.start)+sectionText+entry.raw.slice(part.end);
}
function roadLink(entry,type,attributes){entry.raw=directLink(entry.raw,type,attributes);}
function junctionMapping(entry,connectionId,from,to){
 const matches=spans(entry.raw,n=>n.path.join('/')==='junction/connection'&&n.attributes.id===connectionId);check(matches.length===1,'路口连接 ID 缺失或重复');
 const c=matches[0],raw=entry.raw.slice(c.start,c.end),mappings=spans(raw,n=>n.path.join('/')==='connection/laneLink'&&Number(n.attributes.from)===from);check(mappings.length===1,'路口车道映射不唯一');
 const m=mappings[0],text=raw.slice(0,m.start)+tag('laneLink',{from,to})+raw.slice(m.end);entry.raw=entry.raw.slice(0,c.start)+text+entry.raw.slice(c.end);
}
function connectionContact(entry,connectionId,end){
 const matches=spans(entry.raw,n=>n.path.join('/')==='junction/connection'&&n.attributes.id===connectionId);check(matches.length===1,'路口连接 ID 缺失或重复');const c=matches[0],raw=entry.raw.slice(c.start,c.end),head=/^<[^>]+>/.exec(raw)[0];
 let updated=head.replace(/\scontactPoint\s*=\s*(?:"[^"]*"|'[^']*')/,'');updated=updated.replace(/\/?\s*>$/,match=>` contactPoint="${end}"${match}`);entry.raw=entry.raw.slice(0,c.start)+updated+raw.slice(head.length)+entry.raw.slice(c.end);
}
function serialize(snapshot){let xml=snapshot.xml;for(const entry of [...snapshot.roads.values(),...snapshot.junctions.values()].filter(x=>x.raw!==snapshot.xml.slice(x.span.start,x.span.end)).sort((a,b)=>b.span.start-a.span.start))xml=xml.slice(0,entry.span.start)+entry.raw+xml.slice(entry.span.end);return xml;}
function assertRoadBacklink(snapshot,a,b){
 if(a.road.id===b.road.id)return;const side=b.dir>0?'predecessor':'successor',links=b.road.links.filter(l=>l.type===side),contact=a.dir>0?'end':'start';
 check(links.length<=1,'目标道路端口存在多个连接');
 if(links[0]?.elementType==='junction'&&links[0].elementId===a.road.junction&&a.road.junction!=='-1')return;
 if(links.length)check(links[0].elementType==='road'&&links[0].elementId===a.road.id,'目标道路端口已连接其他道路或路口，不能覆盖');
 roadLink(snapshot.roads.get(b.road.id),side,{elementType:'road',elementId:a.road.id,contactPoint:contact});
}
function repairPair(snapshot,diagnostic,a,b){
 check(aligned(a,b),'已指定车道的方向、高差或接缝不连续，请先人工调整几何');
 const side=a.dir>0?'successor':'predecessor',back=b.dir>0?'predecessor':'successor';
 check(referenceCompatible(snapshot.graph,b,back,a.lane.id),'目标车道已明确连接其他有效车道，不能覆盖');
 if(diagnostic.junctionId)junctionMapping(snapshot.junctions.get(diagnostic.junctionId),diagnostic.connectionId,a.lane.id,b.lane.id);else laneLink(snapshot.roads.get(a.road.id),a.index,a.lane.id,side,b.lane.id);
 // A junction movement is represented by junction/laneLink and may branch; do not invent a reciprocal lane link on its external road.
 if(!diagnostic.junctionId){laneLink(snapshot.roads.get(b.road.id),b.index,b.lane.id,back,a.lane.id);assertRoadBacklink(snapshot,a,b);}
}
function verify(before,xml,a,b){
 const after=snapshot(xml),source=after.graph.nodes.get(a.id),target=after.graph.nodes.get(b.id);check(source&&target&&source.edges.some(e=>e.id===target.id),'修复后连接仍未通过方向、互逆和接缝检查，未保存修改');
 for(const n of before.graph.nodes.values())for(const edge of n.edges)check(after.graph.nodes.get(n.id)?.edges.some(e=>e.id===edge.id),'修复会破坏其他现有连接，已拒绝修改');
 const old=new Set(before.graph.diagnostics.filter(d=>d.severity==='error').map(identity));check(!after.graph.diagnostics.some(d=>d.severity==='error'&&!old.has(identity(d))),'修复会产生新的连接问题，已拒绝修改');
 return after;
}
function repairGap(before,a,shape){
 check(shape?.points?.length,'接缝拟合方案已失效，请重新检查');
 const fitted=editSingleRoadShape(before.xml,a.road.id,shape.points),span=spans(fitted.xml,n=>n.path.length===2&&n.name==='road'&&n.attributes.id===a.road.id)[0],updated=parseViewerRoad(parseXml(fitted.xml.slice(span.start,span.end)));
 check(Math.abs(updated.length-shape.length)<1e-6,'接缝拟合与预检结果不一致，未保存修改');
 const lanes=road=>road.sections.map(section=>section.lanes.map(l=>[l.id,l.type,l.links]));check(JSON.stringify(lanes(updated))===JSON.stringify(lanes(a.road)),'接缝修复不能改变车道数量、ID、类型或连接');return fitted.xml;
}

/** Repair exactly one diagnosed, explicit connection. Inputs and unrelated XML remain unchanged on rejection. */
export function repairRouteIssue(xml,diagnostic){
 check(diagnostic&&typeof diagnostic==='object'&&typeof diagnostic.code==='string','缺少结构化问题信息，请重新检查路网');
 const eligibility=routeIssueRepairability(diagnostic);check(eligibility.available,eligibility.reason);
 const before=snapshot(xml),current=before.graph.diagnostics.find(d=>identity(d)===identity(diagnostic));
 check(current&&current.fingerprint===diagnostic.fingerprint&&current.targetFingerprint===diagnostic.targetFingerprint&&current.junctionFingerprint===diagnostic.junctionFingerprint,'连接检查已过期，请重新检查后再修复');
 const {a,b,shape}=planRouteIssueRepair(before.graph,current);
 if(current.code==='junction-contact'||current.code==='junction-port'){
  const entry=before.junctions.get(current.junctionId);
  if(current.code==='junction-contact')connectionContact(entry,current.connectionId,b.start===0?'start':'end');else roadLink(before.roads.get(a.road.id),a.end===0?'predecessor':'successor',{elementType:'junction',elementId:current.junctionId});
  const updated=serialize(before);verify(before,updated,a,b);return result(before,updated,[a.road.id,b.road.id],`已恢复路口 ${current.junctionId} 的明确端口引用`,current.roadId);
 }
 if(current.code==='contact-point')roadLink(before.roads.get(a.road.id),a.dir>0?'successor':'predecessor',{elementType:'road',elementId:b.road.id,contactPoint:b.start===0?'start':'end'});
 let updated;if(current.code==='gap')updated=repairGap(before,a,shape);else {repairPair(before,current,a,b);updated=serialize(before);}
 verify(before,updated,a,b);
 return result(before,updated,[a.road.id,b.road.id],current.code==='gap'?`已平滑修复道路 ${a.road.id} 至 ${b.road.id} 的 ${current.gap.toFixed(2)} 米接缝；保留车道数量与拓扑`:`已恢复 ${a.road.id}/${a.lane.id} → ${b.road.id}/${b.lane.id} 的明确车道映射与互逆引用`,a.road.id);
}
function result(before,xml,ids,message,id){const affected=[...new Set(ids)].filter(roadId=>{const entry=before.roads.get(roadId);return spans(xml,n=>n.path.length===2&&n.name==='road'&&n.attributes.id===roadId).some(s=>xml.slice(s.start,s.end)!==before.xml.slice(entry.span.start,entry.span.end));});return {xml,id,optimized:true,affected:affected.length?affected:[id],catalog:affected.map(roadId=>({id:roadId,name:before.roads.get(roadId).road.name})),report:[message]};}
