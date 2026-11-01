import test from 'node:test';
import assert from 'node:assert/strict';
import {parseXml,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad,profileValue,surfacePoint,sampleViewerRoad} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
import {roadShapePoints,editRoadShape,readRoadShapeOptions} from '../src/domain/viewer-shape.js';
import {clampedSpline,cubicValue,cubicDerivative,cubicSecond,curveLength} from '../src/domain/shape-spline.js';

const road=(id='a',{length=200,x=0,links='',bank='<superelevation s="0" a="0.01" b="0.0001" c="0" d="0"/>',geometry=`<geometry s="0" x="${x}" y="0" hdg="0" length="${length}"><line/></geometry>`}={})=>`<road id="${id}" name="Curve" length="${length}" junction="-1"><link>${links}</link><planView>${geometry}</planView><elevationProfile><elevation s="0" a="2" b="0.01" c="0" d="0"/></elevationProfile><lateralProfile>${bank}<crossfall s="0" side="both" a="0.02" b="0" c="0" d="0"/></lateralProfile><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes><objects><object id="lamp" s="50" t="-5" length="1" width="1" height="5"/></objects></road>`;
const parsed=xml=>children(parseXml(xml),'road').map(parseViewerRoad);
const wrap=(...roads)=>'<OpenDRIVE>'+roads.join('')+'</OpenDRIVE>';
const close=(a,b,tolerance=1e-7)=>assert(Math.abs(a-b)<tolerance,`${a} != ${b}`);
const derivative=(p,s)=>{const record=p.findLast(v=>v.s<=s),u=s-record.s;return record.b+2*record.c*u+3*record.d*u*u;};
const curve=geometry=>({x:[geometry.x,geometry.bU,geometry.cU,geometry.dU],y:[geometry.y,geometry.bV,geometry.cV,geometry.dV],h:1});
function curvature(geometry,t){const p=curve(geometry),x=cubicDerivative(p.x,t),y=cubicDerivative(p.y,t);return (x*cubicSecond(p.y,t)-y*cubicSecond(p.x,t))/Math.hypot(x,y)**3;}

test('nonuniform global clamped spline retains every control and matches first and second derivatives',()=>{
 const knots=[0,4,17,21,60],values=[0,2,-4,12,3],spline=clampedSpline(values,knots,.3,-.1);
 close(cubicDerivative(spline[0],0),.3);close(cubicDerivative(spline.at(-1),39),-.1);
 for(let i=0;i<spline.length;i++){const h=knots[i+1]-knots[i];close(cubicValue(spline[i],0),values[i]);close(cubicValue(spline[i],h),values[i+1]);if(i<spline.length-1){close(cubicDerivative(spline[i],h),cubicDerivative(spline[i+1],0));close(cubicSecond(spline[i],h),cubicSecond(spline[i+1],0));}}
});

test('exported geometry has actual integrated lengths, submillimetre station mapping and continuous curvature',()=>{
 const source=wrap(road()),points=roadShapePoints(source,'a',9);points[2].y=17;points[3].y=30;points[5].y=-12;
 const result=editRoadShape(source,'a',points),r=parsed(result.xml)[0];assert(r.geometrySegments.length>points.length-1);
 let sum=0;
 for(const [i,g]of r.geometrySegments.entries()){
  const p=curve(g);close(g.s,sum,1e-7);close(curveLength(p),g.length,1e-7);for(const t of [.125,.25,.375,.5,.625,.75,.875])close(curveLength(p,0,t),g.length*t,.0011);
  if(i){const previous=r.geometrySegments[i-1],end=pointOnRoad(r,g.s-1e-8),start=pointOnRoad(r,g.s);assert(Math.hypot(end.x-start.x,end.y-start.y)<1e-6);close(curvature(previous,1),curvature(g,0),1e-7);}
  sum+=g.length;
 }
 close(sum,r.length);for(const control of points)assert(r.geometrySegments.some(g=>Math.hypot(g.x-control.x,g.y-control.y)<1e-7)||Math.hypot(pointOnRoad(r,r.length).x-control.x,pointOnRoad(r,r.length).y-control.y)<1e-7);
 assert(!/NaN|Infinity/.test(result.xml));
});

