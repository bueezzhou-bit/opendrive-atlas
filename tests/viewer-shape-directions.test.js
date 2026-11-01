import test from 'node:test';
import assert from 'node:assert/strict';
import {parseXml,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad,profileValue,surfacePoint,sampleViewerRoad} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
import {roadShapePoints,readRoadShapeOptions,editRoadShape,editSingleRoadShape} from '../src/domain/viewer-shape.js';
import {splineGeometry,cubicValue,cubicDerivative,cubicSecond} from '../src/domain/shape-spline.js';

const close=(a,b,tolerance=1e-7)=>assert(Math.abs(a-b)<tolerance,`${a} != ${b}`),angleDifference=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b)),wrap=(...roads)=>'<OpenDRIVE>'+roads.join('')+'</OpenDRIVE>';
const road=(id='a',{length=200,x=0,y=0,heading=0,links='',curvature=0,bank='<superelevation s="0" a="0.01" b="0.0001" c="0" d="0"/>'}={})=>`<road id="${id}" name="Directional shape" length="${length}" junction="-1"><link>${links}</link><planView><geometry s="0" x="${x}" y="${y}" hdg="${heading}" length="${length}">${curvature?`<arc curvature="${curvature}"/>`:'<line/>'}</geometry></planView><elevationProfile><elevation s="0" a="2" b="0.01" c="0" d="0"/></elevationProfile><lateralProfile>${bank}<crossfall s="0" side="both" a="0.02" b="0" c="0" d="0"/></lateralProfile><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes></road>`;
const parsed=xml=>children(parseXml(xml),'road').map(parseViewerRoad);
const coefficients=geometry=>({x:[geometry.x,geometry.bU,geometry.cU,geometry.dU],y:[geometry.y,geometry.bV,geometry.cV,geometry.dV]});
function curvature(geometry,u){const c=coefficients(geometry),dx=cubicDerivative(c.x,u),dy=cubicDerivative(c.y,u);return (dx*cubicSecond(c.y,u)-dy*cubicSecond(c.x,u))/Math.hypot(dx,dy)**3;}
function controlStation(road,point){const geometry=road.geometrySegments.find(geometry=>Math.hypot(geometry.x-point.x,geometry.y-point.y)<1e-7);if(geometry)return geometry.s;const end=pointOnRoad(road,road.length);assert(Math.hypot(end.x-point.x,end.y-point.y)<1e-7,'every user point must survive the exported geometry');return road.length;}
function assertC2(curves){for(let index=1;index<curves.length;index++)for(const axis of ['x','y']){const left=curves[index-1],right=curves[index];close(cubicValue(left[axis],left.h),right[axis][0]);close(cubicDerivative(left[axis],left.h),cubicDerivative(right[axis],0));close(cubicSecond(left[axis],left.h),cubicSecond(right[axis],0));}}

test('multiple interior directions constrain one actual C2 spline while retaining all user coordinates and source endpoint curvature',()=>{
 const source=wrap(road('a',{curvature:.002})),points=roadShapePoints(source,'a',9);points[3].y+=5;points[5].y-=3;points[4].z+=2;const initial=readRoadShapeOptions(source,'a',{points}),controlHeadings=points.map(()=>null);controlHeadings[0]=.03;controlHeadings[3]=initial.controlDirections[3].heading+.08;controlHeadings[5]=initial.controlDirections[5].heading-.06;controlHeadings[8]=.42;
 const sourceCopy=source,pointsCopy=structuredClone(points),options={controlHeadings},fit=splineGeometry(points,[.03,.42],[.002,.002],controlHeadings),result=editRoadShape(source,'a',points,options),edited=parsed(result.xml)[0],read=readRoadShapeOptions(source,'a',{points,options});
 assertC2(fit.curves);assert.equal(fit.stations.length,points.length);assert.equal(read.controlDirections.length,points.length);assert.equal(read.directionError,undefined);
 for(const [index,point]of points.entries()){const station=controlStation(edited,point),actual=pointOnRoad(edited,station);close(actual.x,point.x);close(actual.y,point.y);close(profileValue(edited.elevation,station),point.z);if(controlHeadings[index]!==null){close(angleDifference(actual.heading,controlHeadings[index]),0);close(read.controlDirections[index].heading,controlHeadings[index]);assert.equal(read.controlDirections[index].explicit,true);}else{assert.equal(read.controlDirections[index].explicit,false);close(angleDifference(read.controlDirections[index].heading,actual.heading),0);}}
 close(curvature(edited.geometrySegments[0],0),.002,1e-9);close(curvature(edited.geometrySegments.at(-1),1),.002,1e-9);for(let index=1;index<edited.geometrySegments.length;index++)close(curvature(edited.geometrySegments[index-1],1),curvature(edited.geometrySegments[index],0),1e-7);
 assert.equal(source,sourceCopy);assert.deepEqual(points,pointsCopy);assert.deepEqual(options,{controlHeadings});assert(sampleViewerRoad(edited,2).positions.every(Number.isFinite));
});

