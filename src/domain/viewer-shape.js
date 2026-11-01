import {parseXml,child,children} from './xml-lite.js';
import {spans} from './viewer-delete.js';
import {parseViewerRoad,profileValue} from './viewer-map.js';
import {pointOnRoad} from './geometry.js';
import {clampedSpline,splineGeometry,bankProfile} from './shape-spline.js';
import {writeScenarioXml} from './scenario-import.js';
function sourceRoad(xml,id){const span=spans(xml,n=>n.path.length===2&&n.name==='road'&&n.attributes.id===id)[0];if(!span)throw Error('找不到道路');const text=xml.slice(span.start,span.end),node=parseXml(text),road=parseViewerRoad(node);
 return {span,text,node,road};}
export function roadShapePoints(xml,id,total){const {road}=sourceRoad(xml,id);if(total!==undefined&&(!Number.isInteger(total)||total<5||total>65))throw Error('控制点数量需为 5–65 的整数');const count=total===undefined?Math.min(64,Math.max(4,Math.ceil(road.length/30))):total-1;return Array.from({length:count+1},(_,i)=>{const s=road.length*i/count,p=pointOnRoad(road,s);return {x:p.x,y:p.y,z:profileValue(road.elevation,s),locked:false};});}
export function readRoadShapeOptions(xml,id,{points,options={}}={}){
 const {road}=sourceRoad(xml,id),connected=[road.links.some(l=>l.type==='predecessor'),road.links.some(l=>l.type==='successor')];
 const references=spans(xml,n=>n.path.length===4&&n.path[1]==='road'&&n.path[2]==='link'&&['predecessor','successor'].includes(n.name)&&n.attributes.elementType==='road'&&n.attributes.elementId===id||n.path.length===3&&n.path[1]==='junction'&&n.name==='connection'&&(n.attributes.connectingRoad===id||n.attributes.linkedRoad===id||n.attributes.incomingRoad===id));
 for(const reference of references){const a=reference.attributes;if(reference.name==='connection'&&a.incomingRoad===id){if(!road.links.some(link=>link.elementType==='junction'))connected.fill(true);continue;}if(!['start','end'].includes(a.contactPoint))throw Error('反向道路/路口连接缺少明确接点，无法安全编辑边界方向');connected[a.contactPoint==='start'?0:1]=true;}
 const endpoints=[0,road.length].map((s,i)=>({heading:pointOnRoad(road,s).heading,curvature:sourceCurvature(road,s),connected:connected[i],bank:profileValue(road.bank,s),reason:connected[i]?'端点已连接道路或路口，保留源切向与曲率；方向修改需同步重建关联接缝':'自由端点，可调整道路参考线方向'}));
 if(points===undefined)return {endpoints};
 validateShapePoints(points);const resolved=resolveShapeDirections(endpoints,points,options);let fit,directionError;
 try{fit=splineGeometry(points,resolved.headings,endpoints.map(endpoint=>endpoint.curvature),resolved.controlHeadings);}catch(error){directionError=error.message;}
 const controlDirections=points.map((point,index)=>{
  const end=index===0?0:index===points.length-1?1:-1,explicit=end>=0?resolved.endpointExplicit[end]:resolved.controlHeadings[index]!==null,locked=end>=0&&endpoints[end].connected;
  let heading=end>=0?resolved.headings[end]:resolved.controlHeadings[index];
  if(!explicit&&end<0){const a=points[Math.max(0,index-1)],b=points[Math.min(points.length-1,index+1)];heading=fit?.directions[index]??(Math.hypot(b.x-a.x,b.y-a.y)>1e-9?Math.atan2(b.y-a.y,b.x-a.x):pointOnRoad(road,road.length*index/(points.length-1)).heading);}
  const reason=locked?endpoints[end].reason:directionError?(explicit?'已保留显式方向；当前线形未通过安全拟合，可调整该点后重试':'当前线形未通过安全拟合，暂按相邻控制点弦向显示自动方向'):explicit?'已设置控制点方向；全局 C2 样条同时保留各用户控制点':'自动跟随当前拟合曲线切向，可旋转设置显式方向';
  return {heading,explicit,connected:locked,reason};
 });
 return {endpoints,controlDirections,...directionError?{directionError}:{}};
}
function validateShapePoints(points){if(!Array.isArray(points)||points.length<5||points.length>65||!Array.from(points).every(point=>point&&['x','y','z'].every(axis=>Number.isFinite(point[axis]))))throw Error('控制点无效');}
function resolveShapeDirections(endpoints,points,options){
 if(!options||typeof options!=='object'||Array.isArray(options))throw Error('线形编辑选项无效');
 if(options.headings!==undefined&&(!Array.isArray(options.headings)||options.headings.length!==2))throw Error('边界方向必须为两个有限弧度值');
 if(options.controlHeadings!==undefined&&(!Array.isArray(options.controlHeadings)||options.controlHeadings.length!==points.length||!Array.from(options.controlHeadings).every(heading=>heading===null||Number.isFinite(heading))))throw Error('控制点方向需与控制点等长，使用有限弧度值或 null');
 const controlHeadings=options.controlHeadings??points.map(()=>null),headings=endpoints.map((endpoint,index)=>controlHeadings[index?points.length-1:0]??options.headings?.[index]??endpoint.heading),endpointExplicit=endpoints.map((_,index)=>controlHeadings[index?points.length-1:0]!==null||options.headings?.[index]!=null);
 if(headings.some(heading=>!Number.isFinite(heading)))throw Error('边界方向必须为两个有限弧度值');
 for(let index=0;index<2;index++)if(endpoints[index].connected&&Math.abs(Math.atan2(Math.sin(headings[index]-endpoints[index].heading),Math.cos(headings[index]-endpoints[index].heading)))>1e-8)throw Error('已连接端点方向已锁定，请先解除连接或使用关联接缝编辑');
 return {headings,controlHeadings,endpointExplicit};
}
function sourceCurvature(road,s){
 const g=road.geometrySegments.findLast(g=>Number(g.s)<=s)??road.geometrySegments[0],ds=Math.max(0,Math.min(Number(g.length),s-Number(g.s)));
 if(g.type==='line')return 0;if(g.type==='arc')return Number(g.curvature);if(g.type==='spiral')return Number(g.curvStart)+(Number(g.curvEnd)-Number(g.curvStart))*ds/Number(g.length);
 if(g.type==='paramPoly3'){const u=g.pRange==='normalized'?ds/Number(g.length):ds,dx=Number(g.bU??0)+2*Number(g.cU??0)*u+3*Number(g.dU??0)*u*u,dy=Number(g.bV??0)+2*Number(g.cV??0)*u+3*Number(g.dV??0)*u*u,ddx=2*Number(g.cU??0)+6*Number(g.dU??0)*u,ddy=2*Number(g.cV??0)+6*Number(g.dV??0)*u;return (dx*ddy-dy*ddx)/Math.hypot(dx,dy)**3;}
 const p=pointOnRoad(road,s),u=(p.x-Number(g.x))*Math.cos(Number(g.hdg))+(p.y-Number(g.y))*Math.sin(Number(g.hdg)),dy=Number(g.b??0)+2*Number(g.c??0)*u+3*Number(g.d??0)*u*u;return (2*Number(g.c??0)+6*Number(g.d??0)*u)/(1+dy*dy)**1.5;
}
export function editRoadShape(xml,id,points,options={}){
 const original=roadShapePoints(xml,id,points?.length);
 validateShapePoints(points);const endpoints=readRoadShapeOptions(xml,id).endpoints,{headings}=resolveShapeDirections(endpoints,points,options);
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
 if(options.autoBank?.enabled&&edits.size>1){
  for(const roadId of edits.keys()){const {road}=sourceRoad(xml,roadId);for(const s of [0,road.length]){const p=road.bank.findLast(r=>Number(r.s)<=s);if(p){const u=s-Number(p.s),rate=Number(p.b??0)+2*Number(p.c??0)*u+3*Number(p.d??0)*u*u;if(Math.abs(rate)>1e-10)throw Error('联动道路端点已有非零超高变化率；请先完成接缝位移，再单独生成超高并核对接缝，避免比例重映射改变相邻超高变化率');}}}
 }
 let updated=xml;const catalog=[];
 for(const [roadId,p]of edits){const rotation=roadId===id?headings.map((h,i)=>h-endpoints[i].heading):[0,0],result=editSingleRoadShape(updated,roadId,p,rotation,roadId===id?options:{});updated=result.xml;catalog.push(...result.catalog);}
 return {xml:updated,id,optimized:true,affected:[...edits.keys()],catalog,report:[`调整道路 ${id} 线形；联动 ${edits.size-1} 条相接道路。全局 C2 样条保留控制点；接缝位移同步、源端曲率与端坡保留，已连接方向保持，里程按长度比例同步。`,'保留来源边界曲率；来源道路之间原有的曲率不一致不在本次编辑中自动修复。',...(options.autoBank?.enabled?['已按可调工程模型生成标准 superelevation；采用速度²/半径与 9.81 m/s²，不含轮胎摩擦补偿，不构成道路设计验收。']:[])]};
}
export function editSingleRoadShape(xml,id,points,endpointRotation=[0,0],options={}){const {span,text,road}=sourceRoad(xml,id);validateShapePoints(points);
 const derivative=(records,s)=>{const record=records.findLast(p=>Number(p.s)<=s);if(!record)return 0;const u=s-Number(record.s);return Number(record.b??0)+2*Number(record.c??0)*u+3*Number(record.d??0)*u*u;},headings=[0,road.length].map((s,i)=>pointOnRoad(road,s).heading+endpointRotation[i]);
 if(options.controlHeadings!==undefined)resolveShapeDirections(readRoadShapeOptions(xml,id).endpoints,points,{...options,headings});
 const spline=splineGeometry(points,headings,[sourceCurvature(road,0),sourceCurvature(road,road.length)],options.controlHeadings),length=spline.length;
 const heights=clampedSpline(points.map(p=>p.z),spline.stations,derivative(road.elevation,0),derivative(road.elevation,road.length));
 const geometry=spline.pieces.map(p=>`<geometry s="${p.s}" x="${p.x[0]}" y="${p.y[0]}" hdg="0" length="${p.length}"><paramPoly3 aU="0" bU="${p.x[1]}" cU="${p.x[2]}" dU="${p.x[3]}" aV="0" bV="${p.y[1]}" cV="${p.y[2]}" dV="${p.y[3]}" pRange="normalized"/></geometry>`),elevation=heights.map((c,i)=>`<elevation s="${spline.stations[i]}" a="${c[0]}" b="${c[1]}" c="${c[2]}" d="${c[3]}"/>`);
 if(length>100000)throw Error('编辑后道路过长');let updated=remapStations(text,length/road.length);for(const part of spans(updated,n=>n.path.length===2&&['planView','elevationProfile'].includes(n.name)).sort((a,b)=>b.start-a.start))updated=updated.slice(0,part.start)+`<${part.name}>${part.name==='planView'?geometry.join(''):elevation.join('')}</${part.name}>`+updated.slice(part.end);
 if(!child(parseXml(updated),'elevationProfile'))updated=updated.replace('</planView>','</planView><elevationProfile>'+elevation.join('')+'</elevationProfile>');updated=updated.replace(/^(<road\b[^>]*\blength\s*=\s*)["'][^"']*["']/,'$1"'+length+'"');
 if(options.autoBank?.enabled){
  const bank=bankProfile(spline,options.autoBank,[profileValue(road.bank,0),profileValue(road.bank,road.length)],[derivative(road.bank,0),derivative(road.bank,road.length)]),records=bank.map(p=>`<superelevation s="${p.s}" a="${p.a}" b="${p.b}" c="${p.c}" d="${p.d}"/>`).join('');
  for(const part of spans(updated,n=>n.path.length===3&&n.name==='superelevation'&&n.path[1]==='lateralProfile').sort((a,b)=>b.start-a.start))updated=updated.slice(0,part.start)+updated.slice(part.end);
  if(child(parseXml(updated),'lateralProfile'))updated=updated.replace(/<lateralProfile\b[^>]*\/>/,'<lateralProfile></lateralProfile>').replace(/(<lateralProfile\b[^>]*>)/,'$1'+records);
  else updated=updated.replace('</elevationProfile>','</elevationProfile><lateralProfile>'+records+'</lateralProfile>');
 }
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
const applyShapePatches=(text,patches)=>{for(const patch of patches.sort((a,b)=>b.start-a.start||b.end-a.end))text=text.slice(0,patch.start)+patch.text+text.slice(patch.end);return text;};
const shapeOpening=(text,node)=>text.slice(node.start,node.end).match(/^<(?:[^>"']|"[^"]*"|'[^']*')*>/)[0];
function shiftedShapeAttribute(head,name,value){if(!Number.isFinite(value))throw Error('延长后里程或断面参数超出有限范围');return head.replace(new RegExp('('+name+'\\s*=\\s*)["\'][^"\']*["\']'),(_,prefix)=>prefix+'"'+value+'"');}
function extensionPolynomial(node,distance){
 const a=Number(node.attributes.a??0),b=Number(node.attributes.b??0),c=Number(node.attributes.c??0),d=Number(node.attributes.d??0),coefficients=[a-b*distance+c*distance**2-d*distance**3,b-2*c*distance+3*d*distance**2,c-3*d*distance,d];
 if(![a,b,c,d,...coefficients].every(Number.isFinite))throw Error('延长的断面多项式超出有限范围');
 return coefficients;
}
function polynomialRange(coefficients,length){
 const [a,b,c,d]=coefficients,points=[0,length];if(Math.abs(d)>1e-18){const discriminant=4*c*c-12*d*b;if(discriminant>=0)points.push((-2*c-Math.sqrt(discriminant))/(6*d),(-2*c+Math.sqrt(discriminant))/(6*d));}else if(Math.abs(c)>1e-18)points.push(-b/(2*c));
 const values=points.filter(point=>point>=0&&point<=length).map(point=>((d*point+c)*point+b)*point+a);if(!values.every(Number.isFinite))throw Error('延长的断面多项式超出有限范围');return [Math.min(...values),Math.max(...values)];
}
function validateEndExtension(node,length,distance){
 const active=(records,station,key='s')=>{let selected;for(const record of records){const start=Number(record.attributes[key]);if(!Number.isFinite(start)||start<0||start>station)throw Error('末端延长遇到无效或超出原道路的断面里程');if(!selected||start>=Number(selected.attributes[key]))selected=record;}return selected;};
 const atEnd=(record,station,key='s')=>extensionPolynomial(record,-(station-Number(record.attributes[key])));
 const sections=children(child(node,'lanes'),'laneSection'),section=active(sections,length);if(!section)throw Error('末端延长需要有效的末车道段');if(section.attributes.singleSide==='true')throw Error('末端延长暂不支持 singleSide 末车道段');
 const station=length-Number(section.attributes.s);
 for(const side of ['left','right']){let outer=[0,0,0,0];for(const lane of [...children(child(section,side),'lane')].sort((a,b)=>Math.abs(Number(a.attributes.id))-Math.abs(Number(b.attributes.id)))){
  const id=Number(lane.attributes.id);if(!Number.isInteger(id)||id===0)throw Error('末车道段包含无效车道 ID');const widths=children(lane,'width'),record=active(widths.length?widths:children(lane,'border'),station,'sOffset');if(!record)throw Error('末端车道缺少有效的宽度或边界，无法安全延续断面');
  let width=atEnd(record,station,'sOffset'),next;if(widths.length)next=outer.map((value,index)=>value+width[index]);else{const sign=Math.sign(width[0])||Math.sign(id);next=width.map(value=>value*sign);if(polynomialRange(next,distance)[0]<-1e-8)throw Error('末端延长导致车道边界越过参考线，请缩短距离');width=next.map((value,index)=>value-outer[index]);}
  if(polynomialRange(width,distance)[0]<-1e-8)throw Error('末端延长导致车道宽度为负，请缩短距离');polynomialRange(next,distance);outer=next;
 }}
 const lateral=child(node,'lateralProfile'),bank=active(children(lateral,'superelevation'),length);if(bank&&polynomialRange(atEnd(bank,length),distance).some(value=>Math.abs(value)>=Math.PI/2-1e-4))throw Error('末端延长导致超高达到竖直，请缩短距离');
 const crossfalls=children(lateral,'crossfall');for(const side of new Set(crossfalls.map(record=>record.attributes.side??'both'))){const record=active(crossfalls.filter(record=>(record.attributes.side??'both')===side),length);if(polynomialRange(atEnd(record,length),distance).some(value=>Math.abs(value)>=Math.PI/2-1e-4))throw Error('末端延长导致横坡达到竖直，请缩短距离');}
}
function prefixProfile(node,distance,key='s'){
 const copy=structuredClone(node),coefficients=extensionPolynomial(node,distance);copy.attributes[key]='0';for(const [index,name]of ['a','b','c','d'].entries())copy.attributes[name]=String(coefficients[index]);return {node:copy,coefficients};
}
function prefixLaneSection(section,distance){
 if(Math.abs(Number(section.attributes.s))>1e-9||section.attributes.singleSide==='true')throw Error('起点延长需要从 s=0 开始的完整首车道段；暂不支持 singleSide 首段');
 const prefix={...structuredClone(section),attributes:{...section.attributes,s:'0'},children:[]},localProfiles=new Set(['width','border','roadMark','material','visibility','speed','access','height','rule']);
 for(const side of ['left','center','right']){
  const group=child(section,side);if(!group)continue;const copy={...structuredClone(group),children:[]};let outer=[0,0,0,0];
  for(const lane of [...children(group,'lane')].sort((a,b)=>Math.abs(Number(a.attributes.id))-Math.abs(Number(b.attributes.id)))){
   const laneId=Number(lane.attributes.id);if(!Number.isInteger(laneId))throw Error('首车道段包含无效车道 ID');
   if(children(child(lane,'link'),'predecessor').length)throw Error('起点车道仍有前驱连接，请先修复或解除连接再延长');
   const laneCopy={...structuredClone(lane),children:[]};if(laneId!==0)laneCopy.children.push({name:'link',attributes:{},children:[{name:'successor',attributes:{id:String(laneId)},children:[],text:''}],text:''});
   let width,border;
   for(const record of lane.children){
    if(!localProfiles.has(record.name))continue;
    const offset=Number(record.attributes.sOffset);if(!Number.isFinite(offset)||offset<0)throw Error('首车道段包含无效局部 sOffset');if(Math.abs(offset)>1e-9)continue;
    if(['width','border'].includes(record.name)){const extended=prefixProfile(record,distance,'sOffset');laneCopy.children.push(extended.node);if(record.name==='width'){if(width)throw Error('首车道段的初始宽度记录重复');width=extended.coefficients;}else{if(border)throw Error('首车道段的初始边界记录重复');border={coefficients:extended.coefficients,sign:Math.sign(Number(record.attributes.a))||Math.sign(laneId)};}}
    else laneCopy.children.push(structuredClone(record));
   }
   if(laneId!==0){
    if(width&&border)throw Error('起点延长暂不支持同一车道同时定义 width 与 border');
    if(!width&&!border)throw Error('起点车道缺少 sOffset=0 的宽度或边界，无法安全延续断面');
    let next;if(width)next=outer.map((value,index)=>value+width[index]);else{next=border.coefficients.map(value=>value*border.sign);if(polynomialRange(next,distance)[0]<-1e-8)throw Error('起点延长导致车道边界越过参考线，请缩短距离');width=next.map((value,index)=>value-outer[index]);}
    if(polynomialRange(width,distance)[0]<-1e-8)throw Error('起点延长导致车道宽度为负，请缩短距离');outer=next;
   }
   copy.children.push(laneCopy);
  }
  prefix.children.push(copy);
 }
 return prefix;
}
function prependRoadShape(xml,text,node,id,distance,p){
 const nodes=spans(text,()=>true),unsupported=new Set(['CRG','railroad','shape']);if(nodes.some(node=>unsupported.has(node.name)))throw Error('起点延长暂不支持 CRG、铁路或 shape 横向断面；原道路保持不变');
 if(spans(xml,node=>['positionRoad','mainTrack','sideTrack'].includes(node.name)&&(node.attributes.roadId===id||node.attributes.id===id)).length)throw Error('其他道路坐标或铁路引用了该道路的里程，起点延长暂不能安全同步');
 const absolute=new Set(['geometry','type','elevation','superelevation','crossfall','laneOffset','laneSection','object','objectReference','repeat','cornerRoad','vertexRoad','tunnel','bridge','signal','signalReference']),local=new Set(['width','border','roadMark','material','visibility','speed','access','height','rule','line']),patches=[];
 for(const current of nodes){
  const attributes=current.attributes;if(attributes.sStart!==undefined||attributes.sEnd!==undefined)throw Error('起点延长遇到未支持的 sStart/sEnd 里程关联；原道路保持不变');
  let head=shapeOpening(text,current),changed=false;
  if(attributes.s!==undefined){if(!absolute.has(current.name)||current.path.includes('userData'))throw Error('起点延长遇到未支持的绝对里程元素 '+current.name);const station=Number(attributes.s);if(!Number.isFinite(station)||station<0)throw Error('源道路包含无效绝对里程');head=shiftedShapeAttribute(head,'s',station+distance);changed=true;}
  if(attributes.sOffset!==undefined&&(!local.has(current.name)||!current.path.includes('lane')))throw Error('起点延长遇到未支持的局部里程元素 '+current.name);
  if(changed)patches.push({start:current.start,end:current.start+shapeOpening(text,current).length,text:head});
 }
 const geometry=nodes.find(node=>node.path.join('/')==='road/planView/geometry');if(!geometry||Math.abs(Number(geometry.attributes.s))>1e-9)throw Error('原道路几何必须从 s=0 开始');patches.push({start:geometry.start,end:geometry.start,text:`<geometry s="0" x="${p.x-distance*Math.cos(p.heading)}" y="${p.y-distance*Math.sin(p.heading)}" hdg="${p.heading}" length="${distance}"><line/></geometry>`});
 const section=nodes.find(current=>current.path.join('/')==='road/lanes/laneSection');if(!section)throw Error('原道路缺少首车道段');const sectionNode=children(child(node,'lanes'),'laneSection')[0],prefix=prefixLaneSection(sectionNode,distance);patches.push({start:section.start,end:section.start,text:writeScenarioXml(prefix)});
 // The added section uses the existing lane IDs. Only the original first section's
 // predecessor links change; its widths, local offsets and remaining metadata stay intact.
 for(const lane of nodes.filter(current=>current.name==='lane'&&current.start>section.start&&current.end<section.end)){
  if(Number(lane.attributes.id)===0)continue;const link=nodes.find(current=>current.name==='link'&&current.path.at(-2)==='lane'&&current.start>lane.start&&current.end<lane.end),predecessor=`<predecessor id="${lane.attributes.id}"/>`;
  if(link){const head=shapeOpening(text,link);patches.push({start:link.start,end:link.start+head.length,text:/\/\s*>$/.test(head)?head.replace(/\/\s*>$/,'>')+predecessor+'</link>':head+predecessor});}
  else{const head=shapeOpening(text,lane);patches.push({start:lane.start+head.length,end:lane.start+head.length,text:'<link>'+predecessor+'</link>'});}
 }
 const profiles=[['road/elevationProfile/elevation','elevation'],['road/lanes/laneOffset','laneOffset'],['road/lateralProfile/superelevation','superelevation']];
 for(const [path,name]of profiles){const first=nodes.find(current=>current.path.join('/')===path);if(!first)continue;if(Math.abs(Number(first.attributes.s))>1e-9)throw Error('起点 '+name+' 剖面未从 s=0 开始，无法安全延续');const record=parseXml(text.slice(first.start,first.end)),extended=prefixProfile(record,distance);if(name==='superelevation'&&polynomialRange(extended.coefficients,distance).some(value=>Math.abs(value)>=Math.PI/2-1e-4))throw Error('起点延长导致超高达到竖直，请缩短距离');patches.push({start:first.start,end:first.start,text:writeScenarioXml(extended.node)});}
 for(const side of new Set(children(child(node,'lateralProfile'),'crossfall').map(record=>record.attributes.side??'both'))){const first=nodes.find(current=>current.path.join('/')==='road/lateralProfile/crossfall'&&(current.attributes.side??'both')===side);if(Math.abs(Number(first.attributes.s))>1e-9)throw Error('起点横坡剖面未从 s=0 开始');const extended=prefixProfile(parseXml(text.slice(first.start,first.end)),distance);if(polynomialRange(extended.coefficients,distance).some(value=>Math.abs(value)>=Math.PI/2-1e-4))throw Error('起点延长导致横坡达到竖直，请缩短距离');patches.push({start:first.start,end:first.start,text:writeScenarioXml(extended.node)});}
 const type=nodes.find(current=>current.path.join('/')==='road/type');if(type&&Math.abs(Number(type.attributes.s))<=1e-9)patches.push({start:type.start,end:type.start,text:writeScenarioXml(parseXml(text.slice(type.start,type.end)))});
 return applyShapePatches(text,patches);
}
export function extendRoadShape(xml,id,distance=20,endpoint='end'){
 if(!['start','end'].includes(endpoint))throw Error('延长端点必须为 start 或 end');
 const {span,text,node,road}=sourceRoad(xml,id),end=endpoint==='start'?0:1;if(readRoadShapeOptions(xml,id).endpoints[end].connected)throw Error((end?'末端':'起点')+'已连接道路或路口，请先解除连接再延长');if(!Number.isFinite(distance)||distance<1||distance>1000||road.length+distance>100000)throw Error('延长距离需为 1–1000 米');
 const p=pointOnRoad(road,end?road.length:0);let updated;
 if(!end)updated=prependRoadShape(xml,text,node,id,distance,p);
 else{validateEndExtension(node,road.length,distance);updated=text.replace('</planView>',`<geometry s="${road.length}" x="${p.x}" y="${p.y}" hdg="${p.heading}" length="${distance}"><line/></geometry></planView>`);const old=road.elevation.findLast(e=>e.s<=road.length);if(old){const ds=road.length-old.s,h=profileValue(road.elevation,road.length),slope=Number(old.b??0)+2*Number(old.c??0)*ds+3*Number(old.d??0)*ds*ds;updated=updated.replace('</elevationProfile>',`<elevation s="${road.length}" a="${h}" b="${slope}" c="0" d="0"/></elevationProfile>`);}}
 updated=updated.replace(/^(<road\b[^>]*\blength\s*=\s*)["'][^"']*["']/,'$1"'+(road.length+distance)+'"');
 return {xml:xml.slice(0,span.start)+updated+xml.slice(span.end),id,optimized:true,affected:[id],catalog:[{id,name:road.name}],report:[`延长道路 ${id} ${end?'末端':'起点'} ${distance} 米；${end?'沿末端切向追加直线，末段车道属性延续':'沿起点反切向前插直线，原绝对里程整体后移，局部 sOffset 与长度属性保留'}，请预览检查`]};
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
