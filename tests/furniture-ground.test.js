import test from 'node:test';
import assert from 'node:assert/strict';
import {createSurfaceSampler,nearestReference} from '../src/domain/furniture-ground.js';
import {parseViewerRoad,sampleViewerRoad} from '../src/domain/viewer-map.js';
import {parseXml} from '../src/domain/xml-lite.js';

test('surface sampler interpolates the actual road triangles and rejects outside points',()=>{
  const sample=createSurfaceSampler([0,0,0,10,2,0,0,1,10]);
  assert.ok(Math.abs(sample(2,3)-.7)<1e-10);
  assert.equal(sample(20,20),null);
  assert.equal(nearestReference(15,2,[{s:0,p:[0,0,0]},{s:10,p:[10,0,0]}]).outside,true);
});

test('ground display aligns elevated/banked road placements without changing source offsets',()=>{
  const road=parseViewerRoad(parseXml(`<road id="1" length="20"><planView><geometry s="0" x="0" y="0" hdg="0" length="20"><line/></geometry></planView><elevationProfile><elevation s="0" a="100" b="0.2"/></elevationProfile><lateralProfile><superelevation s="0" a="0.1"/></lateralProfile><lanes><laneSection s="0"><left><lane id="1" type="driving"><width sOffset="0" a="6"/></lane></left></laneSection></lanes><objects><object id="1" type="pole" s="10" t="3" zOffset="0.01"/></objects><signals><signal id="2" s="10" t="3" zOffset="4"/></signals></road>`));
  road.objects.push({id:'rail',kind:'object',type:'barrier',s:0,t:3,zOffset:.01,repeats:[],localOutlines:[[{u:0,v:0,z:0,height:0},{u:15,v:0,z:0,height:0}]]});
  const sample=sampleViewerRoad(road,2),object=sample.objects[0],signal=sample.signals[0];
  assert.equal(object.p[1],102);assert.equal(signal.p[1],102);
  assert.ok(Math.abs(object.groundY-(102+3*Math.tan(.1)))<1e-9);
  assert.equal(object.groundY,signal.groundY);
  assert.equal(object.zOffset,'0.01');assert.equal(signal.zOffset,'4');
  const segment=sample.objects[1].renderRepeat.placements[0];
  assert.equal(segment.p[1],segment.end.p[1]);
  assert.ok(Math.abs(segment.end.groundY-segment.groundY-3)<1e-9);
});
