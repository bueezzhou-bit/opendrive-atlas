import {parseXml,children,child,xmlEscape as escape} from './xml-lite.js';
import {spans} from './viewer-delete.js';
export function serializeTemplateNode(n){return `<${n.name}${Object.entries(n.attributes).map(([k,v])=>` ${k}="${escape(v)}"`).join('')}>${escape(n.text||'')}${n.children.map(serializeTemplateNode).join('')}</${n.name}>`;}
/** Import a closed subnetwork with a unique namespace, without modifying its source file. */
export function importStructureTemplate(xml,template,placement={}){
 const {x=0,y=0,z=0,rotation=0}=placement;
 if(![x,y,z,rotation].every(Number.isFinite)||Math.abs(rotation)>360)throw Error('请检查模板坐标与旋转角度');
 if(typeof template?.xml!=='string'||template.xml.length>16*1024*1024)throw Error('模板内容无效或超过 16 MiB');
 const root=parseXml(template.xml),roads=children(root,'road'),junctions=children(root,'junction'),sourceIds=new Map(roads.map(r=>[r,r.attributes.id]));
 if(!roads.length)throw Error('模板不含道路');
 let serial=1;while(xml.includes(`atlas_tpl_${serial}_`))serial++;const prefix=`atlas_tpl_${serial}_`,group=prefix+'group';
 const ids=new Map();
 function collect(n){if(n.attributes.id!==undefined&&['road','junction','signal','object','controller','bridge','tunnel'].includes(n.name))ids.set(n.name+':'+n.attributes.id,prefix+n.name+'_'+n.attributes.id);n.children.forEach(collect);}collect(root);
 const center=template.center||{x:0,y:0,z:0},angle=rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
 function visit(n,parent){const a=n.attributes;
  if(ids.has(n.name+':'+a.id))a.id=ids.get(n.name+':'+a.id);
  if(n.name==='road')a.junction=ids.get('junction:'+a.junction)||'-1';
  for(const k of ['incomingRoad','connectingRoad','linkedRoad','roadId'])if(a[k]!==undefined){if(!ids.has('road:'+a[k]))throw Error('模板存在外部道路引用 '+a[k]);a[k]=ids.get('road:'+a[k]);}
  if(a.elementType&&a.elementId!==undefined){const id=ids.get(a.elementType+':'+a.elementId);if(!id)throw Error('模板存在未闭合连接');a.elementId=id;}
  if(['signalReference','objectReference'].includes(n.name)){const key=n.name==='signalReference'?'signal':'object';a.id=ids.get(key+':'+a.id)||a.id;}
  if(a.signalId!==undefined)a.signalId=ids.get('signal:'+a.signalId)||a.signalId;
  if(n.name==='geometry'&&parent==='planView'){const dx=Number(a.x)-center.x,dy=Number(a.y)-center.y;a.x=x+dx*c-dy*s;a.y=y+dx*s+dy*c;a.hdg=Number(a.hdg)+angle;}
  if(['positionInertial','cornerGlobal'].includes(n.name)){const dx=Number(a.x)-center.x,dy=Number(a.y)-center.y;a.x=x+dx*c-dy*s;a.y=y+dx*s+dy*c;if(a.z!==undefined)a.z=Number(a.z)+z-center.z;if(a.hdg!==undefined)a.hdg=Number(a.hdg)+angle;}
  if(n.name==='elevation')a.a=Number(a.a)+z-center.z;
  n.children.forEach(v=>visit(v,n.name));
 }root.children.forEach(n=>visit(n,root.name));
 for(const road of roads){
  road.children=road.children.filter(n=>!(n.name==='userData'&&['atlas.template','atlas.roundabout','atlas.roundabout.center'].includes(n.attributes.code)));
  road.children.push({name:'userData',attributes:{code:'atlas.template',value:group},children:[],text:''});
  road.children.push({name:'userData',attributes:{code:'atlas.template.name',value:template.name||'道路模板'},children:[],text:''});
  if(template.source){
   const provenance={file:template.source,templateId:template.id,roadId:sourceIds.get(road)};
   // Keep redistribution notices with exported instances, not only in the library.
   if(template.license)Object.assign(provenance,{url:template.sourceUrl,revision:template.sourceRevision,sha256:template.sourceSha256,license:template.license});
   road.children.push({name:'userData',attributes:{code:'atlas.template.source',value:JSON.stringify(provenance)},children:[],text:''});
  }
  if(!child(road,'elevationProfile')?.children.length){let profile=child(road,'elevationProfile');if(!profile){profile={name:'elevationProfile',attributes:{},text:'',children:[]};road.children.push(profile);}profile.children.push({name:'elevation',attributes:{s:0,a:z-center.z,b:0,c:0,d:0},children:[],text:''});}
 }
 const end=xml.lastIndexOf('</OpenDRIVE>');if(end<0)throw Error('地图文档缺少结束标记');
 const insert=spans(xml,n=>n.path.length===2&&['junction','controller','junctionGroup'].includes(n.name))[0]?.start??end;
 const catalog=roads.map(r=>({id:r.attributes.id,name:r.attributes.name||template.name,templateId:group,templateName:template.name}));
 return {xml:xml.slice(0,insert)+roads.map(serializeTemplateNode).join('\n')+xml.slice(insert,end)+root.children.filter(n=>['junction','controller'].includes(n.name)).map(serializeTemplateNode).join('\n')+xml.slice(end),id:catalog[0].id,optimized:true,affected:catalog.map(r=>r.id),catalog,report:[`导入 ${template.name}：${roads.length} 条道路、${junctions.length} 个路口；可选中任一道路整体移动模板。`]};
}
