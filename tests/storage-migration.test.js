import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,access} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {copyStorageVerified,verifyStorageCopy} from '../src/server/storage-migration.js';

async function fixture(t){
 const folder=await mkdtemp(path.join(tmpdir(),'atlas-migration-'));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 const source=path.join(folder,'source'),target=path.join(folder,'target');await mkdir(source);
 const db=new DatabaseSync(path.join(source,'atlas.sqlite'));db.exec("CREATE TABLE evidence(value TEXT); INSERT INTO evidence VALUES('retained');");db.close();
 await mkdir(path.join(source,'tasks','job'),{recursive:true});await writeFile(path.join(source,'tasks','job','checkpoint.json'),'{"status":"paused"}');
 return {source,target};
}
test('migration verifies database and nested checkpoints without moving bootstrap routing or SQLite sidecars',async t=>{
 const {source,target}=await fixture(t);
 for(const file of ['storage-location.json','atlas.sqlite-wal','atlas.sqlite-shm'])await writeFile(path.join(source,file),'process-local');
 const result=await copyStorageVerified(source,target);assert.equal(result.files,2);assert.equal(result.checksum,'SHA-256');assert.equal(result.databaseCheck,'ok');
 assert.equal(await readFile(path.join(target,'tasks','job','checkpoint.json'),'utf8'),'{"status":"paused"}');
 for(const file of ['storage-location.json','atlas.sqlite-wal','atlas.sqlite-shm'])await assert.rejects(access(path.join(target,file)));
 assert.equal(await readFile(path.join(source,'storage-location.json'),'utf8'),'process-local');
});
test('migration catches same-size content corruption and missing files',async t=>{
 const {source,target}=await fixture(t);await copyStorageVerified(source,target);
 const file=path.join(target,'tasks','job','checkpoint.json');await writeFile(file,'{"status":"broken"}');
 await assert.rejects(verifyStorageCopy(source,target),/校验失败/);
 await rm(file);await assert.rejects(verifyStorageCopy(source,target),/数量不一致/);
});
test('migration does not overwrite existing destination data or accept an invalid database',async t=>{
 const {source,target}=await fixture(t);await mkdir(target);await writeFile(path.join(target,'atlas.sqlite'),'user-data');
 await assert.rejects(copyStorageVerified(source,target));assert.equal(await readFile(path.join(target,'atlas.sqlite'),'utf8'),'user-data');
 await writeFile(path.join(source,'atlas.sqlite'),'invalid database');await writeFile(path.join(target,'atlas.sqlite'),'invalid database');
 await writeFile(path.join(target,'tasks-placeholder'),'extra');await rm(path.join(target,'tasks-placeholder'));
 await mkdir(path.join(target,'tasks','job'),{recursive:true});await writeFile(path.join(target,'tasks','job','checkpoint.json'),'{"status":"paused"}');
 await assert.rejects(verifyStorageCopy(source,target),/database|数据库/i);
});
