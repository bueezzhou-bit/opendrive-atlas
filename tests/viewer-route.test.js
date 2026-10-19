import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoad} from '../src/domain/viewer-design.js';
import {createViewerJunctionMovements} from '../src/domain/viewer-optimize.js';
import {parseXml,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad,readMapStream} from '../src/domain/viewer-map.js';
import {buildRouteGraph,snapRoutePoint,planRoute,laneCenter} from '../src/domain/viewer-route.js';
const blank='<OpenDRIVE><header revMajor="1" revMinor="6"/></OpenDRIVE>';
function fixture(){let xml=blank;for(const [a,b]of [[[-90,0],[-20,0]],[[20,0],[90,0]],[[0,90],[0,20]],[[0,-20],[0,-90]]])xml=createRoad(xml,[a,b].map(([x,y])=>({x,y,z:0})),{type:'town',shoulder:0,curb:0,median:0,sections:[{s:0,left:3,right:3,width:3.5,endWidth:3.5,mark:'broken'}]}).xml;return createViewerJunctionMovements(xml,'J',[{roadId:'drawn_1',end:'end'},{roadId:'drawn_2',end:'start'},{roadId:'drawn_3',end:'end'},{roadId:'drawn_4',end:'start'}]).xml;}
function graph(xml){const root=parseXml(xml);return buildRouteGraph(children(root,'road').map(parseViewerRoad),children(root,'junction'));}
const snap=(g,id,s,l)=>{const r=g.byRoad.get(id);return snapRoutePoint(g,id,laneCenter(r,0,l,s));};
test('junction routes follow lane mappings, reject forbidden turns and keep sparse points on centers',()=>{const g=graph(fixture());assert.equal(g.issueCount,0,JSON.stringify(g.issues));const a=snap(g,'drawn_1',10,-2),b=snap(g,'drawn_2',60,-1),route=planRoute(g,[a,b]);assert.equal(route.segments.length,3);assert(route.distance>=160&&route.distance<165);assert(route.waypoints.length<route.dense.length/3);for(const p of route.waypoints)assert.deepEqual(p.position,laneCenter(g.byRoad.get(p.roadId),p.section,p.laneId,p.s));assert(planRoute(g,[snap(g,'drawn_1',10,-1),b]).laneChanges.length>0);assert.throws(()=>planRoute(g,[snap(g,'drawn_1',65,-1),b]),/无可行路线/);});
test('same-lane travel respects direction, waypoint order, LHT and disconnected roads',()=>{const g=graph(fixture());const a=snap(g,'drawn_1',10,-2),v=snap(g,'drawn_1',20,-2),b=snap(g,'drawn_1',40,-2);assert(Math.abs(planRoute(g,[a,v,b]).distance-30)<.01);assert.throws(()=>planRoute(g,[b,a]),/无可行路线/);const r=g.byRoad.get('drawn_1');r.rule='LHT';r.links=[];const left=buildRouteGraph([r]);assert(Math.abs(planRoute(left,[snap(left,r.id,40,-2),snap(left,r.id,10,-2)]).distance-30)<.01);assert.throws(()=>planRoute(g,[a,snap(g,'drawn_2',40,1)]),/无可行路线/);});
test('broken geometric seams and missing target roads are diagnosed and excluded',()=>{const root=parseXml(fixture()),roads=children(root,'road').map(parseViewerRoad),road=roads.find(r=>r.id==='drawn_2');road.geometrySegments[0].x+=20;const g=buildRouteGraph(roads,children(root,'junction'));assert(g.issues.some(x=>x.message.includes('接缝')));assert.throws(()=>planRoute(g,[snap(g,'drawn_1',10,-2),snap(g,'drawn_2',40,-1)]),/无可行路线/);const missing=buildRouteGraph(roads.filter(r=>r.id!=='drawn_2'),children(root,'junction'));assert(missing.issueCount>0);});
test('streaming route parser captures junctions without changing existing road callbacks',async()=>{const xml=fixture(),roads=[],junctions=[];async function* chunks(){for(let i=0;i<xml.length;i+=113)yield xml.slice(i,i+113);}await readMapStream(chunks(),r=>roads.push(r),()=>{},()=>{},j=>junctions.push(j));assert.equal(junctions.length,1);assert.equal(buildRouteGraph(roads,junctions).issueCount,0);});

test('direct road reciprocity and shortest branch cost are enforced',async()=>{const xml='<OpenDRIVE><header revMajor="1" revMinor="6"/><road id="1" name="Route 1" length="60" junction="-1"><link><successor elementType="road" elementId="2" contactPoint="start"/></link><planView><geometry s="0" x="0" y="0" hdg="0" length="60"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><link><successor id="-1"/></link><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes></road><road id="2" name="Route 2" length="60" junction="-1"><link><predecessor elementType="road" elementId="1" contactPoint="end"/><successor elementType="road" elementId="3" contactPoint="start"/></link><planView><geometry s="0" x="60" y="0" hdg="0" length="60"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><link><predecessor id="-1"/><successor id="-1"/></link><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes></road><road id="3" name="Route 3" length="60" junction="-1"><link><predecessor elementType="road" elementId="2" contactPoint="end"/></link><planView><geometry s="0" x="120" y="0" hdg="0" length="60"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><link><predecessor id="-1"/></link><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes></road></OpenDRIVE>',g=graph(xml);assert.equal(g.issueCount,0);const a=snap(g,'1',10,-1),b=snap(g,'3',40,-1);assert(Math.abs(planRoute(g,[a,b]).distance-150)<.02);const n=[...g.nodes.values()],long={...n[1],id:'detour',length:500,edges:[{id:n[2].id,gap:0}]};g.nodes.set(long.id,long);n[0].edges.unshift({id:long.id,gap:0});assert(Math.abs(planRoute(g,[a,b]).distance-150)<.02);const broken=graph(xml.replace('<predecessor id="-1"/>','<predecessor id="-9"/>'));assert(broken.issues.some(i=>i.message.includes('双向引用')));assert.throws(()=>planRoute(broken,[snap(broken,'1',10,-1),snap(broken,'3',40,-1)]),/无可行路线/);});

