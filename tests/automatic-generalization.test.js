import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createTaskService} from '../src/server/atlas-task-service.js';
import {createProjectStore} from '../src/server/atlas-project-store.js';
import {automaticProgress,automaticSamplingKind,validateAutomaticSettings,automaticSemanticConfiguration,stableAutomaticJSON} from '../src/domain/automatic-generalization.js';
import units from '../src/domain/data/functional-units.json' with {type:'json'};
import tags from '../src/domain/data/scenario-tags.json' with {type:'json'};
import {matchStandardScenarioTags} from '../src/domain/scenario-standard-tags.js';
const xml='<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><ParameterDeclarations><ParameterDeclaration name="Speed" parameterType="double" value="10"/></ParameterDeclarations><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject></Entities><Storyboard><Init><Actions/></Init><StopTrigger/></Storyboard></OpenSCENARIO>';
const settings=()=>({functional:{primaryUnitId:units.units[1].id,associatedUnitIds:[]},dimensions:[{id:'parameter:Speed',min:0,max:10,distribution:'uniform'}],constraints:[],targets:{nominal:1,danger:0,edge:0},coverageBins:4,roundLimit:2,candidateLimit:1,minutes:1,complexity:1,rarity:0,seed:'test',riskOptions:{deceleration:6,reactionTime:.1}});
const until=async (fn,maxPolls=300)=>{for(let i=0;i<maxPolls;i++){const value=await fn();if(value)return value;await new Promise(r=>setTimeout(r,20));}throw Error('task timeout');};

