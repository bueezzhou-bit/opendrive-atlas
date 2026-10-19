import test from 'node:test';
import assert from 'node:assert/strict';
import {createActorLocomotion} from '../src/domain/actor-locomotion.js';

test('pedestrians settle into stand, walk and run without discontinuous animation clocks',()=>{
 const motion=createActorLocomotion('pedestrian');assert.deepEqual(motion.step(0,0).weights,{idle:1,walk:0,run:0,ride:0});
 let pose;for(let i=0;i<30;i++)pose=motion.step(1.3,1/30);assert.equal(pose.gait,'walk');assert(pose.weights.walk>.999);assert(Math.abs(pose.phase.walk-1)<1e-10);
 const previous=pose.phase.run;pose=motion.step(3.2,1/30);assert(pose.weights.run>0&&pose.weights.run<.5);assert(Math.abs(pose.phase.run-previous-1/30)<1e-10,'accelerating advances the existing clock rather than seeking');
 for(let i=0;i<30;i++)pose=motion.step(3.2,1/30);assert.equal(pose.gait,'run');assert(pose.weights.run>.999);
 for(let i=0;i<30;i++)pose=motion.step(0,1/30);assert.equal(pose.gait,'idle');assert(pose.weights.idle>.999);assert(Math.abs(Object.values(pose.weights).reduce((a,b)=>a+b)-1)<1e-10);
 const paused=motion.step(0,0);assert.deepEqual(motion.step(0,0),paused,'paused playback does not continue a gait');
 motion.reset();assert.equal(motion.step(1.3,0).phase.walk,0);
});
test('bicycle cadence follows travelled speed, freezes at rest and cannot jump after a pause',()=>{
 const slow=createActorLocomotion('bicycle'),fast=createActorLocomotion('bicycle');for(let i=0;i<10;i++){slow.step(2,.1);fast.step(4,.1);}const a=slow.step(2,0),b=fast.step(4,0);assert(Math.abs(b.phase.ride-a.phase.ride*2)<1e-10);assert.deepEqual(slow.step(0,0).phase,a.phase);assert.deepEqual(slow.step(0,.1).phase.ride,a.phase.ride);assert.equal(a.weights.ride,1);
 const invalid=createActorLocomotion('pedestrian').step(NaN,Infinity);assert(Object.values(invalid.phase).every(Number.isFinite));assert.equal(invalid.gait,'idle');
});
