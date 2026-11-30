import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSegment } from '../src/domain/geometry.js';
import { readMapStream, sampleViewerRoad, surfacePoint } from '../src/domain/viewer-map.js';

const road='<road id="1" name="测试 &amp; 曲线" length="20" junction="-1"><planView><geometry s="0" x="1000000" y="2000000" hdg="0" length="20"><paramPoly3 aU="0" bU="20" cU="0" dU="0" aV="0" bV="0" cV="0" dV="0" pRange="normalized"/></geometry></planView><elevationProfile><elevation s="0" a="100" b="0.1" c="0" d="0"/></elevationProfile><lateralProfile/><lanes><laneOffset s="0" a="1" b="0" c="0" d="0"/><laneSection s="0"><right><lane id="-1" type="driving"><width sOffset="0" a="3" b="0.1" c="0" d="0"/><roadMark sOffset="0" type="solid" color="white"/></lane></right></laneSection></lanes><objects/><signals/></road>';
async function* chunks(text,size=19){for(let i=0;i<text.length;i+=size)yield text.slice(i,i+size);}

test('road surface normals face above both lane sides regardless of heading or driving rule',async()=>{
 for(const rule of ['RHT','LHT'])for(const heading of [0,Math.PI/2,Math.PI]){
  const xml=`<OpenDRIVE><road id="normal" rule="${rule}" length="20" junction="-1"><planView><geometry s="0" x="0" y="0" hdg="${heading}" length="20"><line/></geometry></planView><elevationProfile><elevation s="0" a="0" b=".03" c="0" d="0"/></elevationProfile><lateralProfile><superelevation s="0" a=".1" b="0" c="0" d="0"/></lateralProfile><lanes><laneSection s="0"><left><lane id="1" type="driving"><width sOffset="0" a="3" b="0" c="0" d="0"/></lane></left><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><width sOffset="0" a="3" b="0" c="0" d="0"/></lane></right></laneSection></lanes></road></OpenDRIVE>`;
  let road;await readMapStream(chunks(xml),r=>road=r);const mesh=sampleViewerRoad(road,2);
  for(let i=0;i<mesh.positions.length;i+=9){const p=mesh.positions,u=[0,1,2].map(k=>p[i+3+k]-p[i+k]),v=[0,1,2].map(k=>p[i+6+k]-p[i+k]);assert(u[2]*v[0]-u[0]*v[2]>0,`${rule} heading ${heading}, triangle ${i/9}`);}
 }
});
test('stream parser waits for mesh consumers and propagates their failures',async()=>{
 const events=[];
 await readMapStream(chunks(`<OpenDRIVE>${road}${road.replace('id="1"','id="2"')}</OpenDRIVE>`,100000),async r=>{
  events.push(`start:${r.id}`);await new Promise(resolve=>setTimeout(resolve,5));events.push(`end:${r.id}`);
 });
 assert.deepEqual(events,['start:1','end:1','start:2','end:2']);
 await assert.rejects(readMapStream(chunks(`<OpenDRIVE>${road}</OpenDRIVE>`),async()=>{throw Error('consumer failed');}),/consumer failed/);
});
test('streamed XODR preserves polynomial lanes and rebases before Float32 conversion',async()=>{
  let parsed;assert.equal(await readMapStream(chunks(`<?xml version="1.0"?><OpenDRIVE><header><geoReference><![CDATA[<notXml>]]></geoReference></header><!-- <road> -->${road}</OpenDRIVE>`),r=>parsed=r),1);
  assert.equal(parsed.name,'测试 & 曲线');
  assert.deepEqual(surfacePoint(parsed,20,-4),[1000020,102,-1999996]);
  const mesh=sampleViewerRoad(parsed,2,[1000000,100,-2000000]);
  assert.deepEqual(mesh.bounds,[0,0,-1,20,2,4]);
  assert.equal(mesh.positions[0],0);assert.ok(mesh.white.length>0);
});
test('normalized and arc-length parameter ranges evaluate equivalent curves',()=>{
  const base={type:'paramPoly3',x:0,y:0,hdg:Math.PI/2,length:10,aU:0,bU:10,aV:0,cV:2,pRange:'normalized'};
  const a=evaluateSegment(base,5),b=evaluateSegment({...base,bU:1,cV:.02,pRange:'arcLength'},5);
  assert.ok(Math.abs(a.x+.5)<1e-9);assert.ok(Math.abs(a.y-5)<1e-9);assert.deepEqual(a,b);
});
test('poly3 arc distance is inverted instead of assigning u=s',()=>{
  const p=evaluateSegment({type:'poly3',length:10,b:1},10);
  assert.ok(Math.abs(p.x-Math.sqrt(50))<1e-6);assert.ok(Math.abs(p.y-p.x)<1e-9);
});
test('malformed, empty, DTD and unknown geometry files fail explicitly',async()=>{
  for(const text of ['<OpenDRIVE>','<OpenDRIVE></OpenDRIVE>',`<!DOCTYPE OpenDRIVE><OpenDRIVE>${road}</OpenDRIVE>`,`<OpenDRIVE>${road}</Other>`,`<OpenDRIVE>${road.replaceAll('paramPoly3','unknown')}</OpenDRIVE>`])await assert.rejects(readMapStream(chunks(text),()=>{}));
});
test('lane section changes are sampled independently and banking changes edge height',async()=>{
  const source=road.replace('<lateralProfile/>','<lateralProfile><superelevation s="0" a="0.1" b="0" c="0" d="0"/></lateralProfile>').replace('</lanes>','<laneSection s="10"><right><lane id="-1" type="driving"><width sOffset="0" a="6" b="0" c="0" d="0"/></lane></right></laneSection></lanes>');
  let parsed;await readMapStream(chunks(`<OpenDRIVE>${source}</OpenDRIVE>`,1),r=>parsed=r);
  assert.equal(parsed.sections.length,2);
  assert.ok(Math.abs(surfacePoint(parsed,0,4)[1]-(100+4*Math.sin(.1)))<1e-9);
  const mesh=sampleViewerRoad(parsed,2,[1000000,100,-2000000]);
  assert.ok(Math.abs(mesh.bounds[5]-5*Math.cos(.1))<1e-8);
});

