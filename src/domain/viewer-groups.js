import {parseXml,child,children} from './xml-lite.js';
import {spans} from './viewer-delete.js';
import {parseViewerRoad,profileValue} from './viewer-map.js';
import {pointOnRoad} from './geometry.js';
import {editSingleRoadShape} from './viewer-shape.js';

export function indexRoundabouts(roads){
 const groups=new Map();
 for(const road of roads){if(!road.roundaboutId)continue;const id=road.roundaboutId;
  if(!groups.has(id))groups.set(id,{kind:'roundabout',id,name:`环岛 ${id}`,roads:[],bounds:[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]});
  const group=groups.get(id);group.roads.push(road);for(let i=0;i<3;i++){group.bounds[i]=Math.min(group.bounds[i],road.bounds[i]);group.bounds[i+3]=Math.max(group.bounds[i+3],road.bounds[i+3]);}
 }return groups;
}
function source(xml,group){
 if(!group||!['junction','roundabout','template','selection','map'].includes(group.kind)||typeof group.id!=='string')throw Error('请选择道路分组、路口或环岛');
 const entries=spans(xml,n=>n.path.length===2&&n.name==='road').map(span=>{const raw=xml.slice(span.start,span.end),node=parseXml(raw);return {span,raw,node,road:parseViewerRoad(node)};});
 const selected=new Set(group.roadIds||[]),available=new Set(entries.map(e=>e.road.id));if(group.kind==='selection'&&(!selected.size||[...selected].some(id=>!available.has(id))))throw Error('框选道路已变化，请重新框选');
 const members=entries.filter(e=>group.kind==='selection'?selected.has(e.road.id):group.kind==='map'?e.road.mapGroupId===group.id:group.kind==='junction'?e.road.junction===group.id:group.kind==='template'?e.road.templateId===group.id:e.road.roundaboutId===group.id);
 if(!members.length)throw Error('未找到所选路口或环岛');return {entries,members};
}
export function groupMovePoints(xml,group){
 const {members}=source(xml,group),points=[];
 for(const {road}of members)for(let i=0;i<=8;i++){const s=road.length*i/8,p=pointOnRoad(road,s);points.push({x:p.x,y:p.y,z:profileValue(road.elevation,s)});}
 const saved=group.kind==='roundabout'&&members[0].road.roundaboutCenter;
 const center=saved?{x:saved[0],y:saved[1],z:saved[2]}:Object.fromEntries(['x','y','z'].map(k=>[k,points.reduce((range,p)=>[Math.min(range[0],p[k]),Math.max(range[1],p[k])],[Infinity,-Infinity]).reduce((a,b)=>a+b)/2]));
 return {points,center,roadIds:members.map(e=>e.road.id)};
}
function patchAttributes(head,values){for(const [key,value]of Object.entries(values))head=head.replace(new RegExp(`(${key}\\s*=\\s*)["'][^"']*["']`),(_,prefix)=>`${prefix}"${value}"`);return head;}
export function rigidRoadXml(raw,road,moved,angle,z,updateCenter=false,namespaces){
 const edits=[];
 for(const n of spans(raw,n=>n.name==='geometry'&&n.path.includes('planView')||n.name==='elevation'&&n.path.includes('elevationProfile')||['positionInertial','cornerGlobal'].includes(n.name)||updateCenter&&n.name==='userData'&&n.attributes.code==='atlas.roundabout.center',{namespaces})){
  const head=raw.slice(n.start).match(/^<(?:[^>"']|"[^"]*"|'[^']*')*>/)[0];let values;
  if(n.name==='geometry'){const p=moved({x:Number(n.attributes.x),y:Number(n.attributes.y),z:0});values={x:p.x,y:p.y,hdg:Number(n.attributes.hdg)+angle};}
  else if(n.name==='elevation')values={a:Number(n.attributes.a)+z};
  else if(['positionInertial','cornerGlobal'].includes(n.name)){const p=moved({x:Number(n.attributes.x),y:Number(n.attributes.y),z:Number(n.attributes.z??0)});values={x:p.x,y:p.y,...(n.attributes.z!==undefined?{z:p.z}:{}),...(n.attributes.hdg!==undefined?{hdg:Number(n.attributes.hdg)+angle}:{})};}
  else{const [x,y,h]=n.attributes.value.split(',').map(Number),p=moved({x,y,z:h});values={value:[p.x,p.y,p.z].join(',')};}
  edits.push({start:n.start,end:n.start+head.length,text:patchAttributes(head,values)});
 }
 for(const e of edits.sort((a,b)=>b.start-a.start))raw=raw.slice(0,e.start)+e.text+raw.slice(e.end);
 if(!road.elevation.length)raw=raw.replace('</planView>',`</planView><elevationProfile><elevation s="0" a="${z}" b="0" c="0" d="0"/></elevationProfile>`);return raw;
}
/** Transform the group rigidly and blend only attached external roads to their fixed far ends. */
export function moveViewerGroup(xml,group,transform={}){
 const {x=0,y=0,z=0,rotation=0,blendLength=20}=transform;
 if(![x,y,z,rotation,blendLength].every(Number.isFinite)||Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>10000||Math.abs(rotation)>360||blendLength<1||blendLength>1000)throw Error('位移需在 ±10000 米内，旋转在 ±360 度内，接缝过渡为 1–1000 米');
 if(Math.hypot(x,y,z,rotation)<1e-9)throw Error('请输入位移或旋转');
 const {entries,members}=source(xml,group),ids=new Set(members.map(e=>e.road.id)),lookup=new Map(entries.map(e=>[e.road.id,e])),{center}=groupMovePoints(xml,group),angle=rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
 const moved=p=>({x:center.x+(p.x-center.x)*c-(p.y-center.y)*s+x,y:center.y+(p.x-center.x)*s+(p.y-center.y)*c+y,z:p.z+z});
 const key=(id,end)=>JSON.stringify([id,end]),graph=new Map(),unresolved=new Set(),invalid=new Set(),join=(a,b)=>{for(const [p,q]of [[a,b],[b,a]]){if(!graph.has(p))graph.set(p,new Set());graph.get(p).add(q);}};
 for(const e of entries)for(const link of child(e.node,'link')?.children??[]){const a=link.attributes,from=key(e.road.id,link.name==='predecessor'?'start':'end');if(a.elementType==='road'){if(!lookup.has(a.elementId)||!['start','end'].includes(a.contactPoint))invalid.add(from);else join(from,key(a.elementId,a.contactPoint));}else if(a.elementType==='junction')unresolved.add(from);}
 for(const span of spans(xml,n=>n.path.length===2&&n.name==='junction')){
  const junction=parseXml(xml.slice(span.start,span.end));
  for(const connection of children(junction,'connection')){
   const a=connection.attributes,entry=lookup.get(a.incomingRoad),target=a.connectingRoad??a.linkedRoad;
   const ends=((entry?child(entry.node,'link'):null)?.children??[]).filter(n=>n.attributes.elementType==='junction'&&n.attributes.elementId===junction.attributes.id);
   if(!entry||!lookup.has(target)||!['start','end'].includes(a.contactPoint)||ends.length!==1){
    for(const end of ends)invalid.add(key(a.incomingRoad,end.name==='predecessor'?'start':'end'));
    if(lookup.has(target)){for(const end of ['start','end'])invalid.add(key(target,end));}
    continue;
   }
   join(key(a.incomingRoad,ends[0].name==='predecessor'?'start':'end'),key(target,a.contactPoint));
  }
 }
 const queue=[...ids].flatMap(id=>[key(id,'start'),key(id,'end')]),visited=new Set(),external=new Map();
 while(queue.length){const k=queue.pop();if(visited.has(k))continue;visited.add(k);if(invalid.has(k)||unresolved.has(k)&&!graph.has(k))throw Error('连接端点关系缺失或不明确，无法安全整体移动：'+k);const [id,end]=JSON.parse(k);if(!ids.has(id)){if(!external.has(id))external.set(id,new Set());external.get(id).add(end);}for(const next of graph.get(k)||[])queue.push(next);}
 let result=xml;
 for(const e of members.slice().sort((a,b)=>b.span.start-a.span.start))result=result.slice(0,e.span.start)+rigidRoadXml(e.raw,e.road,moved,angle,z,true)+result.slice(e.span.end);
 for(const [id,ends]of external){const {road,raw}=lookup.get(id);if(ends.size===2){const span=spans(result,n=>n.path.length===2&&n.name==='road'&&n.attributes.id===id)[0];result=result.slice(0,span.start)+rigidRoadXml(raw,road,moved,angle,z)+result.slice(span.end);continue;}
  const start=ends.has('start'),zone=Math.min(blendLength,road.length/3),smooth=t=>t*t*(3-2*t);
  const stations=[...new Set([...Array.from({length:33},(_,i)=>road.length*i/32),zone/3,zone*2/3,zone,road.length-zone,road.length-zone*2/3,road.length-zone/3])].sort((a,b)=>a-b).filter((v,i,all)=>i===0||v-all[i-1]>.2);
  if(stations.at(-1)!==road.length)stations[stations.length-1]=road.length;
  const points=stations.map(t=>{const p=pointOnRoad(road,t),old={x:p.x,y:p.y,z:profileValue(road.elevation,t)},q=moved(old),weight=1-smooth(Math.min(1,(start?t:road.length-t)/zone));return Object.fromEntries(['x','y','z'].map(k=>[k,old[k]+(q[k]-old[k])*weight]));});
  result=editSingleRoadShape(result,id,points,[start?angle:0,start?0:angle]).xml;
 }
 const affected=[...ids,...external.keys()];return {xml:result,id:group.id,optimized:true,affected,catalog:affected.map(id=>({id,name:lookup.get(id).road.name,templateId:lookup.get(id).road.templateId,templateName:lookup.get(id).road.templateName})),report:[`整体移动${group.kind==='map'?'地图分组':group.kind==='roundabout'?'环岛':group.kind==='template'?'模板':group.kind==='selection'?'框选道路':'路口'} ${group.id}：${ids.size} 条组内道路，联动 ${external.size} 条外部道路；X ${x} m，Y ${y} m，Z ${z} m，旋转 ${rotation}°。`,'组内几何刚性移动，原道路/车道/junction 连接保留；外部道路在接缝附近过渡，请复核大位移后的线形。']};
}
