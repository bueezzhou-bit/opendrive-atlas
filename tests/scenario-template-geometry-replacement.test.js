import test from 'node:test';
import assert from 'node:assert/strict';
import {templateGeometryReplacement} from '../src/domain/scenario-template-geometry-replacement.js';
import {inspectReferenceGeometry} from '../src/domain/scenario-reference-geometry.js';
import {inspectVehicleKinematics} from '../src/domain/scenario-vehicle-kinematics.js';
const fixture=()=>({ego:'Ego',duration:20,ended:true,entities:[{name:'Ego',category:'car',dimensions:{length:4.5,width:1.8}},{name:'RearObstacle',category:'car',dimensions:{length:4.5,width:1.8}}],frames:[0,10,20].map(time=>({time,states:[{name:'Ego',visible:true,position:[30,0,4.5],heading:0,speed:0},{name:'RearObstacle',visible:true,position:[22,0,6],heading:0,speed:0}],ruleStates:{RuleState_accidentDetected:'active'}}))});
test('three-point turn has feasible curvature, signed reverse travel, full turnaround and separated stops',()=>{
 const original=fixture(),before=structuredClone(original),result=templateGeometryReplacement(original,'functional-matrix-fm-025');
 assert(result.allowed);assert(inspectReferenceGeometry(result.run).passed);assert(inspectVehicleKinematics(result.run).passed);assert.deepEqual(original,before);
 const ego=result.run.frames.map(f=>f.states[0]);assert(ego.some(s=>s.speed<-.5));assert(Math.abs(ego.at(-1).heading-Math.PI)<1e-8);assert(ego.every(s=>s.position[2]>1&&s.position[2]<8));
 for(const t of [7,14,21])assert(Math.abs(result.run.frames.find(f=>Math.abs(f.time-t)<1e-8).states[0].speed)<1e-8);
});
test('reverse abort retains the required obstacle and stops before reaching its body',()=>{
 const result=templateGeometryReplacement(fixture(),'functional-matrix-fm-027');assert(result.allowed);assert(inspectVehicleKinematics(result.run).passed);assert(inspectReferenceGeometry(result.run).passed);
 const last=result.run.frames.at(-1);assert.equal(last.states[0].speed,0);assert(last.states[0].position[0]-last.states[1].position[0]>6);assert(last.states[0].position[0]<30);
 assert.equal(templateGeometryReplacement(fixture(),'unreviewed').allowed,false);
});
test('lead-vehicle U-turn keeps the pedestrian and follower without replacing the named interaction',()=>{
 const original=fixture();original.entities=[original.entities[0],{name:'TurningLeadVehicle',category:'car',dimensions:{length:4.5,width:1.8}},{name:'CrossingPedestrian',category:'pedestrian',dimensions:{length:.5,width:.5}}];
 for(const frame of original.frames)frame.states=[{name:'Ego',visible:true,position:[13,0,3.5],heading:0,speed:0},{name:'TurningLeadVehicle',visible:true,position:[25,0,3.5],heading:0,speed:0},{name:'CrossingPedestrian',visible:true,position:[64.5,0,9-frame.time*.9],heading:Math.PI/2,speed:.9}];
 const result=templateGeometryReplacement(original,'rule-standard-RTC-2025007785-C-022');assert(result.allowed);assert(inspectReferenceGeometry(result.run).passed);assert(inspectVehicleKinematics(result.run).passed);
 assert.deepEqual(result.run.entities.map(e=>e.name),original.entities.map(e=>e.name));
 for(const frame of result.run.frames)assert(frame.states.find(s=>s.name==='Ego').position[0]<=17);
 assert(Math.abs(result.run.frames.at(-1).states.find(s=>s.name==='TurningLeadVehicle').heading-Math.PI)<1e-8);
});
