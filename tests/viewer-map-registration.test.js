import test from 'node:test';
import assert from 'node:assert/strict';
import {registrationFromPairs,registrationTransform,mapCoordinateFrame,headerRegistration,registerViewerMapGroup} from '../src/domain/viewer-map-registration.js';
import {mergeViewerMaps} from '../src/domain/viewer-map-merge.js';
import {parseXml,child,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad} from '../src/domain/viewer-map.js';
import {spans} from '../src/domain/viewer-delete.js';

const road=(id,x=0,y=0,extra='')=>`<road id="${id}" name="road" length="20" junction="-1"><planView><geometry s="0" x="${x}" y="${y}" hdg="0" length="20"><arc curvature="0.01"/></geometry></planView><elevationProfile><elevation s="0" a="3" b="0.1" c="0" d="0"/></elevationProfile><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes>${extra}</road>`;
const map=(body,header='<header/>')=>`<OpenDRIVE>${header}${body}</OpenDRIVE>`;
const rows=xml=>children(parseXml(xml),'road').map(parseViewerRoad),close=(a,b,epsilon=1e-7)=>assert(Math.abs(a-b)<epsilon,`${a} != ${b}`);
const rawRoad=(xml,id)=>{const span=spans(xml,n=>n.path.length===2&&n.name==='road'&&n.attributes.id===id)[0];return xml.slice(span.start,span.end);};

test('one pair translates XYZ without rotation and two pairs solve a rigid quarter turn',()=>{
 const one=registrationFromPairs([[1e8,2e8,50]],[[1e8+.012,2e8-.034,52]]);close(one.angle,0);close(one.maxResidual,0);const moved=registrationTransform(one)([1e8+5,2e8+6,60]);close(moved[0],1e8+5.012);close(moved[1],2e8+5.966);close(moved[2],62);
 const two=registrationFromPairs([[100,10,3],[120,10,5]],[[5,7,9],[5,27,11]]);close(two.angle,Math.PI/2);close(two.maxResidual,0);assert.deepEqual(registrationTransform(two)([110,10,4]),[5,17,10]);
});
test('unequal lengths and vertical deltas produce residuals rather than scaling or tilting',()=>{
 const fit=registrationFromPairs([[0,0,0],[10,0,0]],[[0,0,1],[20,0,5]]),move=registrationTransform(fit);close(Math.hypot(...move([10,0,0]).map((v,i)=>v-move([0,0,0])[i])),10);close(fit.lengthDifference,10);close(fit.maxResidual,Math.hypot(5,2));
 for(const args of [[[],[]],[[[0,0,0]],[[0,0,NaN]]],[[[0,0,0],[0,0,1]],[[0,0,0],[1,0,0]]],[[[0,0,0],[1,0,0]],[[0,0,0],[0,0,1]]]])assert.throws(()=>registrationFromPairs(...args));
});
test('offset normalization keeps world XYZ under rotated target and source frames',()=>{
 const a=mapCoordinateFrame({georeference:'+proj=utm +zone=32',offset:{x:500000,y:200000,z:40,hdg:Math.PI/2}}),b=mapCoordinateFrame({georeference:'+proj=utm +zone=32',offset:{x:500010,y:200020,z:50,hdg:Math.PI}});
 const transform=registrationTransform(headerRegistration(a,b)),point=[4,7,3],next=transform(point),world=(frame,p)=>{const [x,y,z,h]=frame.offset;return [Math.cos(h)*p[0]-Math.sin(h)*p[1]+x,Math.sin(h)*p[0]+Math.cos(h)*p[1]+y,p[2]+z];};
 world(a,next).forEach((value,i)=>close(value,world(b,point)[i]));assert.throws(()=>headerRegistration(a,{...b,projection:'different'}),/手动/);assert.throws(()=>mapCoordinateFrame({offset:{x:'bad'}}),/无效/);
});

