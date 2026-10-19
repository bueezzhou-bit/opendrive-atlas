import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseXml,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad,sampleViewerRoad} from '../src/domain/viewer-map.js';
import {spans} from '../src/domain/viewer-delete.js';
import {buildRouteGraph,snapRoutePoint,planRoute,laneCenter} from '../src/domain/viewer-route.js';
import {repairRouteIssue,routeIssueRepairability} from '../src/domain/viewer-route-repair.js';
import {createRoad} from '../src/domain/viewer-design.js';
import {createViewerJunctionMovements} from '../src/domain/viewer-optimize.js';
import {importStructureTemplate} from '../src/domain/viewer-structure-template.js';
import {pointOnRoad} from '../src/domain/geometry.js';

const lane=(id,link='',width=3.5)=>`<lane id="${id}" type="driving"><link>${link}</link><width sOffset="0" a="${width}" b="0" c="0" d="0"/></lane>`;
function road(id,x,links,lanes,{z=0,y=0,length=60}={}){return `<road id="${id}" name="Road ${id}" length="${length}" junction="-1"><link>${links}</link><planView><geometry s="0" x="${x}" y="${y}" hdg="0" length="${length}"><line/></geometry></planView><elevationProfile><elevation s="0" a="${z}" b="0" c="0" d="0"/></elevationProfile><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right>${lanes}</right></laneSection></lanes><objects/><signals/></road>`;}
const aLink='<successor elementType="road" elementId="B" contactPoint="start"/>',bLink='<predecessor elementType="road" elementId="A" contactPoint="end"/>';
function fixture({aLane='<successor id="-1"/>',bLane='<predecessor id="-1"/>',back=bLink,gap=0,z=0}={}){return `<OpenDRIVE><header revMajor="1" revMinor="6"/>${road('A',0,aLink,lane(-1,aLane))}${road('B',60+gap,back,lane(-1,bLane),{z})}${road('untouched',500,'',lane(-1),{y:80})}<!-- original comment --></OpenDRIVE>`;}
function graph(xml){const root=parseXml(xml);return buildRouteGraph(children(root,'road').map(parseViewerRoad),children(root,'junction'));}
function diagnostic(xml,code){const item=graph(xml).diagnostics.find(d=>d.code===code);assert(item,`missing diagnostic ${code}`);return item;}
const rawRoad=(xml,id)=>{const s=spans(xml,n=>n.path.length===2&&n.name==='road'&&n.attributes.id===id)[0];return xml.slice(s.start,s.end);};
function assertRoute(xml){const g=graph(xml),a=g.byRoad.get('A'),b=g.byRoad.get('B'),start=snapRoutePoint(g,'A',laneCenter(a,0,-1,10)),end=snapRoutePoint(g,'B',laneCenter(b,0,-1,40)),route=planRoute(g,[start,end]);assert(route.distance>80);assert.equal(g.issueCount,0);return route;}

test('repairs dangling and absent lane mappings using the unique explicit target, preserving unrelated source XML',()=>{
 for(const aLane of ['<successor id="-9"/>','']){const xml=fixture({aLane}),issue=diagnostic(xml,aLane?'missing-lane':'missing-mapping');assert.equal(issue.targetRoadId,'B');assert.equal(issue.targetSection,0);assert.equal(routeIssueRepairability(issue).available,true);const repaired=repairRouteIssue(xml,issue);assert.equal(repaired.optimized,true);assert.deepEqual(repaired.affected,['A']);assert.equal(rawRoad(repaired.xml,'untouched'),rawRoad(xml,'untouched'));assert(repaired.xml.includes('<!-- original comment -->'));assertRoute(repaired.xml);assert.throws(()=>repairRouteIssue(repaired.xml,issue),/过期/);}
});

test('restores lane and road reciprocity without removing lanes or a previously usable route',()=>{
 for(const options of [{bLane:'<predecessor id="-9"/>'},{back:''}]){const xml=fixture(options),issue=diagnostic(xml,options.back===''?'road-reciprocal':'lane-reciprocal'),repaired=repairRouteIssue(xml,issue);assertRoute(repaired.xml);assert.equal(children(parseXml(repaired.xml),'road').length,3);assert.equal(graph(repaired.xml).nodes.size,graph(xml).nodes.size);assert.deepEqual(repaired.affected,['B']);}
});