test('free boundary headings are editable while reverse-only and junction-connected boundaries stay locked',()=>{
 const source=wrap(road()),p=roadShapePoints(source,'a',7),out=editRoadShape(source,'a',p,{headings:[Math.PI/12,-Math.PI/6]}),r=parsed(out.xml)[0];close(pointOnRoad(r,0).heading,Math.PI/12);close(pointOnRoad(r,r.length).heading,-Math.PI/6);
 const reverse=wrap(road(),road('b',{x:200,links:'<predecessor elementType="road" elementId="a" contactPoint="end"/>'}));
 assert.deepEqual(readRoadShapeOptions(reverse,'a').endpoints.map(p=>p.connected),[false,true]);assert.throws(()=>editRoadShape(reverse,'a',p,{headings:[0,.1]}),/方向已锁定/);
 const junction=wrap(road('a',{links:'<successor elementType="junction" elementId="j"/>'}))+' ';
 assert.equal(readRoadShapeOptions(junction,'a').endpoints[1].connected,true);assert.throws(()=>editRoadShape(junction,'a',p,{headings:[0,.1]}),/方向已锁定/);
 const referenced=wrap(road()).replace('</OpenDRIVE>','<junction id="j"><connection id="0" incomingRoad="missing" connectingRoad="a" contactPoint="start"/></junction></OpenDRIVE>');assert.equal(readRoadShapeOptions(referenced,'a').endpoints[0].connected,true);assert.throws(()=>editRoadShape(referenced,'a',p,{headings:[.1,0]}),/方向已锁定/);
});

test('automatic bank is opt-in, persists standard XML, retains crossfall and matches source boundary bank and rates',()=>{
 const source=wrap(road()),p=roadShapePoints(source,'a',7);for(let i=0;i<p.length;i++){const theta=i/(p.length-1)*Math.PI/2;p[i].x=100*Math.sin(theta);p[i].y=100*(1-Math.cos(theta));}
 const old=parsed(source)[0],ordinary=parsed(editRoadShape(source,'a',p,{headings:[0,Math.PI/2]}).xml)[0];assert.equal(ordinary.bank.length,1);for(const ratio of [0,.25,.5,1])close(profileValue(ordinary.bank,ordinary.length*ratio),profileValue(old.bank,old.length*ratio));
 const result=editRoadShape(source,'a',p,{headings:[0,Math.PI/2],autoBank:{enabled:true,speedKmh:50,maxPercent:6,transition:20}}),r=parsed(result.xml)[0];assert(r.bank.length>10);assert(result.xml.includes('<crossfall s="0" side="both" a="0.02" b="0" c="0" d="0"/>'));
 close(profileValue(r.bank,0),.01);close(profileValue(r.bank,r.length),.03);close(derivative(r.bank,0),.0001);close(derivative(r.bank,r.length),.0001);
 assert(profileValue(r.bank,r.length/2)<-.02,'left curve banks with its outside/right edge higher in the existing OpenDRIVE surface frame');
 for(let i=0;i<=1000;i++)assert(Math.abs(Math.tan(profileValue(r.bank,r.length*i/1000)))*100<=6.00001);
 for(let i=1;i<r.bank.length;i++){const s=r.bank[i].s;close(profileValue(r.bank,s-1e-8),profileValue(r.bank,s),1e-7);close(derivative(r.bank,s-1e-8),derivative(r.bank,s),1e-7);}
});

test('linked bank and full lane-surface meshes remain joined after an interior shape adjustment',()=>{
 const bank='<superelevation s="0" a="0.02" b="0" c="0" d="0"/>',a=road('a',{bank,links:'<successor elementType="road" elementId="b" contactPoint="start"/>'}),b=road('b',{bank,x:200,links:'<predecessor elementType="road" elementId="a" contactPoint="end"/>'}).replace('a="2" b="0.01"','a="4" b="0.01"'),source=wrap(a,b),points=roadShapePoints(source,'a',9);points[3].y=15;
 const result=editRoadShape(source,'a',points,{autoBank:{enabled:true,speedKmh:30,maxPercent:6,transition:20}}),[edited,neighbor]=parsed(result.xml);assert(result.xml.includes(b),'unrelated neighbor XML remains byte-identical');
 for(const t of [-3.5,-2,0]){const end=surfacePoint(edited,edited.length,t),start=surfacePoint(neighbor,0,t);assert(Math.hypot(...end.map((v,i)=>v-start[i]))<1e-6);}
 const mesh=sampleViewerRoad(edited,2),next=sampleViewerRoad(neighbor,2);assert(mesh.positions.length>0&&next.positions.length>0);assert(mesh.positions.every(Number.isFinite));
 // A generated lane-edge endpoint must actually occur in both independently read meshes.
 for(const t of [-3.5,0]){const seam=surfacePoint(neighbor,0,t);for(const positions of [mesh.positions,next.positions]){let nearest=Infinity;for(let i=0;i<positions.length;i+=3)nearest=Math.min(nearest,Math.hypot(positions[i]-seam[0],positions[i+1]-seam[1],positions[i+2]-seam[2]));assert(nearest<1e-5);}}
});

