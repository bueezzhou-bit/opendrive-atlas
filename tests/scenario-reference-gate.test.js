import test from 'node:test';
import assert from 'node:assert/strict';
import {gateReferenceReplacement} from '../src/domain/scenario-reference-gate.js';
import {inspectVehicleKinematics} from '../src/domain/scenario-vehicle-kinematics.js';
test('gate remains observable, opens continuously before Ego passage, and preserves the queued vehicle',()=>{
 const original={ego:'Ego',duration:40,entities:[{name:'Ego',category:'car'},{name:'GateArm',category:'obstacle',dimensions:{width:8}},{name:'QueueBehind',category:'car'}],frames:[0,40].map(time=>({time,states:[{name:'Ego',position:[40,0,1.75],heading:0,speed:0,visible:true},{name:'GateArm',position:[120,1.2,1.75],heading:0,speed:0,visible:true},{name:'QueueBehind',position:[12,0,1.75],heading:0,speed:0,visible:true}],ruleStates:{}}))};
 const before=structuredClone(original),result=gateReferenceReplacement(original,'functional-matrix-fm-066');assert(result.allowed);assert.deepEqual(original,before);assert(inspectVehicleKinematics(result.run).passed);
 for(const frame of result.run.frames){assert(frame.states.find(s=>s.name==='GateArm').visible);assert(frame.states.find(s=>s.name==='QueueBehind'));const ego=frame.states.find(s=>s.name==='Ego');if(frame.time>=12&&frame.time<=20)assert(Math.abs(ego.speed)<1e-8);if(ego.position[0]>118)assert.equal(frame.ruleStates.RuleState_gate,'open');}
 assert.equal(gateReferenceReplacement(original,'unknown').allowed,false);
});
