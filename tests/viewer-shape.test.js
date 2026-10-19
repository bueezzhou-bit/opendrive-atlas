import test from 'node:test';import assert from 'node:assert/strict';
import {roadShapePoints,editRoadShape,remapStations,extendRoadShape} from '../src/domain/viewer-shape.js';
import {parseXml,children} from '../src/domain/xml-lite.js';import {parseViewerRoad,profileValue} from '../src/domain/viewer-map.js';import {pointOnRoad} from '../src/domain/geometry.js';
const road='<road id="a" name="Test" length="120" junction="-1"><link><successor elementType="road" elementId="b" contactPoint="start"/></link><planView><geometry s="0" x="0" y="0" hdg="0" length="120"><line/></geometry></planView><elevationProfile><elevation s="0" a="10" b="0.02" c="0" d="0"/></elevationProfile><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes></road>';
const source='<OpenDRIVE>'+road+road.replace('id="a"','id="b"')+'</OpenDRIVE>';
test('shape draft preserves adjacent XML, endpoints, lane width and end slopes',()=>{const pts=roadShapePoints(source,'a');pts[2].y=8;pts[2].z+=4;const out=editRoadShape(source,'a',pts);assert.ok(out.xml.includes(road.replace('id="a"','id="b"')));const r=children(parseXml(out.xml),'road').map(parseViewerRoad)[0];assert.ok(r.length>120);assert.equal(r.sections[0].lanes[1].widths[0].a,3.5);const end=pointOnRoad(r,r.length);assert.ok(Math.abs(end.x-120)<1e-5);assert.ok(Math.abs(end.y)<1e-5);assert.ok(Math.abs(end.heading)<1e-5);assert.ok(Math.abs(profileValue(r.elevation,r.length)-12.4)<1e-5);const e=.001;assert.ok(Math.abs((profileValue(r.elevation,r.length)-profileValue(r.elevation,r.length-e))/e-.02)<.001);assert.ok(!out.xml.includes('NaN'));});
test('shape accepts free endpoint edits and variable widths',()=>{const p=roadShapePoints(source,'a');p[0].x=1;assert.ok(editRoadShape(source,'a',p).xml);assert.ok(roadShapePoints(source.replace('b="0" c="0" d="0"/></lane>','b="0.1" c="0" d="0"/></lane>'),'a').length);});
test('longitudinal rescaling preserves width values and facility station ratios',()=>{const xml='<road length="100"><lanes><laneSection s="20"><right><lane id="-1"><width sOffset="10" a="3" b="0.1" c="0.02" d="0.003"/></lane></right></laneSection></lanes><objects><object s="40" t="3" length="5"><repeat s="40" length="20" distance="2"/></object></objects><signals><signal s="50"/></signals></road>';const root=parseXml(remapStations(xml,2));const text=remapStations(xml,2);assert.ok(text.includes('s="80"'));assert.ok(text.includes('sOffset="20"'));assert.ok(text.includes('b="0.05"'));assert.ok(text.includes('length="5"'));assert.ok(text.includes('distance="4"'));});
test('free endpoint extension preserves original geometry and rejects occupied endpoint',()=>{assert.throws(()=>extendRoadShape(source,'a'),/已连接/);const free=source.replaceAll('<link><successor elementType="road" elementId="b" contactPoint="start"/></link>','<link/>');const out=extendRoadShape(free,'a',20),r=children(parseXml(out.xml),'road').map(parseViewerRoad)[0];assert.equal(r.length,140);assert.ok(Math.abs(pointOnRoad(r,140).x-140)<1e-7);assert.equal(roadShapePoints(out.xml,'a').at(-1).locked,false);});

const linkedSource='<OpenDRIVE>'+road+road.replace('id="a"','id="b"').replace('<successor elementType="road" elementId="b" contactPoint="start"/>','<predecessor elementType="road" elementId="a" contactPoint="end"/>').replace('x="0" y="0"','x="120" y="0"').replace('a="10" b="0.02"','a="12.4" b="0.02"')+'</OpenDRIVE>';
const parsed=xml=>children(parseXml(xml),'road').map(parseViewerRoad);
test('moving a linked endpoint updates both roads in XY and elevation without breaking seam',()=>{
 const p=roadShapePoints(linkedSource,'a');p.at(-1).y+=7;p.at(-1).z+=3;
 const out=editRoadShape(linkedSource,'a',p),[a,b]=parsed(out.xml);
 assert.deepEqual(out.affected,['a','b']);
 const end=pointOnRoad(a,a.length),start=pointOnRoad(b,0);
 assert.ok(Math.hypot(end.x-start.x,end.y-start.y)<1e-5);
 assert.ok(Math.abs(end.heading-start.heading)<1e-5);
 assert.ok(Math.abs(profileValue(a.elevation,a.length)-profileValue(b.elevation,0))<1e-5);
 assert.ok(Math.abs(pointOnRoad(b,b.length).x-240)<1e-5);
 assert.equal(a.links[0].elementId,'b');assert.equal(b.links[0].elementId,'a');
});
test('reverse-only road links participate in seam movement and missing targets reject atomically',()=>{
 const source=linkedSource.replace('<successor elementType="road" elementId="b" contactPoint="start"/>','');
 const p=roadShapePoints(source,'a');p.at(-1).y=5;
 assert.deepEqual(editRoadShape(source,'a',p).affected,['a','b']);
 assert.throws(()=>editRoadShape(linkedSource.replace('elementId="b"','elementId="missing"'),'a',p),/连接端点/);
});
test('junction fanout moves every connected connector endpoint',()=>{
 const a=road.replace('<successor elementType="road" elementId="b" contactPoint="start"/>','<successor elementType="junction" elementId="j"/>');
 const b=road.replace('id="a"','id="b"').replace('<successor elementType="road" elementId="b" contactPoint="start"/>','<predecessor elementType="road" elementId="a" contactPoint="end"/>').replace('x="0" y="0"','x="120" y="0"');
 const xml='<OpenDRIVE>'+a+b+b.replace('id="b"','id="c"')+'<junction id="j"><connection id="1" incomingRoad="a" connectingRoad="b" contactPoint="start"/><connection id="2" incomingRoad="a" connectingRoad="c" contactPoint="start"/></junction></OpenDRIVE>';
 const p=roadShapePoints(xml,'a');p.at(-1).y=6;const result=editRoadShape(xml,'a',p);
 assert.deepEqual(new Set(result.affected),new Set(['a','b','c']));for(const r of parsed(result.xml).slice(1))assert.ok(Math.abs(pointOnRoad(r,0).y-6)<1e-5);
});

test('adjustable control counts retain endpoint linkage and resample the edited curve',()=>{
 const coarse=roadShapePoints(linkedSource,'a',5);coarse[2].y=12;coarse.at(-1).y=4;
 const edited=editRoadShape(linkedSource,'a',coarse),fine=roadShapePoints(edited.xml,'a',33);
 assert.equal(fine.length,33);assert.ok(Math.max(...fine.map(p=>p.y))>10);
 assert.ok(Math.abs(fine.at(-1).y-4)<1e-6);
 const result=editRoadShape(linkedSource,'a',fine),[a,b]=parsed(result.xml);
 assert.ok(Math.abs(pointOnRoad(a,a.length).y-pointOnRoad(b,0).y)<1e-6);
 for(const n of [4,66,8.5,NaN])assert.throws(()=>roadShapePoints(linkedSource,'a',n),/数量/);
});