test('a long source paramPoly3 is read, edited, exported and re-meshed with finite, continuous geometry',()=>{
 const coefficients={x:[0,600,0,0],y:[0,0,200,-100],h:1},length=curveLength(coefficients),geometry=`<geometry s="0" x="0" y="0" hdg="0" length="${length}"><paramPoly3 aU="0" bU="600" cU="0" dU="0" aV="0" bV="0" cV="200" dV="-100" pRange="normalized"/></geometry>`,source=wrap(road('a',{length,geometry,bank:''})),p=roadShapePoints(source,'a',13);p[5].y+=18;p[6].z+=3;
 const out=editRoadShape(source,'a',p),r=parsed(out.xml)[0],mesh=sampleViewerRoad(r,2);assert(r.geometrySegments.length>12);assert(mesh.positions.length>1000);assert(mesh.positions.every(Number.isFinite));close(pointOnRoad(r,r.length).x,600);close(pointOnRoad(r,r.length).y,100);close(pointOnRoad(r,r.length).heading,Math.atan2(100,600));
 for(const g of r.geometrySegments.slice(1)){const before=surfacePoint(r,g.s-1e-7,-3.5),after=surfacePoint(r,g.s,-3.5);assert(Math.hypot(...before.map((v,i)=>v-after[i]))<1e-5);}
});

test('linked arc seams retain source heading and curvature after global smoothing, without rewriting neighbor',()=>{
 const k=.002,length=200,h=k*length,x=Math.sin(h)/k,y=(1-Math.cos(h))/k,arc=`<geometry s="0" x="0" y="0" hdg="0" length="200"><arc curvature="${k}"/></geometry>`,nextArc=`<geometry s="0" x="${x}" y="${y}" hdg="${h}" length="150"><arc curvature="${k}"/></geometry>`,a=road('a',{geometry:arc,bank:'',links:'<successor elementType="road" elementId="b" contactPoint="start"/>'}),b=road('b',{length:150,geometry:nextArc,bank:'',links:'<predecessor elementType="road" elementId="a" contactPoint="end"/>'}).replace('a="2" b="0.01"','a="4" b="0.01"'),source=wrap(a,b),p=roadShapePoints(source,'a',9);p[3].y+=12;p[4].y+=20;
 const result=editRoadShape(source,'a',p),[r,neighbor]=parsed(result.xml);assert(result.xml.includes(b));close(pointOnRoad(r,0).heading,0);close(pointOnRoad(r,r.length).heading,h);close(curvature(r.geometrySegments[0],0),k,1e-9);close(curvature(r.geometrySegments.at(-1),1),k,1e-9);close(Number(neighbor.geometrySegments[0].curvature),curvature(r.geometrySegments.at(-1),1),1e-9);
 for(let i=1;i<r.geometrySegments.length;i++)close(curvature(r.geometrySegments[i-1],1),curvature(r.geometrySegments[i],0),1e-7);
 for(const t of [-3.5,0]){const end=surfacePoint(r,r.length,t),start=surfacePoint(neighbor,0,t);assert(Math.hypot(...end.map((v,i)=>v-start[i]))<1e-6);}
});

test('invalid direction, cusp, unsafe bank bounds and mixed nonzero bank-rate seam edits reject atomically',()=>{
 const source=wrap(road()),p=roadShapePoints(source,'a',5);assert.throws(()=>editRoadShape(source,'a',p,{headings:[NaN,0]}),/边界方向/);assert.throws(()=>editRoadShape(source,'a',p,{autoBank:{enabled:true,speedKmh:0}}),/自动超高/);
 const banked=wrap(road('a',{bank:'<superelevation s="0" a="0.1" b="0" c="0" d="0"/>'}));assert.throws(()=>editRoadShape(banked,'a',p,{autoBank:{enabled:true,maxPercent:6}}),/原道路端点超高/);
 const cusp=p.map((v,i)=>({...v,x:[0,50,0,50,0][i]}));assert.throws(()=>editRoadShape(source,'a',cusp),/尖点/);
 const linked=wrap(road('a',{links:'<successor elementType="road" elementId="b" contactPoint="start"/>'}),road('b',{x:200})),moved=roadShapePoints(linked,'a',5);moved.at(-1).y=5;assert.throws(()=>editRoadShape(linked,'a',moved,{autoBank:{enabled:true}}),/非零超高变化率/);
 assert.equal(source,wrap(road()));
});