test('repairs adjacent lane sections while preserving lane IDs and counts',()=>{
 const first=lane(-1),second=lane(-1,'<predecessor id="-1"/>'),xml=`<OpenDRIVE><header/>${road('A',0,'',first).replace('</lanes>',`<laneSection s="30"><center><lane id="0" type="none"/></center><right>${second}</right></laneSection></lanes>`)}</OpenDRIVE>`,issue=diagnostic(xml,'missing-mapping'),repaired=repairRouteIssue(xml,issue),g=graph(repaired.xml);assert.equal(g.issueCount,0);assert.equal(g.nodes.size,2);const a=[...g.nodes.values()].find(n=>n.index===0);assert.equal(a.edges.length,1);assert.deepEqual([...g.nodes.values()].map(n=>n.lane.id),[-1,-1]);
});

test('recovers a missing road contact point only when one same-level endpoint fits',()=>{
 const xml=fixture().replace(aLink,aLink.replace(' contactPoint="start"','')),repaired=repairRouteIssue(xml,diagnostic(xml,'contact-point'));assertRoute(repaired.xml);assert(repaired.xml.includes(aLink));
});

test('closes a small explicitly connected straight-road seam and retains the far endpoint',()=>{
 const xml=fixture({gap:2}),issue=diagnostic(xml,'gap'),repaired=repairRouteIssue(xml,issue),g=graph(repaired.xml),old=graph(xml);assertRoute(repaired.xml);assert.deepEqual(laneCenter(g.byRoad.get('A'),0,-1,0),laneCenter(old.byRoad.get('A'),0,-1,0));assert.equal(rawRoad(repaired.xml,'B'),rawRoad(xml,'B'));assert.equal(rawRoad(repaired.xml,'untouched'),rawRoad(xml,'untouched'));assert.equal(g.byRoad.get('A').sections[0].lanes.length,old.byRoad.get('A').sections[0].lanes.length);
});

test('endpoint seam repair keeps an already usable incoming connection and route intact',()=>{
 const predecessor='<predecessor elementType="road" elementId="C" contactPoint="end"/>',prior=road('C',-60,'<successor elementType="road" elementId="A" contactPoint="start"/>',lane(-1,'<successor id="-1"/>'));
 const xml=fixture({gap:2,aLane:'<predecessor id="-1"/><successor id="-1"/>'}).replace(aLink,predecessor+aLink).replace('</OpenDRIVE>',prior+'</OpenDRIVE>'),before=graph(xml);
 const route=g=>planRoute(g,[snapRoutePoint(g,'C',laneCenter(g.byRoad.get('C'),0,-1,10)),snapRoutePoint(g,'A',laneCenter(g.byRoad.get('A'),0,-1,20))]);assert(route(before).distance>60);
 const repaired=repairRouteIssue(xml,diagnostic(xml,'gap')),after=graph(repaired.xml);assert(route(after).distance>60);assert.equal(rawRoad(repaired.xml,'C'),rawRoad(xml,'C'));assert.equal(after.issueCount,0);
});

test('refuses bridge-level gaps, real map boundaries, missing source roads and stale topology without modifying input',()=>{
 const elevated=fixture({z:6}),issue=diagnostic(elevated,'gap');assert.equal(routeIssueRepairability(issue).available,false);assert.throws(()=>repairRouteIssue(elevated,issue),/高差|范围/);assert.equal(graph(elevated).byRoad.get('A').elevation[0].a,0);
 const xml=fixture({aLane:'<successor id="-9"/>'}),stale=diagnostic(xml,'missing-lane');assert.throws(()=>repairRouteIssue(xml.replace('a="3.5"','a="3.6"'),stale),/过期/);const boundary=graph(xml).diagnostics.find(d=>d.kind==='open-port');assert.equal(routeIssueRepairability(boundary).available,false);assert.throws(()=>repairRouteIssue(xml,boundary),/边界/);const absent=xml.replace('elementId="B"','elementId="absent"');assert.throws(()=>repairRouteIssue(absent,diagnostic(absent,'missing-road')),/缺失/);assert.equal(xml,fixture({aLane:'<successor id="-9"/>'}));
});

