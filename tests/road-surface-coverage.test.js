import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoadSurfaceCoverage} from '../src/domain/road-surface-coverage.js';
const strip=(height,z=0)=>new Float32Array([0,height,z,20,height,z,20,height,z+4,0,height,z,20,height,z+4,0,height,z+4]);
test('road boundary classification respects the real polygon, endpoints and gaps',()=>{
 const covers=createRoadSurfaceCoverage([{roadId:'a',positions:strip(3)},{roadId:'b',positions:strip(3,8)}]);
 assert.equal(covers([10,3,2]).status,'inside');assert.equal(covers([0,3,0]).status,'inside');assert.equal(covers([21,3,2]).status,'outside');assert.equal(covers([10,3,6]).status,'outside');assert.equal(covers([10,3,9]).roadId,'b');
});
test('overlapping decks use height evidence and no arbitrary ground or nearest-road snap',()=>{
 const covers=createRoadSurfaceCoverage([{roadId:'ground',positions:strip(0)},{roadId:'bridge',positions:strip(12)}],{heightTolerance:2});
 assert.equal(covers([10,12,2]).roadId,'bridge');assert.equal(covers([10,12,2]).status,'inside');assert.equal(covers([10,0,2]).roadId,'ground');assert.equal(covers([10,6,2]).status,'outside');
 assert.equal(createRoadSurfaceCoverage([{positions:strip(12)}])([10,0,2]).status,'outside');assert.equal(createRoadSurfaceCoverage([])([0,0,0]).status,'unknown');
});
test('all elevations within a self-overlapping road range are considered',()=>{
 const covers=createRoadSurfaceCoverage([{roadId:'same-road',positions:new Float32Array([...strip(0),...strip(12)])}]);assert.equal(covers([10,12,2]).status,'inside');assert.equal(covers([10,0,2]).status,'inside');assert.equal(covers([10,6,2]).status,'outside');
});
test('coverage interpolates grade/bank and does not mutate render buffers',()=>{
 const p=new Float32Array([0,0,0,20,2,0,20,3,4,0,0,0,20,3,4,0,1,4]),before=p.slice(),covers=createRoadSurfaceCoverage([{positions:p}],{heightTolerance:.1});assert.equal(covers([10,1.5,2]).status,'inside');assert.equal(covers([10,0,2]).status,'outside');assert.deepEqual(p,before);assert.equal(covers([NaN,0,0]).status,'unknown');
});
