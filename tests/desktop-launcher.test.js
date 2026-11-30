import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,mkdir,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {launchAtlas} from '../scripts/launch-atlas.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
async function directory(t){const folder=await mkdtemp(path.join(tmpdir(),'atlas-launcher-'));t.after(()=>rm(folder,{recursive:true,force:true,maxRetries:20,retryDelay:100}));return folder;}
async function fake(t,make){
 for(let attempt=0;attempt<8;attempt++){
  const requests=[],server=createServer((req,res)=>{requests.push({url:req.url,method:req.method});const result=make(req);res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(result));});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{await fetch('http://127.0.0.1:'+server.address().port+'/api/health');}catch(error){await new Promise(resolve=>server.close(resolve));if(error.cause?.message==='bad port')continue;throw error;}
  const close=()=>new Promise(resolve=>server.close(()=>resolve()));t.after(close);return {port:server.address().port,requests,close};
 }
 throw Error('No Fetch-compatible test port available');
}
const health=(extra={})=>({name:'OpenDRIVE Atlas',status:'ok',runtime:{protocolVersion:1,projectDirectory:root,processId:process.pid,buildId:'a'.repeat(20),sourceBuildId:'a'.repeat(20),startedAt:new Date().toISOString()},capabilities:{restartSupported:true,foregroundActive:0},...extra});

test('launcher opens a busy existing backend without interrupting foreground execution',async t=>{
 const folder=await directory(t),opened=[],service=await fake(t,()=>health({capabilities:{restartSupported:true,foregroundActive:1}}));
 const result=await launchAtlas({port:service.port,stateDirectory:folder,openURL:async url=>opened.push(url)});
 assert.equal(result.action,'opened-busy');assert.deepEqual(opened,['http://127.0.0.1:'+service.port+'/']);assert(service.requests.every(request=>request.method==='GET'));
});
test('launcher refuses another project, another service or a backend without guarded restart',async t=>{
 await assert.rejects(launchAtlas({port:6000,stateDirectory:await directory(t),browser:false}),/端口/);
 for(const value of [{name:'Other service'},health({runtime:{...health().runtime,projectDirectory:path.join(root,'different')}}),health({capabilities:{restartSupported:false}})]){
  const folder=await directory(t),service=await fake(t,()=>value);await assert.rejects(launchAtlas({port:service.port,stateDirectory:folder,browser:false}));assert(service.requests.every(request=>request.method==='GET'));
 }
});
test('launcher starts and restarts an isolated backend, keeps records and coalesces concurrent clicks',{timeout:150000},async t=>{
 const folder=await directory(t),probe=await fake(t,()=>health()),port=probe.port;
 await probe.close();
 const data=path.join(folder,'data'),stateDirectory=path.join(folder,'launcher');await mkdir(data);
 const opened=[],options={port,stateDirectory,env:{ATLAS_DATA_DIRECTORY:data,ATLAS_STORAGE_LOCATION_FILE:path.join(folder,'location.json'),ATLAS_SCENARIO_TEMP_DIR:path.join(folder,'native')},openURL:async url=>{assert.equal((await(await fetch(url+'api/health')).json()).status,'ok');opened.push(url);}};
 let owner;
 t.after(async()=>{if(owner){try{process.kill(owner);}catch(error){if(error.code!=='ESRCH')throw error;}for(let i=0;i<150;i++){try{await fetch('http://127.0.0.1:'+port+'/api/health',{signal:AbortSignal.timeout(200)});}catch{return;}await new Promise(resolve=>setTimeout(resolve,100));}throw Error('Owned isolated backend did not stop');}});
 const first=await launchAtlas(options);owner=first.supervisorPid;assert.equal(first.action,'started');assert(owner);
 const base=first.url.slice(0,-1),state=await(await fetch(base+'/api/storage/status')).json();assert.equal(state.directory,data);
 const commit=await fetch(base+'/api/storage/commit',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({records:[{bucket:'settings',id:'retained',stamp:'one',value:{saved:true}}]})});assert(commit.ok);
 const second=await launchAtlas(options);assert.equal(second.action,'restarted');assert.notEqual(second.processId,first.processId);assert.equal((await(await fetch(base+'/api/storage/record?bucket=settings&id=retained')).json()).value.saved,true);
 const concurrent=await Promise.all([launchAtlas(options),launchAtlas(options)]);assert.equal(new Set(concurrent.map(result=>result.processId)).size,1);assert.deepEqual(new Set(concurrent.map(result=>result.action)),new Set(['restarted','opened']));assert.equal(opened.length,4);
 assert.equal((await readFile(path.join(stateDirectory,'launcher.log'),'utf8')).trim().split('\n').length,4);
});