test('automation level persists through archive, statistics and a reopened task service',async t=>{
 const f=await fixture(t),a=settings();a.functional.automationLevel='L3';const job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});
 const result=await until(async()=>{const value=await f.service.get(job.id);if(value.error)throw Error(value.error);return value.status==='completed'&&value;});
 assert.equal(result.automatic.functional.automationLevel,'L3');assert.equal(f.store.database.functionalStatistics({level:'L3'}).groups[0].total,2);assert.equal(f.store.database.functionalStatistics({level:'L4'}).groups.length,0);
 const id=f.store.database.index().find(r=>r.bucket==='assets').id,row=f.store.database.getRecord('assets',id);assert.equal(row.value.functional.automationLevel,'L3');
 await f.service.close();const service=createTaskService(f.store,{capacity:()=>({maxConcurrency:1,active:0})});try{await service.ready();assert.equal((await service.get(job.id)).automatic.functional.automationLevel,'L3');}finally{await service.close();}
});
test('source catalogues agree and ambiguous vehicle taxonomy is never silently confirmed',()=>{assert.equal(units.units.length,41);assert.equal(tags.tags.length,816);assert.equal(tags.quantityTotal,813);assert(tags.tags.find(t=>t.sourceRow===17).reviewRequired);assert.equal(matchStandardScenarioTags(xml,tags)[0].status,'suggestion');});
test('coverage is cumulative over qualified configured-grid samples and runtime budgets do not split semantic plans',()=>{const a=settings(),values=[{values:{'parameter:Speed':1},kinds:['nominal']},{values:{'parameter:Speed':4},kinds:['nominal']}],p=automaticProgress(a,values);assert.equal(p.coverage.minimumGroupRatio,.5);assert.equal(p.missing.nominal,.5);assert.equal(stableAutomaticJSON(automaticSemanticConfiguration(a,{})),stableAutomaticJSON(automaticSemanticConfiguration({...a,seed:'other',roundLimit:9,candidateLimit:5},{})));assert.notEqual(stableAutomaticJSON(automaticSemanticConfiguration(a,{})),stableAutomaticJSON(automaticSemanticConfiguration({...a,rarity:.7},{})));});
test('large text is deduplicated into immutable resources and restored without relaxing metadata limits',async t=>{const root=await mkdtemp(path.join(tmpdir(),'atlas-text-test-'));t.after(()=>rm(root,{recursive:true,force:true}));const store=createProjectStore(root),text='原始XML'.repeat(5000),encoded=await store.encode({xml:text,other:text}),version=await store.saveVersion({state:{schemaVersion:1,legacy:text,encoded}});assert.equal(encoded.xml.$atlas,'text');const restored=await store.decode((await store.getVersion(version.projectId,version.versionId)).state);assert.equal(restored.legacy,text);assert.equal(restored.encoded.xml,text);});
async function fixture(t,{qualify=true,idle=true,samples=[1,4,7,9],foreground=false,failNativeOnce=false}={}){const root=await mkdtemp(path.join(tmpdir(),'atlas-automatic-test-'));let service;t.after(async()=>{await service?.close();await rm(root,{recursive:true,force:true});});const store=createProjectStore(root),version=await store.saveVersion({name:'Template',state:await store.encode({editor:{map:{workingFile:new File(['map'],'target.xodr')},route:{route:{dense:[{position:[0,0,0]},{position:[20,0,0]}]}},scenario:{generalization:{confirmed:true},generationSource:{xml,sourceMap:new File(['map'],'source.xodr'),catalogs:[],libraryTemplate:{id:'test-template',title:'Template'},persistenceSettings:{}}}},library:{templates:[],contexts:[],assets:[]}})});let n=0,native=0,busy=!idle;
 const scenarios={capacity:()=>({maxConcurrency:1,active:busy?1:0,foregroundRequestedAt:foreground?Date.now():0}),upload:async()=>({token:'map'}),compile:async()=>{native++;if(failNativeOnce){failNativeOnce=false;throw Error('Injected native failure');}return {};}};
 const stageWorker=async(action,data)=>{if(action==='automatic-proofs')return [];if(action==='automatic-preflight')return {dimensions:data.options.dimensions,requiredElements:[]};if(action==='automatic-sample'){const value=samples[n++%samples.length];return {attempted:1,rejected:0,rejections:{},variants:[{id:'v'+n,kind:data.options.kind,xml,values:{'parameter:Speed':value}}]};}if(action==='adapt')return store.artifact({});if(action==='assess'){const asset=await store.readArtifact(data.asset),record={...asset,status:'adapted',adaptationStatus:'adapted',functional:{...asset.functional,classifications:qualify?['nominal']:[]},entry:{...asset.entry,status:'adapted',adaptationStatus:'adapted',admission:{accepted:qualify}},analysisRow:{...asset.analysisRow,values:asset.entry.values}};delete record.functional.settings;return {qualified:qualify,artifact:await store.artifact(record)};}throw Error(action);};
 service=createTaskService(store,scenarios,{stageWorker});return {root,store,version,service,native:()=>native,unblock:()=>{busy=false;foreground=false;}};
}
test('finite automatic rounds checkpoint, archive directly, show gap, extend the same job, and stop early at target',async t=>{const f=await fixture(t),a=settings(),job=await f.service.create({type:'automatic',submissionId:'same-request',...f.version,automatic:a,riskOptions:a.riskOptions});let result=await until(async()=>{const j=await f.service.get(job.id);if(j.error)throw Error(j.error);return j.status==='completed'&&!j.resultPublishing&&j;});assert.equal(result.rounds.length,2);assert.equal((await f.service.create({type:'automatic',submissionId:'same-request',...f.version,automatic:a,riskOptions:a.riskOptions})).id,job.id);assert.equal(result.stopReason,'round-limit');assert.equal(result.progress.total,2);assert.equal(f.store.database.templateCounts().groups[0].total,2);await f.service.command(job.id,'extend',{roundLimit:5,candidateLimit:1,minutes:1});result=await until(async()=>{const j=await f.service.get(job.id);if(j.error)throw Error(j.error);return j.status==='completed'&&!j.resultPublishing&&j.progress.reached&&j;});assert.equal(result.rounds.length,4);assert.equal(result.stopReason,'targets-reached');assert.equal(f.native(),4);assert.equal(result.progress.total,4);assert.equal(f.store.database.functionalStatistics().groups[0].total,4);const records=f.store.database.index().filter(r=>r.bucket==='assets');f.store.database.deleteAsset(records[0].id,records[0].version);assert.equal(f.store.database.functionalStatistics().groups[0].total,3);assert.equal(f.store.database.automaticSamples(result.planId).length,3);assert.equal((await f.service.get(job.id)).progress.reached,false);assert.match(await readFile(f.service.ledgerPath(job.id),'utf8'),/rounds-extended/);});
test('idle wait consumes no round runtime and pause retains the same checkpoint',async t=>{const f=await fixture(t,{idle:false}),a=settings(),job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});await until(async()=>(await f.service.get(job.id)).waitingReason==='capacity');assert.equal(f.native(),0);assert.equal((await f.service.get(job.id)).rounds[0].activeMs,0);await f.service.command(job.id,'pause');await until(async()=>{const j=await f.service.get(job.id);return j.status==='paused'&&!j.resultPublishing;});f.unblock();await f.service.command(job.id,'resume');const result=await until(async()=>{const j=await f.service.get(job.id);if(j.error)throw Error(j.error);return j.status==='completed'&&!j.resultPublishing&&j;});assert.equal(result.rounds.length,2);assert.equal(f.native(),2);});
test('unqualified candidates stay in the task ledger and never enter formal database counts',async t=>{const f=await fixture(t,{qualify:false}),a=settings(),job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});const result=await until(async()=>{const j=await f.service.get(job.id);if(j.error)throw Error(j.error);return j.status==='completed'&&!j.resultPublishing&&j;});assert.equal(result.progress.total,0);assert.equal(result.pipeline.candidate,2);assert.equal(f.store.database.templateCounts().groups.length,0);assert.equal((await f.service.results(job.id)).total,0);});

