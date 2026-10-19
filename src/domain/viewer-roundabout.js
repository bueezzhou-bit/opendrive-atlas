import {parseXml,children,xmlEscape as esc} from './xml-lite.js';
import {connectorGeometry} from './connection-geometry.js';

const attrs=a=>Object.entries(a).map(([k,v])=>`${k}="${esc(v)}"`).join(' ');
/** RHT circulation uses negative lanes along counterclockwise reference arcs. */
export function createViewerRoundabout(xml,{radius=18,armCount=4,entryLanes=1,exitLanes=1,ringLanes=1,approachLength=40,laneWidth=3.5,center={x:0,y:0,z:0},rotation=0}={}){
 if(!Number.isFinite(radius)||radius<12||radius>100)throw Error('环岛中心线半径须为 12–100 米');
 if(!Number.isInteger(armCount)||armCount<3||armCount>8)throw Error('环岛出入口数量须为 3–8');
 for(const value of [entryLanes,exitLanes,ringLanes])if(!Number.isInteger(value)||value<1||value>4)throw Error('入口、出口、环道车道数须为 1–4');
 if(!Number.isFinite(approachLength)||approachLength<15||approachLength>500)throw Error('进出道路长度须为 15–500 米');
 if(!Number.isFinite(laneWidth)||laneWidth<2||laneWidth>5)throw Error('车道宽度须为 2–5 米');
 if(!center||!['x','y','z'].every(k=>Number.isFinite(center[k]))||!Number.isFinite(rotation)||Math.abs(rotation)>360)throw Error('中心坐标和旋转角度无效');
 const root=parseXml(xml);if(root.name!=='OpenDRIVE')throw Error('无效 OpenDRIVE 文件');
 const occupied=new Set([...children(root,'road'),...children(root,'junction')].map(n=>n.attributes.id));let serial=1,id;
 do{id=`roundabout_group_${serial++}`;}while([...occupied].some(value=>value===id||value.startsWith(id+'_')));
 const roadId=(kind,i,k='')=>`${id}_${kind}_${i+1}${k===''?'':'_'+(k+1)}`,junctionId=i=>`${id}_junction_${i+1}`;
 const step=2*Math.PI/armCount,gap=step*.2,inner=radius-ringLanes*laneWidth/2,base=rotation*Math.PI/180,mouth=radius+ringLanes*laneWidth/2+Math.max(10,Math.max(entryLanes,exitLanes)*laneWidth),roads=[],junctions=[],catalog=[];
 if(inner<1)throw Error('半径不足以容纳环岛内车道，请增大半径');
 const point=(r,a,heading)=>({x:center.x+r*Math.cos(a),y:center.y+r*Math.sin(a),heading});
 const circular=(a,b)=>({length:inner*(b-a),plan:`<geometry s="0" x="${center.x+inner*Math.cos(a)}" y="${center.y+inner*Math.sin(a)}" hdg="${a+Math.PI/2}" length="${inner*(b-a)}"><arc curvature="${1/inner}"/></geometry>`});
 const straight=(p,length)=>({length,plan:`<geometry s="0" x="${p.x}" y="${p.y}" hdg="${p.heading}" length="${length}"><line/></geometry>`});
 const curve=(p,q)=>{const g=connectorGeometry(p,q);return {length:g.length,plan:g.segments.map(({s,x,y,hdg,length,type,...shape})=>`<geometry ${attrs({s,x,y,hdg,length})}><paramPoly3 ${attrs(shape)}/></geometry>`).join('')};};
 const laneEdge=(p,lane)=>({...p,x:p.x+Math.sin(p.heading)*(lane-1)*laneWidth,y:p.y-Math.cos(p.heading)*(lane-1)*laneWidth});
 const road=(rid,name,junction,g,count,before,after,maps)=>{
  const link=(type,value)=>value?`<${type} ${attrs(value)}/>`:'';
  const lanes=Array.from({length:count},(_,k)=>`<lane id="${-k-1}" type="driving" level="false">${maps?`<link><predecessor id="${maps[k][0]}"/><successor id="${maps[k][1]}"/></link>`:''}<width sOffset="0" a="${laneWidth}" b="0" c="0" d="0"/><roadMark sOffset="0" type="${k===count-1?'solid':'broken'}" color="white" width="0.15"/></lane>`).join('');
  roads.push(`<road ${attrs({id:rid,name,length:g.length,junction,rule:'RHT'})}><link>${link('predecessor',before)}${link('successor',after)}</link><type s="0" type="town"/><planView>${g.plan}</planView><elevationProfile><elevation s="0" a="${center.z}" b="0" c="0" d="0"/></elevationProfile><lanes><laneOffset s="0" a="0" b="0" c="0" d="0"/><laneSection s="0"><center><lane id="0" type="none"><roadMark sOffset="0" type="solid" color="white" width="0.15"/></lane></center><right>${lanes}</right></laneSection></lanes><userData code="atlas.roundabout" value="${id}"/><userData code="atlas.roundabout.center" value="${center.x},${center.y},${center.z}"/></road>`);catalog.push({id:rid,name});
 };
 const jr=i=>({elementType:'junction',elementId:junctionId(i)}),rr=(rid,contactPoint)=>({elementType:'road',elementId:rid,contactPoint});
 for(let i=0;i<armCount;i++){
  const theta=base+i*step,next=(i+1)%armCount,prev=(i+armCount-1)%armCount,inRing=roadId('ring',prev),outRing=roadId('ring',i),enter=roadId('entry',i),exit=roadId('exit',i),jid=junctionId(i),connections=[];
  road(outRing,`环岛 ${serial-1} · 环道 ${i+1}`,'-1',circular(theta+gap,theta+step-gap),ringLanes,jr(i),jr(next));
  const entryStart=point(mouth+approachLength,theta,theta+Math.PI),entryEnd=point(mouth,theta,theta+Math.PI),exitStart=point(mouth,theta,theta);
  road(enter,`环岛 ${serial-1} · 入口 ${i+1}`,'-1',straight(entryStart,approachLength),entryLanes,null,jr(i));
  road(exit,`环岛 ${serial-1} · 出口 ${i+1}`,'-1',straight(exitStart,approachLength),exitLanes,jr(i),null);
  const ringStart=point(inner,theta-gap,theta-gap+Math.PI/2),ringEnd=point(inner,theta+gap,theta+gap+Math.PI/2),through=roadId('through',i);
  road(through,`环岛 ${serial-1} · 环行连接 ${i+1}`,jid,circular(theta-gap,theta+gap),ringLanes,rr(inRing,'end'),rr(outRing,'start'),Array.from({length:ringLanes},(_,k)=>[-k-1,-k-1]));
  connections.push(`<connection id="through" incomingRoad="${inRing}" connectingRoad="${through}" contactPoint="start">${Array.from({length:ringLanes},(_,k)=>`<laneLink from="${-k-1}" to="${-k-1}"/>`).join('')}</connection>`);
  for(const [kind,from,to,fromPoint,toPoint,fromCount,toCount]of [['merge',enter,outRing,entryEnd,ringEnd,entryLanes,ringLanes],['leave',inRing,exit,ringStart,exitStart,ringLanes,exitLanes]]){
   for(let k=0;k<Math.max(fromCount,toCount);k++){const a=Math.min(k+1,fromCount),b=Math.min(k+1,toCount),cid=roadId(kind,i,k);road(cid,`环岛 ${serial-1} · ${kind==='merge'?'驶入':'驶出'} ${i+1}-${k+1}`,jid,curve(laneEdge(fromPoint,a),laneEdge(toPoint,b)),1,rr(from,'end'),rr(to,'start'),[[-a,-b]]);connections.push(`<connection id="${kind}_${k+1}" incomingRoad="${from}" connectingRoad="${cid}" contactPoint="start"><laneLink from="${-a}" to="-1"/></connection>`);}
  }
  junctions.push(`<junction id="${jid}" name="环岛 ${serial-1} 出入口 ${i+1}" type="default">${connections.join('')}</junction>`);
 }
 const end=xml.lastIndexOf('</OpenDRIVE>');if(end<0)throw Error('OpenDRIVE 缺少结束标签');
 return {xml:xml.slice(0,end)+roads.join('')+junctions.join('')+xml.slice(end),id:catalog[0].id,roundaboutId:id,optimized:true,affected:catalog.map(r=>r.id),catalog,report:[`新建环岛 ${id}：中心 (${center.x}, ${center.y}, ${center.z})，半径 ${radius} m，${armCount} 个路口，${ringLanes} 条环行车道。`,`已建立入口、环行、出口的道路连接及 junction laneLink；支持按 V 切换到环岛后整体移动。`]};
}
