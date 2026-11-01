import test from 'node:test';
import assert from 'node:assert/strict';
import {createGeneralizationRunCache} from '../src/web/viewer-generalization-run-cache.js';

test('all retained adapted runs survive switching beyond two hot entries without recompilation or mutation',()=>{
 const cache=createGeneralizationRunCache();
 const runs=Array.from({length:5},(_,index)=>({ego:'Ego',duration:index,frames:[{time:0,states:[{position:[index,0,-0],speed:0,optional:undefined}]}]}));
 for(const [index,run]of runs.entries())assert.equal(cache.put('run-'+index,run).ok,true);
 assert.equal(cache.size,5);
 for(const index of [4,3,2,1,0,4,0]){const result=cache.get('run-'+index);assert.equal(result.frames[0].states[0].position[0],index);assert(Object.is(result.frames[0].states[0].position[2],-0));result.frames[0].states[0].position[0]=999;}
 runs[0].frames[0].states[0].speed=99;assert.equal(cache.get('run-0').frames[0].states[0].speed,0);
 assert.equal(cache.delete('run-0'),true);assert.equal(cache.has('run-0'),false);assert.equal(cache.get('run-0'),undefined);cache.clear();assert.equal(cache.size,0);assert.equal(cache.bytes,0);
});

test('UTF-8 byte and entry capacity reject atomically instead of evicting or replacing valid runs',()=>{
 const cache=createGeneralizationRunCache({maxBytes:80,maxEntries:2}),a={label:'中文 🚗',frames:[]};
 assert(cache.put('a',a).ok);const before=cache.bytes;assert.equal(before,new TextEncoder().encode('a'+JSON.stringify(a)).byteLength);
 assert.equal(cache.put('a',{large:'x'.repeat(90)}).code,'RUN_CACHE_CAPACITY');assert.equal(cache.bytes,before);assert.deepEqual(cache.get('a'),a);
 assert(cache.put('b',{}).ok);assert.equal(cache.put('c',{}).reason,'entry-capacity');assert(cache.has('a'));assert(cache.has('b'));
 cache.delete('b');assert(cache.put('a',{small:1}).ok);assert(cache.bytes<before);
});

test('unsupported replay values reject without running accessors or losing array slots',()=>{
 const cache=createGeneralizationRunCache(),cyclic={};cyclic.self=cyclic;let accessed=false;const getter={get value(){accessed=true;return 1;}};
 for(const run of [{number:NaN},{number:Infinity},{list:[undefined]},{list:Array(2)},cyclic,getter,{date:new Date()},{value:()=>1}]){assert.equal(cache.put('bad',run).ok,false);assert.equal(cache.size,0);}
 assert.equal(accessed,false);assert.equal(cache.put('good',{optional:undefined,value:1}).ok,true);assert.deepEqual(cache.get('good'),{value:1});
});


test('worker prepared replay packets respect atomic cache budgets and preserve independent reads',async()=>{
 const {prepareGeneralizationRun}=await import('../src/web/viewer-generalization-run-cache.js');
 const run={frames:[{time:0,speed:-0,note:'中文'}],optional:undefined},packet=prepareGeneralizationRun(run),cache=createGeneralizationRunCache({maxBytes:256});
 assert(cache.putPrepared('one',packet).ok);const first=cache.get('one');assert(Object.is(first.frames[0].speed,-0));first.frames[0].note='edited';assert.equal(cache.get('one').frames[0].note,'中文');
 assert.equal(cache.putPrepared('one',{...packet,bytes:packet.bytes+1}).ok,false);assert.equal(cache.get('one').frames[0].note,'中文');
 assert.equal(cache.putPrepared('two',prepareGeneralizationRun({text:'x'.repeat(300)})).code,'RUN_CACHE_CAPACITY');assert.equal(cache.size,1);
 assert.throws(()=>prepareGeneralizationRun({value:Infinity}));
});


test('compressed replay storage scales beyond 256 entries within the byte budget',async()=>{
 const {prepareGeneralizationRunPacket}=await import('../src/web/viewer-generalization-run-cache.js');
 const run={frames:Array.from({length:30},(_,time)=>({time,position:[time,0,0],note:'repeated replay fields'.repeat(20)}))},packet=await prepareGeneralizationRunPacket(run),cache=createGeneralizationRunCache({maxBytes:1024*1024});
 assert.equal(packet.format,'gzip');assert(packet.bytes<packet.rawBytes/4);
 for(let i=0;i<300;i++)assert(cache.putPrepared('entry-'+i,packet).ok);
 assert.equal(cache.size,300);const restored=await cache.getAsync('entry-299');assert.deepEqual(restored,run);restored.frames[0].time=999;assert.equal((await cache.getAsync('entry-299')).frames[0].time,0);
});

 test('Archived replay packets round-trip into a new cache',async()=>{
 const {createGeneralizationRunCache,prepareGeneralizationRunPacket}=await import('../src/web/viewer-generalization-run-cache.js');
 const run={frames:[{time:0,actors:[{x:1,y:2}]}]},packet=await prepareGeneralizationRunPacket(run),first=createGeneralizationRunCache(),second=createGeneralizationRunCache();
 assert(first.putPrepared('a',packet).ok);assert(second.putPrepared('b',first.getPacket('a')).ok);assert.deepEqual(await second.getAsync('b'),run);assert.equal(first.getPacket('missing'),undefined);
 });
