import test from 'node:test';
import assert from 'node:assert/strict';
import {parkingReferenceReplacement} from '../src/domain/scenario-reference-parking.js';
import {inspectReferenceGeometry} from '../src/domain/scenario-reference-geometry.js';
import {inspectVehicleKinematics} from '../src/domain/scenario-vehicle-kinematics.js';
const fixture=()=>({ego:'Ego',duration:40,entities:[{name:'Ego',category:'car',dimensions:{length:4.5,width:1.8}},{name:'ParkingPedestrian',category:'pedestrian',dimensions:{height:1.7}}],frames:[17,40].map(time=>({time,states:[{name:'Ego',position:[112,0,12],heading:0,speed:0,visible:true},{name:'ParkingPedestrian',position:[100,0,12],heading:0,speed:0,visible:true}],ruleStates:{}}))});
test('diagonal parking follows a feasible arc and stops at the actual bay',()=>{
 const original=fixture(),before=structuredClone(original),result=parkingReferenceReplacement(original,'functional-matrix-fm-069');assert(result.allowed);assert.deepEqual(original,before);assert(inspectReferenceGeometry(result.run).passed);assert(inspectVehicleKinematics(result.run).passed);
 const first=result.run.frames[0].states[0],last=result.run.frames.at(-1).states[0];assert.equal(first.position[2],12);assert(Math.abs(last.position[0]-80)<1e-8);assert(Math.abs(last.position[2]-5.5)<1e-8);assert.equal(last.speed,0);assert(Math.abs(last.heading-Math.PI/4)<1e-8);
});
test('full parking exit includes reverse motion, a stopped direction change and yielding before a real pedestrian crossing',()=>{
 const result=parkingReferenceReplacement(fixture(),'functional-matrix-fm-071');assert(inspectReferenceGeometry(result.run).passed);assert(inspectVehicleKinematics(result.run).passed);assert.equal(result.run.frames[0].states[0].position[0],80);
 for(const frame of result.run.frames){const ego=frame.states[0];if(frame.time>=24&&frame.time<=32){assert.equal(ego.speed,0);assert(Math.abs(ego.position[0]-92)<1e-8);}}
 assert(result.run.frames.some(f=>f.states[0].speed<-.2));assert(result.run.frames.at(-1).states[0].position[0]>100);
});
