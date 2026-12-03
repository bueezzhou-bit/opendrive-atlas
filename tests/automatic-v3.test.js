import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {latinHypercubeProposals,haltonProposals} from '../src/domain/automatic-lhs.js';
import {automaticFeasibility} from '../src/domain/automatic-feasibility.js';
import {generateAutomaticSample,automaticCoverageState,automaticCoverageProofs} from '../src/domain/automatic-sampling.js';
import {automaticClassMatches} from '../src/domain/automatic-classification.js';
import {exclusiveAutomaticKind,validateAutomaticSettings} from '../src/domain/automatic-generalization.js';
import {createAutomaticExecutor} from '../src/server/atlas-automatic-task.js';

const xml=await readFile(new URL('../src/web/assets/scenario-library/resources/xosc/cut-in.xosc',import.meta.url),'utf8');
const dims=[{id:'parameter:EgoSpeed',min:36,max:72,step:.05,distribution:'uniform'},{id:'parameter:TargetSpeedFactor',min:.5,max:1.5,step:.05,distribution:'uniform'}];
const settings=()=>({policyVersion:3,functional:{primaryUnitId:'unit',associatedUnitIds:[]},dimensions:dims,targets:{nominal:1,danger:0,edge:0},coverageBins:4,roundLimit:1,candidateLimit:2,proposalLimit:256,stagnationLimit:10,minutes:1,complexity:1,rarity:.5,seed:'v3',brakingClass:'any'});

test('raw LHS pools have one sample per stratum and deterministic display-grid proposals',()=>{
 const result=latinHypercubeProposals(dims,32,'fixed');assert.deepEqual(result,latinHypercubeProposals(dims,32,'fixed'));
 for(const d of dims){assert.equal(new Set(result.unit.map(row=>Math.floor(row[d.id]*32))).size,32);for(const row of result.values)assert(Math.abs((row[d.id]-d.min)/d.step-Math.round((row[d.id]-d.min)/d.step))<1e-8);}
});

test('recognized rear-overtake semantics reject non-catching speeds without asserting unknown templates are infeasible',()=>{
 const slow=xml.replace(/(name="TargetSpeedFactor"[^>]*value=")[^"]+/, '$1'+'.8');
 const check=automaticFeasibility(slow);assert.equal(check.supported,true);assert.equal(check.accepted,false);assert.equal(check.reasons[0].code,'rear-overtake-speed-order');
 const normal=automaticFeasibility(xml);assert.equal(normal.accepted,true);assert(normal.estimatedSeconds>0);
 const unknown=automaticFeasibility(xml.replace('speedTargetValueType="factor"','speedTargetValueType="delta"'));assert.equal(unknown.supported,false);assert.equal(unknown.accepted,true);
});

test('new sampler prefilters logical contradictions, keeps bounded proposal counts and resumes deterministic cursors',()=>{
 const options={...settings(),kind:'nominal',attemptLimit:64,samplingCursor:0};
 const result=generateAutomaticSample(xml,options);assert.equal(result.variants.length,1);assert.equal(result.attempted,64);assert.equal(result.nextCursor,64);assert(result.planner.feasibilityRejected>0);assert(result.variants[0].values['parameter:TargetSpeedFactor']>1);
 assert.deepEqual(result,generateAutomaticSample(xml,options));
 const next=generateAutomaticSample(xml,{...options,samplingCursor:64},[],[{values:result.variants[0].values,completed:true,valid:true,qualified:true,classification:'nominal',activeMs:1000}]);assert.notDeepEqual(next.variants[0]?.values,result.variants[0].values);
 assert.equal(result.planner.model,'lhs-feedback-coverage-v1');
});

const options={deceleration:6,reactionTime:0,leadMin:.8,leadMax:2.2,leadStep:.1,maxSampleGap:.1,maxChecks:1000000,timeTolerance:.001};
const trial=avoided=>({lead:2,available:true,avoided,collisionTime:avoided?null:4,commandTime:2,effectiveBrakeTime:2,diagnostics:[]});
const risk=(full=true,moderate=true)=>({status:'evaluated',baselineCollision:true,options,trials:[trial(full)],comparison:{model:'dual-braking-v1',deceleration:3,status:'evaluated',baselineCollision:true,options:{...options,deceleration:3},trials:[trial(moderate)]}});

