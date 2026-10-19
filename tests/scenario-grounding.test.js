import test from 'node:test';
import assert from 'node:assert/strict';
import {actorSurfaceHit,actorSupportSamples,actorSupportOffset} from '../src/domain/scenario-grounding.js';

test('contact queries stay on the current road and reject unrelated bridge levels',()=>{
 const roads={current:12,next:12.2,bridge:20},surface=(x,z,ids)=>roads[ids[0]]??null;
 assert.deepEqual(actorSurfaceHit(surface,[0,12.4,0],[0,12,0],['current','bridge']),{height:12,roadId:'current'});
 assert.equal(actorSurfaceHit(surface,[0,12,0],[0,12,0],['bridge']),null);
 assert.equal(actorSurfaceHit(surface,[0,12,0],[0,12,0],[]),null);
 assert.deepEqual(actorSurfaceHit(surface,[0,12,0],[0,12,0],['missing','next']),{height:12.2,roadId:'next'});
 assert.equal(actorSurfaceHit(()=>NaN,[0,12,0],[0,12,0],['current']),null);
});

test('true two-wheel contacts recover grade and bank at large map coordinates',()=>{
 const center=[1e6,35,-2e6],a=.12,b=-.18,surface=(x,z)=>35+a*(x-center[0])+b*(z-center[2]);
 const points=[-1,1].map(z=>[center[0],center[1]+.4,center[2]+z]),result=actorSupportSamples(surface,points,center,['road']);
 assert.equal(result.misses,0);assert(result.plane);assert(Math.abs(result.plane.height-35)<1e-7);
 const norm=Math.hypot(a,1,b);result.plane.normal.forEach((value,i)=>assert(Math.abs(value-[-a/norm,1/norm,-b/norm][i])<1e-7));
 assert(Math.abs(actorSupportOffset(result.contacts)+.4)<1e-7);
 assert.equal(actorSupportSamples(()=>null,points,center,['road']).plane,null);
});

test('pedestrian root correction grounds only the stance foot and keeps the swing foot raised',()=>{
 const stance=[-.1,.18,0],swing=[.1,.54,.3],result=actorSupportSamples(()=>0,[stance,swing],[0,0,0],['road']);
 const offset=actorSupportOffset(result.contacts,true);assert.equal(offset,-.18);
 assert(Math.abs(stance[1]+offset)<1e-12);assert(Math.abs(swing[1]+offset-.36)<1e-12);
 assert.deepEqual(stance,[-.1,.18,0]);assert.deepEqual(swing,[.1,.54,.3]);
 assert.equal(actorSupportOffset([null,null],true),null);
});

test('discontinuous support is reported instead of leaning the actor across a curb',()=>{
 const result=actorSupportSamples((x,z)=>x>.02?.5:0,[[-.1,0,-.5],[.1,0,.5]],[0,0,0],['road']);
 assert.equal(result.plane,null);assert.equal(result.misses,0);
});
