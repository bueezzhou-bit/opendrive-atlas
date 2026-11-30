import test from 'node:test';
import assert from 'node:assert/strict';
import {generateScenarioVariants,generalizationDimensions} from '../src/domain/scenario-generalization.js';
import {automaticProgress,exclusiveAutomaticKind} from '../src/domain/automatic-generalization.js';
import {generateAutomaticSample,automaticCoverageState} from '../src/domain/automatic-sampling.js';
import {samplingGrid} from '../src/domain/scenario-sampling-grid.js';
import {scenarioExecutionPreflight,scenarioExecutionState} from '../src/domain/scenario-execution-evidence.js';
import {displayValue} from '../src/domain/scenario-display-units.js';
import {createAutomaticExecutor} from '../src/server/atlas-automatic-task.js';
import {DatabaseSync} from 'node:sqlite';
import {initializeFunctionalIndex,updateFunctionalIndex,functionalStatistics} from '../src/server/atlas-functional-index.js';

const xml='<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><ParameterDeclarations><ParameterDeclaration name="Speed" parameterType="double" value="20"/><ParameterDeclaration name="Gap" parameterType="double" value="1"/></ParameterDeclarations><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject></Entities><Storyboard><Init><Actions><Private entityRef="Ego"><PrivateAction><LongitudinalAction><SpeedAction><SpeedActionDynamics dynamicsShape="step" dynamicsDimension="time" value="0"/><SpeedActionTarget><AbsoluteTargetSpeed value="$Speed"/></SpeedActionTarget></SpeedAction></LongitudinalAction></PrivateAction></Private></Actions></Init><Story name="story"><Act name="act"><ManeuverGroup name="group"><Actors><EntityRef entityRef="Ego"/></Actors><Maneuver name="maneuver"><Event name="event"><Action name="CutIn"><PrivateAction><LateralAction><LaneChangeAction><LaneChangeActionDynamics dynamicsShape="sinusoidal" dynamicsDimension="time" value="3"/><LaneChangeTarget><AbsoluteTargetLane value="-1"/></LaneChangeTarget></LaneChangeAction></LateralAction></PrivateAction></Action></Event></Maneuver></ManeuverGroup></Act></Story><StopTrigger/></Storyboard></OpenSCENARIO>';
const dimensions=[{id:'parameter:Speed',min:20,max:20+1/3.6,step:.05,distribution:'uniform'},{id:'parameter:Gap',min:0,max:1,step:.05,distribution:'uniform'}];
const options={policyVersion:2,dimensions,kind:'nominal',count:1,coverageBins:4,coverageModel:'pairwise-bins-v1',seed:'grid',attemptLimit:128};

test('sampled values follow display-unit cents and grid while native speed retains conversion precision',()=>{
 const definitions=generalizationDimensions(xml).dimensions;
 const result=generateScenarioVariants(xml,{...options,count:50});
 assert.equal(result.variants.length,50);
 for(const variant of result.variants)for(const d of dimensions){
  const display=displayValue(variant.values[d.id],definitions.find(item=>item.id===d.id));
  assert(Math.abs(display*100-Math.round(display*100))<1e-7);
  assert(Math.abs(display*20-Math.round(display*20))<1e-7);
 }
 const speed=result.variants.find(v=>!Number.isInteger(v.values['parameter:Speed']*100));
 assert(speed,'SI speed must retain the precision required by km/h conversion');
 assert.equal(Number(speed.parameters.Speed),speed.values['parameter:Speed']);
 assert.throws(()=>samplingGrid({min:0,max:1,step:.01}),/0.05/);
 assert.throws(()=>samplingGrid({min:0,max:1.01,step:.05}),/整数倍/);
});

test('all three simultaneous matches have one exclusive class and one cumulative sample',()=>{
 assert.equal(exclusiveAutomaticKind(['nominal','edge','danger']),'danger');
 assert.equal(exclusiveAutomaticKind(['nominal','edge']),'edge');
 const settings={dimensions:[{id:'x',min:0,max:1}],coverageBins:4,targets:{nominal:1,danger:2,edge:2}};
 const sample={key:'same',values:{x:.2},kinds:['nominal','edge','danger']};
 const p=automaticProgress(settings,[sample,{...sample}]);
 assert.equal(p.total,1);assert.equal(p.danger,1);assert.equal(p.edge,0);assert.equal(p.nominal,0);assert.equal(p.coverage.covered,0);
});

