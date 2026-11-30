import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {Writable} from 'node:stream';
import {createProjectStore} from '../src/server/atlas-project-store.js';
import {exportProjectZip,importProjectZip} from '../src/server/atlas-project-zip.js';
import {encodeProjectValue,decodeProjectValue,projectBlobReferences} from '../src/domain/atlas-project-codec.js';
import {createTaskService} from '../src/server/atlas-task-service.js';
import {readLaneProperties,editLaneProperties} from '../src/domain/viewer-lane-properties.js';
const temporary=async t=>{const folder=await mkdtemp(path.join(tmpdir(),'atlas-project-test-'));t.after(()=>rm(folder,{recursive:true,force:true}));return folder;};
const wait=async check=>{for(let n=0;n<200;n++){const value=await check();if(value)return value;await new Promise(r=>setTimeout(r,20));}throw Error('Test task timed out');};

test('consecutive recoveries durably normalize running items and reuse saved stages',async t=>{
 const root=await temporary(t),store=createProjectStore(root),version=await store.saveVersion({state:{library:{assets:[],contexts:[],templates:[]}}});
 const context=await store.artifact({id:'ctx',template:{id:'template',title:'Template'}}),asset=await store.artifact({id:'recover-item',entry:{id:'recover-item'},analysisRow:{}}),native=await store.artifact({saved:'native'}),adapted=await store.artifact({saved:'adapted'}),id='consecutive-restart';
 await mkdir(path.join(root,'tasks',id,'items'),{recursive:true});await writeFile(path.join(root,'tasks',id,'job.json'),JSON.stringify({id,type:'recovery',status:'running',prepared:true,projectId:version.projectId,versionId:version.versionId,items:[],createdAt:new Date().toISOString(),minutes:1,parallel:1}));
 await writeFile(path.join(root,'tasks',id,'items','recover-item.json'),JSON.stringify({id:'recover-item',ordinal:0,label:'Retained',kind:'nominal',status:'running',stage:'assess',attempts:1,context,asset,native,adapted}));
 let compile=0;const scenarios={capacity:()=>({maxConcurrency:1}),compile:async()=>{compile++;throw Error('Must reuse native checkpoint');}};
 const stageWorker=async action=>{assert.equal(action,'assess');return {qualified:true,artifact:await store.artifact({id:'recover-item',entry:{id:'recover-item'},analysisRow:{}})};};
 for(let n=0;n<2;n++){const service=createTaskService(store,scenarios,{stageWorker});await service.ready();assert.equal((await service.get(id)).items[0].status,'queued');await service.close();}
 const service=createTaskService(store,scenarios,{stageWorker});t.after(()=>service.close());await service.command(id,'resume');await wait(async()=>{const j=await service.get(id);return j.status==='completed'&&!j.resultPublishing&&j;});assert.equal(compile,0);assert.equal((await service.get(id)).counts.completed,1);
});
test('lane type edits preserve byte-for-byte unrelated geometry, links, namespaces and comments',()=>{
 const xml=`<OpenDRIVE xmlns:e="urn:extra"><header revMajor="1" revMinor="8"/><road id="r"><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><!-- untouched --><lane id="-1" type='driving' e:custom="a"><link><successor id="-1"/></link><width a="3.5"/></lane></right></laneSection><laneSection s="10" singleSide="true"><left><lane id="1" type="driving"/></left></laneSection></lanes></road><e:road id="r"><e:lane/></e:road></OpenDRIVE>`;
 assert.equal(readLaneProperties(xml,'r').length,2);const output=editLaneProperties(xml,'r',[{section:0,side:'right',id:-1,type:'shoulder',level:'true'}]).xml;
 assert.equal(output,xml.replace("type='driving' e:custom",'type="shoulder" e:custom').replace('e:custom="a">','e:custom="a" level="true">'));
 assert.equal(readLaneProperties(output,'r')[0].lanes.find(l=>l.id===-1).type,'shoulder');assert.throws(()=>editLaneProperties(xml,'r',[{section:1,side:'right',id:-1,type:'stop'}]),/不存在/);assert.throws(()=>editLaneProperties(xml,'r',[{section:0,side:'right',id:-1,type:'random'}]),/无效/);
});
test('project codec retains files, typed binary, maps, sets and undefined without prototype pollution',async t=>{
 const store=createProjectStore(await temporary(t)),original={map:new File(['road'],'地图.xodr',{type:'application/xml',lastModified:123}),typed:new Float32Array([1.5,2]),dictionary:new Map([['x',undefined]]),set:new Set(['a'])};
 const graph=await store.encode(original),copy=await store.decode(graph);assert.equal(copy.map.name,'地图.xodr');assert.equal(await copy.map.text(),'road');assert.equal(copy.map.lastModified,123);assert.deepEqual(copy.typed,original.typed);assert(copy.dictionary.has('x'));assert(copy.set.has('a'));assert.equal(projectBlobReferences(graph).length,2);
 await assert.rejects(()=>encodeProjectValue({loop:()=>{}},()=>{}),/不可保存/);const circular={};circular.x=circular;await assert.rejects(()=>encodeProjectValue(circular,()=>{}),/循环/);await assert.rejects(()=>decodeProjectValue({$atlas:'unknown'},()=>{}),/未知/);assert.equal(Object.getPrototypeOf(await decodeProjectValue(JSON.parse('{"__proto__":{"polluted":true}}'),()=>{})),null);assert.equal({}.polluted,undefined);
});
test('immutable versions deduplicate content and portable ZIP restores with new identity and validated data',async t=>{
 const folder=await temporary(t),store=createProjectStore(path.join(folder,'one')),state=await store.encode({schemaVersion:1,editor:{map:{workingFile:new File(['<OpenDRIVE/>'],'map.xodr')}},library:{assets:[],contexts:[],templates:[]}}),first=await store.saveVersion({name:'项目',state}),second=await store.saveVersion({projectId:first.projectId,parentVersionId:first.versionId,name:'项目',label:'version2',state});
 assert.notEqual(first.versionId,second.versionId);assert.equal((await store.list()).length,2);assert.equal((await readdir(path.join(store.root,'blobs'))).length,1);await assert.rejects(()=>store.getVersion('../outside','test'),/无效/);
 const chunks=[],out=new Writable({write(bytes,_,done){chunks.push(Buffer.from(bytes));done();}});await exportProjectZip(store,await store.getVersion(first.projectId,first.versionId),out);const file=path.join(folder,'project.zip');await writeFile(file,Buffer.concat(chunks));const destination=createProjectStore(path.join(folder,'two')),imported=await importProjectZip(destination,file);assert.notEqual(imported.projectId,first.projectId);const restored=await destination.decode((await destination.getVersion(imported.projectId,imported.versionId)).state);assert.equal(await restored.editor.map.workingFile.text(),'<OpenDRIVE/>');
 const damaged=Buffer.concat(chunks);damaged[50]^=1;await writeFile(file,damaged);await assert.rejects(()=>importProjectZip(destination,file));assert.equal((await destination.list()).length,1);
 const ref=projectBlobReferences(state)[0];await writeFile(store.blobPath(ref.hash),'broken');await assert.rejects(()=>store.verifyBlob(ref),/损坏/);
});