test('lane heights protect overlapping decks from lane-mapping repairs and routing',()=>{
 const base=fixture({aLane:''}),b=rawRoad(base,'B'),raised=b.replace('</lane>','<height sOffset="0" inner="6" outer="6"/></lane>'),xml=base.replace(b,raised),g=graph(xml),issue=diagnostic(xml,'missing-mapping');
 assert.equal(laneCenter(g.byRoad.get('A'),0,-1,60)[1],0);assert.equal(laneCenter(g.byRoad.get('B'),0,-1,0)[1],6);assert.throws(()=>repairRouteIssue(xml,issue),/同层|贴合/);assert.equal(xml,base.replace(b,raised));assert.equal(g.nodes.get(JSON.stringify(['A',0,-1])).edges.length,0);
 const explicit=xml.replace(rawRoad(xml,'A'),rawRoad(xml,'A').replace('<link></link><width','<link><successor id="-1"/></link><width')),broken=graph(explicit),gap=diagnostic(explicit,'gap');assert.equal(gap.gap,6);assert.equal(routeIssueRepairability(gap).available,false);assert.throws(()=>planRoute(broken,[snapRoutePoint(broken,'A',laneCenter(broken.byRoad.get('A'),0,-1,10)),snapRoutePoint(broken,'B',laneCenter(broken.byRoad.get('B'),0,-1,40))]),/无可行路线/);
});

test('lane centers follow section-relative height records and agree with rendered centers on grade and bank',()=>{
 const elevations='<elevation s="0" a="2" b="0.1" c="0" d="0"/>',heights='<height sOffset="0" inner="1" outer="3"/><height sOffset="20" inner="8" outer="12"/><height sOffset="35" inner="2" outer="4"/>',second=`<laneSection s="40"><center><lane id="0" type="none"/></center><right>${lane(-1).replace('</lane>',heights+'</lane>')}</right></laneSection>`;
 const raw=road('height-profile',0,'',lane(-1),{length:100}).replace('<elevation s="0" a="0" b="0" c="0" d="0"/>',elevations).replace('<lanes>','<lateralProfile><superelevation s="0" a="0.1" b="0" c="0" d="0"/></lateralProfile><lanes>').replace('</lanes>',second+'</lanes>'),r=parseViewerRoad(parseXml(raw)),sampled=sampleViewerRoad(r,1);
 for(const [station,height]of [[45,2],[60,10],[65,10],[75,3],[85,3]]){const center=laneCenter(r,1,-1,station),expected=2+.1*station-1.75*Math.sin(.1)+height;assert(Math.abs(center[1]-expected)<1e-9);let rendered=false;for(let i=0;i<sampled.centers.length;i+=3)if(Math.abs(sampled.centers[i]-center[0])<1e-6&&Math.abs(sampled.centers[i+2]-center[2])<1e-6&&Math.abs(sampled.centers[i+1]-.1-center[1])<1e-6){rendered=true;break;}assert(rendered,`rendered center must agree at s=${station}`);}
});

test('refuses ambiguous close lanes and conflicting valid reciprocal references instead of silently changing intent',()=>{
 const ambiguous=`<OpenDRIVE><header/>${road('A',0,aLink,lane(-1,'',.2))}${road('B',60,bLink,lane(-1,'',.2)+lane(-2,'',.2))}</OpenDRIVE>`;assert.throws(()=>repairRouteIssue(ambiguous,diagnostic(ambiguous,'missing-mapping')),/多个|唯一/);
 const conflict=`<OpenDRIVE><header/>${road('A',0,aLink,lane(-1,'<successor id="-1"/>')+lane(-2,'<successor id="-2"/>'))}${road('B',60,bLink,lane(-1,'<predecessor id="-2"/>')+lane(-2,'<predecessor id="-2"/>'))}</OpenDRIVE>`;assert.throws(()=>repairRouteIssue(conflict,diagnostic(conflict,'lane-reciprocal')),/其他有效车道/);
});

