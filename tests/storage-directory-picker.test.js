import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {mkdtemp,mkdir,rm,readdir} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {selectStorageDirectory,assertLocalDirectoryRequest} from '../src/server/storage-directory-picker.js';
import {createAtlasServer} from '../src/server.js';

function child(){const value=new EventEmitter();value.stdout=new PassThrough();value.stderr=new PassThrough();value.killed=false;value.kill=()=>{value.killed=true;};return value;}
const request=(headers={},address='127.0.0.1')=>({headers:{origin:'http://127.0.0.1:3100',host:'127.0.0.1:3100','content-type':'application/json',...headers},socket:{remoteAddress:address}});
test('native directory selection requires local same-origin JSON requests',()=>{
 assertLocalDirectoryRequest(request());
 for(const value of [request({origin:undefined}),request({origin:'https://external.example'}),request({origin:'http://external.example:3100',host:'external.example:3100'}),request({},'192.0.2.1')])assert.throws(()=>assertLocalDirectoryRequest(value),error=>error.statusCode===403);
 assert.throws(()=>assertLocalDirectoryRequest(request({'content-type':'text/plain'})),error=>error.statusCode===415);
});
test('native chooser returns Unicode absolute paths and passes the initial path as data',async()=>{
 const native=child(),initialPath="D:\\QA & 'folder'";let options,args;
 const result=selectStorageDirectory({platform:'win32',initialPath,spawnChild:(command,arguments_,settings)=>{assert.equal(command,'powershell.exe');args=arguments_;options=settings;return native;}});
 native.stdout.write(JSON.stringify({directory:'D:\\测试 空格',cancelled:false}));native.stdout.end();native.emit('close',0);
 assert.deepEqual(await result,{directory:'D:\\测试 空格',cancelled:false});assert.equal(options.env.ATLAS_DIRECTORY_INITIAL,initialPath);assert.equal(options.windowsHide,true);assert(args.includes('-STA'));assert(!args.join(' ').includes(initialPath));assert.equal(native.killed,false);
});
test('native cancellation, timeout, client abort and malformed results do not return a new path',async()=>{
 const cancelled=child(),promise=selectStorageDirectory({platform:'win32',spawnChild:()=>cancelled});cancelled.stdout.end('{"directory":null,"cancelled":true}');cancelled.emit('close',0);assert.deepEqual(await promise,{directory:null,cancelled:true});
 const waiting=child();await assert.rejects(selectStorageDirectory({platform:'win32',spawnChild:()=>waiting,timeoutMs:10}),error=>error.statusCode===408);assert(waiting.killed);
 const controller=new AbortController(),aborted=child(),pending=selectStorageDirectory({platform:'win32',spawnChild:()=>aborted,signal:controller.signal});controller.abort();await assert.rejects(pending,{name:'AbortError'});assert(aborted.killed);
 const invalid=child(),bad=selectStorageDirectory({platform:'win32',spawnChild:()=>invalid});invalid.stdout.end('{"directory":"relative","cancelled":false}');invalid.emit('close',0);await assert.rejects(bad,/有效/);
 await assert.rejects(selectStorageDirectory({platform:'linux'}),error=>error.statusCode===501);
});
test('selecting a directory leaves storage unchanged, does not block writes and allows cancellation',async t=>{
 const folder=await mkdtemp(path.join(tmpdir(),'atlas-picker-')),root=path.join(folder,'data'),selected=path.join(folder,'选择 空目录');await mkdir(selected);let resolveChoice,mode='pending',calls=0;
 const server=createAtlasServer({dataDirectory:root,directoryPicker:async({initialPath,signal})=>{calls++;assert.equal(initialPath,root);if(mode==='cancel')return {directory:null,cancelled:true};return new Promise((resolve,reject)=>{resolveChoice=resolve;signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});}});
 t.after(async()=>{server.cancelInteractions();await new Promise(resolve=>server.close(resolve));await server.cleanup;await rm(folder,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 let base;
 for(let attempt=0;attempt<8;attempt++){await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;try{await fetch(base+'/api/health');break;}catch(error){if(error.cause?.message!=='bad port')throw error;await new Promise(resolve=>server.close(resolve));}}
 const post=(url,value,headers={origin:base})=>fetch(base+url,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(value),signal:AbortSignal.timeout(5000)});
 assert.equal((await post('/api/storage/select-directory',{},{})).status,403);assert.equal(calls,0);
 const pick=post('/api/storage/select-directory',{initialPath:root});
 for(let i=0;i<500&&!resolveChoice;i++)await new Promise(resolve=>setTimeout(resolve,5));assert(resolveChoice);
 assert.equal((await post('/api/storage/select-directory',{initialPath:root})).status,409);assert.equal(calls,1);
 const commit=await post('/api/storage/commit',{records:[{bucket:'settings',id:'while-picking',stamp:'one',value:{saved:true}}]});assert.equal(commit.status,200);
 resolveChoice({directory:selected,cancelled:false});assert.deepEqual(await(await pick).json(),{directory:selected,cancelled:false});
 const status=await(await fetch(base+'/api/storage/status')).json();assert.equal(status.directory,root);assert.equal(status.configuredPath,root);assert.equal(status.capabilities.storageDirectoryPicker,true);assert.deepEqual(await readdir(selected),[]);
 mode='cancel';assert.deepEqual(await(await post('/api/storage/select-directory',{initialPath:root})).json(),{directory:null,cancelled:true});
});