test('already-covered nominal cells are logged and skipped before native execution',async t=>{const f=await fixture(t,{samples:[1,2]}),a=settings(),job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});const done=await until(async()=>{const j=await f.service.get(job.id);return j.status==='completed'&&!j.resultPublishing&&j;});assert.equal(done.pipeline.coverageSkipped,1);assert.equal(done.progress.total,1);assert.equal(f.native(),1);assert.match(await readFile(f.service.ledgerPath(job.id),'utf8'),/coverage-filter/);});

test('a nominal minimum count admits unique combinations inside an already covered cell',async t=>{
 const f=await fixture(t,{samples:[1,2]}),a={...settings(),targets:{nominal:0,nominalCount:2,danger:0,edge:0}};
 const job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});
 const done=await until(async()=>{const j=await f.service.get(job.id);if(j.error)throw Error(j.error);return j.status==='completed'&&!j.resultPublishing&&j;});
 assert.equal(f.native(),2);assert.equal(done.progress.nominal,2);assert.equal(done.progress.missing.nominalCount,0);assert.equal(done.progress.reached,true);assert.equal(done.progress.coverage.minimumGroupRatio,.25);
 assert.equal(f.store.database.templateCounts().groups[0].nominal,2);
});

test('minimum nominal quantity remains active after coverage is reached and archives thirty distinct executions',async t=>{
 const f=await fixture(t,{samples:Array.from({length:30},(_,i)=>Number((.5+i*.05).toFixed(2)))}),a={...settings(),policyVersion:3,roundLimit:1,candidateLimit:50,targets:{nominal:.25,nominalCount:30,danger:0,edge:0}};
 a.dimensions=a.dimensions.map(d=>({...d,step:.05}));
 const job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});
 // Thirty durable items may exceed the short observer guard on a busy disk.
 const done=await until(async()=>{const j=await f.service.get(job.id);if(j.error)throw Error(j.error);return j.status==='completed'&&!j.resultPublishing&&j;},Math.ceil(a.minutes*60000/20));
 assert.equal(done.stopReason,'targets-reached');assert.equal(done.progress.nominal,30);assert.equal(done.progress.coverage.minimumGroupRatio,.25);assert.equal(done.progress.coverage.total,4);assert.equal(done.progress.missing.nominalCount,0);assert.equal(f.native(),30);assert.equal(f.store.database.automaticSamples(done.planId).length,30);assert.equal(done.pipeline.coverageSkipped??0,0);
 await f.service.command(job.id,'publish');await until(async()=>!(await f.service.get(job.id)).resultPublishing);assert.equal(f.native(),30);assert.equal(f.store.database.automaticSamples(done.planId).length,30);
});