test('restores only unambiguous junction ports and contact points from existing lane mappings',()=>{
 let xml='<OpenDRIVE><header/></OpenDRIVE>';for(const [a,b]of [[[-80,0],[-20,0]],[[20,0],[80,0]],[[0,-80],[0,-20]]])xml=createRoad(xml,[a,b].map(([x,y])=>({x,y,z:0})),{type:'town',shoulder:0,curb:0,median:0,sections:[{s:0,left:1,right:1,width:3.5,endWidth:3.5,mark:'broken'}]}).xml;
 xml=createViewerJunctionMovements(xml,'J',[{roadId:'drawn_1',end:'end'},{roadId:'drawn_2',end:'start'},{roadId:'drawn_3',end:'end'}]).xml;
 const brokenContact=xml.replace(/(<connection\b[^>]*?) contactPoint="[^"]*"/,'$1'),contactIssue=diagnostic(brokenContact,'junction-contact');assert.equal(graph(repairRouteIssue(brokenContact,contactIssue).xml).issueCount,0);
 const ref=spans(xml,n=>n.path.join('/')==='OpenDRIVE/road/link/successor'&&n.attributes.elementType==='junction'&&n.attributes.elementId==='J')[0],brokenPort=xml.slice(0,ref.start)+xml.slice(ref.end),portIssue=diagnostic(brokenPort,'junction-port'),repaired=repairRouteIssue(brokenPort,portIssue);assert.equal(graph(repaired.xml).issueCount,0);assert.equal(children(parseXml(repaired.xml),'road').length,children(parseXml(xml),'road').length);
});

test('real Xiyong template preflight explains manual cases and excludes only non-driving-to-non-driving mappings',()=>{
 const template=JSON.parse(readFileSync(new URL('../src/web/templates/source-c250269.json',import.meta.url),'utf8')),source=template.xml,xml=importStructureTemplate('<OpenDRIVE><header/></OpenDRIVE>',template).xml,g=graph(xml),errors=g.diagnostics.filter(d=>d.severity==='error');
 assert.equal(g.byRoad.size,52);assert.equal(g.nodes.size,144);assert.equal(g.issueCount,18);assert.equal(g.openCount,20);assert.equal(errors.length,18);assert(errors.every(d=>d.repair.available===false));
 for(const id of ['208120','208720']){const item=errors.find(d=>d.roadId===`atlas_tpl_1_road_${id}`);assert.match(item.repair.reason,/stop/);assert.throws(()=>repairRouteIssue(xml,item),/不能自动改类型/);}
 const taper=errors.find(d=>d.roadId==='atlas_tpl_1_road_247952'&&d.laneId===-4);assert.match(taper.repair.reason,/零宽|分合流/);assert.throws(()=>repairRouteIssue(xml,taper),/断面和映射/);
 const missing=errors.find(d=>d.roadId==='atlas_tpl_1_road_248463'&&d.laneId===-7);assert.match(missing.repair.reason,/3\.87 米/);
 const invalidInputs=errors.filter(d=>d.code==='junction-input');assert.equal(invalidInputs.length,2);assert(invalidInputs.every(d=>d.sourceLaneType==='stop'&&d.laneId===-5));assert(invalidInputs.every(d=>d.position.length===3&&/stop/.test(d.repair.reason)));
 assert.equal(template.xml,source);assert.equal(children(parseXml(xml),'road').length,52);assert.equal(children(parseXml(xml),'junction').length,6);
});

test('curve endpoint direction conflicts stay manual before a repair attempt',()=>{
 const xml=fixture({gap:2}).replace('<line/>','<paramPoly3 aU="0" bU="60" cU="0" dU="0" aV="0" bV="0" cV="80" dV="-80" pRange="normalized"/>'),item=diagnostic(xml,'gap');assert.equal(item.repair.available,false);assert.match(item.repair.reason,/方向/);assert.throws(()=>repairRouteIssue(xml,item),/方向/);assert.equal(graph(xml).issueCount,1);
});

function curveFixture(multiple=false){
 const lanes=kind=>lane(-1,`<${kind} id="-1"/>`)+lane(-2,`<${kind} id="-2"/>`),both=lane(-1,'<predecessor id="-1"/><successor id="-1"/>')+lane(-2,'<predecessor id="-2"/><successor id="-2"/>');
 const a=road('A',0,'<predecessor elementType="road" elementId="C" contactPoint="end"/>'+aLink,both,{length:90}).replace(/<planView>[\s\S]*?<\/planView>/,multiple?'<planView><geometry s="0" x="0" y="0" hdg="0" length="40"><line/></geometry><geometry s="40" x="40" y="0" hdg="0" length="50"><arc curvature="0.006666666666666667"/></geometry></planView>':'<planView><geometry s="0" x="0" y="0" hdg="0" length="90"><arc curvature="0.006666666666666667"/></geometry></planView>').replace('<elevation s="0" a="0" b="0" c="0" d="0"/>','<elevation s="0" a="0" b="0.01" c="0" d="0"/>');
 const endpoint=pointOnRoad(parseViewerRoad(parseXml(a)),90),b=road('B',endpoint.x+1.2,bLink,lanes('predecessor'),{y:endpoint.y+.8,z:.9}).replace('hdg="0"',`hdg="${endpoint.heading}"`),c=road('C',-60,'<successor elementType="road" elementId="A" contactPoint="start"/>',lanes('successor'));
 return `<OpenDRIVE><header/>${c}${a}${b}</OpenDRIVE>`;
}

