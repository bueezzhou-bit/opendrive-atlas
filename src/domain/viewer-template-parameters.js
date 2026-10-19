import {parseXml,child,children} from './xml-lite.js';
import {serializeTemplateNode} from './viewer-structure-template.js';

const sides=['left','right'];
const sections=r=>children(child(r,'lanes'),'laneSection');
const lanes=s=>sides.flatMap(side=>children(child(s,side),'lane'));
const driving=l=>l.attributes.type==='driving';
export function templateParameters(template){
 const roads=children(parseXml(template.xml),'road'),widths=roads.flatMap(r=>sections(r).flatMap(s=>lanes(s).filter(driving).map(l=>Number(child(l,'width')?.attributes.a)).filter(w=>w>.5)));
 widths.sort((a,b)=>a-b);
 return {baseWidth:widths[Math.floor(widths.length/2)]||3.5,counts:[...new Set(roads.filter(r=>r.attributes.junction==='-1').flatMap(r=>sections(r).map(s=>lanes(s).filter(driving).length)))].sort((a,b)=>a-b)};
}

/** Subdivide every source lane consistently, preserving each original movement and grade. */
export function configureStructureTemplate(template,{laneFactor=1,width}={}){
 if(!Number.isInteger(laneFactor)||laneFactor<1||laneFactor>4)throw Error('车道数量倍数须为 1–4');
 const defaults=templateParameters(template),targetWidth=width??defaults.baseWidth;
 if(!Number.isFinite(targetWidth)||targetWidth<.5||targetWidth>8)throw Error('基准车道宽度须为 0.5–8 米');
 if(laneFactor===1&&Math.abs(targetWidth-defaults.baseWidth)<1e-9)return template;
 const root=parseXml(template.xml),roads=children(root,'road'),byId=new Map(roads.map(r=>[r.attributes.id,r])),maps=new Map(),scale=laneFactor*targetWidth/defaults.baseWidth;
 for(const road of roads){const sm=[];for(const section of sections(road)){
  const mapping=new Map();for(const side of sides){let id=0;for(const lane of children(child(section,side),'lane').sort((a,b)=>Math.abs(Number(a.attributes.id))-Math.abs(Number(b.attributes.id))))mapping.set(lane.attributes.id,Array.from({length:driving(lane)?laneFactor:1},()=>String((side==='left'?1:-1)*++id)));}sm.push(mapping);
 }maps.set(road.attributes.id,sm);}
 const endpointMap=(road,end)=>maps.get(road?.attributes.id)?.at(end==='end'?-1:0);
 for(const road of roads){const ss=sections(road);for(const [i,section] of ss.entries())for(const side of sides){const holder=child(section,side);if(!holder)continue;
  holder.children=holder.children.flatMap(lane=>{if(lane.name!=='lane')return [lane];const replacements=maps.get(road.attributes.id)[i].get(lane.attributes.id);return replacements.map((id,copy)=>{
   const next=structuredClone(lane);next.attributes.id=id;
   for(const link of children(child(next,'link'),'predecessor').concat(children(child(next,'link'),'successor'))){
    const before=link.name==='predecessor',j=i+(before?-1:1),edge=child(child(road,'link'),link.name);
    const target=j>=0&&j<ss.length?maps.get(road.attributes.id)[j]:edge?.attributes.elementType==='road'?endpointMap(byId.get(edge.attributes.elementId),edge.attributes.contactPoint):null;
    const ids=target?.get(link.attributes.id);if(ids)link.attributes.id=ids[Math.min(copy,ids.length-1)];
   }
   if(driving(lane))for(const w of children(next,'width'))for(const k of ['a','b','c','d'])w.attributes[k]=Number(w.attributes[k]||0)/laneFactor;
   return next;
  });});
 }}
 for(const junction of children(root,'junction'))for(const connection of children(junction,'connection')){
  const a=connection.attributes,incoming=byId.get(a.incomingRoad),connector=byId.get(a.connectingRoad),edge=children(child(incoming,'link'),'predecessor').concat(children(child(incoming,'link'),'successor')).find(l=>l.attributes.elementType==='junction'&&l.attributes.elementId===junction.attributes.id),from=endpointMap(incoming,edge?.name==='predecessor'?'start':'end'),to=endpointMap(connector,a.contactPoint);
  connection.children=connection.children.flatMap(l=>{if(l.name!=='laneLink')return [l];const aa=from?.get(l.attributes.from),bb=to?.get(l.attributes.to);if(!aa||!bb)throw Error('源模板车道映射不完整，不能修改车道参数');return Array.from({length:Math.max(aa.length,bb.length)},(_,i)=>({...l,attributes:{from:aa[Math.min(i,aa.length-1)],to:bb[Math.min(i,bb.length-1)]}}));});
 }
 const center=template.center;
 function multiply(a,key,factor){if(a[key]!==undefined)a[key]=Number(a[key])*factor;}
 function polynomial(a,factor,stationScale){for(const [i,k] of ['a','b','c','d'].entries())multiply(a,k,factor/stationScale**i);}
 function scaleNode(n,parent){const a=n.attributes;
  // Longitudinal positions use the same scale as plan geometry; altitude is unchanged.
  for(const k of ['s','sOffset','sStart','sEnd'])multiply(a,k,scale);
  if(n.name==='road')multiply(a,'length',scale);
  if(n.name==='geometry'&&parent==='planView'){a.x=center.x+(Number(a.x)-center.x)*scale;a.y=center.y+(Number(a.y)-center.y)*scale;multiply(a,'length',scale);}
  if(n.name==='arc')multiply(a,'curvature',1/scale);
  if(n.name==='spiral')for(const k of ['curvStart','curvEnd'])multiply(a,k,1/scale);
  if(n.name==='poly3')polynomial(a,scale,scale);
  if(n.name==='paramPoly3')for(const axis of ['U','V'])for(const [i,k]of ['a','b','c','d'].entries())multiply(a,k+axis,scale/(a.pRange==='normalized'?1:scale**i));
  if(['width','border','laneOffset'].includes(n.name))polynomial(a,scale,scale);
  if(['elevation','superelevation','crossfall'].includes(n.name))polynomial(a,1,scale);
  if(['signal','signalReference','object','repeat'].includes(n.name))for(const k of ['t','tStart','tEnd'])multiply(a,k,scale);
  if(n.name==='repeat')for(const k of ['length','distance'])multiply(a,k,scale);
  n.children.forEach(c=>scaleNode(c,n.name));
 }
 root.children.forEach(n=>scaleNode(n,root.name));
 return {...template,xml:serializeTemplateNode(root),parameterOverrides:{laneFactor,width:targetWidth,planScale:scale}};
}
