import test from 'node:test';
import assert from 'node:assert/strict';
import {scenePointToMap,pointDisplacement} from '../src/domain/point-displacement.js';

test('measurement maps viewer axes and floating origin to east, north and elevation',()=>{
 const result=pointDisplacement([5,2,-10],[17,7,-31],[1000000,100,-2000000]);
 assert.deepEqual(result.from,[1000005,2000010,102]);assert.deepEqual(result.to,[1000017,2000031,107]);assert.equal(result.x,12);assert.equal(result.y,21);assert.equal(result.z,5);assert.equal(result.horizontal,Math.hypot(12,21));assert.equal(result.distance,Math.hypot(12,21,5));
});
test('reversed picks reverse west, south and downward displacement, including coincident points',()=>{
 const origin=[0,0,0],a=[10,20,-30],b=[-5,3,8],forward=pointDisplacement(a,b,origin),reverse=pointDisplacement(b,a,origin);
 assert.deepEqual([forward.x,forward.y,forward.z],[-15,-38,-17]);assert.deepEqual([reverse.x,reverse.y,reverse.z],[15,38,17]);assert.equal(forward.distance,reverse.distance);assert.equal(pointDisplacement(a,a,origin).distance,0);
});
test('small offsets retain precision even when the map origin is large',()=>{
 const result=pointDisplacement([0,0,0],[.001,.002,-.003],[1e15,1e15,-1e15]);assert.deepEqual([result.x,result.y,result.z],[.001,.003,.002]);
});
test('invalid picked coordinates or origins cannot produce silent zero measurements',()=>{
 for(const point of [null,[],[1,2],[1,2,Infinity],[1,2,NaN]]){assert.throws(()=>pointDisplacement(point,[0,0,0],[0,0,0]),/有限数值/);assert.throws(()=>scenePointToMap([0,0,0],point),/有限数值/);}
});