test('single-arc and multiple-geometry small seams fit safely while preserving all lanes, far endpoint and existing routes',()=>{
 for(const multiple of [false,true]){const xml=curveFixture(multiple),before=graph(xml),a=before.byRoad.get('A'),item=diagnostic(xml,'gap');assert.equal(before.issueCount,2);assert.equal(item.repair.available,true,item.repair.reason);
  const incoming=g=>planRoute(g,[snapRoutePoint(g,'C',laneCenter(g.byRoad.get('C'),0,-1,10)),snapRoutePoint(g,'A',laneCenter(g.byRoad.get('A'),0,-1,20))]);assert(incoming(before).distance>60);
  const repaired=repairRouteIssue(xml,item),after=graph(repaired.xml),updated=after.byRoad.get('A');assert.equal(after.issueCount,0);assert(incoming(after).distance>60);assertRoute(repaired.xml);assert.equal(rawRoad(repaired.xml,'B'),rawRoad(xml,'B'));assert.equal(rawRoad(repaired.xml,'C'),rawRoad(xml,'C'));
  assert.deepEqual(pointOnRoad(updated,0),pointOnRoad(a,0));assert.deepEqual(laneCenter(updated,0,-1,0),laneCenter(a,0,-1,0));assert.deepEqual(updated.sections.map(s=>s.lanes.map(l=>[l.id,l.type,l.links])),a.sections.map(s=>s.lanes.map(l=>[l.id,l.type,l.links])));assert.equal(repaired.affected.join(','),'A');
 }
});

test('curve seam repairs refuse conflicting per-lane displacements and keep unsafe source XML unchanged',()=>{
 const xml=curveFixture(true),b=rawRoad(xml,'B'),changed=b.replace(lane(-2,'<predecessor id="-2"/>'),lane(-2,'<predecessor id="-2"/>',5.5)),conflicting=xml.replace(b,changed),item=diagnostic(conflicting,'gap');assert.equal(item.repair.available,false);assert.match(item.repair.reason,/不同位移/);assert.throws(()=>repairRouteIssue(conflicting,item),/不同位移/);assert.equal(conflicting,xml.replace(b,changed));assert.equal(graph(conflicting).issueCount,2);
 const raised=xml.replace(b,b.replace('a="0.9" b="0"','a="3.9" b="0"')),deck=diagnostic(raised,'gap');assert.equal(deck.repair.available,false);assert.throws(()=>repairRouteIssue(raised,deck),/高差|范围/);assert.equal(rawRoad(raised,'A'),rawRoad(xml,'A'));
});

test('preflight protects valid incoming and outgoing lanes sharing a moved endpoint',()=>{
 const right=`<OpenDRIVE>${road('A',0,aLink,lane(-1,'<successor id="-1"/>')+lane(-2,'<successor id="-2"/>'))}${road('B',60,bLink,lane(-1,'<predecessor id="-1"/>')+lane(-2,'<predecessor id="-2"/>',7.5),{y:2})}</OpenDRIVE>`;
 const left=`<OpenDRIVE>${road('A',0,aLink,lane(-1,'<successor id="-1"/>')).replace('<center>','<left>'+lane(1,'<successor id="1"/>',7.5)+'</left><center>')}${road('B',60,bLink,lane(-1,'<predecessor id="-1"/>'),{y:2}).replace('<center>','<left>'+lane(1,'<predecessor id="1"/>')+'</left><center>')}</OpenDRIVE>`;
 for(const [xml,source,fromId,toId]of [[right,'A',-2,-2],[left,'B',1,1]]){const g=graph(xml),n=[...g.nodes.values()].find(n=>n.road.id===source&&n.lane.id===fromId);assert(n.edges.some(e=>g.nodes.get(e.id).lane.id===toId));const item=diagnostic(xml,'gap');assert.equal(item.repair.available,false);assert.match(item.repair.reason,/现有有效连接/);assert.throws(()=>repairRouteIssue(xml,item),/现有有效连接/);assert.equal(graph(xml).issueCount,1);}
});
