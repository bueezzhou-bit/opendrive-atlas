import {markAttributes,markPreset} from './road-mark-presets.js';
import {parseXml,child,children,xmlEscape as escape} from './xml-lite.js';
import {spans} from './viewer-delete.js';
import {editRoadShape} from './viewer-shape.js';
import {blend} from './connection-geometry.js';
const node=(n,a={},c='')=>`<${n} ${Object.entries(a).map(([k,v])=>`${k}="${escape(v)}"`).join(' ')}>${c}</${n}>`;
const serialize=n=>node(n.name,n.attributes,escape(n.text||'')+(n.children||[]).map(serialize).join(''));
function entry(xml,id){const span=spans(xml,n=>n.path.length===2&&n.name==='road'&&n.attributes.id===id)[0];if(!span)throw Error('请选择有效道路');const raw=xml.slice(span.start,span.end);return {span,raw,root:parseXml(raw)};}
const accessoryTypes=['shoulder','curb','median','sidewalk'],roadSides=['left','right'];
/** Explicit side widths are physical widths; the legacy median field remains a total width. */
export function roadAccessories(c){return Object.fromEntries(accessoryTypes.map(type=>[type,Object.fromEntries(roadSides.map(side=>[side,c.accessories?.[type]?.[side]??{width:(c[type]??0)/(type==='median'?2:1),height:c[type+'Height']??0}]))]));}
function config(c,length){
 c={...c,sidewalk:c?.sidewalk??0,sidewalkHeight:c?.sidewalkHeight??0};
 if(!c||!['town','rural','motorway','lowSpeed','pedestrian'].includes(c.type))throw Error('无效道路类型');
 if(!Array.isArray(c.sections)||!c.sections.length||c.sections.length>32)throw Error('请配置 1–32 个车道段');
 for(const [i,s]of c.sections.entries()){
  if(!Number.isFinite(s.s)||s.s<0||s.s>=length||(i===0?s.s!==0:s.s<=c.sections[i-1].s))throw Error('首段里程须为 0，后续里程递增且小于道路长度');
  for(const k of ['left','right'])if(!Number.isInteger(s[k])||s[k]<0||s[k]>8)throw Error('每侧行车道数量须为 0–8');
  if(!s.left&&!s.right)throw Error('至少需要一条行车道');
  for(const k of ['width','endWidth'])if(!Number.isFinite(s[k])||s[k]<.5||s[k]>8)throw Error('行车道宽度须为 0.5–8 米');
  for(const value of Object.values(s.laneMarks||{}))markAttributes(value);
  markAttributes(s.mark);
 }
 for(const k of ['shoulder','curb','median','sidewalk'])if(!Number.isFinite(c[k])||c[k]<0||c[k]>10)throw Error('路肩、路沿、人行道、隔离带宽度须为 0–10 米');
 for(const k of ['shoulderHeight','curbHeight','medianHeight','sidewalkHeight'])if(c[k]!==undefined&&(!Number.isFinite(c[k])||c[k]<0||c[k]>3))throw Error('路肩、路沿、人行道、隔离带高度须为 0–3 米');
 for(const sides of Object.values(roadAccessories(c)))for(const value of Object.values(sides)){if(!value||!Number.isFinite(value.width)||value.width<0||value.width>10)throw Error('设施各侧宽度须为 0–10 米');if(!Number.isFinite(value.height)||value.height<0||value.height>3)throw Error('设施各侧高度须为 0–3 米');}
 return c;
}
// Retain station profiles when driving-section edits split an unchanged facility lane.
function slicedLane(lane,offset,length){
 const copy=structuredClone(lane),names=new Set(copy.children.filter(n=>n.attributes.sOffset!==undefined).map(n=>n.name));
 for(const name of names){const values=children(copy,name).sort((a,b)=>Number(a.attributes.sOffset)-Number(b.attributes.sOffset)),active=values.filter(n=>Number(n.attributes.sOffset)<=offset).at(-1),keep=values.filter(n=>Number(n.attributes.sOffset)>offset&&Number(n.attributes.sOffset)<offset+length);
  for(const n of keep)n.attributes.sOffset=Number(n.attributes.sOffset)-offset;
  if(active){const first=structuredClone(active),t=offset-Number(first.attributes.sOffset);first.attributes.sOffset=0;if(['width','border'].includes(name)){const a=Number(first.attributes.a||0),b=Number(first.attributes.b||0),c=Number(first.attributes.c||0),d=Number(first.attributes.d||0);Object.assign(first.attributes,{a:a+b*t+c*t*t+d*t*t*t,b:b+2*c*t+3*d*t*t,c:c+3*d*t,d});}keep.unshift(first);}
  copy.children=copy.children.filter(n=>n.name!==name);copy.children.push(...keep);
 }
 copy.children=copy.children.filter(n=>n.name!=='link');return copy;
}
function lanes(c,length,original){
 const oldSections=children(child(original,'lanes'),'laneSection'),accessories=roadAccessories(c),preserve=c.accessoryPreserve||{};
 const starts=[...new Set([...c.sections.map(s=>s.s),...(accessoryTypes.some(type=>roadSides.some(side=>preserve[type]?.[side]))?oldSections.map(n=>Number(n.attributes.s)):[])])].sort((a,b)=>a-b);
 return node('lanes',{},(children(child(original,'lanes'),'laneOffset').map(serialize).join('')||node('laneOffset',{s:0,a:0,b:0,c:0,d:0}))+starts.map((start,index)=>{
 const end=starts[index+1]??length,L=end-start,designIndex=c.sections.findLastIndex(s=>s.s<=start),s=c.sections[designIndex],next=c.sections[designIndex+1],previous=c.sections[designIndex-1],designEnd=next?.s??length,designLength=designEnd-s.s,oldSection=oldSections.filter(n=>Number(n.attributes.s)<=start).at(-1),oldOffset=start-Number(oldSection?.attributes.s??0);
 let content=node('center',{},node('lane',{id:0,type:'none',level:'false'},node('roadMark',{sOffset:0,...markAttributes(s.laneMarks?.['0']??'yellow solid')})));
 for(const [side,sign]of [['left',1],['right',-1]]){
  let id=0,out='',drivingCount=0;
  const add=(type,w0,w1,mark,height=0,source=null)=>{
   id++;const laneId=id*sign,old=source??children(child(oldSection,side),'lane').find(l=>Number(l.attributes.id)===laneId),lastLane=source??children(child(oldSections.at(-1),side),'lane').find(l=>Number(l.attributes.id)===laneId);let links='';
   if(index>0)links+=node('predecessor',{id:laneId});else{const link=child(child(old,'link'),'predecessor');if(link)links+=serialize(link);}
   if(index<starts.length-1)links+=node('successor',{id:laneId});else{const link=child(child(lastLane,'link'),'successor');if(link)links+=serialize(link);}
   const selectedMark=s.laneMarks?.[String(laneId)];
   if(source){const copy=slicedLane(source,oldOffset,L);copy.attributes.id=laneId;copy.children.unshift(parseXml(node('link',{},links)));if(selectedMark!==undefined&&selectedMark!==markPreset(child(source,'roadMark'))){copy.children=copy.children.filter(n=>n.name!=='roadMark');copy.children.push(parseXml(node('roadMark',{sOffset:0,...markAttributes(selectedMark)})));}out+=serialize(copy);return;}
   let widths;
   if(type==='driving'){
    const driveIndex=drivingCount++,rampIn=previous&&driveIndex>=previous[side],rampOut=next&&driveIndex>=next[side],records=rampIn&&rampOut?[{s:0,...blend(0,s.width,designLength/2)},{s:designLength/2,...blend(s.width,0,designLength/2)}]:[{s:0,...blend(w0,w1,designLength)}];
    const lane=parseXml(node('lane',{},records.map(({s,...p})=>node('width',{sOffset:s,...p})).join('')));widths=slicedLane(lane,start-c.sections[designIndex].s,L).children.map(serialize).join('');
   }else widths=node('width',{sOffset:0,...blend(w0,w1,L)});
   out+=node('lane',{id:laneId,type,level:'false'},node('link',{},links)+widths+node('roadMark',{sOffset:0,...markAttributes(selectedMark??mark)})+node('height',{sOffset:0,inner:height,outer:height}));
  };
  const addAccessory=type=>{if(preserve[type]?.[side]){for(const lane of children(child(oldSection,side),'lane').filter(l=>l.attributes.type===type))add(type,0,0,'none',0,lane);}else{const value=accessories[type][side];if(value.width)add(type,value.width,value.width,type==='sidewalk'?'none':'solid',value.height);}};
  addAccessory('median');
  for(let i=0;i<s[side];i++)add('driving',previous&&i>=previous[side]?0:s.width,next&&i>=next[side]?0:s.endWidth,s.mark);
  for(const type of ['shoulder','curb','sidewalk'])addAccessory(type);
  if(out)content=side==='left'?node(side,{},out)+content:content+node(side,{},out);
 }
 return node('laneSection',{s:start},content);
 }).join(''));
}
/** Explicit section replacement leaves geometry, elevation and furniture untouched. */
export function configureRoad(xml,id,input){const e=entry(xml,id),length=Number(e.root.attributes.length),c=config(input,length);
 if(c.accessorySourceRoadId&&c.accessorySourceRoadId!==id)throw Error('设施来源道路已变化，请重新读取选中道路配置');
 if(e.root.attributes.rule==='LHT')throw Error('属性模板目前支持右侧通行道路');
 const text=lanes(c,length,e.root),newLanes=parseXml(text),oldLanes=child(e.root,'lanes');
 // Keep every driving-lane identity and any explicitly linked accessory lane intact at connected ends.
 for(const [type,last]of [['predecessor',false],['successor',true]])if(child(child(e.root,'link'),type)){
  const old=children(oldLanes,'laneSection').at(last?-1:0),now=children(newLanes,'laneSection').at(last?-1:0);
  const signature=n=>['left','right'].flatMap(side=>children(child(n,side),'lane').filter(l=>l.attributes.type==='driving'||children(child(l,'link'),'predecessor').length||children(child(l,'link'),'successor').length).map(l=>`${side}:${l.attributes.id}:${l.attributes.type}:${children(child(l,'link'),'predecessor').map(x=>x.attributes.id).join(',')}:${children(child(l,'link'),'successor').map(x=>x.attributes.id).join(',')}`)).sort().join('|');
  if(signature(old)!==signature(now))throw Error('连接端的行车道数量或已引用车道发生变化，会影响外部映射；请保留首末段行车道，并避免移动已有设施车道编号');
 }
 // Internal section links only exist when the same lane/type exists at the adjacent section.
 const sections=children(newLanes,'laneSection');
 for(const [i,section]of sections.entries())for(const side of ['left','right'])for(const lane of children(child(section,side),'lane'))for(const [type,j]of [['predecessor',i-1],['successor',i+1]])if(j>=0&&j<sections.length){const link=child(lane,'link');if(!children(child(sections[j],side),'lane').some(l=>l.attributes.id===lane.attributes.id&&l.attributes.type===lane.attributes.type))link.children=link.children.filter(n=>n.name!==type);}
 const replacements=spans(e.raw,n=>n.path.length===2&&['lanes','type'].includes(n.name));let raw=e.raw;
 for(const p of replacements.sort((a,b)=>b.start-a.start))raw=raw.slice(0,p.start)+(p.name==='lanes'?serialize(newLanes):'')+raw.slice(p.end);
 const at=spans(raw,n=>n.path.length===2&&n.name==='planView')[0].start;raw=raw.slice(0,at)+node('type',{s:0,type:c.type})+raw.slice(at);
 return {xml:xml.slice(0,e.span.start)+raw+xml.slice(e.span.end),id,optimized:true,affected:[id],catalog:[],report:[`道路 ${id}：配置 ${c.sections.length} 个车道段；宽度按段内平滑变化，增减车道在相邻段内渐入/渐出。请检查过渡长度与方向。`]};}