test('red/orange are dangerous, green must pass validity and edge review, and uncertainty is never promoted',()=>{
 const common={valid:true,danger:{accepted:true},edge:{accepted:false}};
 for(const r of [risk(false,false),risk(true,false)])assert.equal(exclusiveAutomaticKind(automaticClassMatches({...common,risk:r}).matches),'danger');
 const green=automaticClassMatches({...common,risk:risk()});assert.equal(green.danger,false);assert.equal(green.nominal,true);
 const edge=automaticClassMatches({...common,edge:{accepted:true},risk:risk()});assert.equal(exclusiveAutomaticKind(edge.matches),'edge');assert.equal(edge.nominal,false);
 assert.deepEqual(automaticClassMatches({...common,valid:false,risk:risk()}).matches,[]);
 assert.deepEqual(automaticClassMatches({...common,risk:{...risk(),status:'inconclusive'}}).matches,[]);
 assert.throws(()=>validateAutomaticSettings({...settings(),brakingClass:'green'}),/危险分类仅允许/);
});

async function executorFixture({proposalLimit=256,stagnationLimit=10,rejectAll=false,roundLimit=1,parallel=1,capacity=1,candidateLimit=2,additional=false}={}){
 const job={parallel,automatic:{...settings(),proposalLimit,stagnationLimit,roundLimit,candidateLimit},planId:'plan',context:'context',preflight:{requiredElements:[]},rounds:[],roundLimit,items:[],pipeline:{sampled:0,rejected:0,duplicate:0,executed:0,assessed:0,published:0,candidate:0},status:'running'};
 if(additional){delete job.planId;job.automatic.targetBasis='additional';job.automatic.targets={nominal:0,nominalCount:1,danger:0,edge:0};}
 let calls=0,executed=0,running=0,peak=0;const events=[];
 const store={root:'unused',encode:async value=>value,readArtifact:async ref=>ref==='context'?{template:{id:'template'},executionSettings:{}}:{entry:{}},artifact:async value=>value,database:{automaticSamples:()=>additional?[{key:'existing',kinds:['nominal'],values:{'parameter:EgoSpeed':36,'parameter:TargetSpeedFactor':1}}]:[]}};
 const execute=createAutomaticExecutor({store,scenarios:{capacity:()=>({active:0,maxConcurrency:capacity})},hasPriority:()=>false,availableSpace:async()=>1e12,persist:async(j,e)=>events.push(e),
  work:async action=>{if(action==='automatic-proofs')return [];calls++;return {attempted:64,rejected:calls===1||rejectAll?64:0,planner:{feasibilityRejected:calls===1||rejectAll?64:0},nextCursor:calls*64,variants:calls===1||rejectAll?[]:[{id:'candidate-'+calls,values:{'parameter:EgoSpeed':36+calls,'parameter:TargetSpeedFactor':1.2}}]};},
  makeItem:async(j,v)=>({id:v.id,status:'queued',asset:{},ordinal:j.items.length}),processItem:async(j,i)=>{executed++;peak=Math.max(peak,++running);await Promise.resolve();running--;i.status='completed';i.qualified=false;i.feedback={admission:{metrics:{valid:false}}};}});
 await execute(job,new AbortController().signal);return {job,events,executed,execute,peak};
}

test('cheap rejections do not consume native dispatch quota and checkpoints do not redispatch completed inputs',async()=>{
 const f=await executorFixture();assert.equal(f.executed,2);assert.equal(f.job.rounds[0].attempted,2);assert.equal(f.job.rounds[0].proposed,192);assert.equal(f.job.pipeline.dispatched,2);assert.equal(f.job.status,'completed');
 await f.execute(f.job,new AbortController().signal);assert.equal(f.job.pipeline.dispatched,2);
});

test('empty feasible pools and prolonged zero goal gain pause with explicit reasons and intact coverage',async()=>{
 const empty=await executorFixture({proposalLimit:64,rejectAll:true});assert.equal(empty.executed,0);assert.equal(empty.job.stopReason,'proposal-limit');assert.equal(empty.job.progress.coverage.minimumGroupRatio,0);
 const stuck=await executorFixture({stagnationLimit:1});assert.equal(stuck.executed,1);assert.equal(stuck.job.stopReason,'no-progress');assert.equal(stuck.job.status,'paused');
});

test('completed native quota wins over coincident proposal exhaustion and zero gain persists across rounds',async()=>{
 const exact=await executorFixture({proposalLimit:192});assert.equal(exact.executed,2);assert.equal(exact.job.status,'completed');assert.equal(exact.job.stopReason,'round-limit');
 const across=await executorFixture({roundLimit:2,proposalLimit:512,stagnationLimit:3});assert.equal(across.executed,3);assert.equal(across.job.rounds.length,2);assert.equal(across.job.stopReason,'no-progress');
});

