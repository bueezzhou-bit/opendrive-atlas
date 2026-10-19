import {parseXml,child,children} from './xml-lite.js';
import {spans} from './viewer-delete.js';
import {parseViewerRoad,profileValue} from './viewer-map.js';
import {pointOnRoad} from './geometry.js';
function sourceRoad(xml,id){const span=spans(xml,n=>n.path.length===2&&n.name==='road'&&n.attributes.id===id)[0];if(!span)throw Error('找不到道路');const text=xml.slice(span.start,span.end),node=parseXml(text),road=parseViewerRoad(node);
 return {span,text,node,road};}
export function roadShapePoints(xml,id,total){const {road}=sourceRoad(xml,id);if(total!==undefined&&(!Number.isInteger(total)||total<5||total>65))throw Error('控制点数量需为 5–65 的整数');const count=total===undefined?Math.min(64,Math.max(4,Math.ceil(road.length/30))):total-1;return Array.from({length:count+1},(_,i)=>{const s=road.length*i/count,p=pointOnRoad(road,s);return {x:p.x,y:p.y,z:profileValue(road.elevation,s),locked:false};});}
const cubic=(a,b,u,v)=>[a,u,3*(b-a)-2*u-v,2*(a-b)+u+v];
const value=(c,t)=>((c[3]*t+c[2])*t+c[1])*t+c[0];
export function editRoadShape(xml,id,points){
 const original=roadShapePoints(xml,id,points?.length);
 if(!Array.isArray(points)||points.length<5||points.length>65||points.some(p=>!['x','y','z'].every(k=>Number.isFinite(p[k]))))throw Error('控制点无效');
 const moves=['start','end'].flatMap((end,i)=>{const n=i?points.length-1:0,delta=['x','y','z'].map(k=>points[n][k]-original[n][k]);return Math.hypot(...delta)>1e-6?[{id,end,delta}]:[];});
 const edits=new Map([[id,points.map(p=>({...p}))]]);
 if(moves.length){
  const graph=new Map(),invalid=new Set(),nodes=new Map();
  const key=(id,end)=>JSON.stringify([id,end]);
  const join=(a,b)=>{for(const [x,y]of [[a,b],[b,a]]){if(!graph.has(x))graph.set(x,new Set());graph.get(x).add(y);}};
  for(const span of spans(xml,n=>n.path.length===2&&n.name==='road')){const node=parseXml(xml.slice(span.start,span.end));nodes.set(node.attributes.id,node);}
  for(const [roadId,node]of nodes)for(const type of ['predecessor','successor'])for(const link of children(child(node,'link'),type)){
   const a=link.attributes,end=type==='predecessor'?'start':'end',from=key(roadId,end);
   if(a.elementType==='road'){
    if(nodes.has(a.elementId)&&['start','end'].includes(a.contactPoint))join(from,key(a.elementId,a.contactPoint));else invalid.add(from);
   }else if(a.elementType==='junction')invalid.add(from);
  }
  // Junction connections identify the shared incoming endpoint and connector contact.
  for(const span of spans(xml,n=>n.path.length===2&&n.name==='junction')){const node=parseXml(xml.slice(span.start,span.end));
   for(const connection of children(node,'connection')){const a=connection.attributes,incoming=nodes.get(a.incomingRoad),target=a.connectingRoad??a.linkedRoad;
    if(!incoming||!nodes.has(target)||!['start','end'].includes(a.contactPoint))continue;
    const ends=['predecessor','successor'].filter(type=>children(child(incoming,'link'),type).some(l=>l.attributes.elementType==='junction'&&l.attributes.elementId===node.attributes.id));
    if(ends.length!==1)continue;
    const from=key(a.incomingRoad,ends[0]==='predecessor'?'start':'end');join(from,key(target,a.contactPoint));invalid.delete(from);
   }
  }
  const assigned=new Map();
  for(const move of moves){const queue=[key(move.id,move.end)],visited=new Set();
   while(queue.length){const k=queue.pop();if(visited.has(k))continue;visited.add(k);
    if(invalid.has(k))throw Error('连接端点关系缺失或不明确，无法安全联动，请先修复道路/路口连接');
    if(assigned.has(k)&&Math.hypot(...move.delta.map((v,i)=>v-assigned.get(k)[i]))>1e-6)throw Error('同一接缝的控制点移动不一致，请分次编辑');
    assigned.set(k,move.delta);for(const next of graph.get(k)||[])queue.push(next);
   }
  }
  for(const [k,delta]of assigned){const [roadId,end]=JSON.parse(k);
   if(!edits.has(roadId))edits.set(roadId,roadShapePoints(xml,roadId));const p=edits.get(roadId),n=end==='start'?0:p.length-1;
   const base=roadShapePoints(xml,roadId,p.length);for(const [i,axis]of ['x','y','z'].entries())p[n][axis]=base[n][axis]+delta[i];
  }
 }
 let updated=xml;const catalog=[];
 for(const [roadId,p]of edits){const result=editSingleRoadShape(updated,roadId,p);updated=result.xml;catalog.push(...result.catalog);}
 return {xml:updated,id,optimized:true,affected:[...edits.keys()],catalog,report:[`调整道路 ${id} 线形；联动 ${edits.size-1} 条相接道路。端点同步位移并保留原有接缝方向与坡度；里程按长度比例同步。`]};
}
export function editSingleRoadShape(xml,id,points,endpointRotation=[0,0]){const {span,text,road}=sourceRoad(xml,id),original=roadShapePoints(xml,id);if(!Array.isArray(points)||points.length<5||points.length>65||points.some(p=>!['x','y','z'].every(k=>Number.isFinite(p[k]))))throw Error('控制点无效');

 const tangents=points.map((p,i)=>{const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];if(i&&i<points.length-1)return {x:(b.x-a.x)/2,y:(b.y-a.y)/2,z:(b.z-a.z)/2};const s=i?road.length:0,h=pointOnRoad(road,s).heading+endpointRotation[i?1:0],d=Math.hypot(b.x-a.x,b.y-a.y),eps=Math.min(.01,road.length/100);const slope=(profileValue(road.elevation,i?road.length:eps)-profileValue(road.elevation,i?road.length-eps:0))/eps;return {x:Math.cos(h)*d,y:Math.sin(h)*d,z:slope*d};});
 let length=0;const geometry=[],elevation=[];
 for(let i=0;i<points.length-1;i++){const a=points[i],b=points[i+1],u=tangents[i],v=tangents[i+1],x=cubic(a.x,b.x,u.x,v.x),y=cubic(a.y,b.y,u.y,v.y);let l=0,prev=a;for(let j=1;j<=200;j++){const t=j/200,p={x:value(x,t),y:value(y,t)};l+=Math.hypot(p.x-prev.x,p.y-prev.y);prev=p;}if(l<.05||!Number.isFinite(l))throw Error('控制点过近或线形无效');
 const slope=(j)=>{const left=points[Math.max(0,j-1)],right=points[Math.min(points.length-1,j+1)];if(j===0||j===points.length-1){const t=j?road.length:0,e=Math.min(.01,road.length/100);return (profileValue(road.elevation,j?t:e)-profileValue(road.elevation,j?t-e:0))/e;}return (right.z-left.z)/Math.max(.01,Math.hypot(right.x-left.x,right.y-left.y));};const z=cubic(a.z,b.z,l*slope(i),l*slope(i+1));geometry.push(`<geometry s="${length}" x="${a.x}" y="${a.y}" hdg="0" length="${l}"><paramPoly3 aU="0" bU="${x[1]}" cU="${x[2]}" dU="${x[3]}" aV="0" bV="${y[1]}" cV="${y[2]}" dV="${y[3]}" pRange="normalized"/></geometry>`);elevation.push(`<elevation s="${length}" a="${a.z}" b="${z[1]/l}" c="${z[2]/l**2}" d="${z[3]/l**3}"/>`);length+=l;}
 if(length>100000)throw Error('编辑后道路过长');let updated=remapStations(text,length/road.length);for(const part of spans(updated,n=>n.path.length===2&&['planView','elevationProfile'].includes(n.name)).sort((a,b)=>b.start-a.start))updated=updated.slice(0,part.start)+`<${part.name}>${part.name==='planView'?geometry.join(''):elevation.join('')}</${part.name}>`+updated.slice(part.end);
 if(!child(parseXml(updated),'elevationProfile'))updated=updated.replace('</planView>','</planView><elevationProfile>'+elevation.join('')+'</elevationProfile>');updated=updated.replace(/^(<road\b[^>]*\blength\s*=\s*)["'][^"']*["']/,'$1"'+length+'"');
 return {xml:xml.slice(0,span.start)+updated+xml.slice(span.end),id,optimized:true,affected:[id],catalog:[{id,name:road.name}],report:['调整道路 '+id+' 的水平线形与高程（控制点拟合，里程属性按长度比例同步）']};
}