export function createRoad(xml,points,c){
 if(!Array.isArray(points)||points.length<2||points.length>65||points.some(p=>!['x','y','z'].every(k=>Number.isFinite(p[k]))))throw Error('请绘制 2–65 个有效控制点');
 let length=0,plan='',elevation='';for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],L=Math.hypot(b.x-a.x,b.y-a.y);if(L<1)throw Error('相邻绘制点水平距离至少 1 米');plan+=node('geometry',{s:length,x:a.x,y:a.y,hdg:Math.atan2(b.y-a.y,b.x-a.x),length:L},'<line/>');elevation+=node('elevation',{s:length,a:a.z,b:(b.z-a.z)/L,c:0,d:0});length+=L;}
 if(length>100000)throw Error('新道路长度超过 100 km，请分段绘制');
 c=config(c,length);c={...c,accessoryPreserve:undefined,accessorySourceRoadId:undefined};const ids=new Set(spans(xml,n=>n.path.length===2&&n.name==='road').map(n=>n.attributes.id));let i=1,id;do{id='drawn_'+i++;}while(ids.has(id));
 const raw=node('road',{id,name:'绘制道路 '+id,length,junction:-1,rule:'RHT'},node('planView',{},plan)+node('elevationProfile',{},elevation)+lanes(c,length));const insertion=spans(xml,n=>n.path.length===2&&n.name==='junction')[0]?.start??xml.lastIndexOf('</OpenDRIVE>');if(insertion<0)throw Error('无效 OpenDRIVE');
 let result=xml.slice(0,insertion)+raw+xml.slice(insertion);let controls=points.map(p=>({...p}));while(controls.length<5){let longest=0;for(let j=1;j<controls.length-1;j++)if(Math.hypot(controls[j+1].x-controls[j].x,controls[j+1].y-controls[j].y)>Math.hypot(controls[longest+1].x-controls[longest].x,controls[longest+1].y-controls[longest].y))longest=j;const a=controls[longest],b=controls[longest+1];controls.splice(longest+1,0,{x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});}
 result=editRoadShape(result,id,controls).xml;result=configureRoad(result,id,c).xml;
 return {xml:result,id,optimized:true,affected:[id],catalog:[{id,name:'绘制道路 '+id}],report:[`新建 ${id}：${points.length} 个控制点拟合曲线；尚未连接其他道路，可使用 A/B 连接。`]};
}

