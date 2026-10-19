import {parseXml,child,children,xmlEscape as esc} from './xml-lite.js';
import {spans} from './viewer-delete.js';
import {parseViewerRoad,profileValue,surfacePoint,sampleViewerRoad} from './viewer-map.js';
import {pointOnRoad} from './geometry.js';
import {blend,connectorGeometry} from './connection-geometry.js';
const attrs=a=>Object.entries(a).map(([k,v])=>`${k}="${esc(v)}"`).join(' ');
const tag=(name,a={},content='')=>`<${name} ${attrs(a)}>${content}</${name}>`;
const serialize=n=>tag(n.name,n.attributes,esc(n.text??'')+(n.children??[]).map(serialize).join(''));
function catalog(xml){return spans(xml,n=>n.path.length===2).map(span=>({...span,raw:xml.slice(span.start,span.end)}));}
function roadMap(top){return new Map(top.filter(n=>n.name==='road').map(n=>[n.attributes.id,{...n,node:parseXml(n.raw),road:parseViewerRoad(parseXml(n.raw))}]));}
function replace(xml,edits){for(const e of edits.sort((a,b)=>b.start-a.start))xml=xml.slice(0,e.start)+e.text+xml.slice(e.end);return xml;}
function patchContainer(raw,name,text){const s=spans(raw,n=>n.path.length===2&&n.name===name)[0];if(!s)throw Error(`缺少 ${name}`);return raw.slice(0,s.start)+text+raw.slice(s.end);}
const boundary=(road,end)=>road.sections[end==='end'?road.sections.length-1:0];
const width=(road,lane,end)=>profileValue(lane.widths,end==='end'?road.length-boundary(road,end).s:0,'sOffset');
const driving=(road,end)=>boundary(road,end).lanes.filter(l=>l.type==='driving'&&l.id);
function neighbor(entry,type,map){
 const link=entry.road.links.find(l=>l.type===type);if(!link){const target=type==='predecessor'?'start':'end',candidates=[];for(const other of map.values())for(const back of other.road.links)if(back.elementType==='road'&&back.elementId===entry.road.id&&back.contactPoint===target)candidates.push({road:other.road,end:back.type==='predecessor'?'start':'end'});return candidates.length===1?candidates[0]:null;}
 if(link.elementType==='road'){const other=map.get(link.elementId);return other?{road:other.road,end:link.contactPoint}:null;}
 const candidates=[];
 for(const c of map.values())if(c.road.junction===link.elementId){const a=c.road.links.find(l=>l.type==='predecessor'),b=c.road.links.find(l=>l.type==='successor');
  const opposite=a?.elementId===entry.road.id?b:b?.elementId===entry.road.id?a:null;
  const other=map.get(opposite?.elementId);if(!other||other.road.junction!=='-1')continue;
  const h=pointOnRoad(entry.road,type==='successor'?entry.road.length:0).heading,q=pointOnRoad(other.road,opposite.contactPoint==='end'?other.road.length:0).heading;
  if(Math.cos(h-q)>.98)candidates.push({road:other.road,end:opposite.contactPoint});
 }
 const unique=[...new Map(candidates.map(x=>[x.road.id,x])).values()];return unique.length===1?unique[0]:null;
}