test('quantity-only nominal goal is validated, prioritized and exclusive duplicate classifications never inflate counts',()=>{
 const a={...settings(),targets:{nominal:0,nominalCount:30,danger:10,edge:10}};validateAutomaticSettings(a);
 assert.throws(()=>validateAutomaticSettings({...a,targets:{...a.targets,nominalCount:1.5}}),/标称最低数量/);
 const samples=[{key:'same',values:{'parameter:Speed':1},kinds:['danger']},{key:'same',values:{'parameter:Speed':1},kinds:['nominal']},{key:'edge',values:{'parameter:Speed':2},kinds:['edge','nominal']}];
 for(const rows of [samples,[...samples].reverse()]){const p=automaticProgress(a,rows);assert.equal(p.total,2);assert.equal(p.nominal,0);assert.equal(p.danger,1);assert.equal(p.edge,1);assert.equal(p.coverage.covered,0);assert.equal(p.missing.nominalCount,30);assert.equal(automaticSamplingKind(p,0),'nominal');assert.equal(p.reached,false);}
 assert.equal(automaticSemanticConfiguration(a,{}).enabledTargets.nominal,true);
});

test('automatic republish retries missing database archives without repeating simulation',async t=>{
 const f=await fixture(t),a=settings();a.roundLimit=1;const commit=f.store.database.commit;let fail=true;
 f.store.database.commit=rows=>{if(fail&&rows.some(r=>r.bucket==='assets')){fail=false;throw Error('Injected archive write failure');}return commit(rows);};
 const job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});
 await until(async()=>{const j=await f.service.get(job.id);return j.status==='failed'&&!j.resultPublishing&&j;});assert.equal(f.native(),1);assert.equal(f.store.database.index().filter(r=>r.bucket==='assets').length,0);
 await f.service.command(job.id,'publish');await until(async()=>{const j=await f.service.get(job.id);return j.status==='completed'&&!j.resultPublishing&&j;});
 assert.equal(f.native(),1);assert.equal(f.store.database.index().filter(r=>r.bucket==='assets').length,1);
 await f.service.command(job.id,'publish');await until(async()=>!(await f.service.get(job.id)).resultPublishing);assert.equal(f.store.database.index().filter(r=>r.bucket==='assets').length,1);assert.equal(f.native(),1);
});

test('failed candidates can be retried after the cumulative automatic target is already reached',async t=>{
 const f=await fixture(t,{failNativeOnce:true}),a={...settings(),policyVersion:3,roundLimit:1,candidateLimit:2,targets:{nominal:.25,danger:0,edge:0}};a.dimensions=a.dimensions.map(d=>({...d,step:.05}));
 const job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});
 const first=await until(async()=>{const j=await f.service.get(job.id);return j.status==='completed'&&!j.resultPublishing&&j;});assert(first.progress.reached);assert.equal(first.counts.failed,1);assert.equal(f.native(),2);
 await f.service.command(job.id,'retry');const retried=await until(async()=>{const j=await f.service.get(job.id);return j.status==='completed'&&!j.resultPublishing&&j;});
 assert.equal(retried.counts.pending,0);assert.equal(retried.counts.failed,0);assert.equal(retried.counts.completed,2);assert.equal(f.native(),3);assert.equal(retried.items.find(i=>i.ordinal===1).attempts,1);
});

