import { parseXml ,xmlEscape as escape} from './xml-lite.js';
import { parseViewerRoad, profileValue, sampleViewerRoad } from './viewer-map.js';
import { pointOnRoad } from './geometry.js';
import { blend, connectorGeometry } from './connection-geometry.js';

const requireValue=(condition,message)=>{if(!condition)throw new Error(message);};
const attrs=values=>Object.entries(values).map(([k,v])=>`${k}="${escape(v)}"`).join(' ');
const polynomial=(tag,start,values)=>`<${tag} ${attrs({...start,...values})}/>`;

function laneBoundary(road,end) {
  const section=end?road.sections.at(-1):road.sections[0],s=end?road.length-section.s:0;
  return section.lanes.filter(l=>l.id!==0).map(l=>{
    requireValue(!l.links.some(link=>link.type===(end?'successor':'predecessor')),'端点车道已有连接，请先检查源文件拓扑');
    requireValue(l.widths.length,'暂不支持仅使用 border 定义的车道');
    const width=profileValue(l.widths,s,'sOffset');requireValue(Number.isFinite(width)&&width>0.001,'连接端存在零宽车道，请选择其他道路段');
    return {id:l.id,type:l.type,width};
  });
}

/** Match by same-side lane order. Only an unambiguous additional outer lane may taper. */
function matchLanes(a,b) {
  const result=[];
  for(const sign of [1,-1]){
    const left=a.filter(l=>Math.sign(l.id)===sign).sort((x,y)=>Math.abs(x.id)-Math.abs(y.id));
    const right=b.filter(l=>Math.sign(l.id)===sign).sort((x,y)=>Math.abs(x.id)-Math.abs(y.id));
    requireValue(Boolean(left.length)===Boolean(right.length),'两侧车道方向不匹配，不能自动连接');
    let i=0,j=0;
    while(i<left.length||j<right.length){
      const x=left[i],y=right[j];let first=x,last=y;
      if(x?.type===y?.type){i++;j++;}
      else if(!x){first=null;j++;}
      else if(!y){last=null;i++;}
      else if(left.slice(i).filter(l=>l.type===y.type).length===1&&x.type==='driving'){last=null;i++;}
      else if(right.slice(j).filter(l=>l.type===x.type).length===1&&y.type==='driving'){first=null;j++;}
      else throw new Error('车道类型顺序不匹配，需要手动设计连接');
      result.push({id:sign*(result.filter(l=>Math.sign(l.id)===sign).length+1),first,last,type:(first||last).type});
    }
  }
  requireValue(result.some(l=>l.first&&l.last&&l.type==='driving'),'没有可连续连接的行车道');return result;
}

function insertLink(block,tag,type) {
  if(/<link\s*\/>/.test(block))return block.replace(/<link\s*\/>/,`<link>${tag}</link>`);
  if(/<link\b[^>]*>/.test(block))return block.replace(/(<link\b[^>]*>)([\s\S]*?)(<\/link>)/,(_,open,inner,close)=>`${open}${type==='predecessor'?tag+inner:inner+tag}${close}`);
  return block.replace(/(^<[^>]+>)/,`$1<link>${tag}</link>`);
}

function patchRoad(xml,type,id,lanes,end) {
  const start=xml.indexOf('<planView'),prefix=xml.slice(0,start),rest=xml.slice(start);
  xml=insertLink(prefix,`<${type} elementType="road" elementId="${escape(id)}" contactPoint="${end?'start':'end'}"/>`,type)+rest;
  const sections=[...xml.matchAll(/<laneSection\b[^>]*>[\s\S]*?<\/laneSection>/g)],section=end?sections.at(-1):sections[0];
  const updated=section[0].replace(/<lane\b[^>]*>[\s\S]*?<\/lane>/g,block=>{
    const sourceId=Number(parseXml(block).attributes.id),match=lanes.find(l=>(end?l.first:l.last)?.id===sourceId);
    return match?insertLink(block,`<${type} id="${match.id}"/>`,type):block;
  });
  return xml.slice(0,section.index)+updated+xml.slice(section.index+section[0].length);
}

