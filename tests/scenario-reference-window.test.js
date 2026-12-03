import test from 'node:test';
import assert from 'node:assert/strict';
import {rebaseReferenceWindow} from '../src/domain/scenario-reference-window.js';
test('cropped references start at zero and retain current inputs plus relative future event timing',()=>{
 const original={duration:25,frames:[{time:10,states:[{name:'Ego',position:[20,0,1],speed:4,visible:true}]},{time:25,states:[{name:'Ego',position:[80,0,1],speed:4,visible:true}]}],replayInputs:{environmentInit:['initial'],environmentEvents:[{time:5,xml:'rain'},{time:20,xml:'fog'}],stateEvents:[{time:3,name:'before'},{time:15,name:'after'}],lightEvents:[{time:2,actor:'Ego',type:'lowBeam',mode:'off'},{time:8,actor:'Ego',type:'lowBeam',mode:'on'},{time:12,actor:'Ego',type:'lowBeam',mode:'off'}]},executionEvidence:{elements:[{time:15,name:'after'}]}};
 const before=structuredClone(original),result=rebaseReferenceWindow(original);assert.deepEqual(original,before);assert.equal(result.offset,10);assert.equal(result.run.duration,15);assert.deepEqual(result.run.frames.map(f=>f.time),[0,15]);
 assert.deepEqual(result.run.replayInputs.environmentInit,['rain']);assert.equal(result.run.replayInputs.environmentEvents[0].time,10);assert.equal(result.run.replayInputs.stateEvents[0].time,5);assert.deepEqual(result.run.replayInputs.lightEvents.map(e=>[e.time,e.mode]),[[0,'on'],[2,'off']]);assert.equal(result.run.executionEvidence.elements[0].time,5);
});