test('source objects, signals and references preserve semantics and independent coordinates',async()=>{
  const source=road.replace('<lateralProfile/>','<lateralProfile><superelevation s="0" a="0.2"/></lateralProfile>').replace('<objects/>','<objects><object id="001" type="pole" s="5" t="4" hdg="0.3" zOffset="2"/></objects>').replace('<signals/>','<signals><signal id="002" type="010" subtype="01" dynamic="yes" orientation="+" s="5" t="4" hOffset="0.1" zOffset="3"><validity fromLane="-1" toLane="-1"/></signal><signalReference id="002" s="10" t="0" orientation="-"/></signals>');
  let parsed;await readMapStream(chunks('<OpenDRIVE>'+source+'</OpenDRIVE>'),r=>parsed=r);
  const mesh=sampleViewerRoad(parsed,2,[1000000,100,-2000000]);
  assert.equal(mesh.objects.length,1);assert.equal(mesh.signals.length,1);assert.equal(mesh.signalReferences.length,1);
  assert.equal(mesh.objects[0].id,'001');assert.equal(mesh.signals[0].type,'010');assert.equal(mesh.signals[0].subtype,'01');
  assert.equal(mesh.signals[0].dynamic,'yes');assert.deepEqual(mesh.signals[0].validity,[{fromLane:-1,toLane:-1}]);
  assert.deepEqual(mesh.objects[0].p,[5,.5,-4]);assert.deepEqual(mesh.signals[0].p,[5,.5,-4]);
  assert.equal(mesh.objects[0].heading,.3);assert.equal(mesh.signals[0].heading,Math.PI+.1);
});
test('demo roads 1 and 2 have continuous geometry and reciprocal road/lane links',async()=>{
  const {readFile}=await import('node:fs/promises');
  const roads=[];await readMapStream(chunks(await readFile(new URL('../src/web/examples/viewer-demo.xodr',import.meta.url),'utf8')),r=>roads.push(r));
  const [a,b]=roads;assert.equal(roads.length,5);
  assert.deepEqual(a.links,[{type:'successor',elementType:'road',elementId:'2',contactPoint:'start'}]);
  assert.deepEqual(b.links,[{type:'predecessor',elementType:'road',elementId:'1',contactPoint:'end'}]);
  for(const t of [0,3.5,5.5,-3.5,-5.5]){
    const end=surfacePoint(a,a.length,t),start=surfacePoint(b,0,t);
    assert.ok(Math.hypot(...end.map((v,i)=>v-start[i]))<1e-9);
  }
  assert.equal(evaluateSegment(a.geometrySegments[0],a.length).heading,evaluateSegment(b.geometrySegments[0],0).heading);
  for(const lane of a.sections[0].lanes){
    const other=b.sections[0].lanes.find(l=>l.id===lane.id);
    assert.deepEqual(lane.widths,other.widths);
    assert.deepEqual(lane.links,lane.id?[{type:'successor',id:String(lane.id)}]:[]);
    assert.deepEqual(other.links,lane.id?[{type:'predecessor',id:String(lane.id)}]:[]);
  }
  assert.ok(roads.slice(2).every(r=>r.links.length===0));
});

test('road markings use source metric width as triangle strips',async()=>{
 let parsed;await readMapStream(chunks(`<OpenDRIVE>${road.replace('type="solid" color="white"','type="solid" color="white" width="0.3"')}</OpenDRIVE>`),r=>parsed=r);
 const mesh=sampleViewerRoad(parsed,2,[1000000,100,-2000000]);
 assert.equal(mesh.white.length%18,0);
 assert.ok(Math.abs(Math.abs(mesh.white[2]-mesh.white[5])-.3)<1e-5);
});

test('a header-only map is an editable zero-road document',async()=>{
 let metadata;const count=await readMapStream(chunks('<OpenDRIVE><header revMajor="1" revMinor="6" name="Blank map"/></OpenDRIVE>'),()=>assert.fail('No roads expected'),()=>{},header=>metadata=header);
 assert.equal(count,0);assert.equal(metadata.name,'Blank map');
});
