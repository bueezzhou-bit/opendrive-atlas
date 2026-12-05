import test from 'node:test';
import assert from 'node:assert/strict';
import {archiveMatchesFilter,normalizeArchiveRecoveryFilter,archiveNeedsWork,resolveArchiveRisk,recoveredScenarioAsset,DEFAULT_ARCHIVE_RISK} from '../src/domain/scenario-archive-recovery.js';
import {createArchiveRecovery} from '../src/web/scenario-archive-recovery.js';
import {prepareUnbrakedRiskRun} from '../src/domain/scenario-risk-baseline.js';
import {evaluateScenarioRisk} from '../src/domain/scenario-risk.js';
const riskOptions={...DEFAULT_ARCHIVE_RISK};
const run=prepareUnbrakedRiskRun({ego:'Ego',ended:true,duration:1,entities:[{name:'Ego',category:'car',dimensions:{length:4,width:2,height:2},center:[0,0,1]}],frames:Array.from({length:21},(_,i)=>({time:i*.05,states:[{name:'Ego',position:[i*.5,0,0],heading:0,speed:10,visible:true}]})),diagnostics:[]});
const result={run,risk:evaluateScenarioRisk(run,riskOptions),adaptedXml:'<OpenSCENARIO/>',preparedRun:{json:JSON.stringify(run),bytes:JSON.stringify(run).length}};
function asset(id='a'){return {id,templateId:'template',contextId:'ctx',label:id,kind:'nominal',entryId:'entry-'+id,createdAt:'2026-10-30T00:00:00Z',entry:{id:'entry-'+id,label:id,kind:'nominal',xml:'<OpenSCENARIO/>',status:'generated',revision:{source:1,map:2,route:3},values:{},parameters:{}},analysisRow:{batchId:'original-batch'}};}
test('an explicitly truncated archived run needs recovery even when a paired model is present',()=>{
 const completed=recoveredScenarioAsset(asset(),result,{riskOptions});const incomplete=structuredClone(completed);incomplete.entry.risk.coverage.naturalEnd=false;assert.equal(archiveNeedsWork(incomplete),true);assert.equal(archiveNeedsWork(completed),false);
});
function fixture(count=4){const values=new Map(Array.from({length:count},(_,i)=>{const row=asset(String(i));return [row.id,row];})),saved=[],repository={getScenarioAsset:async id=>structuredClone(values.get(id)),getScenarioContext:async()=>({id:'ctx',template:{id:'template'},sourceMap:new Blob(['source']),targetMap:new Blob(['target']),route:{dense:[{},{}]},executionSettings:{mode:'route'}}),planArchiveRecovery:async()=>({items:[...values.values()].filter(archiveNeedsWork).map(row=>({id:row.id,batchKey:'batch'})),models:{batch:riskOptions}}),commitRecoveredAsset:async(expected,row)=>{saved.push(row);values.set(row.id,row);}};return {values,saved,repository};}