export {createViewerRoundabout} from './viewer-roundabout.js';

export function readRoadDesign(xml,id){const e=entry(xml,id),length=Number(e.root.attributes.length);const list=children(child(e.root,'lanes'),'laneSection');
 const valueAt=(lane,name,s,fallback=0)=>{const values=children(lane,name),p=values.filter(n=>Number(n.attributes.sOffset||0)<=s).at(-1)?.attributes;if(!p)return fallback;const t=s-Number(p.sOffset||0);return Number(p.a||0)+Number(p.b||0)*t+Number(p.c||0)*t*t+Number(p.d||0)*t*t*t;};
 const width=(lane,s,fallback=3.5)=>valueAt(lane,children(lane,'width').length?'width':'border',s,fallback);
 const height=(lane,field)=>{const profile=children(lane,'height').filter(n=>Number(n.attributes.sOffset||0)<=0).at(-1)?.attributes;return Number(profile?.[field]??0);};
 const sections=list.map((section,i)=>{const left=children(child(section,'left'),'lane').filter(l=>l.attributes.type==='driving'),right=children(child(section,'right'),'lane').filter(l=>l.attributes.type==='driving'),lane=right[0]||left[0],s=Number(section.attributes.s),L=Number(list[i+1]?.attributes.s??length)-s;return {s,left:left.length,right:right.length,width:width(lane,0),endWidth:width(lane,L),mark:markPreset(child(lane,'roadMark')),laneMarks:Object.fromEntries(['left','center','right'].flatMap(side=>children(child(section,side),'lane')).map(l=>[l.attributes.id,markPreset(child(l,'roadMark'))]))};});
 const sides=['left','right'],section=list[0],lanesBySide=Object.fromEntries(sides.map(side=>[side,children(child(section,side),'lane')]));
 const features=type=>Object.fromEntries(sides.map(side=>{const lane=lanesBySide[side].filter(l=>l.attributes.type===type);return [side,{width:lane.reduce((sum,l)=>sum+width(l,0,0),0),height:lane.length?lane.reduce((sum,l)=>sum+(height(l,'inner')+height(l,'outer'))/2,0)/lane.length:0}];}));
 const dimensions=type=>{const side=features(type),values=sides.map(key=>side[key]),total=type==='median'?values.reduce((sum,v)=>sum+v.width,0):(values[0].width+values[1].width)/2;return {width:total,height:(values[0].height+values[1].height)/2,sides:side};};
 const shoulder=dimensions('shoulder'),curb=dimensions('curb'),median=dimensions('median'),sidewalk=dimensions('sidewalk');
 const asymmetric=(a,b)=>Math.abs(a.width-b.width)>.001||Math.abs(a.height-b.height)>.001;
 return {length,design:{type:child(e.root,'type')?.attributes.type||'town',sections,shoulder:shoulder.width,shoulderHeight:shoulder.height,curb:curb.width,curbHeight:curb.height,median:median.width,medianHeight:median.height,sidewalk:sidewalk.width,sidewalkHeight:sidewalk.height,accessories:{shoulder:shoulder.sides,curb:curb.sides,median:median.sides,sidewalk:sidewalk.sides},accessoryPreserve:Object.fromEntries(accessoryTypes.map(type=>[type,{left:true,right:true}])),accessorySourceRoadId:id,accessoryDifferences:{shoulder:asymmetric(shoulder.sides.left,shoulder.sides.right),curb:asymmetric(curb.sides.left,curb.sides.right),median:asymmetric(median.sides.left,median.sides.right),sidewalk:asymmetric(sidewalk.sides.left,sidewalk.sides.right)}}};}
