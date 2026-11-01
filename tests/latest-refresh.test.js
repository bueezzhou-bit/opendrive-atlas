import test from 'node:test';
import assert from 'node:assert/strict';
import {createLatestRefresh} from '../src/web/latest-refresh.js';
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('a slow old scope never commits and pending requests coalesce to the latest scope',async()=>{
 const loads=[],applied=[],old=deferred(),latest=deferred();
 const refresh=createLatestRefresh({load:scope=>{loads.push(scope);return scope==='old'?old.promise:latest.promise;},apply:(value,scope)=>applied.push({value,scope})});
 const first=refresh.request('old');await tick();const second=refresh.request('intermediate');const last=refresh.request('latest');
 assert.equal(first,second);assert.equal(second,last);old.resolve(1);await tick();assert.deepEqual(loads,['old','latest']);assert.deepEqual(applied,[]);
 latest.resolve(2);await last;assert.deepEqual(applied,[{value:2,scope:'latest'}]);
});

test('an old rejection cannot replace new state with an error banner',async()=>{
 const old=deferred(),latest=deferred(),errors=[],applied=[];
 const refresh=createLatestRefresh({load:scope=>scope==='old'?old.promise:latest.promise,apply:(value,scope)=>applied.push({value,scope}),onError:(error,scope)=>errors.push({message:error.message,scope})});
 const pending=refresh.request('old');await tick();refresh.request('new');old.reject(Error('stale failure'));await tick();assert.deepEqual(errors,[]);latest.resolve(3);await pending;assert.deepEqual(applied,[{value:3,scope:'new'}]);assert.deepEqual(errors,[]);
});

test('latest failures report their captured scope and synchronous failures allow retry',async()=>{
 const errors=[],applied=[];let fails=true;
 const refresh=createLatestRefresh({load:()=>{if(fails)throw Error('read failed');return 4;},apply:(value,scope)=>applied.push({value,scope}),onError:(error,scope)=>errors.push({message:error.message,scope})});
 await refresh.request('a');assert.deepEqual(errors,[{message:'read failed',scope:'a'}]);fails=false;await refresh.request('b');assert.deepEqual(applied,[{value:4,scope:'b'}]);
});

test('a request raised during commit is drained and disposal prevents late updates',async()=>{
 const applied=[];let refresh;refresh=createLatestRefresh({load:scope=>scope,apply:(value,scope)=>{applied.push(scope);if(scope==='first')refresh.request('second');}});
 await refresh.request('first');assert.deepEqual(applied,['first','second']);
 const late=deferred(),errors=[];const closing=createLatestRefresh({load:()=>late.promise,apply:()=>applied.push('late'),onError:error=>errors.push(error)});const pending=closing.request('closed');await tick();closing.dispose();late.resolve(5);await pending;await closing.request('ignored');assert.deepEqual(applied,['first','second']);assert.deepEqual(errors,[]);
});
