import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {loadStorageLocation,saveStorageLocation} from '../src/server/storage-location.js';
import {createAtlasServer} from '../src/server.js';

async function fixture(t){
 const folder=await mkdtemp(path.join(tmpdir(),'atlas-location-'));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 return {folder,bootstrap:path.join(folder,'old-data'),target:path.join(folder,'selected-data'),config:path.join(folder,'configuration','storage-location.json')};
}
test('external storage configuration survives removal of the old data tree and missing primary file',async t=>{
 const {bootstrap,target,config}=await fixture(t);await mkdir(target);await writeFile(path.join(target,'atlas.sqlite'),'fixture');
 saveStorageLocation(config,{localPath:target});await rm(bootstrap,{recursive:true,force:true});
 assert.equal(loadStorageLocation(bootstrap,config).localPath,target);
 await rm(config);assert.equal(loadStorageLocation(bootstrap,config).localPath,target);
 assert.equal(JSON.parse(await readFile(config,'utf8')).localPath,target);await assert.rejects(access(bootstrap));
});
test('missing configured database or invalid configuration never creates a default database',async t=>{
 const {bootstrap,target,config}=await fixture(t);saveStorageLocation(config,{localPath:target});
 assert.throws(()=>loadStorageLocation(bootstrap,config),/未创建默认数据库/);await assert.rejects(access(bootstrap));
 await writeFile(config,'invalid');assert.throws(()=>loadStorageLocation(bootstrap,config),/未回退/);await assert.rejects(access(bootstrap));
});
test('valid legacy pointer is promoted outside the data tree and cloud remains disabled',async t=>{
 const {bootstrap,target,config}=await fixture(t);await mkdir(target);await mkdir(bootstrap);await writeFile(path.join(target,'atlas.sqlite'),'fixture');
 await writeFile(path.join(bootstrap,'storage-location.json'),JSON.stringify({localPath:target,cloud:{enabled:true}}));
 const result=loadStorageLocation(bootstrap,config);assert.equal(result.localPath,target);assert.equal(result.cloud.enabled,false);
 assert.equal(JSON.parse(await readFile(config,'utf8')).localPath,target);
});
test('server restart uses external selection after the original data directory has been removed',async t=>{
 const {bootstrap,target,config}=await fixture(t);let server;
 async function start(){
  // An OS-assigned port can still be rejected by Fetch before connecting.
  for(let attempt=0;attempt<8;attempt++){
   server=createAtlasServer({dataDirectory:bootstrap,storageLocationFile:config});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
   try{await fetch(base+'/api/health');return base;}catch(error){await stop();if(error.cause?.message!=='bad port')throw error;}
  }
  throw Error('No Fetch-compatible test port available');
 }
 async function stop(){if(server){await new Promise(resolve=>server.close(resolve));await server.cleanup;server=null;}}
 t.after(stop);
 let base=await start();await fetch(base+'/api/storage/status');
 const response=await fetch(base+'/api/storage/settings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({localPath:target})});assert.equal(response.ok,true);
 await stop();await rm(bootstrap,{recursive:true,force:true});base=await start();
 const status=await(await fetch(base+'/api/storage/status')).json();assert.equal(status.directory,target);await assert.rejects(access(bootstrap));
});
