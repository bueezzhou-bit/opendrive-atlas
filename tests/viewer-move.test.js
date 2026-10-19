import test from 'node:test';
import assert from 'node:assert/strict';
import {moveRoad} from '../src/domain/viewer-shape.js';
import {parseXml,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad,profileValue} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
const road=(id,x,links='')=>`<road id="${id}" length="90" junction="-1"><link>${links}</link><planView><geometry s="0" x="${x}" y="0" hdg="0" length="90"><line/></geometry></planView><elevationProfile><elevation s="0" a="2" b="0" c="0" d="0"/></elevationProfile><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes></road>`;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);
test('free road transforms rigidly around midpoint with exact length and elevation',()=>{
 const result=moveRoad(`<OpenDRIVE>${road('a',0)}</OpenDRIVE>`,'a',{x:10,y:20,z:3,rotation:90}),r=parseViewerRoad(children(parseXml(result.xml),'road')[0]),p=pointOnRoad(r,0),q=pointOnRoad(r,90);
 near(p.x,55);near(p.y,-25);near(q.x,55);near(q.y,65);near(profileValue(r.elevation,0),5);near(r.length,90);assert.match(result.xml,/<line\s*\/>/);
});
test('body movement anchors connected seams while keeping neighbors byte-identical',()=>{
 const a=road('a',0,'<successor elementType="road" elementId="b" contactPoint="start"/>'),b=road('b',90,'<predecessor elementType="road" elementId="a" contactPoint="end"/><successor elementType="road" elementId="c" contactPoint="start"/>'),c=road('c',180,'<predecessor elementType="road" elementId="b" contactPoint="end"/>');
 const result=moveRoad(`<OpenDRIVE>${a}${b}${c}</OpenDRIVE>`,'b',{y:5,z:2,rotation:0,blendLength:20});assert.ok(result.xml.includes(a));assert.ok(result.xml.includes(c));assert.deepEqual(result.affected,['b']);
 const r=children(parseXml(result.xml),'road').map(parseViewerRoad)[1],p=pointOnRoad(r,0),q=pointOnRoad(r,r.length),m=pointOnRoad(r,r.length/2);near(p.x,90);near(p.y,0);near(q.x,180);near(q.y,0);near(p.heading,0);near(q.heading,0);near(profileValue(r.elevation,0),2);near(profileValue(r.elevation,r.length),2);near(m.y,5);near(profileValue(r.elevation,r.length/2),4);
 assert.throws(()=>moveRoad(result.xml,'b',{x:NaN}),/位移/);
});
