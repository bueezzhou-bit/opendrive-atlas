import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createAtlasServer} from '../src/server.js';

test('SQLite records preserve optimistic writes and storage copies activate only after restart',async()=>{
 const folder=await mkdtemp(path.join(tmpdir(),'atlas-database-')),root=path.join(folder,'original'),destination=path.join(folder,'migrated');let server;
 async function start(){server=createAtlasServer({dataDirectory:root});await new Promise(r=>server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+server.address().port;}
 async function stop(){if(server){await new Promise(r=>server.close(r));await server.cleanup;server=null;}}
 try{let base=await start();const post=(url,value)=>fetch(base+url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(value)});
 const initial=await (await fetch(base+'/api/storage/status')).json();assert.equal(initial.engine,'SQLite');assert.equal(initial.cloud.enabled,false);
 const row={bucket:'settings',id:'test-setting',stamp:'first',value:{items:['saved']}},saved=await(await post('/api/storage/commit',{records:[row]})).json();assert(saved.records[0].version);
 const conflict=await post('/api/storage/commit',{records:[{...row,stamp:'other'}]});assert.equal(conflict.status,409);
 const invalid=await post('/api/storage/commit',{records:[{...row,id:'rollback',stamp:'x'},{...row,stamp:'bad'}]});assert.equal(invalid.status,409);assert.equal(await(await fetch(base+'/api/storage/record?bucket=settings&id=rollback')).json(),null);
 const missing=await post('/api/storage/commit',{records:[{...row,id:'broken',value:{$atlas:'blob',hash:'0'.repeat(64),size:9,type:''}}]});assert(!missing.ok);
 const overlap=await post('/api/storage/settings',{localPath:path.join(root,'nested')});assert(!overlap.ok);
 const moved=await(await post('/api/storage/settings',{localPath:destination})).json();assert.equal(moved.restartRequired,true);assert.equal(moved.verification.databaseCheck,'ok');assert.equal(moved.verification.checksum,'SHA-256');assert(moved.verification.files>0);assert((await readFile(path.join(root,'atlas.sqlite'))).length);assert((await readFile(path.join(destination,'atlas.sqlite'))).length);
 assert.equal((await post('/api/storage/commit',{records:[]})).status,409);await stop();base=await start();
 const current=await(await fetch(base+'/api/storage/status')).json();assert.equal(current.directory,destination);assert.equal(current.restartRequired,false);assert.equal(current.cloud.enabled,false);
 const restored=await(await fetch(base+'/api/storage/record?bucket=settings&id=test-setting')).json();assert.deepEqual(restored.value,row.value);assert.equal(restored.version,saved.records[0].version);
 }finally{await stop();await rm(folder,{recursive:true,force:true});}
});