test('listing indexed versions uses summaries while unindexed legacy versions still migrate',async t=>{
 const store=createProjectStore(await temporary(t)),saved=await store.saveVersion({name:'Indexed',state:{library:{assets:[],contexts:[],templates:[]}}}),original=await store.getVersion(saved.projectId,saved.versionId);
 const read=store.database.getVersion;let decoded=0;store.database.getVersion=(...args)=>{decoded++;return read(...args);};
 assert.equal((await store.list()).length,1);assert.equal(decoded,0);
 const legacy={...original,projectId:'legacy-project',versionId:'legacy-version',name:'Legacy',state:{marker:'legacy'}},folder=path.join(store.root,'projects',legacy.projectId),{state,...metadata}=legacy;
 await mkdir(folder,{recursive:true});await writeFile(path.join(folder,legacy.versionId+'.json'),JSON.stringify(legacy));await writeFile(path.join(folder,legacy.versionId+'.meta'),JSON.stringify(metadata));
 const listed=await store.list();assert.equal(listed.length,2);assert(listed.some(v=>v.projectId===legacy.projectId));
 assert.equal((await store.getVersion(legacy.projectId,legacy.versionId)).state.marker,'legacy');
 store.database.close();
});
test('persistent recovery checkpoints survive service restart and retry skips completed native/adaptation stages',async t=>{
 const store=createProjectStore(await temporary(t)),context={id:'ctx',template:{id:'template',title:'Template'},sourceXml:'<OpenSCENARIO/>',sourceMap:new File(['map'],'map.xodr'),targetMap:new File(['map'],'target.xodr'),route:{dense:[]},executionSettings:{}},asset={id:'asset',contextId:'ctx',templateId:'template',kind:'nominal',label:'Case',entry:{id:'asset',kind:'nominal',xml:'<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject></Entities></OpenSCENARIO>'},analysisRow:{batchId:'batch'}},version=await store.saveVersion({state:await store.encode({schemaVersion:1,library:{templates:[],assets:[asset],contexts:[context]}})});let fail=true,nativeCalls=0,adaptCalls=0;
 const scenarios={capacity:()=>({maxConcurrency:2}),upload:async()=>({token:'map'}),compile:async()=>{nativeCalls++;return {frames:[]};}};
 const stageWorker=async(action,data)=>{if(action==='plan-recovery')return {items:[{id:asset.id,label:'Case',kind:'nominal',asset:await store.artifact(asset),context:await store.artifact(context),riskOptions:{deceleration:8,reactionTime:0}}]};if(action==='adapt'){adaptCalls++;return store.artifact({frames:[]});}if(action==='assess'){if(fail)throw Error('Injected stage failure');return {qualified:true,artifact:await store.artifact({...asset,status:'adapted',entry:{...asset.entry,status:'adapted'}})};}throw Error(action);};
 let service=createTaskService(store,scenarios,{stageWorker});let job=await service.create({type:'recovery',...version});await wait(async()=>(await service.get(job.id)).status==='failed');await service.close();fail=false;service=createTaskService(store,scenarios,{stageWorker});t.after(()=>service.close());await service.command(job.id,'retry');const result=await wait(async()=>{const j=await service.get(job.id);if(j.status==='failed')throw Error(JSON.stringify(j));return j.resultVersionId&&j;});assert.equal(result.status,'completed');assert.equal(nativeCalls,1);assert.equal(adaptCalls,1);assert.equal(result.items[0].attempts,2);assert.match(await readFile(service.ledgerPath(job.id),'utf8'),/attempt-failed/);assert.equal((await service.results(job.id)).total,1);await assert.rejects(()=>service.command(job.id,'resume'),/已完成/);
});
test('interrupted task resumes its adapted checkpoint and retains every completed item',async t=>{
 const folder=await temporary(t),store=createProjectStore(folder),xml='<OpenSCENARIO><FileHeader revMajor="1"/><Entities><ScenarioObject name="Ego"><Vehicle vehicleCategory="car"/></ScenarioObject></Entities></OpenSCENARIO>',context={id:'context',template:{id:'template',title:'Template'},sourceMap:new File(['map'],'map.xodr'),targetMap:new File(['map'],'map.xodr'),executionSettings:{}},asset={id:'resume-item',kind:'nominal',contextId:'context',templateId:'template',entry:{xml},analysisRow:{}},version=await store.saveVersion({state:await store.encode({library:{assets:[],contexts:[],templates:[]}})});let assessing=false,fail=false,compile=0,adapt=0;
 const scenarios={capacity:()=>({maxConcurrency:1}),upload:async()=>({token:'map'}),compile:async()=>{compile++;return {};}};
 const stageWorker=async(action,data,signal)=>{if(action==='plan-recovery')return {items:[{id:asset.id,kind:'nominal',label:'Resume',asset:await store.artifact(asset),context:await store.artifact(context)}]};if(action==='adapt'){adapt++;return store.artifact({});}if(action==='assess'){if(!fail){assessing=true;await new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Paused','AbortError')),{once:true}));}return {qualified:true,artifact:await store.artifact(asset)};}};
 let service=createTaskService(store,scenarios,{stageWorker});const job=await service.create({type:'recovery',...version});await wait(()=>assessing);await service.command(job.id,'pause');await service.close();const checkpoint=path.join(folder,'tasks',job.id,'job.json'),metadata=JSON.parse(await readFile(checkpoint,'utf8'));metadata.status='running';await writeFile(checkpoint,JSON.stringify(metadata));fail=true;service=createTaskService(store,scenarios,{stageWorker});t.after(()=>service.close());assert.equal((await service.get(job.id)).status,'interrupted');await service.command(job.id,'resume');await wait(async()=>Boolean((await service.get(job.id)).resultVersionId));
 // The result version can exist before the final checkpoint write; close before the earlier directory cleanup hook.
 await service.close();assert.equal(compile,1);assert.equal(adapt,1);assert.equal((await service.get(job.id)).items[0].attempts,2);
});
