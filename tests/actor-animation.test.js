import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as THREE from '../vendor/three.module.js';
registerHooks({resolve(specifier,context,next){if(specifier==='three')return next(new URL('../vendor/three.module.js',import.meta.url).href,context);if(specifier.startsWith('/domain/'))return next(new URL('../src'+specifier,import.meta.url).href,context);return next(specifier,context);}});
const {setupActorAnimation}=await import('../src/web/viewer-actor-animation.js');
const clip=(name,height)=>new THREE.AnimationClip(name,2,[new THREE.VectorKeyframeTrack('hip.position',[0,1,2],[0,height,0,0,height+.03,0,0,height,0])]);

test('the actual Three.js mixer blends standing, walking and running and holds a paused pose',()=>{
 const parent=new THREE.Group(),model=new THREE.Group(),hip=new THREE.Bone();hip.name='hip';hip.position.y=9;model.add(hip);parent.add(model);
 const animator=setupActorAnimation(model,[clip('Idle',1),clip('Walk',1.05),clip('Run',1.12)],'pedestrian',parent);
 animator.animate(0,0);assert(Math.abs(hip.position.y-1)<1e-6,'standing uses an authored pose instead of the bind pose');
 for(let i=0;i<30;i++)animator.animate(1.3,1/30);assert(hip.position.y>1.07&&hip.position.y<1.09);
 const walking=hip.position.y;animator.animate(3.2,1/30);assert(Math.abs(hip.position.y-walking)<.03,'gait transitions blend the pose');
 for(let i=0;i<30;i++)animator.animate(3.2,1/30);assert(hip.position.y>1.13&&hip.position.y<1.16);
 const pose=hip.position.clone(),clock=animator.inspect();animator.animate(3.2,0);assert.deepEqual(hip.position.toArray(),pose.toArray());assert.deepEqual(animator.inspect(),clock);
 for(let i=0;i<60;i++)animator.animate(0,1/30);assert(Math.abs(hip.position.y-(1+Math.min(animator.inspect().phase.idle%2,2-animator.inspect().phase.idle%2)*.03))<1e-5,'a stopped actor returns to its standing animation');
 assert.throws(()=>setupActorAnimation(model,[clip('Walk',1)],'pedestrian',parent),/缺少站立/);
});

test('a source clip containing two repeated gait cycles plays at the calibrated foot cadence',()=>{
 const parent=new THREE.Group(),model=new THREE.Group(),hip=new THREE.Bone();hip.name='hip';model.add(hip);parent.add(model);
 const times=Array.from({length:9},(_,i)=>i/8),values=times.flatMap(t=>[Math.sin(t*Math.PI*4),1,0]),walk=new THREE.AnimationClip('Walk',1,[new THREE.VectorKeyframeTrack('hip.position',times,values)]),animator=setupActorAnimation(model,[clip('Idle',1),walk,clip('Run',1.1)],'pedestrian',parent,{gaitCycles:2});
 animator.animate(1.3,0,{reset:true});animator.animate(1.3,.25);assert(Math.abs(hip.position.x-1)<1e-6,'first quarter of the physical gait');animator.animate(1.3,.25);assert(Math.abs(hip.position.x)<1e-6);animator.animate(1.3,.25);assert(Math.abs(hip.position.x+1)<1e-6,'opposite foot half a physical cycle later');animator.animate(1.3,.25);assert(Math.abs(hip.position.x)<1e-6);
});