test('pending adaptation and missing/legacy dual evidence need work, completed evidence is reused',()=>{
 assert(archiveNeedsWork(asset()));const completed=recoveredScenarioAsset(asset(),result,{riskOptions});assert.equal(archiveNeedsWork(completed),false);
 assert(archiveNeedsWork({...completed,packet:null}));assert(archiveNeedsWork({...completed,entry:{...completed.entry,risk:{...completed.entry.risk,comparison:null}}}));assert(archiveNeedsWork({...completed,entry:{...completed.entry,sourceStale:true}}));
 assert.equal(archiveNeedsWork({analysisRow:completed.analysisRow}),false);
});
test('record model wins over inherited batch and explicit fallback; invalid defaults fail',()=>{
 const own={deceleration:6,reactionTime:.2};assert.equal(resolveArchiveRisk({riskOptions:own},{...riskOptions,deceleration:4},riskOptions).risk.deceleration,6);
 assert.equal(resolveArchiveRisk({},own,riskOptions).origin,'batch');assert.equal(resolveArchiveRisk({},null,riskOptions).origin,'fallback');assert.throws(()=>resolveArchiveRisk({},null,{deceleration:2,reactionTime:0}),/无效/);
});
test('recovery retains stable archive/batch identity and invalidates previous manual approval',()=>{
 const old=asset();old.entry.manualReview={reason:'old'};const before=structuredClone(old),next=recoveredScenarioAsset(old,result,{riskOptions,configuration:{riskOrigin:'record'}});
 assert.equal(next.id,old.id);assert.equal(next.analysisRow.id,old.id);assert.equal(next.analysisRow.batchId,'original-batch');assert.equal(next.createdAt,old.createdAt);assert.equal(next.entry.manualReview,undefined);assert.deepEqual(next.entry.historicalManualReview,{reason:'old'});assert.deepEqual(old,before);assert.equal(next.recovery.status,'completed');assert.equal(next.entry.risk.comparison.model,'dual-braking-v1');
});
test('bounded batch skips completed work and writes successful and failed rows individually',async()=>{
 const f=fixture(5);f.values.set('0',recoveredScenarioAsset(f.values.get('0'),result,{riskOptions}));let active=0,peak=0,calls=0;
 const compiler={async compile(entry){active++;peak=Math.max(peak,active);calls++;await new Promise(resolve=>setTimeout(resolve,5));active--;if(entry.id==='entry-2')throw Error('native failed');return result;}};
 const recovery=createArchiveRecovery({repository:f.repository,compiler,capacity:async()=>({maxConcurrency:2}),locks:null});const summary=await recovery.run({templateId:'template',parallel:4,fallback:{risk:riskOptions}});
 assert.equal(peak,2);assert.equal(calls,4);assert.equal(summary.completed,3);assert.equal(summary.failed,1);assert.equal(f.values.get('2').entry.status,'generated');assert.equal(f.values.get('2').recovery.error,'native failed');assert(archiveNeedsWork(f.values.get('2')));assert.equal(recovery.busy,false);
});
test('adapted replay only missing evaluation avoids native re-execution',async()=>{
 const f=fixture(1),old=recoveredScenarioAsset(f.values.get('0'),result,{riskOptions});old.entry.risk=null;old.analysisRow.risk=null;f.values.set('0',old);let evaluations=0;
 const recovery=createArchiveRecovery({repository:f.repository,compiler:{compile(){assert.fail('adaptation must be reused');},async evaluateRetained(){evaluations++;return result;}},capacity:async()=>({maxConcurrency:4}),locks:null});
 assert.equal((await recovery.run({templateId:'template',fallback:{risk:riskOptions}})).completed,1);assert.equal(evaluations,1);
});
test('cancellation retains unfinished input and cross-tab lock refuses duplicate work',async()=>{
 const f=fixture(1);let started;const ready=new Promise(resolve=>started=resolve),compiler={compile(entry,context,{signal}){started();return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('cancel','AbortError')),{once:true}));}};
 const recovery=createArchiveRecovery({repository:f.repository,compiler,capacity:async()=>({maxConcurrency:1}),locks:null}),pending=recovery.run({templateId:'template',fallback:{risk:riskOptions}});await ready;recovery.cancel();const summary=await pending;assert.equal(summary.cancelled,true);assert.equal(summary.completed,0);assert.equal(f.saved.length,0);assert.equal(f.values.get('0').entry.status,'generated');
 const locked=createArchiveRecovery({repository:f.repository,compiler,locks:{request:(name,options,action)=>action(null)}});await assert.rejects(locked.run({templateId:'template'}),/其他场景库页面/);assert.equal(locked.busy,false);
});

test('archive recovery scopes use all list filters without treating missing levels as L2–L5',()=>{
 const filter=normalizeArchiveRecoveryFilter({kind:'nominal',query:' BATCH-1 ',level:'L2',unitId:'target-unit'});
 const row={kind:'nominal',label:'Example',analysisRow:{batchId:'batch-1'},entry:{functional:{automationLevel:'L2',primaryUnitId:'other',associatedUnitIds:['target-unit']}}};
 assert.equal(archiveMatchesFilter(row,filter),true);
 assert.equal(archiveMatchesFilter({...row,kind:'edge'},filter),false);
 assert.equal(archiveMatchesFilter({...row,functional:{automationLevel:'L3',primaryUnitId:'target-unit'}},filter),false);
 assert.equal(archiveMatchesFilter({...row,functional:{automationLevel:'L2',primaryUnitId:'other'}},filter),false);
 assert.equal(archiveMatchesFilter({...row,analysisRow:{batchId:'batch-2'}},filter),false);
 assert.equal(archiveMatchesFilter({...row,entry:{}},{level:'unspecified',unitId:'unassigned'}),true);
 assert.equal(archiveMatchesFilter(row,{query:'example'}),true);
 for(const bad of [{level:'L9'},{kind:'candidate'},{unitId:[]},{query:14}])assert.throws(()=>normalizeArchiveRecoveryFilter(bad),/筛选无效/);
});