/** Correct an unambiguous short lane-count bottleneck and smooth existing lane widths. */
export function optimizeViewerRoad(xml,id){
 const top=catalog(xml),map=roadMap(top),entry=map.get(id);if(!entry)throw Error('请选择有效道路');
 const r=entry.road;if(r.junction!=='-1')throw Error('路口连接段请切换至路口编辑进行优化');
 if(entry.node.attributes.rule==='LHT')throw Error('自动过渡暂不支持左侧通行');
 const a=neighbor(entry,'predecessor',map),b=neighbor(entry,'successor',map);
 if(!a||!b||a.road.id===b.road.id||a.end!=='end'||b.end!=='start')throw Error('无法确定唯一同向前后道路，不自动猜测车道数量；请先修复连接关系');
 const laneNodes=child(entry.node,'lanes'),section=structuredClone(child(laneNodes,'laneSection')),mappings=[];let changed=0;
 const source=(n,side,lane)=>{const sec=children(child(map.get(n.road.id).node,'lanes'),'laneSection').at(n.end==='end'?-1:0);return children(child(sec,side),'lane').find(l=>Number(l.attributes.id)===lane.id);};
 for(const [side,sign]of [['left',1],['right',-1]]){
  const lanes=n=>boundary(n.road,n.end).lanes.filter(l=>l.id*sign>0).sort((x,y)=>Math.abs(x.id)-Math.abs(y.id));
  const before=lanes(a),after=lanes(b),pairs=alignLaneTypes(before,after);
  if(pairs.length>24)throw Error('单侧车道总数超出自动过渡范围');
  let container=child(section,side);if(container)container.children=[];
  if(!container&&pairs.length){container={name:side,attributes:{},children:[]};section.children.push(container);}
  for(const [i,[pa,pb]]of pairs.entries()){
   if([pa,pb].some(l=>l&&!l.widths.length))throw Error('车道缺少 width 定义，无法自动过渡');
   const laneId=sign*(i+1),w0=pa?width(a.road,pa,a.end):0,w1=pb?width(b.road,pb,b.end):0;
   if(!Number.isFinite(w0+w1)||w0<0||w1<0)throw Error('车道宽度无效或使用未支持的 border 定义');
   const lane=structuredClone(source(pa?a:b,side,pa||pb));lane.attributes.id=String(laneId);
   // Boundary profiles cannot be reused at another station without reparameterization.
   lane.children=lane.children.filter(n=>!['link','width','border','roadMark','height','speed','access','material','rule'].includes(n.name));
   const link={name:'link',attributes:{},children:[]};
   for(const [type,n,l,offset]of [['predecessor',a,pa,0],['successor',b,pb,r.length/2]]){
    if(!l)continue;
    if(r.links.find(x=>x.type===type)?.elementType==='road')link.children.push({name:type,attributes:{id:l.id},children:[]});
    const node=source(n,side,l),station=n.end==='end'?n.road.length-boundary(n.road,n.end).s:0;
    for(const kind of ['roadMark','height','speed','access','material','rule']){const record=children(node,kind).filter(m=>Number(m.attributes.sOffset)<=station).at(-1);if(record){const copy=structuredClone(record);copy.attributes.sOffset=offset;lane.children.push(copy);}}
   }
   if(!children(lane,'roadMark').some(m=>Number(m.attributes.sOffset)===0))lane.children.unshift({name:'roadMark',attributes:{sOffset:0,type:'none'},children:[]});
   lane.children.unshift(link,{name:'width',attributes:{sOffset:0,...blend(w0,w1,r.length)},children:[]});
   lane.children.sort((a,b)=>(['link','width','roadMark','material','speed','access','height','rule'].indexOf(a.name)+1||99)-(['link','width','roadMark','material','speed','access','height','rule'].indexOf(b.name)+1||99));
   container.children.push(lane);mappings.push({side,laneId,pa,pb});changed++;
  }
 }
 if(!changed)throw Error('前后道路没有可用于过渡的车道');
 for(const [type,end]of [['predecessor','start'],['successor','end']])if(r.links.some(l=>l.type===type&&l.elementType==='junction')){
  const old=boundary(r,end).lanes.filter(l=>l.id),next=['left','right'].flatMap(side=>children(child(section,side),'lane'));
  if(old.length!==next.length||old.some(l=>!next.some(n=>Number(n.attributes.id)===l.id&&n.attributes.type===l.type)))throw Error('过渡将改变路口引用的车道编号，请先使用路口编辑确认车道映射');
 }

 section.attributes.s=0;section.children.sort((x,y)=>({left:0,center:1,right:2}[x.name]??3)-({left:0,center:1,right:2}[y.name]??3));
 laneNodes.children=laneNodes.children.filter(n=>!['laneOffset','laneSection'].includes(n.name));
 laneNodes.children.unshift({name:'laneOffset',attributes:{s:0,...blend(profileValue(a.road.offsets,a.road.length),profileValue(b.road.offsets,0),r.length)},children:[]},section);
 const edits=[];
 for(const [type,n,key]of [['predecessor',a,'pa'],['successor',b,'pb']])if(r.links.find(l=>l.type===type)?.elementType==='road'){
  const other=map.get(n.road.id),node=structuredClone(other.node),s=children(child(node,'lanes'),'laneSection').at(n.end==='end'?-1:0),kind=type==='predecessor'?'successor':'predecessor';
  for(const side of ['left','right'])for(const target of children(child(s,side),'lane')){
   let link=child(target,'link');if(link)link.children=link.children.filter(x=>x.name!==kind);
   const match=mappings.find(m=>m.side===side&&m[key]?.id===Number(target.attributes.id));if(!match)continue;
   if(!link){link={name:'link',attributes:{},children:[]};target.children.unshift(link);}link.children.push({name:kind,attributes:{id:match.laneId},children:[]});
  }
  edits.push({...other,text:patchContainer(other.raw,'lanes',serialize(child(node,'lanes')))});
 }
 edits.push({...entry,text:patchContainer(entry.raw,'lanes',serialize(laneNodes))});
 return {xml:replace(xml,edits),id,optimized:true,affected:[...new Set(edits.map(e=>e.attributes.id))],report:[`道路 ${id}：按前后断面生成 ${changed} 条车道/路肩/隔离带过渡`, '按内外顺序匹配相同车道类型，缺失车道渐入/渐出；标线分段继承。替换所选道路中间断面，请预览复核。'],catalog:[]};
}

