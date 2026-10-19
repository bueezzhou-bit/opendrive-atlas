import {parseXml,child,children,xmlEscape as esc} from './xml-lite.js';
import {spans} from './viewer-delete.js';
/** Assign an existing two-ended connector to a common junction without changing geometry. */
export function assignViewerJunction(xml,id,junctionId){
  if(!/^[\w.-]{1,80}$/.test(junctionId)||junctionId==='-1')throw Error('路口 ID 需为字母、数字、下划线或短横线');
  const top=spans(xml,n=>n.path.length===2),roads=top.filter(n=>n.name==='road'),target=roads.find(n=>n.attributes.id===id);
  if(!target)throw Error('未找到连接道路');
  if(target.attributes.junction!=='-1')throw Error('该道路已属于路口；删除该连接道路可清理对应路口通行关系');
  const source=xml.slice(target.start,target.end),node=parseXml(source),links=child(node,'link')?.children??[];
  const before=links.find(n=>n.name==='predecessor'),after=links.find(n=>n.name==='successor');
  if(!before||!after||before.attributes.elementType!=='road'||after.attributes.elementType!=='road')throw Error('请选择两端均已连接外部道路的连接段，再加入路口');
  if(before.attributes.elementId===after.attributes.elementId)throw Error('暂不支持连接至同一外部道路的回环');
  if(node.attributes.rule==='LHT')throw Error('当前路口编辑仅支持右侧通行道路');
  const junction=top.find(n=>n.name==='junction'&&n.attributes.id===junctionId);
  if(junction&& !['default',undefined].includes(junction.attributes.type))throw Error('仅支持普通 common junction');
  const edits=[{...target,text:source.replace(/\bjunction\s*=\s*["'][^"']*["']/,`junction="${esc(junctionId)}"`)}],connections=[];
  const sections=children(child(node,'lanes'),'laneSection');
  for(const [link,section,sign,type] of [[before,sections[0],-1,'predecessor'],[after,sections.at(-1),1,'successor']]){
    const outer=roads.find(r=>r.attributes.id===link.attributes.elementId);
    if(!outer||outer.attributes.junction!=='-1')throw Error('路口连接段两端必须是外部道路');
    const endpoint=link.attributes.contactPoint==='start'?'predecessor':'successor',raw=xml.slice(outer.start,outer.end);
    const tags=spans(raw,n=>n.path.join('/')===`road/link/${endpoint}`);
    if(tags.length!==1||!(tags[0].attributes.elementType==='road'&&tags[0].attributes.elementId===id||tags[0].attributes.elementType==='junction'&&tags[0].attributes.elementId===junctionId))throw Error('外部道路端点存在其他连接，不能覆盖');
    const range=tags[0];let patched=raw.slice(0,range.start)+`<${endpoint} elementType="junction" elementId="${esc(junctionId)}"/>`+raw.slice(range.end);
    const laneSections=spans(patched,n=>n.path.join('/')==='road/lanes/laneSection'),boundary=endpoint==='predecessor'?laneSections[0]:laneSections.at(-1);
    const remove=spans(patched,n=>n.path.includes('lane')&&n.path.at(-2)==='link'&&n.name===endpoint&&n.start>boundary.start&&n.start<boundary.end);
    for(const r of remove.sort((a,b)=>b.start-a.start))patched=patched.slice(0,r.start)+patched.slice(r.end);
    edits.push({...outer,text:patched});
    const lanes=['left','right'].flatMap(side=>children(child(section,side),'lane')).filter(l=>Number(l.attributes.id)*sign>0&&l.attributes.type==='driving');
    const mappings=lanes.map(l=>{const relation=child(child(l,'link'),type);return relation?`<laneLink from="${esc(relation.attributes.id)}" to="${esc(l.attributes.id)}"/>`:'';}).join('');
    if(mappings)connections.push(`<connection id="${esc(id)}_${type}" incomingRoad="${esc(outer.attributes.id)}" connectingRoad="${esc(id)}" contactPoint="${type==='predecessor'?'start':'end'}">${mappings}</connection>`);
  }
  if(!connections.length)throw Error('没有可加入路口的行车道 laneLink');
  if(junction){const raw=xml.slice(junction.start,junction.end);edits.push({...junction,text:raw.endsWith('/>')?raw.slice(0,-2)+'>'+connections.join('')+'</junction>':raw.replace('</junction>',connections.join('')+'</junction>')});}
  for(const e of edits.sort((a,b)=>b.start-a.start))xml=xml.slice(0,e.start)+e.text+xml.slice(e.end);
  if(!junction)xml=xml.replace('</OpenDRIVE>',`<junction id="${esc(junctionId)}" name="Edited junction" type="default">${connections.join('')}</junction></OpenDRIVE>`);
  return {xml,id,junctionId,junctionEdited:true,vertices:0};
}
