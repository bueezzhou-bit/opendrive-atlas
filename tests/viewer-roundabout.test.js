import test from 'node:test';
import assert from 'node:assert/strict';
import {createViewerRoundabout} from '../src/domain/viewer-roundabout.js';
import {createRoad} from '../src/domain/viewer-design.js';
import {connectViewerXml} from '../src/domain/viewer-connect.js';
import {moveViewerGroup,groupMovePoints,indexRoundabouts} from '../src/domain/viewer-groups.js';
import {parseXml,child,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad,sampleViewerRoad,surfacePoint} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
import {spans} from '../src/domain/viewer-delete.js';
const parse=xml=>children(parseXml(xml),'road').map(parseViewerRoad);
const near=(a,b,eps=1e-5)=>assert.ok(Math.hypot(...a.map((v,i)=>v-b[i]))<eps,`${a} != ${b}`);
const rawRoad=(xml,id)=>{const s=spans(xml,n=>n.path.length===2&&n.name==='road'&&n.attributes.id===id)[0];return xml.slice(s.start,s.end);};
function audit(xml,width=3.5){
 const root=parseXml(xml),roads=new Map(parse(xml).map(r=>[r.id,r])),junctions=children(root,'junction'),edges=new Map(),add=(a,b)=>{if(!edges.has(a))edges.set(a,[]);edges.get(a).push(b);};
 for(const j of junctions)for(const c of children(j,'connection')){const a=c.attributes,from=roads.get(a.incomingRoad),to=roads.get(a.connectingRoad);assert.ok(from&&to);assert.equal(to.junction,j.attributes.id);assert.ok(from.links.some(l=>l.type==='successor'&&l.elementId===j.attributes.id));for(const link of children(c,'laneLink')){const f=Number(link.attributes.from),t=Number(link.attributes.to);assert.ok(from.sections.at(-1).lanes.some(l=>l.id===f));assert.ok(to.sections[0].lanes.some(l=>l.id===t));near(surfacePoint(from,from.length,(f+.5)*width),surfacePoint(to,0,(t+.5)*width));add(`${from.id}:${f}`,`${to.id}:${t}`);}}
 for(const road of roads.values())if(road.junction!=='-1'){const next=roads.get(road.links.find(l=>l.type==='successor').elementId);for(const lane of road.sections.at(-1).lanes.filter(l=>l.id<0)){const target=Number(lane.links.find(l=>l.type==='successor').id);near(surfacePoint(road,road.length,(lane.id+.5)*width),surfacePoint(next,0,(target+.5)*width));add(`${road.id}:${lane.id}`,`${next.id}:${target}`);}}
 return {roads,junctions,edges};
}
test('roundabouts have connected junction movements, lane continuity and entry-to-exit routes',()=>{
 for(const counts of [[1,1,1,3],[2,1,2,4],[1,3,2,5]]){
  const [entryLanes,exitLanes,ringLanes,armCount]=counts,result=createViewerRoundabout('<OpenDRIVE/>'.replace('/>','></OpenDRIVE>'),{radius:30,entryLanes,exitLanes,ringLanes,armCount,center:{x:350,y:-210,z:7},rotation:17}),{roads,junctions,edges}=audit(result.xml);
  assert.equal(junctions.length,armCount);assert.equal(indexRoundabouts([...roads.values()].map(r=>sampleViewerRoad(r,2,[0,0,0]))).size,1);
  const exits=[...roads.values()].filter(r=>r.id.includes('_exit_'));
  for(const entry of [...roads.values()].filter(r=>r.id.includes('_entry_')))for(const lane of entry.sections[0].lanes.filter(l=>l.id<0)){const queue=[`${entry.id}:${lane.id}`],seen=new Set();while(queue.length){const k=queue.pop();if(seen.has(k))continue;seen.add(k);queue.push(...edges.get(k)||[]);}for(const exit of exits)for(const out of exit.sections[0].lanes.filter(l=>l.id<0))assert.ok(seen.has(`${exit.id}:${out.id}`));}
  assert.ok([...roads.values()].every(r=>r.roundaboutId===result.roundaboutId&&r.roundaboutCenter.join(',')==='350,-210,7'));
  const another=createViewerRoundabout(result.xml,{center:{x:0,y:200,z:0}});assert.notEqual(another.roundaboutId,result.roundaboutId);assert.equal(new Set(parse(another.xml).map(r=>r.id)).size,parse(another.xml).length);
 }
 assert.throws(()=>createViewerRoundabout('<OpenDRIVE></OpenDRIVE>',{radius:5}),/半径/);
});
test('whole roundabout moves rigidly and retains junction/lane topology',()=>{
 const original=createViewerRoundabout('<OpenDRIVE></OpenDRIVE>',{center:{x:100,y:50,z:3}}),group={kind:'roundabout',id:original.roundaboutId},moved=moveViewerGroup(original.xml,group,{x:12,y:-8,z:2,rotation:30});audit(moved.xml);
 const before=parse(original.xml),after=parse(moved.xml),angle=Math.PI/6;
 for(const a of before){const b=after.find(r=>r.id===a.id);assert.equal(a.length,b.length);assert.deepEqual(a.links,b.links);const p=pointOnRoad(a,a.length/2),q=pointOnRoad(b,b.length/2);near([q.x,q.y],[112+(p.x-100)*Math.cos(angle)-(p.y-50)*Math.sin(angle),42+(p.x-100)*Math.sin(angle)+(p.y-50)*Math.cos(angle)]);assert.deepEqual(b.roundaboutCenter,[112,42,5]);}
 assert.deepEqual(groupMovePoints(moved.xml,group).center,{x:112,y:42,z:5});
});
test('group movement preserves external far endpoints and unrelated road XML',()=>{
 const original=createViewerRoundabout('<OpenDRIVE></OpenDRIVE>'),entry=parse(original.xml).find(r=>r.id.includes('_entry_1')),p=pointOnRoad(entry,0),design={type:'town',shoulder:0,curb:0,median:0,sections:[{s:0,left:0,right:1,width:3.5,endWidth:3.5,mark:'broken'}]},outside=createRoad(original.xml,[{x:p.x+60,y:p.y,z:0},{x:p.x,y:p.y,z:0}],design),connected=connectViewerXml(outside.xml,outside.id,entry.id).xml,spare=createRoad(connected,[{x:500,y:500,z:0},{x:600,y:500,z:0}],design),moved=moveViewerGroup(spare.xml,{kind:'roundabout',id:original.roundaboutId},{x:8,y:4,z:2,rotation:10});
 const roads=new Map(parse(moved.xml).map(r=>[r.id,r])),a=roads.get(outside.id),b=roads.get(entry.id);near(surfacePoint(a,a.length,-1.75),surfacePoint(b,0,-1.75));near(surfacePoint(a,0,-1.75),surfacePoint(parse(spare.xml).find(r=>r.id===outside.id),0,-1.75));assert.equal(rawRoad(moved.xml,spare.id),rawRoad(spare.xml,spare.id));assert.ok(moved.affected.includes(outside.id));
});
test('a junction moves its connectors and attached endpoints without changing neighboring junctions',()=>{
 const original=createViewerRoundabout('<OpenDRIVE></OpenDRIVE>'),jid=children(parseXml(original.xml),'junction')[0].attributes.id,untouched=parse(original.xml).find(r=>r.junction!=='-1'&&r.junction!==jid),moved=moveViewerGroup(original.xml,{kind:'junction',id:jid},{x:1,y:2,z:0,rotation:3});audit(moved.xml);assert.equal(rawRoad(moved.xml,untouched.id),rawRoad(original.xml,untouched.id));
});

test('group movement rejects missing references even when another connection resolves the same seam',()=>{
 const {xml,roundaboutId}=createViewerRoundabout('<OpenDRIVE></OpenDRIVE>');
 const brokenJunction=xml.replace(/connectingRoad="[^"]+"/, 'connectingRoad="missing_connector"');
 assert.throws(()=>moveViewerGroup(brokenJunction,{kind:'roundabout',id:roundaboutId},{x:2}),/缺失或不明确/);
 const brokenRoad=xml.replace(/elementType="road" elementId="[^"]+" contactPoint="end"/, 'elementType="road" elementId="missing_road" contactPoint="end"');
 assert.notEqual(brokenRoad,xml);
 assert.throws(()=>moveViewerGroup(brokenRoad,{kind:'roundabout',id:roundaboutId},{x:2}),/缺失或不明确/);
});
