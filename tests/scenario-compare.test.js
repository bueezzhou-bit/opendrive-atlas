import assert from 'node:assert/strict';
import {test} from 'node:test';
import {largestReplayDifference} from '../src/domain/scenario-compare.js';

test('comparison uses shared recorded time and avoids comparing different maps or invisible actors',()=>{
 const run=(scale,times,visible=true)=>({frames:times.map(time=>({time,states:[{name:'Ego',position:[scale*time,0,0],heading:0,speed:scale,visible}]}))});
 const original=run(2,[0,1,2,3]),revision=run(3,[1,2]);
 assert.deepEqual(largestReplayDifference(original,revision,{sameMap:true}),{actor:'Ego',time:2,distance:2});
 assert.equal(largestReplayDifference(original,revision),null);
 assert.equal(largestReplayDifference(original,run(3,[4,5]),{sameMap:true}),null);
 assert.equal(largestReplayDifference(original,run(3,[1,2],false),{sameMap:true}),null);
});
