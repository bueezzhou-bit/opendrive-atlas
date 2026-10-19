import {pointOnRoad} from './geometry.js';
import {routeSpeedAt} from './route-speed.js';
import {profileValue,surfacePoint,parseViewerRoad} from './viewer-map.js';
import {children,parseXml,xmlEscape} from './xml-lite.js';
import {roadShapePoints,editSingleRoadShape} from './viewer-shape.js';
import {furnitureKind} from './road-furniture.js';
const routableTypes=new Set(['driving','entry','exit','onRamp','offRamp','connectingRamp']);
const key=(r,i,l)=>JSON.stringify([r,i,l]);
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
export function laneCenter(road,index,id,s){
 const section=road.sections[index],offset=profileValue(road.offsets,s),sign=Math.sign(id);let t=offset;
 for(const lane of section.lanes.filter(l=>Math.sign(l.id)===sign).sort((a,b)=>Math.abs(a.id)-Math.abs(b.id))){const w=lane.widths.length?Math.max(0,profileValue(lane.widths,s-section.s,'sOffset')):Math.max(0,Math.abs(profileValue(lane.borders,s-section.s,'sOffset'))-Math.abs(t-offset));if(lane.id===id){const point=surfacePoint(road,s,t+sign*w/2),height=lane.heights?.findLast(h=>Number(h.sOffset)<=s-section.s);if(height)point[1]+=(Number(height.inner||0)+Number(height.outer||0))/2;return point;}t+=sign*w;}
 throw Error('车道不存在');
}
// Semantic fingerprints reject a repair request after its source topology or shape changed.
function semanticFingerprint(value){
 const text=JSON.stringify(value);let a=2166136261,b=5381;for(let i=0;i<text.length;i++){a=Math.imul(a^text.charCodeAt(i),16777619);b=Math.imul(b,33)^text.charCodeAt(i);}return (a>>>0).toString(16)+':'+(b>>>0).toString(16);
}
export const routeRoadFingerprint=road=>semanticFingerprint([road.id,road.length,road.junction,road.rule,road.links,road.sections,road.geometrySegments,road.offsets,road.elevation,road.bank]);
export const routeJunctionFingerprint=junction=>semanticFingerprint(junction);
function basicRepairability(item){
 const unsupported={'open-port':'未连接端口可能是地图边界，不自动推测新连接','direction':'该 direction 语义需要人工核对，不能自动改变行驶方向','missing-road':'源道路缺失，不能凭空重建道路','missing-junction':'源路口缺失，不能凭空重建路口','junction-missing-road':'路口引用的道路缺失，不能凭空重建道路','junction-input':'路口入口车道或方向无效，需人工核对原始映射','junction-direction':'路口出口方向冲突，需人工核对原始映射'};
 if(item.code==='junction-input'&&item.sourceLaneType&&!routableTypes.has(item.sourceLaneType))return {available:false,reason:`路口入口车道 ${item.laneId} 为 ${item.sourceLaneType}，不是机动车行驶车道；请核对原始路口映射，不能自动改类型`};
 if(unsupported[item.code??item.kind])return {available:false,reason:unsupported[item.code??item.kind]};
 if(item.code==='gap'){
  if(item.roadId===item.targetRoadId)return {available:false,reason:'同一道路车道段接缝需要调整断面，不能移动整条道路消除'};
  if(!(item.gap>0.5&&item.gap<=5)||Math.abs((item.position?.[1]??0)-(item.targetPosition?.[1]??0))>.3)return {available:false,reason:'接缝超过自动修复范围（5 米或高差 0.3 米），需人工调整以保护分层关系'};
  return {available:true,label:'修复',reason:'仅在已明确连接、同层且各车道接缝一致时平滑修正端点'};
 }
 if(['lane-reciprocal','road-reciprocal','missing-lane','missing-mapping','lane-direction','contact-point','junction-contact','junction-port'].includes(item.code))return {available:true,label:'修复',reason:'依据原始目标、互逆引用及唯一同层端点校验后修复；存在歧义将拒绝'};
 return {available:false,reason:'该问题缺少可确定的修复依据，请使用连接或控制点编辑核对'};
}
const requireRepair=(value,message)=>{if(!value)throw Error(message);};
const repairHeading=(n,entry=false)=>pointOnRoad(n.road,entry?n.start:n.end).heading+(n.dir<0?Math.PI:0);
export function routeRepairAligned(a,b,maxGap=.5){return distance(a.last,b.first)<=maxGap&&Math.abs(a.last[1]-b.first[1])<=.3&&Math.cos(repairHeading(a)-repairHeading(b,true))>.98;}
export function routeRepairReferenceCompatible(graph,n,side,wanted){
 const links=n.lane.links.filter(l=>l.type===side);if(links.length>1)return false;if(!links.length||Number(links[0].id)===wanted)return true;
 const section=side==='successor'?n.index+1:n.index-1;if(section>=0&&section<n.road.sections.length)return !graph.nodes.has(key(n.road.id,section,Number(links[0].id)));
 const roads=n.road.links.filter(l=>l.type===side&&l.elementType==='road');if(roads.length!==1)return false;const road=graph.byRoad.get(roads[0].elementId);return Boolean(road)&&!graph.nodes.has(key(road.id,roads[0].contactPoint==='start'?0:road.sections.length-1,Number(links[0].id)));
}
function repairCandidates(graph,d,a,{endpoints=false}={}){
 const target=graph.byRoad.get(d.targetRoadId);requireRepair(target,'目标道路已不存在，不能自动补建');
 const indexes=endpoints?[...new Set([0,target.sections.length-1])]:[d.targetSection],candidates=[];
 for(const index of indexes)for(const lane of target.sections[index]?.lanes??[]){const b=graph.nodes.get(key(target.id,index,lane.id));if(!b)continue;const side=b.dir>0?'predecessor':'successor';if(endpoints?b.start!==0&&b.start!==b.road.length:d.targetSide&&side!==d.targetSide)continue;candidates.push(b);}
 return candidates;
}
function chooseRepairTarget(graph,d,a,options){
 const all=repairCandidates(graph,d,a,options);let candidates=all.filter(b=>routeRepairAligned(a,b)&&routeRepairReferenceCompatible(graph,b,b.dir>0?'predecessor':'successor',a.lane.id)),reverse=candidates.filter(b=>b.lane.links.some(l=>l.type===(b.dir>0?'predecessor':'successor')&&Number(l.id)===a.lane.id));if(reverse.length)candidates=reverse;
 if(candidates.length!==1){const nearest=all.reduce((best,n)=>!best||distance(a.last,n.first)<distance(a.last,best.first)?n:best,null);requireRepair(false,candidates.length?'存在多个合法目标车道，不能自动决定映射':nearest?`目标最近机动车道 ${nearest.lane.id} 相距 ${distance(a.last,nearest.first).toFixed(2)} 米，未找到唯一、同层、同向且贴合的目标车道；不会覆盖其他有效映射`:'未找到唯一、同层、同向且贴合的目标车道');}return candidates[0];
}
function repairRoadBacklinkAllowed(a,b){
 if(a.road.id===b.road.id)return;const links=b.road.links.filter(l=>l.type===(b.dir>0?'predecessor':'successor'));requireRepair(links.length<=1,'目标道路端口存在多个连接');if(links[0]?.elementType==='junction'&&links[0].elementId===a.road.junction&&a.road.junction!=='-1')return;if(links.length)requireRepair(links[0].elementType==='road'&&links[0].elementId===a.road.id,'目标道路端口已连接其他道路或路口，不能覆盖');
}
const repairShapes=new WeakMap();
function shapeReferenceXml(road){
 const attributes=a=>Object.entries(a).filter(([,v])=>v!==undefined).map(([k,v])=>`${k}="${xmlEscape(v)}"`).join(' '),fields={line:[],arc:['curvature'],spiral:['curvStart','curvEnd'],poly3:['a','b','c','d'],paramPoly3:['aU','bU','cU','dU','aV','bV','cV','dV','pRange']};
 const geometry=road.geometrySegments.map(g=>{requireRepair(fields[g.type],'该几何类型不能安全拟合');return `<geometry ${attributes(Object.fromEntries(['s','x','y','hdg','length'].map(k=>[k,g[k]])))}><${g.type} ${attributes(Object.fromEntries(fields[g.type].map(k=>[k,g[k]])))}/></geometry>`;}).join('');
 return `<OpenDRIVE><road id="${xmlEscape(road.id)}" length="${road.length}" junction="-1"><planView>${geometry}</planView><elevationProfile>${road.elevation.map(e=>`<elevation ${attributes(e)}/>`).join('')}</elevationProfile><lanes/></road></OpenDRIVE>`;
}
function prepareGapShape(graph,a,b,delta){
 const road=a.road;requireRepair(road.length>=10&&road.length<=2000&&distance(a.last,b.first)<=road.length*.1,'接缝修复需 10–2000 米路段，且位移不超过路长的 10%；请使用控制点编辑较短或较大的变形');
 let cache=repairShapes.get(graph);if(!cache){cache=new Map();repairShapes.set(graph,cache);}const cacheKey=JSON.stringify([road.id,a.end,delta]);if(cache.has(cacheKey))return cache.get(cacheKey);
 // Reuse the same fitter in preflight and application; only reference geometry/elevation is needed to plan its output.
 const reference=shapeReferenceXml(road),count=Math.min(65,Math.max(9,Math.ceil(road.length/5)+1)),points=roadShapePoints(reference,road.id,count),start=a.end===0,blend=Math.min(road.length*.45,Math.max(20,distance(a.last,b.first)*12));
 for(let i=0;i<points.length;i++){const station=road.length*i/(points.length-1),remaining=start?station:road.length-station,t=Math.max(0,1-remaining/blend),weight=t*t*t*(10+t*(-15+6*t));points[i].x+=delta[0]*weight;points[i].y-=delta[2]*weight;points[i].z+=delta[1]*weight;}
 const fitted=editSingleRoadShape(reference,road.id,points),updated=parseViewerRoad(children(parseXml(fitted.xml),'road')[0]),scale=updated.length/road.length;requireRepair(Math.abs(scale-1)<.1,'端点修复改变道路长度过大，已拒绝修改');
 const far=start?road.length:0,q=pointOnRoad(updated,far*scale),p=pointOnRoad(road,far);requireRepair(Math.hypot(p.x-q.x,p.y-q.y)<1e-5&&Math.abs(profileValue(road.elevation,far)-profileValue(updated.elevation,far*scale))<1e-5&&Math.cos(p.heading-q.heading)>1-1e-10,'拟合无法保留远端的位置、方向或高程');
 // Protect the remaining surveyed curve and deck. Compare spatially, since the fitter reparameterizes station lengths.
 const samples=Math.min(256,Math.max(32,Math.ceil(road.length/4))),window=Math.abs(updated.length-road.length)+road.length/(points.length-1)*3+5;
 for(let i=0;i<=samples;i++){
  const station=road.length*i/samples,original=pointOnRoad(road,station),expected=station*scale;let lo=Math.max(0,expected-window),hi=Math.min(updated.length,expected+window);
  const gap=s=>{const v=pointOnRoad(updated,s);return Math.hypot(original.x-v.x,original.y-v.y);};for(let k=0;k<24;k++){const u=lo+(hi-lo)/3,v=hi-(hi-lo)/3;if(gap(u)<gap(v))hi=v;else lo=u;}const nearest=(lo+hi)/2,changed=pointOnRoad(updated,nearest),outside=(start?station:road.length-station)>=blend;
  requireRepair(Math.cos(original.heading-changed.heading)>.94,'曲线拟合会产生过大的局部方向变化，请使用控制点编辑');requireRepair(gap(nearest)<(outside ? .08:Math.hypot(delta[0],delta[2])+.1)&&Math.abs(profileValue(updated.elevation,nearest)-profileValue(road.elevation,station))<(outside ? .03:Math.abs(delta[1])+.05),'拟合偏离原有曲线或高程过大，请使用控制点编辑');
 }
 const shape={points,length:updated.length};cache.set(cacheKey,shape);return shape;
}
// Pure preflight is shared by list eligibility and execution; no map parsing or mutation per row.
export function planRouteIssueRepair(graph,d){
 const basic=basicRepairability(d);requireRepair(basic.available,basic.reason);
 if(d.code==='junction-contact'||d.code==='junction-port'){
  const junction=graph.byJunction?.get(d.junctionId),connections=children(junction,'connection').filter(c=>c.attributes.id===d.connectionId);requireRepair(connections.length===1,'路口连接 ID 缺失或重复');const c=connections[0],mappings=children(c,'laneLink'),target=graph.byRoad.get(d.targetRoadId);requireRepair(target&&mappings.length,'路口目标道路或车道映射缺失');const pairs=[];
  for(const mapping of mappings){const sources=[];const road=graph.byRoad.get(d.roadId);for(const index of [...new Set([0,road.sections.length-1])]){const n=graph.nodes.get(key(road.id,index,Number(mapping.attributes.from)));if(n&&(n.end===0||n.end===road.length))sources.push(n);}
   for(const a of sources)for(const b of repairCandidates(graph,{...d,targetSection:c.attributes.contactPoint==='start'?0:target.sections.length-1},a,{endpoints:d.code==='junction-contact'}))if(b.lane.id===Number(mapping.attributes.to)&&routeRepairAligned(a,b)&&routeRepairReferenceCompatible(graph,b,b.dir>0?'predecessor':'successor',a.lane.id))pairs.push([a,b]);
  }
  const ends=new Set(pairs.map(([a,b])=>JSON.stringify([a.end===0?'predecessor':'successor',b.start===0?'start':'end'])));requireRepair(ends.size===1&&pairs.length===mappings.length,'路口端点或车道映射不唯一，不能自动修复');const [a,b]=pairs[0];if(d.code==='junction-port')requireRepair(!a.road.links.some(l=>l.type===(a.end===0?'predecessor':'successor')),'入口端口已连接其他对象，不能覆盖');return {a,b};
 }
 const a=graph.nodes.get(key(d.roadId,d.section,d.laneId));requireRepair(a,'源车道已不存在或不支持行驶，请重新检查');
 const named=graph.byRoad.get(d.targetRoadId)?.sections[d.targetSection]?.lanes.find(l=>l.id===d.targetLaneId);if(d.code==='missing-lane'&&named&&!routableTypes.has(named.type))requireRepair(false,`目标车道 ${named.id} 为 ${named.type}，不是机动车行驶车道；不能自动改类型或改接相邻车道`);
 let b;if(['lane-reciprocal','road-reciprocal','gap'].includes(d.code)){b=graph.nodes.get(key(d.targetRoadId,d.targetSection,d.targetLaneId));requireRepair(b,'目标车道已不存在');}else {if(d.code==='contact-point')requireRepair(d.elementType==='road','不支持自动改写非道路端口类型');b=chooseRepairTarget(graph,d,a,{endpoints:d.code==='contact-point'});}
 if(d.code==='gap'){
  const widths=[a.lane.widths.length?Math.max(0,profileValue(a.lane.widths,a.end-a.lo,'sOffset')):null,b.lane.widths.length?Math.max(0,profileValue(b.lane.widths,b.start-b.lo,'sOffset')):null];requireRepair(!widths.some(w=>w!==null&&w<.1),'源或目标车道端点接近零宽，涉及渐变分合流；请核对断面和映射，不能移动整条道路消除中心线差');requireRepair(routeRepairAligned(a,b,5),'接缝方向或高程不满足同层小范围修复条件');
  const delta=b.first.map((v,i)=>v-a.last[i]);for(const item of graph.diagnostics)if(item.roadId===a.road.id&&item.s===a.end&&item.targetPosition)requireRepair(distance(item.targetPosition.map((v,i)=>v-item.position[i]),delta)<.08,'同一端口的车道要求不同位移，需先核对车道映射');const boundary=a.end===0?0:a.road.sections.length-1;for(const lane of a.road.sections[boundary].lanes){const n=graph.nodes.get(key(a.road.id,boundary,lane.id));if(!n)continue;if(n.end===a.end)for(const edge of n.edges)requireRepair(distance(n.last.map((v,i)=>v+delta[i]),graph.nodes.get(edge.id).first)<=.5,'端点修复会破坏同一端口的现有有效连接');if(n.start===a.end)for(const id of graph.incoming.get(n.id)??[])requireRepair(distance(graph.nodes.get(id).last,n.first.map((v,i)=>v+delta[i]))<=.5,'端点修复会破坏同一端口的现有有效连接');}return {a,b,shape:prepareGapShape(graph,a,b,delta)};
 }
 requireRepair(routeRepairAligned(a,b),'已指定车道的方向、高差或接缝不连续，请先人工调整几何');requireRepair(a.lane.links.filter(l=>l.type===(a.dir>0?'successor':'predecessor')).length<=1,'源车道有多个现存映射，不能自动覆盖分合流');requireRepair(routeRepairReferenceCompatible(graph,b,b.dir>0?'predecessor':'successor',a.lane.id),'目标车道已明确连接其他有效车道，不能覆盖');if(!d.junctionId)repairRoadBacklinkAllowed(a,b);return {a,b};
}
export function routeIssueRepairability(item,graph=null){
 const basic=basicRepairability(item);if(!basic.available)return basic;if(!graph)return item.repair??basic;try{planRouteIssueRepair(graph,item);return basic;}catch(error){return {available:false,reason:error.message};}
}
export function buildRouteGraph(roads,junctions=[]){
 const byRoad=new Map(),nodes=new Map(),issues=[],diagnostics=[],fingerprints=new Map();let issueCount=0,openCount=0;
 const fingerprint=id=>{if(!fingerprints.has(id)&&byRoad.has(id))fingerprints.set(id,routeRoadFingerprint(byRoad.get(id)));return fingerprints.get(id);};
 const exitSide=n=>n.dir>0?'successor':'predecessor',endpoint=(n,entry=false)=>({roadId:n.road.id,section:n.index,laneId:n.lane.id,side:entry?(n.dir>0?'predecessor':'successor'):exitSide(n),s:entry?n.start:n.end});
 const record=(ref,message,detail={})=>{const n=typeof ref==='object'?ref:null,roadId=n?.road.id??ref,road=n?.road??byRoad.get(roadId),s=n?.end??road?.length,position=n?.last??(road?surfacePoint(road,s,profileValue(road.offsets,s)):null);const item={id:diagnostics.length,roadId,message,severity:'error',kind:'connection',code:'connection',...(n?{laneId:n.lane.id,section:n.index,source:endpoint(n)}:{}),s,position,...detail};item.fingerprint=fingerprint(roadId);if(item.targetRoadId)item.targetFingerprint=fingerprint(item.targetRoadId);item.repair=routeIssueRepairability(item);return item;};
 const issue=(ref,message,detail)=>{issueCount++;const item=record(ref,message,detail);if(issues.length<200)issues.push(item);if(diagnostics.length<10000)diagnostics.push(item);};
 for(const road of roads){if(byRoad.has(road.id))throw Error('重复道路 ID：'+road.id);byRoad.set(road.id,road);
  for(const [index,section]of road.sections.entries())for(const lane of section.lanes){if(!routableTypes.has(lane.type)||!lane.id)continue;if(lane.direction&&lane.direction!=='standard'){issue(road.id,'暂不支持该车道 direction，已排除：'+lane.id,{laneId:lane.id,section:index,s:section.s,position:laneCenter(road,index,lane.id,section.s),kind:'direction',code:'direction'});continue;}const lo=section.s,hi=road.sections[index+1]?.s??road.length;if(!(hi>lo))continue;const dir=(road.rule==='LHT'?1:-1)*Math.sign(lane.id),id=key(road.id,index,lane.id),n={id,road,index,lane,lo,hi,dir,edges:[]};n.start=dir>0?lo:hi;n.end=dir>0?hi:lo;n.first=laneCenter(road,index,lane.id,n.start);n.last=laneCenter(road,index,lane.id,n.end);nodes.set(id,n);}
 }
 const targetDetail=(b,detail={})=>({...detail,targetRoadId:b.road.id,targetLaneId:b.lane.id,targetSection:b.index,target:endpoint(b,true),targetPosition:b.first});
 function connect(a,b,reciprocal=false,context={}){if(!b){issue(a,'连接引用了缺失或不可行驶的车道 '+(context.targetLaneId??a.lane.id),{...context,kind:'missing-lane',code:'missing-lane'});return;}if(reciprocal){const entry=b.dir>0?'predecessor':'successor';if(!b.road.links.some(l=>l.type===entry&&l.elementType==='junction'&&l.elementId===a.road.junction)&&!b.lane.links.some(l=>l.type===entry&&Number(l.id)===a.lane.id)){issue(a,'车道双向引用不一致，已阻断 '+a.lane.id+' → '+b.road.id+'/'+b.lane.id,targetDetail(b,{...context,code:'lane-reciprocal'}));return;}if(a.road.id!==b.road.id&&!b.road.links.some(l=>l.type===entry&&((l.elementType==='road'&&l.elementId===a.road.id&&l.contactPoint===(a.dir>0?'end':'start'))||(l.elementType==='junction'&&l.elementId===a.road.junction)))){issue(a,'道路双向引用不一致，已阻断',targetDetail(b,{...context,code:'road-reciprocal'}));return;}}const gap=distance(a.last,b.first);if(gap>.5){issue(a,`车道 ${a.lane.id} 至 ${b.road.id}/${b.lane.id} 接缝相距 ${gap.toFixed(2)} m，已阻断`,targetDetail(b,{...context,kind:'gap',code:'gap',gap}));return;}if(!a.edges.some(e=>e.id===b.id))a.edges.push({id:b.id,gap});}
 for(const n of nodes.values()){
  const side=exitSide(n),next=n.index+n.dir,laneLinks=n.lane.links.filter(l=>l.type===side);
  if(next>=0&&next<n.road.sections.length){const detail={targetRoadId:n.road.id,targetSection:next,targetSide:side==='successor'?'predecessor':'successor'};if(!laneLinks.length)issue(n,`车道 ${n.lane.id} 在车道段 ${n.index} 缺少 ${side}`,{...detail,code:'missing-mapping'});for(const link of laneLinks){const b=nodes.get(key(n.road.id,next,Number(link.id))),context={...detail,targetLaneId:Number(link.id)};if(b&&b.dir!==n.dir){issue(n,'车道段连接方向冲突',targetDetail(b,{...context,code:'lane-direction'}));continue;}connect(n,b,true,context);}continue;}
  for(const link of n.road.links.filter(l=>l.type===side)){
   if(link.elementType==='junction')continue;
   if(link.elementType!=='road'||!['start','end'].includes(link.contactPoint)){issue(n,'不支持或缺失道路 contactPoint，已阻断',{code:'contact-point',targetRoadId:link.elementId,elementType:link.elementType});continue;}
   const road=byRoad.get(link.elementId);if(!road){issue(n,'缺失连接道路 '+link.elementId,{kind:'missing-road',code:'missing-road',targetRoadId:link.elementId});continue;}
   const detail={targetRoadId:road.id,targetSection:link.contactPoint==='start'?0:road.sections.length-1,targetSide:link.contactPoint==='start'?'predecessor':'successor'};
   if(!laneLinks.length)issue(n,`车道 ${n.lane.id} 缺少跨道路车道映射`,{...detail,code:'missing-mapping'});
   for(const laneLink of laneLinks){const b=nodes.get(key(road.id,detail.targetSection,Number(laneLink.id))),context={...detail,targetLaneId:Number(laneLink.id)};if(b&&((link.contactPoint==='start')!==(b.dir>0))){issue(n,'道路车道连接逆行，已阻断',targetDetail(b,{...context,code:'lane-direction'}));continue;}connect(n,b,true,context);}
  }
 }
 for(const junction of junctions){const jid=junction.attributes.id,junctionFingerprint=routeJunctionFingerprint(junction);for(const c of children(junction,'connection')){
  const a=c.attributes,road=byRoad.get(a.incomingRoad),target=byRoad.get(a.connectingRoad??a.linkedRoad),context={junctionId:jid,connectionId:a.id,junctionFingerprint,targetRoadId:target?.id??a.connectingRoad??a.linkedRoad};if(!road||!target){issue(a.incomingRoad,'路口 '+jid+' 引用缺失道路',{...context,code:'junction-missing-road'});continue;}
  if(!['start','end'].includes(a.contactPoint)){issue(road.id,'路口 '+jid+' 缺少 contactPoint',{...context,code:'junction-contact'});continue;}
  const ends=road.links.filter(l=>l.elementType==='junction'&&l.elementId===jid);if(!ends.length){issue(road.id,'路口 '+jid+' 缺少道路端口引用',{...context,code:'junction-port'});continue;}
  for(const end of ends)for(const mapping of children(c,'laneLink')){const sourceIndex=end.type==='successor'?road.sections.length-1:0,targetIndex=a.contactPoint==='start'?0:target.sections.length-1,from=nodes.get(key(road.id,sourceIndex,Number(mapping.attributes.from))),to=nodes.get(key(target.id,targetIndex,Number(mapping.attributes.to))),rawFrom=road.sections[sourceIndex]?.lanes.find(l=>l.id===Number(mapping.attributes.from)),rawTo=target.sections[targetIndex]?.lanes.find(l=>l.id===Number(mapping.attributes.to));if(rawFrom&&rawTo&&!routableTypes.has(rawFrom.type)&&!routableTypes.has(rawTo.type))continue;const detail={...context,targetSection:a.contactPoint==='start'?0:target.sections.length-1,targetLaneId:Number(mapping.attributes.to),targetSide:a.contactPoint==='start'?'predecessor':'successor'};if(!from||exitSide(from)!==end.type){issue(from??road.id,rawFrom&&!routableTypes.has(rawFrom.type)?`路口入口车道 ${rawFrom.id} 类型为 ${rawFrom.type}，不是机动车行驶车道`:'路口入口车道或方向无效',{...detail,code:'junction-input',laneId:Number(mapping.attributes.from),section:sourceIndex,sourceLaneType:rawFrom?.type,targetLaneType:rawTo?.type,source:{roadId:road.id,section:sourceIndex,laneId:Number(mapping.attributes.from),side:end.type,s:end.type==='successor'?road.length:0},s:end.type==='successor'?road.length:0,position:rawFrom?laneCenter(road,sourceIndex,rawFrom.id,end.type==='successor'?road.length:0):surfacePoint(road,end.type==='successor'?road.length:0,profileValue(road.offsets,end.type==='successor'?road.length:0)),targetPosition:to?.first});continue;}if(to&&((a.contactPoint==='start')!==(to.dir>0))){issue(from,'路口出口车道方向冲突',targetDetail(to,{...detail,code:'junction-direction'}));continue;}connect(from,to,false,detail);}
 }}
 const knownJunctions=new Set(junctions.map(j=>j.attributes.id));for(const road of roads)for(const l of road.links)if(l.elementType==='junction'&&!knownJunctions.has(l.elementId))issue(road.id,'缺失路口 '+l.elementId,{s:l.type==='predecessor'?0:road.length,position:surfacePoint(road,l.type==='predecessor'?0:road.length,profileValue(road.offsets,l.type==='predecessor'?0:road.length)),kind:'missing-junction',code:'missing-junction',junctionId:l.elementId});
 // An open map boundary is useful to locate but is not evidence of a broken source link.
 const incoming=new Map();for(const n of nodes.values())for(const edge of n.edges){if(!incoming.has(edge.id))incoming.set(edge.id,[]);incoming.get(edge.id).push(n.id);}
 for(const n of nodes.values())for(const [side,s,position,port]of [[exitSide(n),n.end,n.last,'出口'],[n.dir>0?'predecessor':'successor',n.start,n.first,'入口']]){
  if((s!==0&&s!==n.road.length)||n.road.links.some(l=>l.type===side)||side===exitSide(n)&&n.edges.length||side!==exitSide(n)&&incoming.has(n.id))continue;
  openCount++;if(diagnostics.length<10000)diagnostics.push(record(n,`车道 ${n.lane.id} ${port}未连接（可能为地图边界）`,{kind:'open-port',code:'open-port',severity:'warning',s,position,port,source:{...endpoint(n),side,s}}));
 }
 const graph={nodes,byRoad,incoming,byJunction:new Map(junctions.map(j=>[j.attributes.id,j])),issues,issueCount,diagnostics,openCount,diagnosticsTruncated:issueCount+openCount>diagnostics.length};for(const item of diagnostics)item.repair=routeIssueRepairability(item,graph);return graph;
}
function samples(n,from=n.start,to=n.end,step=2){const count=Math.max(1,Math.ceil(Math.abs(to-from)/step)),out=[];for(let i=0;i<=count;i++){const s=from+(to-from)*i/count;out.push({roadId:n.road.id,laneId:n.lane.id,section:n.index,s,position:laneCenter(n.road,n.index,n.lane.id,s)});}return out;}
function length(n,from=n.start,to=n.end){const p=samples(n,from,to,3);return p.slice(1).reduce((sum,v,i)=>sum+distance(p[i].position,v.position),0);}
export function snapRoutePoint(graph,roadId,position){
 if(!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite))throw Error('无效的点坐标');
 let best=null;const road=graph.byRoad.get(roadId);if(!road)throw Error('道路已不存在，请重新选点');
 for(let i=0;i<road.sections.length;i++)for(const l of road.sections[i].lanes){const n=graph.nodes.get(key(roadId,i,l.id));if(!n)continue;const count=Math.max(1,Math.ceil((n.hi-n.lo)/4));let sBest=n.lo,dBest=Infinity;for(let j=0;j<=count;j++){const s=n.lo+(n.hi-n.lo)*j/count,d=distance(position,laneCenter(road,i,l.id,s));if(d<dBest){dBest=d;sBest=s;}}
 let lo=Math.max(n.lo,sBest-4),hi=Math.min(n.hi,sBest+4);for(let k=0;k<24;k++){const a=lo+(hi-lo)/3,b=hi-(hi-lo)/3;if(distance(position,laneCenter(road,i,l.id,a))<distance(position,laneCenter(road,i,l.id,b)))hi=b;else lo=a;}const s=(lo+hi)/2,p=laneCenter(road,i,l.id,s),d=distance(position,p);if(!best||d<best.distance)best={node:n.id,roadId,laneId:l.id,section:i,s,position:p,distance:d};
 }if(!best)throw Error('该道路没有可规划的机动车行驶车道');return best;
}
class Heap{items=[];push(item){const a=this.items;a.push(item);let i=a.length-1;while(i){const p=(i-1)>>1;if(a[p][0]<=item[0])break;a[i]=a[p];i=p;}a[i]=item;}pop(){const a=this.items,first=a[0],last=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let c=i*2+1;if(c+1<a.length&&a[c+1][0]<a[c][0])c++;if(a[c][0]>=last[0])break;a[i]=a[c];i=c;}a[i]=last;}return first;}}
// Lane-change candidates advance at least 20 m; never jump sideways at a road port.
function changeAllowed(a,b,from,to){
 if(a.road.junction!=='-1'||a.dir!==b.dir||Math.sign(a.lane.id)!==Math.sign(b.lane.id)||Math.abs(a.lane.id-b.lane.id)!==1)return false;
 const inner=Math.abs(a.lane.id)<Math.abs(b.lane.id)?a:b,lo=Math.min(from,to),hi=Math.max(from,to),marks=inner.lane.marks||[];
 const stations=[lo,hi,...marks.map(m=>a.lo+Number(m.sOffset)).filter(v=>v>lo&&v<hi)];
 for(const station of stations){const mark=marks.findLast(m=>Number(m.sOffset)<=station-a.lo+1e-8),permission=mark?.laneChange??'both';
  if(permission==='none'||permission==='increase'&&b.lane.id<a.lane.id||permission==='decrease'&&b.lane.id>a.lane.id)return false;
  // Unspecified mixed/solid markings are conservative; explicit laneChange is authoritative.
  if(!mark?.laneChange&&mark?.type?.includes('solid'))return false;
 }
 for(let t=0;t<=1;t+=.1)for(const n of [a,b])if(n.lane.widths.length&&profileValue(n.lane.widths,from+(to-from)*t-n.lo,'sOffset')<.5)return false;
 return true;
}
function partSamples(part,step=.75){
 const points=samples(part.n,part.from,part.to,step);if(!part.target)return points;
 return points.map((p,i)=>{const t=i/(points.length-1),blend=t*t*t*(10+t*(-15+6*t)),q=laneCenter(part.target.road,part.target.index,part.target.lane.id,p.s);return {...p,transition:true,toLaneId:part.target.lane.id,position:p.position.map((v,j)=>v+(q[j]-v)*blend)};});
}
function leg(graph,start,end){
 const a=graph.nodes.get(start.node),b=graph.nodes.get(end.node);if(!a||!b)throw Error('选点已过期，请重新选点');
 const grids=new Map(),states=new Map(),costs=new Map(),previous=new Map(),heap=new Heap();
 function grid(n){const id=key(n.road.id,n.index,n.dir);if(!grids.has(id)){const values=[n.lo,n.hi];for(let s=n.lo+10;s<n.hi;s+=10)values.push(s);for(const p of [start,end])if(p.roadId===n.road.id&&p.section===n.index)values.push(p.s);grids.set(id,[...new Set(values)].sort((x,y)=>(x-y)*n.dir));}return grids.get(id);}
 function state(n,s){const id=JSON.stringify([n.id,s]);if(!states.has(id))states.set(id,{n,s});return id;}
 const first=state(a,start.s),last=state(b,end.s);costs.set(first,0);heap.push([0,first]);
 function relax(id,n,s,cost,part){const next=state(n,s);if(cost<(costs.get(next)??Infinity)-1e-8){costs.set(next,cost);previous.set(next,{id,part});heap.push([cost,next]);}}
 while(heap.items.length){const [cost,id]=heap.pop();if(cost!==costs.get(id))continue;if(id===last){const result=[];let cursor=id;while(cursor!==first){const entry=previous.get(cursor);if(entry.part)result.push(entry.part);cursor=entry.id;}result.reverse();const merged=[];for(const p of result){const prev=merged.at(-1);if(prev&&!prev.target&&!p.target&&prev.n===p.n&&Math.abs(prev.to-p.from)<1e-7)prev.to=p.to;else merged.push({...p});}return merged;}
  if(states.size>1000000)throw Error('规划搜索范围过大，请增加途经点缩小范围');
  const {n,s}=states.get(id),stations=grid(n),next=stations.find(v=>(v-s)*n.dir>1e-7);
  if(next!==undefined){relax(id,n,next,cost+length(n,s,next),{n,from:s,to:next});
   const targetStation=stations.find(v=>(v-s)*n.dir>=20-1e-7);
   if(targetStation!==undefined)for(const laneId of [n.lane.id-1,n.lane.id+1]){const target=graph.nodes.get(key(n.road.id,n.index,laneId));if(!target||!changeAllowed(n,target,s,targetStation))continue;const part={n,target,from:s,to:targetStation},p=partSamples(part,2),d=p.slice(1).reduce((sum,v,i)=>sum+distance(p[i].position,v.position),0);relax(id,target,targetStation,cost+d,part);}
  }else for(const e of n.edges){const target=graph.nodes.get(e.id);if(target)relax(id,target,target.start,cost+e.gap,null);}
 }
 throw Error(`无可行路线：${start.roadId}/${start.laneId} → ${end.roadId}/${end.laneId}。请检查方向、换道空间、标线、车道连接及接缝；不会跨越断路。`);
}
function simplify(points,tolerance=.08){if(points.length<=2)return points;const keep=new Set([0,points.length-1]),stack=[[0,points.length-1]];while(stack.length){const [a,b]=stack.pop(),p=points[a].position,q=points[b].position,v=q.map((x,i)=>x-p[i]),vv=v.reduce((s,x)=>s+x*x,0);let max=tolerance,index=-1;for(let i=a+1;i<b;i++){const r=points[i].position,t=vv?Math.max(0,Math.min(1,r.reduce((s,x,j)=>s+(x-p[j])*v[j],0)/vv)):0,d=distance(r,p.map((x,j)=>x+t*v[j]));if(d>max){max=d;index=i;}}if(index>=0){keep.add(index);stack.push([a,index],[index,b]);}}return [...keep].sort((a,b)=>a-b).map(i=>points[i]);}
export function planRoute(graph,stops){
 if(!Array.isArray(stops)||stops.length<2||stops.length>22)throw Error('需要起终点，最多 20 个途经点');const dense=[],waypoints=[],segments=[],laneChanges=[];let total=0;
 for(let i=1;i<stops.length;i++){const parts=leg(graph,stops[i-1],stops[i]);for(const part of parts){const p=partSamples(part);if(dense.length+p.length>300000)throw Error('路线过长，请缩短规划范围');for(const point of p){if(dense.length)total+=distance(dense.at(-1).position,point.position);point.distance=total;const limit=routeSpeedAt(part.n.road,part.n.index,part.n.lane.id,point.s,part.n.dir),other=part.target?routeSpeedAt(part.target.road,part.target.index,part.target.lane.id,point.s,part.target.dir):limit;point.bank=part.n.dir*profileValue(part.n.road.bank,point.s);point.speedLimitKmh=Math.min(limit.kmh,other.kmh);point.speedSource=other.kmh<limit.kmh?other.source:limit.source;dense.push(point);}if(part.target){const entry=samples(part.n,part.from,part.from)[0],exit=samples(part.target,part.to,part.to)[0];waypoints.push(entry,exit);laneChanges.push({roadId:part.n.road.id,section:part.n.index,fromLaneId:part.n.lane.id,toLaneId:part.target.lane.id,from:part.from,to:part.to});}else waypoints.push(...simplify(p));segments.push({roadId:part.n.road.id,laneId:part.n.lane.id,from:part.from,to:part.to,...(part.target?{toLaneId:part.target.lane.id,type:'lane-change'}:{})});}}
 if(total<.1)throw Error('起终点距离过近');const speedLimits=[];for(const p of dense){const prev=speedLimits.at(-1);if(prev&&prev.roadId===p.roadId&&prev.laneId===p.laneId&&prev.kmh===p.speedLimitKmh&&prev.source===p.speedSource)prev.toDistance=p.distance;else speedLimits.push({roadId:p.roadId,laneId:p.laneId,fromDistance:p.distance,toDistance:p.distance,kmh:p.speedLimitKmh,source:p.speedSource});}const routeRoads=new Set(segments.map(p=>p.roadId)),signalHeads=[];for(const id of routeRoads){const road=graph.byRoad.get(id);for(const o of road.trafficSignals??[...road.signals,...road.objects].filter(o=>furnitureKind(o)==='light')){const p=pointOnRoad(road,Number(o.s),Number(o.t));signalHeads.push({...o,roadId:id,position:[p.x,profileValue(road.elevation,Number(o.s))+Number(o.zOffset??0),-p.y],heading:p.heading+Number(o.hOffset??o.hdg??0)+(o.kind==='signal'&&o.orientation==='+'?Math.PI:0)});}}return {distance:total,dense,waypoints,segments,laneChanges,speedLimits,signalHeads};
}