test('retrying failed automatic items does not sample a new population when coverage is still incomplete',async t=>{
 const f=await fixture(t,{failNativeOnce:true}),a={...settings(),policyVersion:3,roundLimit:1,candidateLimit:2};a.dimensions=a.dimensions.map(d=>({...d,step:.05}));
 const job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});const first=await until(async()=>{const j=await f.service.get(job.id);return j.status==='completed'&&!j.resultPublishing&&j;});assert.equal(first.counts.failed,1);assert.equal(first.progress.reached,false);
 await f.service.command(job.id,'retry');const retried=await until(async()=>{const j=await f.service.get(job.id);return j.status==='completed'&&!j.resultPublishing&&j;});assert.equal(retried.counts.total,first.counts.total);assert.equal(retried.counts.failed,0);assert.equal(f.native(),3);assert.equal(retried.stopReason,'retry-completed');assert.equal(retried.rounds.at(-1).reason,'retry-completed');
});
test('legacy result graphs larger than the metadata limit externalize repeated XML without rerunning calculations',async t=>{const root=await mkdtemp(path.join(tmpdir(),'atlas-large-result-test-'));t.after(()=>rm(root,{recursive:true,force:true}));const store=createProjectStore(root),xml='<OpenSCENARIO>'+('x'.repeat(300000))+'</OpenSCENARIO>',version=await store.saveVersion({state:{cases:Array.from({length:600},()=>({xml}))}}),saved=await store.getVersion(version.projectId,version.versionId);assert.equal(saved.state.cases.length,600);assert(JSON.stringify(saved.state).length<1024*1024);assert.equal((await store.decode(saved.state.cases[0])).xml,xml);});

test('pending foreground requests defer automatic dispatch without consuming runtime budget',async t=>{const f=await fixture(t,{foreground:true}),a=settings(),job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});await until(async()=>(await f.service.get(job.id)).waitingReason==='foreground');assert.equal(f.native(),0);assert.equal((await f.service.get(job.id)).rounds[0].activeMs,0);f.unblock();await until(async()=>{const j=await f.service.get(job.id);return j.status==='completed'&&!j.resultPublishing;});assert.equal(f.native(),2);});

test('stale, rejected and source-only archives leave cumulative goals without removing retained library records',async t=>{const f=await fixture(t),a=settings(),job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});const done=await until(async()=>{const j=await f.service.get(job.id);return j.status==='completed'&&!j.resultPublishing&&j;});const records=f.store.database.index().filter(r=>r.bucket==='assets');const invalidate=(id,change)=>{const r=f.store.database.getRecord('assets',id);f.store.database.commit([{bucket:'assets',id,expectedVersion:r.version,stamp:crypto.randomUUID(),value:change(r.value)}]);};invalidate(records[0].id,v=>({...v,sourceStale:true}));assert.equal(f.store.database.automaticSamples(done.planId).length,1);invalidate(records[1].id,v=>({...v,entry:{...v.entry,admission:{accepted:false}}}));assert.equal((await f.service.get(job.id)).progress.total,0);invalidate(records[0].id,v=>({...v,sourceStale:false,entry:{...v.entry,admission:{accepted:true}}}));assert.equal(f.store.database.automaticSamples(done.planId).length,1);invalidate(records[0].id,v=>({...v,isSource:true}));assert.equal(f.store.database.automaticSamples(done.planId).length,0);assert.equal(f.store.database.index().filter(r=>r.bucket==='assets').length,2);});


