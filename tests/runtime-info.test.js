import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {sourceFingerprint,createRuntimeInfo} from '../src/server/runtime-info.js';
import {queryAtlasRuntime} from '../src/web/atlas-runtime-info.js';

test('runtime preserves startup identity and detects same-size on-disk source changes',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'atlas-runtime-info-'));try{
  await writeFile(path.join(root,'main.js'),'one');const files=['main.js'],runtime=createRuntimeInfo({root,files,startedAt:'2026-10-29T08:00:00Z',processId:123});
  const before=await runtime();assert.equal(before.buildId,await sourceFingerprint(root,files));assert.equal(before.restartRequired,false);assert.equal(before.processId,123);
  await writeFile(path.join(root,'main.js'),'two');const after=await runtime();assert.equal(after.buildId,before.buildId);assert.notEqual(after.sourceBuildId,before.sourceBuildId);assert.equal(after.restartRequired,true);
 }finally{await rm(root,{recursive:true,force:true});}
});

const runtime={protocolVersion:1,buildId:'a'.repeat(20),sourceBuildId:'a'.repeat(20),startedAt:'2026-10-29T08:00:00Z'};
const fetcher=(health,capacity,status=200)=>async url=>({ok:url==='/api/health'||status===200,status:url==='/api/health'?200:status,json:async()=>url==='/api/health'?health:capacity});
test('runtime query distinguishes ready, legacy, changed and malformed capacity without guessing parallelism',async()=>{
 const healthy={status:'ok',version:'1.0.0',runtime},capacity={maxConcurrency:3,active:1};
 const ready=await queryAtlasRuntime({fetchImpl:fetcher(healthy,capacity)});assert.equal(ready.state,'ready');assert.equal(ready.capacity.maxConcurrency,3);
 const legacy=await queryAtlasRuntime({fetchImpl:fetcher({status:'ok'},null,404)});assert.equal(legacy.state,'outdated');assert.equal(legacy.capacity,null);assert.match(legacy.reasons.join(' '),/未加载并行接口/);
 const changed=await queryAtlasRuntime({fetchImpl:fetcher({...healthy,runtime:{...runtime,sourceBuildId:'b'.repeat(20)}},capacity)});assert.equal(changed.state,'outdated');assert.match(changed.reasons.join(' '),/尚未加载/);
 for(const invalid of [{maxConcurrency:9,active:0},{maxConcurrency:2,active:3},{maxConcurrency:'3',active:0}])assert.equal((await queryAtlasRuntime({fetchImpl:fetcher(healthy,invalid)})).capacity,null);
});
test('health failure and caller cancellation remain visible failures',async()=>{
 await assert.rejects(queryAtlasRuntime({fetchImpl:async()=>({ok:false,status:503})}),/503/);
 const controller=new AbortController();controller.abort();await assert.rejects(queryAtlasRuntime({signal:controller.signal,fetchImpl:async(url,{signal})=>{signal.throwIfAborted();}}),{name:'AbortError'});
});