test('planner targets an uncovered configured cell and tried-unqualified cells retain the denominator',()=>{
 const samples=[{values:{'parameter:Speed':20,'parameter:Gap':0},kinds:['nominal']}];
 const attempts=[{values:{'parameter:Speed':20.2,'parameter:Gap':.8}}];
 const state=automaticCoverageState(options,samples,attempts);
 assert.equal(state[0].total,16);assert.equal(state[0].covered,1);assert.equal(state[0].triedUnqualified,1);assert.equal(state[0].untried,14);
 const result=generateAutomaticSample(xml,options,samples,attempts);
 assert.equal(result.variants.length,1);
 assert(result.planner.predictedGain>0);
 assert.notDeepEqual(result.variants[0].values,samples[0].values);
 const repeated=generateAutomaticSample(xml,options,samples,attempts);
 assert.deepEqual(result.variants[0].values,repeated.variants[0].values);
});

test('preflight and native action evidence separate untriggered, running and finished observation',()=>{
 const p=scenarioExecutionPreflight(xml);
 assert.equal(p.speeds[0].displayValue,72);
 assert.deepEqual(p.requiredElements,[{name:'CutIn',kind:7}]);
 const run={ended:false,executionEvidence:{model:'storyboard-events-v1',elements:[]}};
 assert.equal(scenarioExecutionState(run,p).stage,'trigger-unobserved');
 run.executionEvidence.elements=[{name:'CutIn',kind:7,started:true,completed:false}];
 assert.equal(scenarioExecutionState(run,p).stage,'action-running');
 run.executionEvidence.elements[0].completed=true;
 assert.equal(scenarioExecutionState(run,p).stage,'observation-pending');
 run.ended=true;assert.equal(scenarioExecutionState(run,p).complete,true);
});

test('native double-colon paths match exact duplicate-action ancestry without inventing missing starts',()=>{
 const p={requiredElements:[{name:'Move',kind:7,pathSuffix:'Story/Act-Ego/Ego/Move/Move/Move'},{name:'Move',kind:7,pathSuffix:'Story/Act-Target/Target/Move/Move/Move'}]},run={ended:true,executionEvidence:{model:'storyboard-events-v1',elements:[{name:'Move',kind:7,path:'Story::Act-Ego::Ego::Move::Move::Move',started:true,completed:true}]}};
 assert.equal(scenarioExecutionState(run,p).stage,'trigger-unobserved');
 run.executionEvidence.elements.push({name:'Move',kind:7,path:'Story::Act-Target::Target::Move::Move::Move',started:false,completed:true});assert.equal(scenarioExecutionState(run,p).complete,false);
 run.executionEvidence.elements[1].started=true;assert.equal(scenarioExecutionState(run,p).complete,true);
});

test('low project storage pauses dispatch before candidate creation and preserves the checkpoint',async()=>{
 const job={automatic:{...options,minutes:1,candidateLimit:20,roundLimit:2,targets:{nominal:1,danger:0,edge:0}},planId:'plan',context:{},
  preflight:{requiredElements:[]},rounds:[],roundLimit:2,items:[],pipeline:{sampled:0,published:0},status:'running'};
 const events=[];
 const execute=createAutomaticExecutor({store:{root:'unused',readArtifact:async()=>({}),database:{automaticSamples:()=>[]}},
  scenarios:{capacity:()=>({active:0,maxConcurrency:1})},persist:async(j,event)=>events.push(event),hasPriority:()=>false,
  availableSpace:async()=>10,makeItem:()=>{throw Error('Must not create a candidate');}});
 await execute(job,new AbortController().signal);
 assert.equal(job.status,'paused');assert.equal(job.waitingReason,'storage');assert.equal(job.items.length,0);
 assert.equal(job.rounds[0].activeMs,0);assert(events.some(e=>e.event==='storage-paused'));
});

test('functional statistics count legacy overlapping labels and new archives once by priority',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  initializeFunctionalIndex(db);
  updateFunctionalIndex(db,{id:'new',templateId:'template',kind:'danger',status:'adapted',
   functional:{primaryUnitId:'unit',classifications:['danger','edge','nominal']},entry:{}});
  db.prepare('UPDATE functional_asset_index SET kinds=? WHERE asset_id=?').run(JSON.stringify(['nominal','edge','danger']),'new');
  const result=functionalStatistics(db).groups[0];
  assert.equal(result.total,1);assert.equal(result.danger,1);assert.equal(result.nominal,0);assert.equal(result.edge,0);
 }finally{db.close();}
});

test('rounding happens before constraints and out-of-range proposals cannot be clamped into admissible samples',()=>{
 const result=generateScenarioVariants(xml,{...options,proposals:[{'parameter:Speed':20,'parameter:Gap':.025}],constraints:[{left:'parameter:Gap',op:'<',value:.04}]});
 assert.equal(result.variants.length,0);assert.equal(result.rejections.combination,1);
 const invalid=generateScenarioVariants(xml,{...options,proposals:[{'parameter:Speed':999,'parameter:Gap':0}]});
 assert.equal(invalid.variants.length,0);assert.equal(invalid.rejections.distribution,1);
});
