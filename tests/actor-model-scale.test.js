import test from 'node:test';
import assert from 'node:assert/strict';
import {actorModelScale} from '../src/domain/actor-model-scale.js';

const bus={x:3.084,y:3.427,z:12.198};
test('a 12 metre bus keeps its authored proportions instead of shrinking to car or pedestrian catalog stubs',()=>{
 for(const [category,dimensions]of [['bus',{length:4.5,width:1.8,height:1.5}],['sedan',{length:4.5}],['pedestrian',{length:.6,height:1.75}]]){
  const entity={category,dimensions},before=structuredClone(entity),result=actorModelScale('bus',entity,bus);
  assert.equal(result.scale,1);assert.equal(result.reason,'bus-size-mismatch');assert.deepEqual(entity,before);
  assert.equal(result.source.length,12.198);assert.equal(result.source.width,3.084);
 }
});

test('a compatible bus length scales every dimension together and other actor scaling remains intact',()=>{
 const matched=actorModelScale('bus',{category:'bus',dimensions:{length:12,width:2.6,height:3.2}},bus);
 assert.equal(matched.scale,12/12.198);assert.equal(matched.reason,null);
 assert.equal((bus.x*matched.scale)/(bus.y*matched.scale),bus.x/bus.y);
 assert.equal(actorModelScale('pedestrian',{dimensions:{height:1.8}},{x:.5,y:1.75,z:.5}).scale,1.8/1.75);
 assert.equal(actorModelScale('truck',{dimensions:{length:8}},{x:2.5,y:3,z:10}).scale,.8);
 assert.equal(actorModelScale('bicycle',{dimensions:{length:.6}},{x:.5,y:1.7,z:1.8}).scale,1);
 assert.equal(actorModelScale('bus',{category:'bus',dimensions:{}},bus).scale,1);
 assert.equal(actorModelScale('bus',{category:'bus',dimensions:{length:'12'}},bus).scale,12/12.198);
});
