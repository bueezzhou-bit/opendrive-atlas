import test from 'node:test';
import assert from 'node:assert/strict';
import {laneArrowDirections,appendLaneArrow} from '../src/domain/lane-arrows.js';
test('lane arrows honor RHT, LHT, reversed and bidirectional lanes without inventing sidewalk travel',()=>{
 for(const [rule,id,result]of [['RHT',-1,1],['RHT',1,-1],['LHT',-1,-1],['LHT',1,1]])assert.deepEqual(laneArrowDirections(rule,{id,type:'driving'}),[result]);
 assert.deepEqual(laneArrowDirections('RHT',{id:-1,type:'driving',direction:'reversed'}),[-1]);assert.deepEqual(laneArrowDirections('RHT',{id:-1,type:'driving',direction:'both'}),[1,-1]);assert.deepEqual(laneArrowDirections('RHT',{id:1,type:'sidewalk'}),[]);
 const points=[];appendLaneArrow(points,[0,2,0],[10,3,0],.5,-1);assert.equal(points.length,12);assert(points[3]<points[0]);assert(points.every(Number.isFinite));
});