// Sequence alignment keeps shoulders outside driving lanes even when counts change.
function alignLaneTypes(a,b){
 const dp=Array.from({length:a.length+1},()=>Array(b.length+1).fill(0));
 for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)dp[i][j]=a[i].type===b[j].type?1+dp[i+1][j+1]:Math.max(dp[i+1][j],dp[i][j+1]);
 const pairs=[];let i=0,j=0;
 while(i<a.length||j<b.length){if(i<a.length&&j<b.length&&a[i].type===b[j].type)pairs.push([a[i++],b[j++]]);else if(i<a.length&&(j===b.length||dp[i+1][j]>=dp[i][j+1]))pairs.push([a[i++],null]);else pairs.push([null,b[j++]]);}
 return pairs;
}

function lanePoint(r,end,id){
 const s=end==='end'?r.length:0,section=boundary(r,end),lane=section.lanes.find(l=>l.id===id&&l.type==='driving');if(!lane)return null;
 let t=profileValue(r.offsets,s);for(const l of section.lanes.filter(l=>l.id*id>0&&Math.abs(l.id)<Math.abs(id)))t+=Math.sign(id)*width(r,l,end);
 const w=width(r,lane,end);if(!Number.isFinite(w)||w<=.1)return null;t+=Math.sign(id)*w/2;const p=surfacePoint(r,s,t),heading=pointOnRoad(r,s).heading+(id>0?Math.PI:0);return {x:p[0],y:-p[2],z:p[1],heading,w};
}
function inferredConnector(id,junction,a,ae,ai,b,be,bi){
 const p=lanePoint(a,ae,ai),q=lanePoint(b,be,bi);if(!p||!q)throw Error('连接车道不存在');
 if(Math.hypot(p.x-q.x,p.y-q.y)<.1)throw Error('连接端点重合，需人工处理');
 if(Math.hypot(p.x-q.x,p.y-q.y)>1000)throw Error('连接间距超过自动优化的 1000 米范围，需人工检查');
 const g=connectorGeometry(p,q),w=blend(p.w,q.w,g.length),plan=g.segments.map(({type,...s})=>{const {s:at,x,y,hdg,length,...poly}=s;return tag('geometry',{s:at,x,y,hdg,length},tag('paramPoly3',poly));}).join('');
 return tag('road',{id,name:'优化连接',length:g.length,junction},tag('link',{},tag('predecessor',{elementType:'road',elementId:a.id,contactPoint:ae})+tag('successor',{elementType:'road',elementId:b.id,contactPoint:be}))+tag('planView',{},plan)+tag('elevationProfile',{},tag('elevation',{s:0,...blend(p.z,q.z,g.length)}))+tag('lanes',{},tag('laneOffset',{s:0,...Object.fromEntries(Object.entries(w).map(([k,v])=>[k,v/2]))})+tag('laneSection',{s:0},tag('center',{},tag('lane',{id:0,type:'none'}))+tag('right',{},tag('lane',{id:-1,type:'driving',level:'false'},tag('link',{},tag('predecessor',{id:ai})+tag('successor',{id:bi}))+tag('width',{sOffset:0,...w})+tag('roadMark',{sOffset:0,type:'none'})))))+tag('userData',{code:'openx.optimizedMovement',value:'Inferred from existing permitted movement; review required'}));
}

