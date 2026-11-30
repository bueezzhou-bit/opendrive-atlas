import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateRestartRequest} from '../src/server/runtime-restart.js';
import {restartAtlasRuntime} from '../src/web/atlas-runtime-restart.js';
const runtime={protocolVersion:1,processId:123,buildId:'a'.repeat(20),sourceBuildId:'a'.repeat(20),startedAt:'2026-11-04T00:00:00Z'};

function request(input={},headers={},address='127.0.0.1'){
 const stream=Readable.from([Buffer.from(JSON.stringify({saved:true,processId:123,buildId:runtime.buildId,...input}))]);
 stream.headers={origin:'http://127.0.0.1:3148',host:'127.0.0.1:3148','content-type':'application/json',...headers};
 stream.socket={remoteAddress:address};return stream;
}
test('restart requires a local origin, explicit saved confirmation and current process identity',async()=>{
 await validateRestartRequest(request(),runtime);
 for(const stream of [request({saved:false}),request({processId:99}),request({}, {origin:'http://evil.test'}),request({}, {},'192.168.1.2'),request({}, {origin:undefined})])
  await assert.rejects(validateRestartRequest(stream,runtime));
});

test('reconnect ignores the old process and malformed health, then accepts a verified replacement',async()=>{
 let calls=0;
 const fetchImpl=async(url,options)=>{
  if(url.endsWith('/restart')){assert.equal(JSON.parse(options.body).processId,123);return {ok:true};}
  const next=[runtime,{}, {...runtime,processId:456,startedAt:'2026-11-04T01:00:00Z'}][calls++];
  return {ok:true,json:async()=>({status:'ok',runtime:next})};
 };
 const result=await restartAtlasRuntime({runtime,fetchImpl,intervalMs:1,timeoutMs:2000});
 assert.equal(calls,3);assert.equal(result.runtime.processId,456);
 await assert.rejects(restartAtlasRuntime({runtime,fetchImpl:async()=>({ok:false,json:async()=>({error:'请先停止前台计算'})})}),/前台计算/);
});

test('lost restart response can reconnect, while an unchanged process times out visibly',async()=>{
 let requests=0;
 const fetchImpl=async url=>{requests++;if(url.endsWith('/restart'))throw Error('disconnected');return {ok:true,json:async()=>({status:'ok',runtime:{...runtime,processId:456}})};};
 assert.equal((await restartAtlasRuntime({runtime,fetchImpl,timeoutMs:2000})).runtime.processId,456);
 assert.equal(requests,2);
 await assert.rejects(restartAtlasRuntime({runtime,timeoutMs:25,intervalMs:1,fetchImpl:async url=>({ok:true,json:async()=>({status:'ok',runtime})})}),{name:'TimeoutError'});
});

async function waitHealth(base,previous){
 for(let i=0;i<450;i++){
  try{const response=await fetch(base+'/api/health',{signal:AbortSignal.timeout(1000)});if(response.ok){const value=await response.json();if(value.runtime?.processId!==previous)return value;}}catch{}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw Error('Isolated backend did not become ready');
}

test('supervised isolated service restarts twice and preserves the durable task checkpoint',{timeout:150000},async t=>{
 const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
 const directory=await mkdtemp(path.join(tmpdir(),'atlas-restart-test-'));
 const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 const folder=path.join(directory,'tasks','retained-job');await mkdir(path.join(folder,'items'),{recursive:true});
 await writeFile(path.join(folder,'job.json'),JSON.stringify({id:'retained-job',type:'recovery',projectId:'project',versionId:'version',status:'paused',createdAt:'2026-11-04T00:00:00Z'}));
 await writeFile(path.join(folder,'items','retained.json'),JSON.stringify({id:'retained',label:'Retained',status:'queued',stage:'adapt',attempts:1,native:{hash:'a'.repeat(64),size:10}}));
 const child=spawn(process.execPath,['scripts/start-atlas.mjs'],{cwd:repo,env:{...process.env,HOST:'127.0.0.1',PORT:String(port),ATLAS_DATA_DIRECTORY:directory,ATLAS_SCENARIO_TEMP_DIR:directory},stdio:['ignore','pipe','pipe'],windowsHide:true});
 let log='';child.stdout.on('data',c=>log+=c);child.stderr.on('data',c=>log+=c);
 t.after(async()=>{if(child.exitCode===null){child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));}assert(directory.startsWith(path.join(tmpdir(),'atlas-restart-test-')));await rm(directory,{recursive:true,force:true,maxRetries:20,retryDelay:100});});
 const base='http://127.0.0.1:'+port;
 let health;try{health=await waitHealth(base);}catch(error){throw Error(error.message+'\n'+log);}
 assert.equal(health.capabilities.restartSupported,true,log);
 const firstPid=health.runtime.processId;
 const restart=async value=>fetch(base+'/api/runtime/restart',{method:'POST',headers:{origin:base,'content-type':'application/json'},body:JSON.stringify({saved:true,processId:value.runtime.processId,buildId:value.runtime.buildId})});
 for(let i=0;i<2;i++){
  assert.equal((await restart(health)).status,202);
  const previous=health.runtime.processId;
  health=await waitHealth(base,previous);
  assert.notEqual(health.runtime.processId,previous);
  const retained=await (await fetch(base+'/api/tasks/retained-job')).json();
  assert.equal(retained.status,'paused');assert.equal(retained.checkpoints.execute,1);assert.equal(retained.items[0].stage,'adapt');assert.equal(retained.items[0].attempts,1);
 }
 assert.equal((await restart({runtime:{...health.runtime,processId:firstPid}})).status,409);
});