test('every interior point can carry an independent direction up to the existing 65-control and geometry budgets',t=>{
 const points=Array.from({length:65},(_,index)=>({x:index*20,y:0,z:index*.1})),headings=points.map((_,index)=>index===0||index===64?null:Math.sin(index)*.1),start=performance.now(),fit=splineGeometry(points,[0,0],[0,0],headings);
 assertC2(fit.curves);assert.equal(fit.stations.length,65);assert(fit.pieces.length<=4096);for(let index=1;index<64;index++)close(angleDifference(fit.directions[index],headings[index]),0,1e-8);t.diagnostic(`65 controls and 63 interior direction constraints: ${Math.round(performance.now()-start)} ms, ${fit.pieces.length} export pieces`);
});

test('automatic directions follow the pending fitted curve and removing explicit directions restores automatic fitting',()=>{
 const source=wrap(road()),points=roadShapePoints(source,'a',7);points[2].y=12;points[3].y=22;points[4].y=8;const old=readRoadShapeOptions(source,'a');assert.deepEqual(Object.keys(old),['endpoints']);
 const automatic=readRoadShapeOptions(source,'a',{points}),fit=parsed(editRoadShape(source,'a',points).xml)[0];for(const [index,point]of points.entries())close(angleDifference(automatic.controlDirections[index].heading,pointOnRoad(fit,controlStation(fit,point)).heading),0);
 assert(automatic.controlDirections.some((point,index)=>index>0&&index<points.length-1&&Math.abs(point.heading)>.1));assert(automatic.controlDirections.every(point=>!point.explicit&&!point.connected));
 const nulls=points.map(()=>null);assert.equal(editRoadShape(source,'a',points,{controlHeadings:nulls}).xml,editRoadShape(source,'a',points).xml);const explicit=[...nulls];explicit[3]=.1;assert.notEqual(editRoadShape(source,'a',points,{controlHeadings:explicit}).xml,editRoadShape(source,'a',points).xml);assert.equal(readRoadShapeOptions(source,'a',{points,options:{controlHeadings:nulls}}).controlDirections[3].explicit,false);
});

test('legacy endpoint directions remain compatible and explicit new endpoint values take precedence',()=>{
 const source=wrap(road()),points=roadShapePoints(source,'a',7),directions=points.map(()=>null);directions[0]=.1;directions[6]=-.1;const legacy=editRoadShape(source,'a',points,{headings:[.1,-.1]}),current=editRoadShape(source,'a',points,{controlHeadings:directions});assert.equal(current.xml,legacy.xml);
 const both=editRoadShape(source,'a',points,{headings:[.2,-.2],controlHeadings:directions});assert.equal(both.xml,current.xml);const fallback=readRoadShapeOptions(source,'a',{points,options:{headings:[.1,-.1],controlHeadings:points.map(()=>null)}});assert.equal(fallback.controlDirections[0].explicit,true);close(fallback.controlDirections[0].heading,.1);
});

test('only connected endpoints lock direction, including reverse-only and junction references, while interior controls remain editable',()=>{
 const a=road('a',{curvature:.002,bank:'',links:'<successor elementType="road" elementId="b" contactPoint="start"/>'}),b=road('b',{x:Math.sin(.4)/.002,y:(1-Math.cos(.4))/.002,heading:.4,length:150,curvature:.002,bank:'',links:'<predecessor elementType="road" elementId="a" contactPoint="end"/>'}).replace('a="2" b="0.01"','a="4" b="0.01"'),source=wrap(a,b),points=roadShapePoints(source,'a',9),headings=points.map(()=>null);headings[3]=.2;const read=readRoadShapeOptions(source,'a',{points,options:{controlHeadings:headings}});assert.equal(read.controlDirections.at(-1).connected,true);assert.equal(read.controlDirections[3].connected,false);assert.equal(read.controlDirections[3].explicit,true);
 const result=editRoadShape(source,'a',points,{controlHeadings:headings}),[edited,neighbor]=parsed(result.xml);assert(result.xml.includes(b));close(angleDifference(pointOnRoad(edited,edited.length).heading,.4),0);close(curvature(edited.geometrySegments.at(-1),1),.002,1e-9);for(const lateral of [-3.5,0]){const p=surfacePoint(edited,edited.length,lateral),q=surfacePoint(neighbor,0,lateral);assert(Math.hypot(...p.map((value,axis)=>value-q[axis]))<1e-6);}
 const shifted=structuredClone(points);shifted.at(-1).y+=2;shifted.at(-1).z+=.2;const moved=editRoadShape(source,'a',shifted,{controlHeadings:headings}),[movedRoad,movedNeighbor]=parsed(moved.xml);assert.deepEqual(moved.affected,['a','b']);for(const lateral of [-3.5,0]){const p=surfacePoint(movedRoad,movedRoad.length,lateral),q=surfacePoint(movedNeighbor,0,lateral);assert(Math.hypot(...p.map((value,axis)=>value-q[axis]))<1e-6);}close(angleDifference(pointOnRoad(movedRoad,movedRoad.length).heading,.4),0);close(curvature(movedRoad.geometrySegments.at(-1),1),.002,1e-9);
 const conflicting=[...headings];conflicting[8]=.5;for(const xml of [source,source.replace('<successor elementType="road" elementId="b" contactPoint="start"/>',''),wrap(road('a',{links:'<successor elementType="junction" elementId="j"/>'})),wrap(road()).replace('</OpenDRIVE>','<junction id="j"><connection id="1" incomingRoad="missing" connectingRoad="a" contactPoint="end"/></junction></OpenDRIVE>')]){const controls=roadShapePoints(xml,'a',9),bad=controls.map(()=>null);bad[8]=(readRoadShapeOptions(xml,'a').endpoints[1].heading)+.1;assert.throws(()=>editRoadShape(xml,'a',controls,{controlHeadings:bad}),/方向已锁定/);assert.throws(()=>readRoadShapeOptions(xml,'a',{points:controls,options:{controlHeadings:bad}}),/方向已锁定/);}
 assert.throws(()=>editSingleRoadShape(source,'a',points,[0,0],{controlHeadings:conflicting}),/方向已锁定/);
});