// Reparameterize longitudinal profiles while retaining lateral dimensions and IDs.
export function remapStations(text,scale){
 const edits=[];
 for(const n of spans(text,()=>true)){
  if(n.path.includes('planView')||n.path.includes('elevationProfile'))continue;
  const a=n.attributes,changes={};
  for(const key of ['s','sOffset'])if(a[key]!==undefined)changes[key]=Number(a[key])*scale;
  if(['width','border','laneOffset','superelevation','crossfall'].includes(n.name))for(const [key,power]of [['b',1],['c',2],['d',3]])if(a[key]!==undefined)changes[key]=Number(a[key])/scale**power;
  if(n.name==='repeat')for(const key of ['length','distance'])if(a[key]!==undefined)changes[key]=Number(a[key])*scale;
  if(n.name==='line'&&n.path.includes('roadMark'))for(const key of ['length','space'])if(a[key]!==undefined)changes[key]=Number(a[key])*scale;
  if(!Object.keys(changes).length)continue;
  const head=text.slice(n.start).match(/^<(?:[^>"']|"[^"]*"|'[^']*')*>/)[0];let replacement=head;
  for(const [key,value]of Object.entries(changes)){if(!Number.isFinite(value))throw Error('非有限里程属性');replacement=replacement.replace(new RegExp('('+key+'\\s*=\\s*)["\'][^"\']*["\']'),(_,prefix)=>prefix+'"'+value+'"');}
  edits.push({start:n.start,end:n.start+head.length,text:replacement});
 }
 for(const e of edits.sort((a,b)=>b.start-a.start))text=text.slice(0,e.start)+e.text+text.slice(e.end);return text;
}
export function extendRoadShape(xml,id,distance=20){
 const {span,text,road}=sourceRoad(xml,id);if(road.links.some(l=>l.type==='successor'))throw Error('末端已连接道路或路口，请先解除连接再延长');if(!Number.isFinite(distance)||distance<1||distance>1000||road.length+distance>100000)throw Error('延长距离需为 1–1000 米');
 const p=pointOnRoad(road,road.length);let updated=text.replace('</planView>',`<geometry s="${road.length}" x="${p.x}" y="${p.y}" hdg="${p.heading}" length="${distance}"><line/></geometry></planView>`);const old=road.elevation.findLast(e=>e.s<=road.length);if(old){const ds=road.length-old.s,h=profileValue(road.elevation,road.length),slope=Number(old.b??0)+2*Number(old.c??0)*ds+3*Number(old.d??0)*ds*ds;updated=updated.replace('</elevationProfile>',`<elevation s="${road.length}" a="${h}" b="${slope}" c="0" d="0"/></elevationProfile>`);}
 updated=updated.replace(/^(<road\b[^>]*\blength\s*=\s*)["'][^"']*["']/,'$1"'+(road.length+distance)+'"');
 return {xml:xml.slice(0,span.start)+updated+xml.slice(span.end),id,optimized:true,affected:[id],catalog:[{id,name:road.name}],report:['延长道路 '+id+' 末端 '+distance+' 米；末段车道属性延续，请预览检查']};
}

/** Move the road body, retaining connected seam positions and original neighbor XML. */
export function moveRoad(xml,id,transform={}){
 const {span,text,road}=sourceRoad(xml,id);
 const {x=0,y=0,z=0,rotation=0,blendLength=20}=transform;
 if(![x,y,z,rotation,blendLength].every(Number.isFinite)||Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>10000||Math.abs(rotation)>360||blendLength<1||blendLength>1000)throw Error('位移需在 ±10000 米内，旋转在 ±360 度内，接缝过渡为 1–1000 米');
 if(Math.hypot(x,y,z,rotation)<1e-9)throw Error('请输入位移或旋转');
 const attached=[road.links.some(l=>l.type==='predecessor'),road.links.some(l=>l.type==='successor')];
 // Reverse-only links also constrain the selected endpoint.
 for(const s of spans(xml,n=>n.path.length===2&&n.name==='road'))for(const l of children(child(parseXml(xml.slice(s.start,s.end)),'link'),'predecessor').concat(children(child(parseXml(xml.slice(s.start,s.end)),'link'),'successor'))){if(l.attributes.elementType==='road'&&l.attributes.elementId===id){const end=l.attributes.contactPoint;if(!['start','end'].includes(end))throw Error('相邻道路缺少明确接点');attached[end==='start'?0:1]=true;}}
 const mid=pointOnRoad(road,road.length/2),angle=rotation*Math.PI/180,c=Math.cos(angle),sn=Math.sin(angle);
 const moved=p=>({x:mid.x+(p.x-mid.x)*c-(p.y-mid.y)*sn+x,y:mid.y+(p.x-mid.x)*sn+(p.y-mid.y)*c+y,z:p.z+z});
 let result;
 if(!attached.some(Boolean)){
  // A free road keeps its exact geometry types and stationing under a rigid transform.
  const edits=[];
  for(const n of spans(text,n=>n.name==='geometry'&&n.path.includes('planView')||n.name==='elevation'&&n.path.includes('elevationProfile'))){
   const a=n.attributes,head=text.slice(n.start).match(/^<(?:[^>"']|"[^"]*"|'[^']*')*>/)[0];let replacement=head;
   const q=n.name==='geometry'?moved({x:Number(a.x),y:Number(a.y),z:0}):null,values=q?{x:q.x,y:q.y,hdg:Number(a.hdg)+angle}:{a:Number(a.a)+z};
   for(const [key,value]of Object.entries(values))replacement=replacement.replace(new RegExp('('+key+'\\s*=\\s*)["\'][^"\']*["\']'),(_,prefix)=>prefix+'"'+value+'"');
   edits.push({start:n.start,end:n.start+head.length,replacement});
  }
  let updated=text;for(const e of edits.sort((a,b)=>b.start-a.start))updated=updated.slice(0,e.start)+e.replacement+updated.slice(e.end);
  if(!road.elevation.length)updated=updated.replace('</planView>',`</planView><elevationProfile><elevation s="0" a="${z}" b="0" c="0" d="0"/></elevationProfile>`);
  result={xml:xml.slice(0,span.start)+updated+xml.slice(span.end),id,optimized:true,affected:[id],catalog:[{id,name:road.name}]};
 }else{
  const zone=Math.min(blendLength,road.length/3),smooth=t=>t*t*(3-2*t);
  const stations=[...new Set([...Array.from({length:57},(_,i)=>road.length*i/56),zone/3,zone*2/3,zone,road.length-zone,road.length-zone*2/3,road.length-zone/3])].sort((a,b)=>a-b).filter((v,i,all)=>i===0||v-all[i-1]>.06);
  if(stations.at(-1)!==road.length)stations[stations.length-1]=road.length;
  const points=stations.map(s=>{const p=pointOnRoad(road,s);return {x:p.x,y:p.y,z:profileValue(road.elevation,s)};});
  for(let i=0;i<points.length;i++){const p=points[i],s=stations[i],weight=Math.min(attached[0]?smooth(Math.min(1,s/zone)):1,attached[1]?smooth(Math.min(1,(road.length-s)/zone)):1),q=moved(p);for(const axis of ['x','y','z'])p[axis]+=(q[axis]-p[axis])*weight;}
  result=editSingleRoadShape(xml,id,points,attached.map(v=>v?0:angle));
 }
 result.report=[`移动道路 ${id}：X ${x} m，Y ${y} m，Z ${z} m，旋转 ${rotation}°；相邻道路保持不动`,attached.some(Boolean)?'已连接端点保持原位和切向，所选道路端部拟合过渡到移动后的主体；里程属性按长度比例同步。请复核大位移后的弯曲和坡度。':'未连接道路按中心刚性平移/旋转，保留原始几何类型。'];return result;
}
