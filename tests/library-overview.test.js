import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createAtlasServer} from '../src/server.js';
import {compactLibraryAsset,preferLocalOverview,librarySyncStampValue} from '../src/domain/scenario-library-overview.js';

test('compact catalogue omits heavy resources and does not initialize historical tasks',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'atlas-overview-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const jobDir=path.join(root,'tasks','retained');await mkdir(jobDir,{recursive:true});const job={id:'retained',type:'recovery',status:'running',items:[]};await writeFile(path.join(jobDir,'job.json'),JSON.stringify(job));
 const {createAtlasDatabase}=await import('../src/server/atlas-database.js');const db=createAtlasDatabase(root),heavy='private-heavy-xml'.repeat(50000);
 db.commit([{bucket:'templates',id:'local-one',stamp:'template-v1',value:{id:'local-one',entry:{id:'local-one',title:'示例',local:true},xml:heavy,run:{frames:[heavy]},map:{omitted:true},preview:{points:[]}}},{bucket:'assets',id:'a',stamp:'asset-v1',value:{id:'a',templateId:'local-one',kind:'nominal',status:'adapted',archiveVersion:'asset-v1',entry:{xml:heavy},packet:{json:heavy},analysisRow:{batchId:'b',values:{speed:10},dimensions:[{id:'speed',unit:'m/s',evidence:heavy}]}}},{bucket:'assets',id:'other',stamp:'other',value:{id:'other',templateId:'other',kind:'edge',entry:{xml:heavy}}}]);db.close();
 const server=createAtlasServer({dataDirectory:root});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(async()=>{await new Promise(resolve=>server.close(resolve));await server.cleanup;});
 const base='http://127.0.0.1:'+server.address().port;
 const response=await fetch(base+'/api/storage/overview?scope=dashboard&template=local-one');assert(response.ok);const text=await response.text();assert(text.length<3000,text.length);assert(!text.includes('private-heavy-xml'));const data=JSON.parse(text);assert.equal(data.records.filter(r=>r.bucket==='assets').length,1);assert.equal(data.records.find(r=>r.bucket==='assets').value.analysisRow.dimensions[0].unit,'m/s');
 assert.equal(JSON.parse(await readFile(path.join(jobDir,'job.json'),'utf8')).status,'running');
 const preview=await(await fetch(base+'/api/storage/template-preview?id=local-one')).json();assert.deepEqual(preview,{preview:{points:[]}});
 const tasks=await(await fetch(base+'/api/tasks')).json();assert.equal(tasks.jobs[0].status,'interrupted');
});
test('overview preserves dirty edits and local-only records while clean caches follow server updates',()=>{
 const local={id:'a'},remote={stamp:'new',value:{id:'a'}};
 assert.equal(preferLocalOverview(undefined,null,null,remote),false);
 assert.equal(preferLocalOverview(local,'old',{stamp:'old'},remote),false);
 assert.equal(preferLocalOverview(local,'edited',{stamp:'old'},remote),true);
 assert.equal(preferLocalOverview(local,'old',null,null),true);
 assert.equal(preferLocalOverview({...local,deletedAt:'now'},'deleted',null,remote),true);
 assert.equal(preferLocalOverview(local,'edited',{stamp:'old'},{...remote,value:{deletedAt:'now'}}),false);
 assert.equal(preferLocalOverview(local,'edited',{stamp:'old'},{...remote,value:{deletedAt:{$atlas:'undefined'}}}),true);
 const compact=compactLibraryAsset({id:'a',status:'adapted',entry:{isSource:true},analysisRow:{batchId:'batch',values:{x:1},dimensions:[{id:'x',unit:'m/s',sourceEvidence:'xml'}]},packet:{data:'hidden'}});
 assert(compact.isSource);assert.equal(compact.packet,undefined);assert.equal(compact.analysisRow.dimensions[0].sourceEvidence,undefined);
 assert.equal(compactLibraryAsset({id:'legacy',isSource:{$atlas:'undefined'},sourceStale:{$atlas:'undefined'}}).isSource,false);
 const timeline={version:1,startedAt:'fixed',templateDates:new Map(),assetDates:new Map([['a',{at:'first'}]])},changed={...timeline,assetDates:new Map([['a',{at:'later'}]])};
 assert.notEqual(JSON.stringify(librarySyncStampValue('settings','timeline-observations-v1',timeline)),JSON.stringify(librarySyncStampValue('settings','timeline-observations-v1',changed)));
 assert.equal(librarySyncStampValue('templates','a',timeline),timeline);
});
