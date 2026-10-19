import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseXml,child,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad,profileValue} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
import {configureStructureTemplate,templateParameters} from '../src/domain/viewer-template-parameters.js';
import {importStructureTemplate} from '../src/domain/viewer-structure-template.js';
import {moveViewerGroup,groupMovePoints} from '../src/domain/viewer-groups.js';
const catalog=JSON.parse(fs.readFileSync('src/web/templates/source-catalog.json','utf8'));
const read=id=>JSON.parse(fs.readFileSync('src/web/templates/'+id+'.json','utf8'));
const blank='<OpenDRIVE><header revMajor="1" revMinor="6"/></OpenDRIVE>';
const laneIds=(r,end)=>new Set(r.sections.at(end==='end'?-1:0).lanes.map(l=>String(l.id)));
function validate(xml){
 const root=parseXml(xml),roads=children(root,'road').map(parseViewerRoad),map=new Map(roads.map(r=>[r.id,r])),junctions=children(root,'junction'),jids=new Set(junctions.map(j=>j.attributes.id));
 for(const r of roads)for(const l of r.links)assert(l.elementType==='road'?map.has(l.elementId):jids.has(l.elementId));
 for(const r of roads)for(const [i,section]of r.sections.entries())for(const lane of section.lanes)for(const link of lane.links||[]){
  const before=link.type==='predecessor',j=i+(before?-1:1),edge=r.links.find(l=>l.type===link.type);
  const target=j>=0&&j<r.sections.length?r.sections[j]:edge?.elementType==='road'?map.get(edge.elementId)?.sections.at(edge.contactPoint==='end'?-1:0):null;
  if(target)assert(target.lanes.some(l=>String(l.id)===String(link.id)),`${r.id} lane ${lane.id}: unresolved ${link.type} ${link.id}`);
 }
 for(const j of junctions)for(const c of children(j,'connection')){const a=c.attributes,from=map.get(a.incomingRoad),to=map.get(a.connectingRoad);assert(from&&to);const end=from.links.find(l=>l.elementType==='junction'&&l.elementId===j.attributes.id)?.type==='predecessor'?'start':'end';for(const l of children(c,'laneLink')){assert(laneIds(from,end).has(l.attributes.from),`${from.id} from ${l.attributes.from}`);assert(laneIds(to,a.contactPoint).has(l.attributes.to),`${to.id} to ${l.attributes.to}`);}}
 return roads;
}
test('source catalog contains usable complete structures and no generic or pending placeholders',()=>{
 assert(catalog.templates.length>=30);assert(!catalog.templates.some(t=>t.pending||t.id.startsWith('std-')));
 assert.equal(catalog.templates.filter(t=>t.category==='roundabout').length,2);
 for(const entry of catalog.templates){const t=read(entry.id);assert.equal(validate(t.xml).length,t.roadIds.length);assert.equal(configureStructureTemplate(t).xml,t.xml);}
});
test('junction parameters expand source movements with valid lane references and scale geometry coherently',()=>{
 for(const entry of catalog.templates.filter(t=>t.category==='junction')){
  const t=read(entry.id),defaults=templateParameters(t),original=validate(t.xml),changed=configureStructureTemplate(t,{laneFactor:2,width:3.5}),roads=validate(changed.xml),scale=changed.parameterOverrides.planScale;
  assert.equal(roads.length,original.length);
  for(let i=0;i<roads.length;i++){const a=original[i],b=roads[i];assert.equal(a.sections.length,b.sections.length);for(let j=0;j<a.sections.length;j++)assert.equal(b.sections[j].lanes.filter(l=>l.type==='driving').length,a.sections[j].lanes.filter(l=>l.type==='driving').length*2);
   for(const f of [0,.3,1]){const p=pointOnRoad(a,a.length*f),q=pointOnRoad(b,b.length*f);assert(Math.abs(q.x-(t.center.x+(p.x-t.center.x)*scale))<1e-4);assert(Math.abs(q.y-(t.center.y+(p.y-t.center.y)*scale))<1e-4);assert(Math.abs(profileValue(a.elevation,a.length*f)-profileValue(b.elevation,b.length*f))<1e-4);}
  }
  assert(defaults.baseWidth>0);
 }
});
test('real complex source template imports, serializes and moves as one group without losing members',()=>{
 const t=read('source-c225716'),result=importStructureTemplate(blank,t,{x:0,y:0,z:0,rotation:20}),roads=validate(result.xml);assert.equal(roads.length,t.roadIds.length);
 const group={kind:'template',id:result.catalog[0].templateId},before=groupMovePoints(result.xml,group),moved=moveViewerGroup(result.xml,group,{x:12,y:-7,z:2,rotation:0}),after=groupMovePoints(moved.xml,group);validate(moved.xml);
 for(let i=0;i<before.points.length;i++){assert(Math.abs(after.points[i].x-before.points[i].x-12)<1e-4);assert(Math.abs(after.points[i].y-before.points[i].y+7)<1e-4);assert(Math.abs(after.points[i].z-before.points[i].z-2)<1e-4);}
});