test('unsafe pending directions remain readable for correction but cannot be applied or silently replaced by automatic directions',()=>{
 const source=wrap(road()),points=roadShapePoints(source,'a',7),headings=points.map(()=>null);headings[3]=Math.PI;const before=structuredClone({points,headings}),read=readRoadShapeOptions(source,'a',{points,options:{controlHeadings:headings}});assert.match(read.directionError,/折返|尖点|预算|病态/);assert.equal(read.controlDirections[3].heading,Math.PI);assert.equal(read.controlDirections[3].explicit,true);assert(read.controlDirections[2].reason.includes('未通过安全拟合'));assert.throws(()=>editRoadShape(source,'a',points,{controlHeadings:headings}),/折返|尖点|预算|病态/);assert.deepEqual({points,headings},before);
 const crowded=structuredClone(points);crowded[3]={...crowded[2],z:3};assert.match(readRoadShapeOptions(source,'a',{points:crowded}).directionError,/水平距离/);assert.throws(()=>editRoadShape(source,'a',crowded),/水平距离/);
});

test('strict direction input validation rejects stale counts, non-finite values and sparse arrays atomically',()=>{
 const source=wrap(road()),points=roadShapePoints(source,'a',7),empty=points.map(()=>null),sparse=Array(7);sparse[0]=null;const badInputs=[[],empty.slice(1),{0:0,length:7},sparse,...[undefined,NaN,Infinity,'0',false,{}].map(value=>{const array=[...empty];array[3]=value;return array;})];
 for(const controlHeadings of badInputs){assert.throws(()=>editRoadShape(source,'a',points,{controlHeadings}),/控制点方向/);assert.throws(()=>readRoadShapeOptions(source,'a',{points,options:{controlHeadings}}),/控制点方向/);}
 const invalid=structuredClone(points);invalid[2].x=NaN;assert.throws(()=>readRoadShapeOptions(source,'a',{points:invalid}),/控制点无效/);assert.throws(()=>splineGeometry(Array.from({length:66},(_,index)=>({x:index,y:0})),[0,0],[0,0],Array(66).fill(null)),/65/);
});

test('interior directions preserve elevation end slopes and opt-in bounded superelevation while retaining lane surfaces',()=>{
 const source=wrap(road()),points=roadShapePoints(source,'a',9),headings=points.map((_,index)=>index*Math.PI/16);for(const [index,point]of points.entries()){const angle=index*Math.PI/16;point.x=100*Math.sin(angle);point.y=100*(1-Math.cos(angle));}
 const result=editRoadShape(source,'a',points,{controlHeadings:headings,autoBank:{enabled:true,speedKmh:30,maxPercent:8,transition:20}}),edited=parsed(result.xml)[0];assert(edited.bank.length>10);assert(result.xml.includes('<crossfall s="0" side="both" a="0.02" b="0" c="0" d="0"/>'));
 const derivative=(records,s)=>{const record=records.findLast(record=>record.s<=s),u=s-record.s;return record.b+2*record.c*u+3*record.d*u*u;};close(derivative(edited.elevation,0),.01);close(derivative(edited.elevation,edited.length),.01);close(profileValue(edited.bank,0),.01);close(profileValue(edited.bank,edited.length),.03);close(derivative(edited.bank,0),.0001);close(derivative(edited.bank,edited.length),.0001);
 for(const point of points)close(profileValue(edited.elevation,controlStation(edited,point)),point.z);for(let index=0;index<=200;index++)assert(Math.abs(Math.tan(profileValue(edited.bank,edited.length*index/200)))*100<=8.00001);assert(sampleViewerRoad(edited,2).positions.every(Number.isFinite));
});