/** Return a complete locally editable XML snapshot; errors never change the input. */
export function connectViewerXml(xml,fromId,toId,{vertexBudget=12000000,step=2}={}) {
  requireValue(fromId!==toId,'请选择两条不同道路');
  // Skip comments and CDATA so embedded examples cannot be mistaken for source roads.
  const nodes=[];let depth=0,start=-1;
  for(const token of xml.matchAll(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(?:[^>"']|"[^"]*"|'[^']*')*>/g)){
    const text=token[0];if(text.startsWith('<!')||text.startsWith('<?'))continue;
    const closing=text.startsWith('</'),name=text.match(/^<\/?([^\s/>]+)/)?.[1],empty=/\/\s*>$/.test(text);
    if(!closing&&name==='road'&&depth===1)start=token.index;
    if(closing)depth--;else if(!empty)depth++;
    if(closing&&name==='road'&&depth===1&&start>=0){const match=[xml.slice(start,token.index+text.length)];match.index=start;nodes.push(match);start=-1;}
  }
  const ids=new Set();let a,b;
  for(const match of nodes){const header=parseXml(match[0].slice(0,match[0].indexOf('>')+1).replace(/>$/,'/>')),id=header.attributes.id;requireValue(!ids.has(id),'地图含重复道路 ID');ids.add(id);if(id===fromId)a=match;if(id===toId)b=match;}
  requireValue(a&&b,'找不到所选道路，请重新载入地图');
  const from=parseViewerRoad(parseXml(a[0])),to=parseViewerRoad(parseXml(b[0]));
  requireValue(from.junction==='-1'&&to.junction==='-1','暂不支持对路口内部道路补建连接');
  requireValue(!from.links.some(l=>l.type==='successor'),'A 道路终点已有 successor 连接');
  requireValue(!to.links.some(l=>l.type==='predecessor'),'B 道路起点已有 predecessor 连接');
  const p=pointOnRoad(from,from.length),q=pointOnRoad(to,0),gap=Math.hypot(p.x-q.x,p.y-q.y);
  requireValue(gap<=10000,'端点距离超过 10000 米，请选择更近的道路');
  if(gap<0.1){
    requireValue(Math.cos(p.heading-q.heading)>.99,'重合端点的朝向不同，需要路口连接曲线');
    const lanes=matchLanes(laneBoundary(from,true),laneBoundary(to,false));
    requireValue(lanes.every(l=>l.first&&l.last&&Math.abs(l.first.width-l.last.width)<.01),'重合端点车道不连续，需要预留过渡路段');
    const edits=[{match:a,text:patchRoad(a[0],'successor',toId,lanes.map(l=>({...l,id:l.last.id})),true)},{match:b,text:patchRoad(b[0],'predecessor',fromId,lanes.map(l=>({...l,id:l.first.id})),false)}].sort((x,y)=>y.match.index-x.match.index);
    for(const {match,text} of edits)xml=xml.slice(0,match.index)+text+xml.slice(match.index+match[0].length);
    return {xml,id:fromId,direct:true,length:0,vertices:0,fromId,toId};
  }
  const heading=Math.atan2(q.y-p.y,q.x-p.x);
  requireValue(Math.cos(p.heading-heading)>0&&Math.cos(q.heading-heading)>0,'端点朝向与连接方向不一致，请交换 A/B 或选择其他道路');
  const lanes=matchLanes(laneBoundary(from,true),laneBoundary(to,false));
  let number=1;while(ids.has(`connection_${number}`))number++;const id=`connection_${number}`;
  const {segments,length}=connectorGeometry(p,q),taper=Math.min(400,length);
  const roadLinks=`<link><predecessor elementType="road" elementId="${escape(fromId)}" contactPoint="end"/><successor elementType="road" elementId="${escape(toId)}" contactPoint="start"/></link>`;
  const laneXml=l=>{
    const widths=l.first&&l.last?[{sOffset:0,...blend(l.first.width,l.last.width,length)}]:l.first?[{sOffset:0,...blend(l.first.width,0,taper)},{sOffset:taper,a:0,b:0,c:0,d:0}]:[{sOffset:0,a:0,b:0,c:0,d:0},{sOffset:length-taper,...blend(0,l.last.width,taper)}];
    if(widths.length>1&&widths[0].sOffset===widths[1].sOffset)widths.shift();
    if(widths.at(-1).sOffset===length)widths.pop();
    return `<lane id="${l.id}" type="${escape(l.type)}" level="false"><link>${l.first?`<predecessor id="${l.first.id}"/>`:''}${l.last?`<successor id="${l.last.id}"/>`:''}</link>${widths.map(w=>polynomial('width',{},w)).join('')}<roadMark sOffset="0" type="${l.type==='driving'?'broken':'solid'}" color="white" width="0.15"/></lane>`;
  };
  const profile=(tag,recordsA,recordsB)=>polynomial(tag,{s:0},blend(profileValue(recordsA,from.length),profileValue(recordsB,0),length));
  const newRoad=`<road id="${id}" name="推算连接 ${escape(fromId)} → ${escape(toId)}" length="${length}" junction="-1">${roadLinks}<planView>${segments.map(({type,s,x,y,hdg,length,...shape})=>`<geometry ${attrs({s,x,y,hdg,length})}><paramPoly3 ${attrs(shape)}/></geometry>`).join('')}</planView><elevationProfile>${profile('elevation',from.elevation,to.elevation)}</elevationProfile><lateralProfile>${profile('superelevation',from.bank,to.bank)}</lateralProfile><lanes>${profile('laneOffset',from.offsets,to.offsets)}<laneSection s="0">${lanes.some(l=>l.id>0)?`<left>${lanes.filter(l=>l.id>0).map(laneXml).join('')}</left>`:''}<center><lane id="0" type="none"/></center>${lanes.some(l=>l.id<0)?`<right>${lanes.filter(l=>l.id<0).map(laneXml).join('')}</right>`:''}</laneSection></lanes><objects/><signals/><userData code="openx.inferredConnection" value="Synthetic endpoint interpolation; not surveyed"/></road>`;
  const parsed=parseViewerRoad(parseXml(newRoad)),sampled=sampleViewerRoad(parsed,step);
  requireValue(sampled.positions.length/3<=vertexBudget,'连接后超出地图顶点预算，请先分区');
  const changes=[{match:a,text:patchRoad(a[0],'successor',id,lanes,true)},{match:b,text:patchRoad(b[0],'predecessor',id,lanes,false)}].sort((x,y)=>y.match.index-x.match.index);
  let result=xml;for(const {match,text}of changes)result=result.slice(0,match.index)+text+result.slice(match.index+match[0].length);
  const insertion=result.search(/<controller\b|<junction\b|<junctionGroup\b|<station\b|<\/OpenDRIVE>/);requireValue(insertion>0,'缺少 OpenDRIVE 根节点');
  result=result.slice(0,insertion)+newRoad+'\n'+result.slice(insertion);
  return {xml:result,id,length,fromId,toId,vertices:sampled.positions.length/3};
}
