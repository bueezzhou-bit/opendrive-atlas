import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectVehicleKinematics} from '../src/domain/scenario-vehicle-kinematics.js';
import {evaluateGeneralizationAdmission} from '../src/domain/scenario-generalization-admission.js';
const fixture=path=>({ego:'Ego',ended:true,duration:6,entities:[{name:'Ego',category:'car'},{name:'NPC',category:'car'}],frames:Array.from({length:121},(_,i)=>{const time=i*.05,p=path(time);return {time,states:[{name:'Ego',visible:true,position:[time*8,0,0],heading:0,speed:8},{name:'NPC',visible:true,position:[p.x,0,-p.y],heading:p.h,speed:p.speed??8}]};})});
test('forward, reverse, curved and smooth lane-change motion preserve the nonholonomic reference constraint',()=>{
 for(const fn of [t=>({x:t*8,y:0,h:0}),t=>({x:-t*8,y:0,h:0,speed:-8}),t=>{const h=3+t*.2;return {x:40*Math.sin(h),y:-40*Math.cos(h),h:Math.atan2(Math.sin(h),Math.cos(h))};},t=>{const u=t/6,y=3*(10*u**3-15*u**4+6*u**5),dy=3*(30*u*u-60*u**3+30*u**4)/6;return {x:t*8,y,h:Math.atan2(dy,8)};}])assert.equal(inspectVehicleKinematics(fixture(fn)).passed,true);
});
test('sustained sideways translation with a fixed vehicle heading is rejected for all scenario classes',()=>{
 const run=fixture(t=>({x:t*8,y:t*2,h:0})),before=JSON.stringify(run),motion=inspectVehicleKinematics(run);assert(!motion.passed);assert(motion.violations.some(v=>v.actor==='NPC'&&v.code==='sustained-vehicle-sideslip'));for(const kind of ['nominal','danger','edge'])assert(evaluateGeneralizationAdmission({kind},{run}).reasons.some(v=>v.code==='vehicle-kinematics-invalid'));assert.equal(JSON.stringify(run),before);
});
test('a visible mid-run speed step is rejected, while hidden gaps and declared non-vehicle references are not bridged',()=>{
 const run=fixture(t=>({x:t<2?0:(t-2)*15,y:0,h:0}));assert(inspectVehicleKinematics(run).violations.some(v=>v.code==='gross-vehicle-acceleration'));const hidden=fixture(t=>({x:t<2?0:1000+t*8,y:0,h:0}));for(const f of hidden.frames)if(f.time>=1.9&&f.time<=2.1)f.states[1].visible=false;assert(inspectVehicleKinematics(hidden).passed);const proxy=fixture(t=>({x:0,y:t*15,h:0}));proxy.entities[1].referenceOnly=true;assert(inspectVehicleKinematics(proxy).passed);
});