test('manual placement preserves inherited foreign extensions without treating them as road coordinates',()=>{
 const incoming=map(road('2',100,0,'<ext:data><ext:cornerGlobal x="900" y="800" z="700"/></ext:data>'),'<header><offset x="10"/></header>').replace('<OpenDRIVE>','<OpenDRIVE xmlns:ext="urn:vendor">'),merged=mergeViewerMaps(map(road('1')),incoming,{placement:{mode:'nearby'}});assert(merged.xml.includes('ext:cornerGlobal'));const root=parseXml(merged.xml),foreign=children(root,'road')[1].children.find(n=>n.name==='ext:data');assert.equal(foreign.children[0].attributes.x,'900');
});
test('explicit header placement preserves base bytes and transforms incoming geometry and global attachments',()=>{
 const header=(x,hdg,z)=>`<header><geoReference>+proj=utm +zone=32</geoReference><offset x="${x}" y="0" z="${z}" hdg="${hdg}"/></header>`,base=map(road('base',10),header(100,0,20)),extra='<objects><object id="O"><outline><cornerGlobal x="4" y="2" z="3"/></outline></object></objects><signals><signal id="S"><positionInertial x="4" y="2" z="3" hdg="0"/></signal></signals><userData code="atlas.roundabout.center" value="4,2,3"/>';
 const incoming=map(road('base',4,2,extra),header(120,Math.PI/2,25)),merged=mergeViewerMaps(base,incoming,{placement:{mode:'header'}}),r=rows(merged.xml)[1];close(r.geometrySegments[0].x,18);close(r.geometrySegments[0].y,4);close(r.geometrySegments[0].hdg,Math.PI/2);close(r.elevation[0].a,8);close(r.elevation[0].b,.1);assert(merged.xml.includes(rawRoad(base,'base').replace('</road>','')));assert(merged.xml.includes(header(100,0,20)));assert.deepEqual(r.roundaboutCenter,[18,4,8]);
 const node=children(parseXml(merged.xml),'road')[1],signal=child(child(node,'signals'),'signal'),corner=child(child(child(child(node,'objects'),'object'),'outline'),'cornerGlobal');close(Number(child(signal,'positionInertial').attributes.x),18);close(Number(corner.attributes.y),4);assert(children(node,'userData').some(n=>n.attributes.code==='atlas.map.sourceFrame'));assert.equal(r.sections[0].lanes.find(l=>l.id===-1).widths[0].a,3.5);
});
test('different projections need explicit placement and nearby import removes large source coordinate separation',()=>{
 const base=map(road('1',0)),incoming=map(road('1',500000,600000),'<header><geoReference>+proj=utm +zone=32</geoReference></header>');assert.throws(()=>mergeViewerMaps(base,incoming),/配准/);assert.throws(()=>mergeViewerMaps(base,incoming,{placement:{mode:'header'}}),/投影/);
 const near=mergeViewerMaps(base,incoming,{placement:{mode:'nearby'}}),r=rows(near.xml)[1];assert(r.geometrySegments[0].x<100);assert(Math.abs(r.geometrySegments[0].y)<20);assert.equal(r.length,20);assert.equal(r.geometrySegments[0].curvature,.01);
 const original=mergeViewerMaps(base,incoming,{placement:{mode:'original'}});assert.equal(rows(original.xml)[1].geometrySegments[0].x,500000);assert.throws(()=>mergeViewerMaps(base,incoming,{placement:{mode:'bad'}}));
});
test('group registration leaves every reference byte and road-local geometry unchanged',()=>{
 const merged=mergeViewerMaps(map(road('1')),map(road('1',100,10))),id=merged.mapGroupId,other=rawRoad(merged.xml,'1'),moved=registerViewerMapGroup(merged.xml,{kind:'map',id},{source:[[100,10,3],[120,10,5]],target:[[5,7,9],[5,27,11]]});assert.equal(rawRoad(moved.xml,'1'),other);const r=rows(moved.xml)[1];close(r.geometrySegments[0].x,5);close(r.geometrySegments[0].y,7);close(r.geometrySegments[0].hdg,Math.PI/2);close(r.elevation[0].a,9);assert.equal(r.length,20);assert.equal(r.geometrySegments[0].curvature,.01);assert.equal(r.mapGroupId,id);assert.deepEqual(moved.affected,[r.id]);
 const connected=merged.xml.replace('<road id="1"','<road id="1"').replace('<planView>','<link><successor elementType="road" elementId="'+r.id+'" contactPoint="start"/></link><planView>');assert.throws(()=>registerViewerMapGroup(connected,{kind:'map',id},{source:[[100,10,3]],target:[[0,0,0]]}),/接通/);assert.throws(()=>registerViewerMapGroup(merged.xml,{kind:'selection',id},{source:[[0,0,0]],target:[[0,0,0]]}),/分组/);
});

test('registration refuses shared junctions and malformed coordinates before producing a draft',()=>{
 const merged=mergeViewerMaps(map(road('1')),map(road('1',100,10))),id=merged.mapGroupId,second=rows(merged.xml)[1].id,fit={source:[[100,10,3]],target:[[0,0,0]]},group={kind:'map',id};
 const shared=merged.xml.replace('</OpenDRIVE>',`<junction id="shared"><connection id="0" incomingRoad="1" connectingRoad="${second}" contactPoint="start"/></junction></OpenDRIVE>`);assert.throws(()=>registerViewerMapGroup(shared,group,fit),/共用路口/);
 const incoming=rawRoad(merged.xml,second);for(const bad of [incoming.replace('hdg="0"','hdg="bad"'),incoming.replace('hdg="0"',''),incoming.replace('a="3"','a="bad"')])assert.throws(()=>registerViewerMapGroup(merged.xml.replace(incoming,bad),group,fit),/无效/);
});

test('registration rejects malformed coordinates and shared junctions before changing either network',()=>{
 const base=map(road('1')),incoming=map(road('2',100)),placement={mode:'header'};
 for(const bad of [incoming.replace('hdg="0"',''),incoming.replace('hdg="0"','hdg="bad"'),incoming.replace('a="3"','a="NaN"')])assert.throws(()=>mergeViewerMaps(base,bad,{placement}),/无效/);
 const merged=mergeViewerMaps(base,incoming),id=merged.mapGroupId,imported=rows(merged.xml)[1].id,shared=merged.xml.replace('</OpenDRIVE>',`<junction id="shared"><connection id="0" incomingRoad="1" connectingRoad="${imported}" contactPoint="start"/></junction></OpenDRIVE>`);
 assert.throws(()=>registerViewerMapGroup(shared,{kind:'map',id},{source:[[100,0,3]],target:[[0,0,3]]}),/共用路口/);assert.equal(rawRoad(shared,'1'),rawRoad(merged.xml,'1'));
});
