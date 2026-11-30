import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {Readable} from 'node:stream';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createProjectStore} from '../src/server/atlas-project-store.js';
import {createTaskService} from '../src/server/atlas-task-service.js';
import {copyStorageVerified,verifyStorageCopy} from '../src/server/storage-migration.js';
import {fileHash} from './deployment-library.mjs';

// Always create fixture data; this command accepts no production data-directory input.
const root=fileURLToPath(new URL('../',import.meta.url)),folder=await mkdtemp(path.join(tmpdir(),'atlas-recovery-drill-'));
const source=path.join(folder,'source'),target=path.join(folder,'restored'),store=createProjectStore(source);
const report={date:'2026-11-16',scope:'Isolated fixture with bundled XML, not a production backup',folder};
try{
 const xml=await readFile(path.join(root,'src/web/assets/scenarios/cut-in/scene.xosc'),'utf8');
 const blob=await store.putBlob(Readable.from([Buffer.from(xml)]));
 const state=await store.encode({version:1,fixtureOnly:true,sourceXml:xml,map:new Blob(['<OpenDRIVE/>'],{type:'application/xml'})});
 const version=await store.saveVersion({name:'恢复演练',label:'隔离输入',state});
 const record={id:'fixture-asset',templateId:'fixture-template',kind:'nominal',status:'adapted',fixtureOnly:true,entry:{xml,admission:{accepted:true}},functional:{primaryUnitId:'fixture-unit',associatedUnitIds:[],automationLevel:'L2'}};
 const saved=store.database.commit([{bucket:'assets',id:record.id,stamp:'fixture-one',value:record}])[0];
 const removed={...record,id:'fixture-deleted'};const deletion=store.database.commit([{bucket:'assets',id:removed.id,stamp:'fixture-delete',value:removed}])[0];store.database.deleteAsset(removed.id,deletion.version);
 const taskFolder=path.join(source,'tasks','fixture-task');await mkdir(path.join(taskFolder,'items'),{recursive:true});
 const item={id:'fixture-item',ordinal:0,status:'running',stage:'adapt',attempts:2,native:blob};
 await writeFile(path.join(taskFolder,'items',item.id+'.json'),JSON.stringify(item));
 await writeFile(path.join(taskFolder,'job.json'),JSON.stringify({id:'fixture-task',type:'recovery',status:'running',projectId:version.projectId,versionId:version.versionId,createdAt:new Date().toISOString(),items:[]}));
 await writeFile(path.join(taskFolder,'ledger.ndjson'),JSON.stringify({event:'fixture-checkpoint',fixtureOnly:true})+'\n');
 store.database.checkpoint();store.database.close();const before=await fileHash(path.join(source,'atlas.sqlite'));
 report.copy=await copyStorageVerified(source,target);
 const copiedBlob=path.join(target,'blobs',blob.hash),original=await readFile(copiedBlob);
 try{const damaged=Buffer.from(original);damaged[0]^=1;await writeFile(copiedBlob,damaged);await assert.rejects(verifyStorageCopy(source,target),/校验失败/);}finally{await writeFile(copiedBlob,original);}
 report.corruptionRejected=true;await verifyStorageCopy(source,target);
 const restored=createProjectStore(target),decoded=await restored.decode((await restored.getVersion(version.projectId,version.versionId)).state);
 assert.equal(decoded.sourceXml,xml);assert.equal(await decoded.map.text(),'<OpenDRIVE/>');await restored.verifyBlob(blob);
 assert.equal(restored.database.templateCounts().groups[0].total,1);assert(restored.database.getRecord('assets','fixture-deleted').value.deletedAt);
 assert.equal(restored.database.getRecord('assets',record.id).version,saved.version);
 const tasks=createTaskService(restored,{capacity:()=>({maxConcurrency:1}),close:async()=>{}});
 try{await tasks.ready();const job=await tasks.get('fixture-task');assert.equal(job.status,'interrupted');assert.equal(job.items[0].attempts,2);assert.equal(job.counts.pending,1);}finally{await tasks.close();}
 const checkpoint=JSON.parse(await readFile(path.join(target,'tasks/fixture-task/items/fixture-item.json'),'utf8'));assert.equal(checkpoint.native.hash,blob.hash);
 assert.equal(await fileHash(path.join(source,'atlas.sqlite')),before);
 report.checks={versionAndBlobReadable:true,deletedRecordRetained:true,activeCountsPreserved:true,recordVersionPreserved:true,taskInterruptedWithoutDispatch:true,nativeCheckpointRetained:true,attemptsPreserved:true,sourceDatabaseUnchanged:true};
 report.status='passed';
}catch(error){report.status='failed';report.error=error.message;process.exitCode=1;}
const index=process.argv.indexOf('--output');
if(index>=0){if(!process.argv[index+1])throw Error('--output requires a file');await writeFile(path.resolve(process.argv[index+1]),JSON.stringify(report,null,2)+'\n',{flag:'wx'});}
console.log(JSON.stringify(report,null,2));
