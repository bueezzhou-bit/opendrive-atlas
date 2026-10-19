import test from 'node:test';
import assert from 'node:assert/strict';
import {wheelSupportPlane,followBlend} from '../src/domain/route-vehicle.js';
test('wheel support fits level, inclined and banked roads at regional coordinates',()=>{for(const [a,b]of [[0,0],[.15,0],[.1,-.12]]){const center=[1e6,0,-2e6],points=[[-1,-1.4],[1,-1.4],[-1,1.4],[1,1.4]].map(([x,z])=>[center[0]+x,35+a*x+b*z,center[2]+z]),plane=wheelSupportPlane(points,center);assert(Math.abs(plane.height-35)<1e-8);const norm=Math.hypot(a,1,b);plane.normal.forEach((v,i)=>assert(Math.abs(v-[-a/norm,1/norm,-b/norm][i])<1e-8));}});
test('camera damping is time-based and incomplete wheel support is explicit',()=>{assert.equal(wheelSupportPlane([],[]),null);assert.equal(wheelSupportPlane([[0,0,0],[1,0,0],[2,0,0]],[0,0,0]),null);assert(Math.abs((1-followBlend(.1))**10-(1-followBlend(1)))<1e-10);});
import {wheelSteering,routeCurvature,createStopProfile,sampleStopProfile} from '../src/domain/route-vehicle.js';

test('Ackermann steering follows curvature, inside wheel angle, straightening and rear axle',()=>{
 assert.equal(wheelSteering(0,2.8,.9),0);assert.equal(wheelSteering(.1,2.8,.9,false),0);
 assert(wheelSteering(.1,2.8,.9)>wheelSteering(.1,2.8,-.9));assert(wheelSteering(-.1,2.8,-.9)<wheelSteering(-.1,2.8,.9));
 const circle=Array.from({length:101},(_,i)=>{const a=i/100;return {distance:20*a,position:[20*(1-Math.cos(a)),0,20*Math.sin(a)]};});
 for(const d of [0,4,10,20])assert(Math.abs(routeCurvature(circle,d)-.05)<1e-5);
 assert.equal(routeCurvature([{distance:0,position:[0,0,0]},{distance:10,position:[0,0,10]},{distance:20,position:[0,0,20]}],10),0);
 assert(Math.abs(wheelSteering(100,2.8,.9))<=.6);
});

test('braking stops exactly, smoothly, without overshoot at any frame rate or route length',()=>{
 for(const distance of [.1,1,10,120,1000])for(const speed of [1,8.33,33.33]){
  const p=createStopProfile(distance,speed),entry=sampleStopProfile(p,p.cruiseTime);assert(Math.abs(entry.speed-p.speed)<1e-8);
  for(const dt of [1/120,1/30,.5]){let prev=sampleStopProfile(p,0);for(let t=dt;t<p.duration+dt;t+=dt){const cur=sampleStopProfile(p,t);assert(cur.distance>=prev.distance-1e-8&&cur.distance<=distance);assert(cur.speed<=prev.speed+1e-8&&cur.speed>=0);assert((prev.speed-cur.speed)/dt<2.50001);prev=cur;}assert.equal(prev.distance,distance);assert.equal(prev.speed,0);assert(prev.done);}
  const almost=sampleStopProfile(p,p.duration-1e-4);assert(almost.speed<1e-6);assert.equal(sampleStopProfile(p,p.duration+10).distance,distance);
 }
 assert.throws(()=>createStopProfile(0,5));assert.throws(()=>createStopProfile(50,NaN));
});
