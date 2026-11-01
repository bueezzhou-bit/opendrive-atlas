import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {runScenarioChild} from '../src/server/scenario-child.js';

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function fixture({pid=1234,timeoutMs=1000}={}){
 const child=new EventEmitter(),request=new EventEmitter(),response=new EventEmitter();
 Object.assign(child,{pid,stderr:new EventEmitter(),stdout:{resume(){}},kills:0,kill(){this.kills++;return true;}});
 response.writableEnded=false;request.aborted=false;
 let settled=false;
 const result=runScenarioChild({spawnChild:()=>child,request,response,timeoutMs});
 // Install a rejection handler immediately while delayed close is under test.
 const outcome=result.then(()=>({ok:true}),error=>({error})).finally(()=>{settled=true;});
 return {child,request,response,outcome,isSettled:()=>settled};
}
function assertClean({child,request,response}){
 assert.equal(child.listenerCount('error'),0);assert.equal(child.listenerCount('close'),0);
 assert.equal(child.stderr.listenerCount('data'),0);assert.equal(request.listenerCount('aborted'),0);
 assert.equal(response.listenerCount('close'),0);
}

test('cancelled native jobs keep ownership until delayed child close',async()=>{
 const f=fixture();f.request.emit('aborted');await pause(10);
 assert.equal(f.child.kills,1);assert.equal(f.isSettled(),false);
 f.child.emit('exit',0);await pause(0);assert.equal(f.isSettled(),false);
 f.child.emit('close',0);assert.equal((await f.outcome).error.statusCode,499);assertClean(f);
});

test('native timeout preserves timeout reason and waits for close',async()=>{
 const f=fixture({timeoutMs:5});await pause(20);
 assert.equal(f.child.kills,1);assert.equal(f.isSettled(),false);
 f.response.emit('close');assert.equal(f.child.kills,1);
 f.child.emit('close',null);const {error}=await f.outcome;
 assert.equal(error.statusCode,408);assert.match(error.message,/150 秒/);assertClean(f);
});

test('successful native exit waits for stdio close and clears the timer',async()=>{
 const f=fixture({timeoutMs:30});f.child.emit('exit',0);await pause(0);assert.equal(f.isSettled(),false);
 f.child.emit('close',0);assert.equal((await f.outcome).ok,true);assertClean(f);
 await pause(40);assert.equal(f.child.kills,0);
});

test('nonzero native close retains bounded stderr diagnostics',async()=>{
 const f=fixture();f.child.stderr.emit('data',Buffer.from('x'.repeat(5000)+' native failure'));
 f.child.emit('close',1);const {error}=await f.outcome;
 assert.equal(error.statusCode,400);assert.equal(error.message.length,4000);assert.match(error.message,/native failure$/);assertClean(f);
});

test('failed native spawn settles without a process or lingering listeners',async()=>{
 const f=fixture({pid:undefined});f.child.pid=undefined;f.child.emit('error',Error('spawn unavailable'));
 const {error}=await f.outcome;assert.equal(error.statusCode,503);assert.match(error.message,/spawn unavailable/);assertClean(f);
});

test('running-child error still waits for close before releasing ownership',async()=>{
 const f=fixture();f.child.emit('error',Error('process communication failed'));await pause(0);
 assert.equal(f.isSettled(),false);f.child.emit('close',1);assert.equal((await f.outcome).error.statusCode,503);assertClean(f);
});

test('disconnect during preparation prevents spawning a native process',async()=>{
 const request=new EventEmitter(),response=new EventEmitter();request.aborted=true;let spawned=false;
 await assert.rejects(runScenarioChild({request,response,spawnChild(){spawned=true;}}),error=>error.statusCode===499);
 assert.equal(spawned,false);assert.equal(request.listenerCount('aborted'),0);
});

test('a finished response closing does not cancel a native process',async()=>{
 const f=fixture();f.response.writableEnded=true;f.response.emit('close');assert.equal(f.child.kills,0);
 f.child.emit('close',0);assert.equal((await f.outcome).ok,true);assertClean(f);
});
