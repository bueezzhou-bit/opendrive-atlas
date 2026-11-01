import test from 'node:test';
import assert from 'node:assert/strict';
import {queryScenarioCapacity} from '../src/web/viewer-scenario-capacity.js';

test('capacity comes from the running service and is re-queried after recovery',async()=>{
 let calls=0;const fetchImpl=async(url,options)=>{assert.equal(url,'/api/scenario/capacity');assert.equal(options.cache,'no-store');return ++calls===1?{ok:false,status:404}:{ok:true,json:async()=>({maxConcurrency:4,active:1})};};
 await assert.rejects(queryScenarioCapacity({fetchImpl}),/重新检测后台/);
 assert.deepEqual(await queryScenarioCapacity({fetchImpl}),{maxConcurrency:4,active:1});assert.equal(calls,2);
});
test('invalid or unavailable capability responses never invent parallel capacity',async()=>{
 for(const data of [{maxConcurrency:8,active:0},{maxConcurrency:4,active:5},{maxConcurrency:1.5,active:0},null])await assert.rejects(queryScenarioCapacity({fetchImpl:async()=>({ok:true,json:async()=>data})}),/无效/);
 await assert.rejects(queryScenarioCapacity({fetchImpl:async()=>({ok:false,status:503})}),/503/);
 await assert.rejects(queryScenarioCapacity({fetchImpl:async()=>{throw Error('offline');}}),/无法连接/);
 await assert.rejects(queryScenarioCapacity({fetchImpl:async()=>({ok:true,json:async()=>{throw SyntaxError('invalid JSON');}})}),/有效 JSON/);
});
test('capacity timeouts and disposal abort a pending fetch',async()=>{
 const fetchImpl=(_url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
 const keepAlive=setTimeout(()=>{},1000);
 try{await assert.rejects(queryScenarioCapacity({fetchImpl,timeoutMs:5}),/超时/);const controller=new AbortController(),pending=queryScenarioCapacity({fetchImpl,signal:controller.signal});controller.abort();await assert.rejects(pending,{name:'AbortError'});}finally{clearTimeout(keepAlive);}
});