test('LHS, QMC and hybrid retain a common proposal budget and reproducible distinct pools',()=>{
 const results=['lhs','qmc','hybrid'].map(samplingMethod=>{
  const options={...settings(),kind:'nominal',attemptLimit:64,samplingCursor:0,samplingMethod,representativeWeight:.5};
  const result=generateAutomaticSample(xml,options);
  assert.deepEqual(result,generateAutomaticSample(xml,options));
  assert.equal(result.attempted,64);assert.equal(result.planner.lhsStrata+result.planner.qmcProposals,32);
  assert.equal(result.variants.length,1);
  return result.variants[0].values;
 });
 assert(new Set(results.map(row=>JSON.stringify(row))).size>1);
 assert.deepEqual(haltonProposals(dims,16,'seed',32),haltonProposals(dims,48,'seed').slice(32));
});

test('automatic parallel waves share a hard native quota and respect available node capacity',async()=>{
 const f=await executorFixture({parallel:4,capacity:2,candidateLimit:3});
 assert.equal(f.peak,2);assert.equal(f.executed,3);assert.equal(f.job.rounds[0].attempted,3);
 assert.equal(new Set(f.job.items.map(item=>item.sampleKey)).size,3);
 const serial=await executorFixture({parallel:1,capacity:4});
 assert.equal(serial.peak,1);
});

test('hard-blocked cells and repeated failures are separate and preserve the denominator',()=>{
 const id='action:5.1.1.0.1.1.0.0.0.0.0@value';
 const config={dimensions:[{id,min:180,max:180.15,step:.05}],coverageBins:2};
 const proofs=automaticCoverageProofs(xml,config);
 assert.equal(proofs[0].cells.length,1);
 assert.equal(proofs[0].cells[0].checked,2);
 const failed=[{values:{[id]:180}},{values:{[id]:180.05}}];
 const [result]=automaticCoverageState(config,[],failed,proofs);
 assert.equal(result.total,2);
 assert.equal(result.unreachable,1);
 assert.equal(result.repeatedFailure,1);
 assert.equal(automaticCoverageState(config,[],[failed[0],failed[0]],proofs)[0].repeatedFailure,0);
 const [covered]=automaticCoverageState(config,[{values:{[id]:180.1},kinds:['nominal']}],failed,proofs);
 assert.equal(covered.unreachable,0);
 assert.equal(covered.covered,1);
 assert.deepEqual(automaticCoverageProofs(xml,{...config,dimensions:[{id,min:3,max:180,step:.05}]}),[]);
});

test('in-flight nominal reservations steer selection without changing official coverage',()=>{
 const options={...settings(),kind:'nominal',attemptLimit:64,dispatchIndex:0};
 const initial=generateAutomaticSample(xml,options),values=initial.variants[0].values;
 const reserved=generateAutomaticSample(xml,{...options,reservedNominal:[values]});
 assert(reserved.variants.length);
 assert.equal(reserved.planner.predictedUnreservedGain,1);
 assert.equal(automaticCoverageState(options,[])[0].covered,0);
 const cell=sample=>dims.map(d=>Math.min(3,Math.floor(4*(sample[d.id]-d.min)/(d.max-d.min)))).join('/');
 assert.notEqual(cell(reserved.variants[0].values),cell(values));
 assert.deepEqual(generateAutomaticSample(xml,options),initial);
});

test('after the configured coverage goal, quantity filling retains safe neighborhoods without shrinking the denominator',()=>{
 const options={...settings(),kind:'nominal',targets:{nominal:0,nominalCount:30,danger:0,edge:0},attemptLimit:64,dispatchIndex:1},values={'parameter:EgoSpeed':40,'parameter:TargetSpeedFactor':1.2},samples=[{values,kinds:['nominal']}],attempts=[{values,completed:true,valid:true,qualified:true,classification:'nominal',activeMs:1000}];
 const fill=generateAutomaticSample(xml,options,samples,attempts);assert.equal(fill.planner.quantityMode,true);assert.equal(fill.variants.length,1);assert.notDeepEqual(fill.variants[0].values,values);assert.equal(automaticCoverageState(options,samples)[0].total,16);
 const coverage=generateAutomaticSample(xml,{...options,targets:{nominal:1,nominalCount:30,danger:0,edge:0}},samples,attempts);assert.equal(coverage.planner.quantityMode,false);assert.equal(automaticCoverageState(options,samples)[0].covered,1);
});

test('coverage gap is added once to the existing plan baseline',async()=>{
 const f=await executorFixture({additional:true});
 assert.equal(f.job.coverageBaseline.nominal,1);assert.equal(f.job.automatic.targets.nominalCount,2);assert.equal(f.job.progress.missing.nominalCount,1);assert(f.executed>0);
 await f.execute(f.job,new AbortController().signal);assert.equal(f.job.automatic.targets.nominalCount,2);
});
