import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as THREE from '../vendor/three.module.js';

// The browser import map has the same aliases; use the vendored, locked runtime here too.
registerHooks({resolve(specifier,context,next){
 if(specifier==='three')return next(new URL('../vendor/three.module.js',import.meta.url).href,context);
 if(specifier.startsWith('three/addons/'))return next(new URL('../vendor/three-addons/'+specifier.slice(13),import.meta.url).href,context);
 if(specifier.startsWith('/domain/'))return next(new URL('../src'+specifier,import.meta.url).href,context);
 return next(specifier,context);
}});
const {poseScenarioActor}=await import('../src/web/viewer-scenario-actors.js');
const near=(actual,expected,tolerance=1e-8)=>assert(Math.abs(actual-expected)<tolerance,`${actual} != ${expected}`);
const wheel=(z,front)=>({base:new THREE.Vector3(0,.7,z),contact:new THREE.Vector3(0,.35,z),front,pivot:new THREE.Group(),spin:new THREE.Group(),radius:.35,steer:0});
const world=(point,object)=>point.clone().applyQuaternion(object.quaternion).add(object.position);

test('real Three.js actor pose uses both tire contacts and fits grade and bank',()=>{
 const object=new THREE.Group(),asset={kind:'motorcycle',layout:[wheel(-.75,false),wheel(.75,true)],wheelbase:1.5},state={position:[1000,42,2000],heading:.7,roadId:'road',surfaceRoads:['bridge'],speed:4},snapshot=structuredClone(state),origin=[1000,40,2000],surface=(x,z,ids)=>ids[0]==='road'?2+.1*x-.18*z:8;
 const result=poseScenarioActor(object,asset,state,origin,surface,.08,4);
 assert.equal(result.support.status,'grounded');assert.equal(result.support.hits,2);assert.equal(result.misses,0);assert.deepEqual(result.support.roadIds,['road']);
 const normal=new THREE.Vector3(0,1,0).applyQuaternion(object.quaternion),wanted=new THREE.Vector3(-.1,1,.18).normalize();near(normal.distanceTo(wanted),0,1e-7);
 for(const w of asset.layout){const corrected=w.contact.clone();corrected.y+=w.pivot.position.y-w.base.y;const p=world(corrected,object);near(p.y,surface(p.x,p.z,['road']));}
 near(asset.layout[0].steer,0);assert(asset.layout[1].steer>0);assert(asset.layout.every(w=>w.spin.rotation.x>0));assert.deepEqual(state,snapshot);
});

test('real animated sole positions move only the root and retain the raised swing foot',()=>{
 const object=new THREE.Group(),groundContacts=[new THREE.Vector3(-.1,.4,-.15),new THREE.Vector3(.1,.76,.25)],asset={kind:'pedestrian',layout:[],groundContacts},state={position:[0,0,0],heading:0,roadId:'road'};
 const result=poseScenarioActor(object,asset,state,[0,0,0],()=>0);near(object.position.y,-.4);
 assert.equal(result.support.status,'grounded');near(result.errors[0],0);near(result.footClearances[0],0);near(result.footClearances[1],.36);
 assert.deepEqual(groundContacts.map(v=>v.toArray()),[[-.1,.4,-.15],[.1,.76,.25]]);
});

test('missing coverage and explicit airborne motion never snap to a guessed deck',()=>{
 const asset={kind:'pedestrian',layout:[],groundContacts:[new THREE.Vector3(0,.2,0)]},state={position:[4,8,3],heading:.5,pitch:.2,roll:-.15,roadId:'road'},object=new THREE.Group();
 let calls=0;const result=poseScenarioActor(object,asset,state,[0,0,0],()=>{calls++;return 20;});
 assert(calls>0);assert.equal(result.support.status,'missing');assert.equal(result.misses,1);assert.deepEqual(object.position.toArray(),state.position);
 const initial=object.quaternion.clone();calls=0;const airborne=poseScenarioActor(object,asset,{...state,airborne:true},[0,0,0],()=>{calls++;return 0;});
 assert.equal(calls,0);assert.equal(airborne.support.status,'airborne');assert.deepEqual(object.position.toArray(),state.position);near(object.quaternion.angleTo(initial),0,1e-7);
});