test('version 3 automatic results publish a recoverable project version after direct archive publication',async t=>{
 const f=await fixture(t),a=settings();a.policyVersion=3;a.proposalLimit=64;a.stagnationLimit=10;a.functional.automationLevel='L3';a.dimensions=a.dimensions.map(d=>({...d,step:.05}));
 const job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});
 const done=await until(async()=>{const j=await f.service.get(job.id);if(j.error)throw Error(j.error);return j.resultVersionId&&!j.resultPublishing&&j;});
 assert.equal(done.pipeline.dispatched,2);assert.equal(done.counts.qualified,2);const version=await f.store.getVersion(done.projectId,done.resultVersionId);assert.equal(version.state.library.assets.length,2);assert(version.state.executionLedger);
});


test('version 3 native retries reserve a fresh native slot and retain the original parameter identity',async t=>{
 const f=await fixture(t,{failNativeOnce:true}),a=settings();a.policyVersion=3;a.proposalLimit=64;a.stagnationLimit=10;a.roundLimit=1;a.functional.automationLevel='L3';a.dimensions=a.dimensions.map(d=>({...d,step:.05}));
 const job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});
 await until(async()=>{const j=await f.service.get(job.id);return j.status==='completed'&&!j.resultPublishing;});assert.equal(f.native(),1);
 await f.service.command(job.id,'retry');const done=await until(async()=>{const j=await f.service.get(job.id);if(j.error)throw Error(j.error);return j.resultVersionId&&!j.resultPublishing&&j;});
 assert.equal(f.native(),2);assert.equal(done.pipeline.dispatched,2);assert.equal(done.counts.total,1);assert.equal(done.counts.qualified,1);assert.deepEqual(done.items[0].dispatchRounds,[1,2]);assert.equal(done.rounds[0].attempted,1);assert.equal(done.rounds[1].attempted,1);
});

test('diagnostic replay re-executes an unqualified candidate without changing the source or archive',async t=>{
 const f=await fixture(t,{qualify:false}),automatic=settings();automatic.roundLimit=1;
 const source=await f.service.create({type:'automatic',...f.version,automatic,riskOptions:automatic.riskOptions});
 const initial=await until(async()=>{const j=await f.service.get(source.id);if(j.error)throw Error(j.error);return j.status==='completed'&&!j.resultPublishing&&j;});
 const item=initial.items[0],native=f.native();
 const replay=await f.service.replayCandidate(source.id,item.id);
 const result=await until(async()=>{const j=await f.service.get(replay.id);if(j.error)throw Error(j.error);return j.status==='completed'&&!j.resultPublishing&&j;});
 assert.equal(f.native(),native+1);assert.equal(result.replayOf.itemId,item.id);
 assert.deepEqual(result.items[0].values,item.values);assert.equal(result.items[0].comparison.qualified,false);
 assert.deepEqual((await f.service.get(source.id)).items,initial.items);
 assert.equal(f.store.database.templateCounts().groups.length,0);
 assert.equal((await f.service.results(replay.id)).total,0);
 await assert.rejects(f.service.command(replay.id,'publish'),/复跑诊断/);
});

test('a coverage-gap task is submitted, persisted and publishes a qualified result',async t=>{
 const f=await fixture(t),a=settings();
 Object.assign(a,{policyVersion:3,targetBasis:'additional',proposalLimit:64,stagnationLimit:10,targets:{nominal:0,nominalCount:1,danger:0,edge:0}});
 a.functional.automationLevel='L3';a.dimensions=a.dimensions.map(d=>({...d,step:.05}));
 const job=await f.service.create({type:'automatic',...f.version,automatic:a,riskOptions:a.riskOptions});
 const done=await until(async()=>{const j=await f.service.get(job.id);if(j.error)throw Error(j.error);return j.resultVersionId&&!j.resultPublishing&&j;});
 assert.equal(done.requestedAdditional.nominalCount,1);assert.equal(done.coverageBaseline.nominal,0);
 assert.equal(done.progress.nominal,1);assert.equal(done.progress.missing.nominalCount,0);assert.equal(done.counts.qualified,1);
});