/** Build default lane movements for 3–12 selected common-junction approaches. */
export function createViewerJunctionMovements(xml,id,arms,vertexBudget=12000000){
 if(!/^[\w.-]{1,80}$/.test(id)||id==='-1')throw Error('路口 ID 需为字母、数字、下划线或短横线');
 if(!Array.isArray(arms)||arms.length<3||arms.length>12)throw Error('请选择 3–12 条道路作为路口进口');
 const top=catalog(xml),map=roadMap(top),junction=top.find(n=>n.name==='junction'&&n.attributes.id===id);
 if(junction&&!['default',undefined].includes(junction.attributes.type))throw Error('仅支持普通 common junction');
 const unique=new Set(),selected=arms.map(({roadId,end})=>{if(!['start','end'].includes(end))throw Error('道路端点无效');if(unique.has(roadId))throw Error('每条道路只能选择一个接入端点');unique.add(roadId);const entry=map.get(roadId);if(!entry||entry.road.junction!=='-1'||entry.node.attributes.rule==='LHT')throw Error('请选择右侧通行的外部道路');const link=entry.road.links.find(l=>l.type===(end==='start'?'predecessor':'successor'));if(link&&!(link.elementType==='junction'&&link.elementId===id))throw Error(`道路 ${roadId} 的${end==='start'?'起点':'终点'}已连接其他对象`);const lanes=driving(entry.road,end).filter(l=>l.id*(end==='end'?-1:1)>0).sort((a,b)=>Math.abs(a.id)-Math.abs(b.id));if(!driving(entry.road,end).length)throw Error(`道路 ${roadId} 的所选端点没有有效行车道`);return {entry,road:entry.road,end,lanes,median:boundary(entry.road,end).lanes.some(l=>l.type==='median')};});
 const endpointPatch=new Map(),connectors=[],connections=[],notes=[],usedConnectionIds=new Set(junction?children(parseXml(junction.raw),'connection').map(c=>c.attributes.id):[]),movementKey=(a,ae,ai,b,be,bi)=>[a,ae,ai,b,be,bi].join('|'),existingMoves=new Set();let remaining=vertexBudget,totalVertices=0,serial=1,alreadyExisting=0;
 for(const item of map.values())if(item.road.junction===id){const before=item.road.links.find(l=>l.type==='predecessor'),after=item.road.links.find(l=>l.type==='successor'),lane=item.road.sections[0]?.lanes.find(l=>l.type==='driving'&&l.id);const from=lane?.links.find(l=>l.type==='predecessor'),to=lane?.links.find(l=>l.type==='successor');if(before?.elementType==='road'&&after?.elementType==='road'&&from&&to)existingMoves.add(movementKey(before.elementId,before.contactPoint,Number(from.id),after.elementId,after.contactPoint,Number(to.id)));}
 const turn=(a,b)=>{const delta=Math.atan2(Math.sin(b-a),Math.cos(b-a)),m=Math.abs(delta);return m<.45?'直行':m>2.65?'掉头':delta>0?'左转':'右转';};
 const allowed=(arm,lane,kind)=>{const rank=arm.lanes.indexOf(lane),n=arm.lanes.length;if(kind==='掉头')return arm.median&&rank===0&&n<3;if(n===1)return true;if(n===2)return rank===0?kind==='直行'||kind==='左转':kind==='直行'||kind==='右转';if(n===3)return rank===0?kind==='左转':rank===2?kind==='右转'||kind==='直行':kind==='直行';return rank===0?kind==='左转':rank===n-1?kind==='右转':kind==='直行';};
 const incoming=(arm)=>arm.lanes,exits=(arm)=>driving(arm.road,arm.end).filter(l=>l.id*(arm.end==='end'?1:-1)>0).sort((a,b)=>Math.abs(a.id)-Math.abs(b.id));
 for(const from of selected)for(const to of selected){
  if(from===to){if(!from.median)continue;} 
  const outgoing=exits(to);if(!outgoing.length)continue;
  for(const lane of incoming(from)){
   const rank=from.lanes.indexOf(lane),source=lanePoint(from.road,from.end,lane.id);if(!source)continue;
   for(const targetLane of outgoing){const destination=lanePoint(to.road,to.end,targetLane.id);if(!destination)continue;const kind=turn(source.heading,destination.heading);if(!allowed(from,lane,kind))continue;
    const desired=kind==='左转'||kind==='掉头'?0:kind==='右转'?outgoing.length-1:Math.min(rank,outgoing.length-1);const targets=kind==='直行'&&from.lanes.length===3?(rank===1?[0,Math.min(1,outgoing.length-1)]:[outgoing.length-1]):[desired];if(!targets.includes(outgoing.indexOf(targetLane)))continue;const movement=movementKey(from.road.id,from.end,lane.id,to.road.id,to.end,targetLane.id);if(existingMoves.has(movement)){alreadyExisting++;continue;}
    let roadId;do{roadId=`junction_movement_${serial++}`;}while(map.has(roadId));
    try{let raw=inferredConnector(roadId,id,from.road,from.end,lane.id,to.road,to.end,targetLane.id);raw=raw.replace('name="优化连接"',`name="${esc(`${from.road.name||from.road.id} ${kind} ${to.road.name||to.road.id}`)}"`).replace('Inferred from existing permitted movement; review required','Generated from default lane-turn policy; review before update');const node=parseXml(raw),sampled=sampleViewerRoad(parseViewerRoad(node),2),vertices=sampled.positions.length/3;if(vertices>remaining)throw Error('超过路口局部预览顶点预算');remaining-=vertices;totalVertices+=vertices;connectors.push({id:roadId,name:`${from.road.name||from.road.id} ${kind} ${to.road.name||to.road.id}`,raw,vertexCount:vertices,fromRoadId:from.road.id,fromLane:lane.id,toRoadId:to.road.id,toLane:targetLane.id,turn:kind});let connectionId=`movement_${connections.length+1}`,suffix=1;while(usedConnectionIds.has(connectionId))connectionId=`movement_${connections.length+1}_${suffix++}`;usedConnectionIds.add(connectionId);connections.push(`<connection id="${esc(connectionId)}" incomingRoad="${esc(from.road.id)}" connectingRoad="${esc(roadId)}" contactPoint="start"><laneLink from="${lane.id}" to="-1"/></connection>`);for(const arm of [from,to])endpointPatch.set(arm.road.id+':'+arm.end,arm);}
    catch(error){notes.push(`${from.road.id} ${kind} ${to.road.id}（车道 ${lane.id}→${targetLane.id}）：${error.message}`);}
   }
  }
 }
 if(!connectors.length)throw Error(alreadyExisting?'所选道路的默认转向连接已存在，无需重复生成':'没有生成可用转向连接；'+(notes[0]??'请检查端点、间距、车道及中央隔离带配置'));
 const edits=[];
 for(const arm of endpointPatch.values()){
  const raw=arm.entry.raw,type=arm.end==='start'?'predecessor':'successor',links=spans(raw,n=>n.path.join('/')===`road/link/${type}`);
  if(links.some(link=>!(link.attributes.elementType==='junction'&&link.attributes.elementId===id)))throw Error(`道路 ${arm.road.id} 的端点连接状态已变化，请重新载入`);
  let patched=raw;
  if(links.length){const link=links[0];patched=patched.slice(0,link.start)+`<${type} elementType="junction" elementId="${esc(id)}"/>`+patched.slice(link.end);}
  else {const rootLink=spans(patched,n=>n.path.join('/')==='road/link')[0],newLink=`<${type} elementType="junction" elementId="${esc(id)}"/>`;
   if(rootLink){const rawLink=patched.slice(rootLink.start,rootLink.end),replacement=/\/\s*>$/.test(rawLink)?`<link>${newLink}</link>`:rawLink.replace('</link>',newLink+'</link>');patched=patched.slice(0,rootLink.start)+replacement+patched.slice(rootLink.end);}
   else patched=patched.replace(/(<planView\b)/,`<link>${newLink}</link>$1`);
  }
  const sections=spans(patched,n=>n.path.join('/')==='road/lanes/laneSection'),section=arm.end==='start'?sections[0]:sections.at(-1),laneLinks=spans(patched,n=>n.name===type&&n.path.includes('laneSection')&&n.start>section.start&&n.start<section.end);
  for(const link of laneLinks.sort((a,b)=>b.start-a.start))patched=patched.slice(0,link.start)+patched.slice(link.end);
  edits.push({...arm.entry,text:patched});
 }
 let result=xml;for(const edit of edits.sort((a,b)=>b.start-a.start))result=result.slice(0,edit.start)+edit.text+result.slice(edit.end);
 const insertAt=result.search(/<controller\b|<junction\b|<junctionGroup\b|<station\b|<\/OpenDRIVE>/);if(insertAt<0)throw Error('缺少 OpenDRIVE 根节点');result=result.slice(0,insertAt)+connectors.map(item=>item.raw).join('\n')+result.slice(insertAt);
 const junctionTop=catalog(result).find(n=>n.name==='junction'&&n.attributes.id===id);
 if(junctionTop){const body=result.slice(junctionTop.start,junctionTop.end);result=result.slice(0,junctionTop.start)+(body.endsWith('/>')?body.slice(0,-2)+'>'+connections.join('')+'</junction>':body.replace('</junction>',connections.join('')+'</junction>'))+result.slice(junctionTop.end);}
 else result=result.replace('</OpenDRIVE>',`<junction id="${esc(id)}" name="${esc(id)}" type="default">${connections.join('')}</junction></OpenDRIVE>`);
 return {xml:result,id,junctionId:id,junctionEdited:true,junctionCreated:true,junctionBatch:true,movementCount:connectors.length,vertices:totalVertices,catalog:connectors.map(({raw,...item})=>item),report:[`已按所选 ${selected.length} 个道路端点生成 ${connectors.length} 条默认车道转向连接。`, '默认转向由道路切线和车道数推算；左转、右转与掉头规则仅作为草稿建议，请结合实际交通组织复核。', ...notes]};
}
function repairInferredGeometry(original,generated){
 const node=parseXml(generated);let raw=original.replace(/\blength\s*=\s*(["'])[^"']*\1/,`length="${node.attributes.length}"`);
 for(const name of ['planView','lanes','elevationProfile']){
  const next=serialize(child(node,name)),span=spans(raw,n=>n.path.length===2&&n.name===name)[0];
  if(span)raw=raw.slice(0,span.start)+next+raw.slice(span.end);
  else{const insert=spans(raw,n=>n.path.length===2&&['lateralProfile','lanes'].includes(n.name))[0].start;raw=raw.slice(0,insert)+next+raw.slice(insert);}
 }
 return raw;
}

/** Repair junction tables from connector road/lane links; augment only proven straight movements. */
export function optimizeViewerJunction(xml,id){
 const top=catalog(xml),map=roadMap(top),junction=top.find(n=>n.name==='junction'&&n.attributes.id===id);if(!junction)throw Error('未找到该路口');
 if(![undefined,'default'].includes(junction.attributes.type))throw Error('当前优化仅支持普通路口');
 const edits=[],connections=[],notes=[],added=[],pairs=new Map();let rebuilt=0;
 for(const entry of map.values())if(entry.road.junction===id){
  const r=entry.road,a=r.links.find(l=>l.type==='predecessor'),b=r.links.find(l=>l.type==='successor'),ar=map.get(a?.elementId)?.road,br=map.get(b?.elementId)?.road;
  if(!ar||!br||a.elementType!=='road'||b.elementType!=='road'||ar.junction!=='-1'||br.junction!=='-1'){notes.push(`${r.id} 缺少可靠的外部道路 roadLink，保留待人工检查`);continue;}
  if(r.sections.length!==1||entry.node.attributes.rule==='LHT'){notes.push(`${r.id} 多车道段或左侧通行，保留原连接记录`);continue;}
  const lanes=driving(r,'start');
  for(const lane of lanes){const incoming=lane.id<0,outer=incoming?ar:br,end=incoming?a.contactPoint:b.contactPoint,relation=lane.links.find(l=>l.type===(incoming?'predecessor':'successor'));
   const exitOuter=incoming?br:ar,exitEnd=incoming?b.contactPoint:a.contactPoint,exitRelation=lane.links.find(l=>l.type===(incoming?'successor':'predecessor'));
   if(!relation||!exitRelation||!driving(outer,end).some(l=>String(l.id)===relation.id)||!driving(exitOuter,exitEnd).some(l=>String(l.id)===exitRelation.id)||Number(relation.id)*(end==='end'?-1:1)<=0||Number(exitRelation.id)*(exitEnd==='start'?-1:1)<=0){notes.push(`${r.id} 车道 ${lane.id} 的映射或行驶方向无效，未猜测替代车道`);continue;}
   connections.push(tag('connection',{id:`optimized_${connections.length}`,incomingRoad:outer.id,connectingRoad:r.id,contactPoint:incoming?'start':'end'},tag('laneLink',{from:relation.id,to:lane.id})));
  }
  if(lanes.length!==1||lanes[0].id!==-1||r.sections.length!==1)continue;
  const ai=Number(lanes[0].links.find(l=>l.type==='predecessor')?.id),bi=Number(lanes[0].links.find(l=>l.type==='successor')?.id),p=lanePoint(ar,a.contactPoint,ai),q=lanePoint(br,b.contactPoint,bi);
  const inferred=children(entry.node,'userData').some(n=>['osm-inferred-movement','openx.optimizedMovement'].includes(n.attributes.code));
  if(!p||!q||!inferred||r.objects.length||r.signals.length||r.signalReferences.length||r.bank.length||ai*(a.contactPoint==='end'?-1:1)<=0||bi*(b.contactPoint==='start'?-1:1)<=0)continue;
  try{edits.push({...entry,text:repairInferredGeometry(entry.raw,inferredConnector(r.id,id,ar,a.contactPoint,ai,br,b.contactPoint,bi))});rebuilt++;}catch(error){notes.push(`${r.id}: ${error.message}`);}
  if(Math.cos(p.heading-q.heading)>.95){const key=[ar.id,a.contactPoint,br.id,b.contactPoint].join('|');if(!pairs.has(key))pairs.set(key,{ar,br,a,b,lanes:new Set()});pairs.get(key).lanes.add(ai);}
 }
 for(const {ar,br,a,b,lanes} of pairs.values()){
  const ins=driving(ar,a.contactPoint).filter(l=>a.contactPoint==='end'?l.id<0:l.id>0).sort((x,y)=>Math.abs(x.id)-Math.abs(y.id)),outs=driving(br,b.contactPoint).filter(l=>b.contactPoint==='start'?l.id<0:l.id>0).sort((x,y)=>Math.abs(x.id)-Math.abs(y.id));
  // Without preserved turn/restriction information, never open new road-to-road movements.
  const source=map.get(ar.id),provenance=children(source.node,'userData').find(n=>n.attributes.code==='osm-provenance');
  let tags={};try{tags=JSON.parse(provenance?.attributes.value??'{}').tags??{};}catch{}
  if(Object.keys(tags).some(k=>k.includes('turn')||k.includes('restriction'))){notes.push(`${ar.id} 含转向标签，保留既有通行车道，不自动补充`);continue;}
  for(let i=0;i<ins.length;i++)if(!lanes.has(ins[i].id)&&outs[i]){
   let n=1,newId;do{newId=`optimized_${id}_${n++}`;}while(map.has(newId)||added.some(r=>r.id===newId));
   try{const raw=inferredConnector(newId,id,ar,a.contactPoint,ins[i].id,br,b.contactPoint,outs[i].id);added.push({id:newId,name:'优化连接',raw});connections.push(tag('connection',{id:`optimized_${connections.length}`,incomingRoad:ar.id,connectingRoad:newId,contactPoint:'start'},tag('laneLink',{from:ins[i].id,to:-1})));}catch(error){notes.push(error.message);}
  }
 }
 if(!connections.length)throw Error('没有可可靠恢复的路口通行关系');
 // Preserve unsupported records instead of deleting restrictions/priorities or custom metadata.
 const original=parseXml(junction.raw),validIds=new Set(connections.map(s=>parseXml(s).attributes.connectingRoad));
 const retained=children(original,'connection').filter(c=>!validIds.has(c.attributes.connectingRoad)&&map.has(c.attributes.connectingRoad));
 const usedIds=new Set(retained.map(c=>c.attributes.id));
 for(let i=0;i<connections.length;i++){const node=parseXml(connections[i]);let n=i,key;do{key=`optimized_${n++}`;}while(usedIds.has(key));usedIds.add(key);node.attributes.id=key;connections[i]=serialize(node);}
 const content=original.children.filter(n=>n.name!=='connection').map(serialize).join('')+retained.map(serialize).join('')+connections.join('');
 edits.push({...junction,text:tag('junction',original.attributes,content)});
 let result=replace(xml,edits);if(added.length){const insertion=catalog(result).find(n=>n.name==='junction').start;result=result.slice(0,insertion)+added.map(r=>r.raw).join('')+result.slice(insertion);}
 return {xml:result,id,optimized:true,affected:[...edits.filter(e=>e.name==='road').map(e=>e.attributes.id),...added.map(r=>r.id)],report:[`路口 ${id}：重建 ${connections.length} 条 laneLink 通行记录，校正 ${rebuilt} 条推算连接线，补充 ${added.length} 条已有直行方向的缺失车道连接`,...notes,'新路口转向、无法识别的限转及复杂连接段不会自动猜测；请预览核对'],catalog:added.map(({id,name})=>({id,name,vertexCount:0}))};
}

/** Explicit lane movements: endpoints follow travel direction, not reference-line order. */
export function laneEditorOptions(xml,fromId,toId,fromEnd='end',toEnd='start'){
 const map=roadMap(catalog(xml));
 const options=(id,end,incoming)=>{const entry=map.get(id);if(!entry)throw Error('请选择 A、B 道路');
 if(entry.node.attributes.rule==='LHT'||entry.road.junction!=='-1')throw Error('请选择右侧通行的外部道路');
 return driving(entry.road,end).filter(l=>l.id*((incoming?end==='end':end==='start')?-1:1)>0).map(l=>({id:l.id,width:width(entry.road,l,end),point:lanePoint(entry.road,end,l.id)})).filter(l=>l.width>.1);};
 return {from:options(fromId,fromEnd,true),to:options(toId,toEnd,false)};
}
export function editLaneMovements(xml,fromId,toId,junctionId,fromEnd,toEnd,mappings){
 if(!['start','end'].includes(fromEnd)||!['start','end'].includes(toEnd))throw Error('无效端点');
 if(fromId===toId)throw Error('请选择两条不同道路');
 if(!/^[\w.-]{1,80}$/.test(junctionId)||junctionId==='-1')throw Error('请输入路口 ID');
 const options=laneEditorOptions(xml,fromId,toId,fromEnd,toEnd);
 if(!Array.isArray(mappings)||!mappings.length||mappings.length>24)throw Error('请添加 1–24 条车道映射');
 const keys=new Set();for(const m of mappings){if(!options.from.some(l=>l.id===m.from)||!options.to.some(l=>l.id===m.to))throw Error('车道不存在或行驶方向不匹配');const key=m.from+':'+m.to;if(keys.has(key))throw Error('存在重复车道映射');keys.add(key);}
 const top=catalog(xml),map=roadMap(top),junction=top.find(n=>n.name==='junction'&&n.attributes.id===junctionId),edits=[],added=[];
 if(junction&&junction.attributes.type&&!['default'].includes(junction.attributes.type))throw Error('仅支持普通路口');
 for(const [id,end] of [[fromId,fromEnd],[toId,toEnd]]){const e=map.get(id),kind=end==='end'?'successor':'predecessor',existing=e.road.links.find(l=>l.type===kind);
 if(existing&&(existing.elementType!=='junction'||existing.elementId!==junctionId))throw Error(`${id} 端点已连接其他道路/路口，未覆盖`);
 if(!existing){const node=child(e.node,'link')??{name:'link',attributes:{},children:[]};node.children.push({name:kind,attributes:{elementType:'junction',elementId:junctionId},children:[]});const span=spans(e.raw,n=>n.path.length===2&&n.name==='link')[0];const raw=span?patchContainer(e.raw,'link',serialize(node)):e.raw.replace(/^(<road\b[^>]*>)/,'$1'+serialize(node));edits.push({...e,text:raw});}}
 for(const e of map.values())if(e.road.junction===junctionId){const a=e.road.links.find(l=>l.type==='predecessor'),b=e.road.links.find(l=>l.type==='successor');if(a?.elementId===fromId&&a.contactPoint===fromEnd&&b?.elementId===toId&&b.contactPoint===toEnd)for(const lane of driving(e.road,'start')){const ai=Number(lane.links.find(l=>l.type==='predecessor')?.id),bi=Number(lane.links.find(l=>l.type==='successor')?.id);if(keys.has(ai+':'+bi))throw Error(`映射 ${ai} → ${bi} 已存在（${e.road.id}），请先删除该连接段后重建`);}}
 const node=junction?parseXml(junction.raw):{name:'junction',attributes:{id:junctionId,name:'逐车道编辑'},children:[]};const ids=new Set(children(node,'connection').map(n=>n.attributes.id));
 for(const m of mappings){let n=1,id;do{id=`lane_connection_${n++}`;}while(map.has(id)||added.some(r=>r.id===id));const raw=inferredConnector(id,junctionId,map.get(fromId).road,fromEnd,m.from,map.get(toId).road,toEnd,m.to);added.push({id,name:`车道 ${m.from} → ${m.to}`,raw});let ci=id;while(ids.has(ci))ci+='_';ids.add(ci);node.children.push(parseXml(tag('connection',{id:ci,incomingRoad:fromId,connectingRoad:id,contactPoint:'start'},tag('laneLink',{from:m.from,to:-1}))));}
 if(junction)edits.push({...junction,text:serialize(node)});
 let result=replace(xml,edits);const at=catalog(result).find(n=>['controller','junction','junctionGroup','station'].includes(n.name))?.start??result.lastIndexOf('</OpenDRIVE>');result=result.slice(0,at)+added.map(r=>r.raw).join('')+result.slice(at);if(!junction){const end=result.lastIndexOf('</OpenDRIVE>');result=result.slice(0,end)+serialize(node)+result.slice(end);}
 return {xml:result,id:junctionId,optimized:true,affected:added.map(r=>r.id),catalog:added.map(({id,name})=>({id,name,vertexCount:0})),report:[`路口 ${junctionId}：新增 ${added.length} 条指定车道连接`,...mappings.map(m=>`${fromId} (${fromEnd}) 车道 ${m.from} → ${toId} (${toEnd}) 车道 ${m.to}`),'连接为推算几何，请检查草稿；手动映射需自行核对限转。']};
}