test('lane changes obey boundary permissions, direction, distance and preserve centerline anchors',()=>{
 const xml=createRoad(blank,[{x:0,y:0,z:0},{x:120,y:0,z:0}],{type:'town',shoulder:0,curb:0,median:0,sections:[{s:0,left:3,right:3,width:3.5,endWidth:3.5,mark:'broken'}]}).xml;
 const g=graph(xml),id='drawn_1',route=planRoute(g,[snap(g,id,5,-1),snap(g,id,110,-3)]);
 assert.equal(route.laneChanges.length,2);assert(route.dense.some(p=>p.transition));
 for(const p of route.waypoints)assert.deepEqual(p.position,laneCenter(g.byRoad.get(p.roadId),p.section,p.laneId,p.s));
 assert.throws(()=>planRoute(g,[snap(g,id,100,-1),snap(g,id,110,-2)]),/无可行路线/);
 assert.throws(()=>planRoute(g,[snap(g,id,5,-1),snap(g,id,110,1)]),/无可行路线/);
 const r=g.byRoad.get(id),inner=r.sections[0].lanes.find(l=>l.id===-1);inner.marks=[{sOffset:0,type:'broken',laneChange:'increase'}];
 assert.throws(()=>planRoute(g,[snap(g,id,5,-1),snap(g,id,100,-2)]),/无可行路线/);
 assert.equal(planRoute(g,[snap(g,id,5,-2),snap(g,id,100,-1)]).laneChanges.length,1);
 inner.marks=[{sOffset:0,type:'broken',laneChange:'both'},{sOffset:10,type:'solid',laneChange:'none'}];
 assert.throws(()=>planRoute(g,[snap(g,id,5,-1),snap(g,id,100,-2)]),/无可行路线/);
 inner.marks=[{sOffset:0,type:'solid'}];assert.throws(()=>planRoute(g,[snap(g,id,5,-1),snap(g,id,100,-2)]),/无可行路线/);
});

test('entry, exit and ramp lanes retain explicit connectivity and elevation through junctions',()=>{
 const root=parseXml(fixture()),roads=children(root,'road').map(parseViewerRoad),junctions=children(root,'junction');
 const connector=roads.find(r=>r.junction==='J'&&r.links.some(l=>l.elementId==='drawn_1')&&r.links.some(l=>l.elementId==='drawn_2'));
 assert(connector);for(const [i,r]of roads.entries()){for(const section of r.sections)for(const lane of section.lanes)if(lane.type==='driving')lane.type=['onRamp','entry','exit','offRamp','connectingRamp'][i%5];r.elevation=[{s:0,a:8,b:0,c:0,d:0}];}
 const g=buildRouteGraph(roads,junctions);assert.equal(g.issueCount,0);const r=planRoute(g,[snap(g,'drawn_1',10,-2),snap(g,'drawn_2',60,-1)]);
 assert(r.segments.some(s=>g.byRoad.get(s.roadId).junction==='J'));assert(r.dense.every(p=>Math.abs(p.position[1]-8)<1e-9));
 const target=roads.find(r=>r.id==='drawn_2');target.elevation[0].a=18;const broken=buildRouteGraph(roads,junctions);assert.throws(()=>planRoute(broken,[snap(broken,'drawn_1',10,-2),snap(broken,'drawn_2',60,-1)]),/无可行路线/);
});

test('diagnostics retain exact lane endpoints and gap targets, separating open boundaries from errors',()=>{
 const root=parseXml(fixture()),roads=children(root,'road').map(parseViewerRoad),target=roads.find(r=>r.id==='drawn_2');target.geometrySegments[0].x+=10;
 const g=buildRouteGraph(roads,children(root,'junction')),gap=g.diagnostics.find(d=>d.kind==='gap');assert(gap);assert(gap.gap>.5);assert.equal(gap.severity,'error');assert.equal(gap.targetRoadId,'drawn_2');
 const n=[...g.nodes.values()].find(n=>n.road.id===gap.roadId&&n.lane.id===gap.laneId&&n.index===gap.section);assert.deepEqual(gap.position,n.last);assert.equal(gap.s,n.end);assert.equal(gap.targetPosition.length,3);
 const open=g.diagnostics.find(d=>d.kind==='open-port');assert(open);assert.equal(open.severity,'warning');assert.match(open.message,/可能为地图边界/);assert(g.openCount>0);assert.equal(g.issueCount,g.diagnostics.filter(d=>d.severity==='error').length);
});
