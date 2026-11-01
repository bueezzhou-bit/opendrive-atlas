import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateScenarioRisk} from '../src/domain/scenario-risk.js';
import {classifyBrakingTrial,brakingReferenceOutcome,BRAKING_COMPARISON_MODEL,COMPARISON_DECELERATION} from '../src/domain/scenario-braking-comparison.js';

const options={deceleration:8,reactionTime:0,leadMin:.8,leadMax:2.2,leadStep:.1,maxSampleGap:.1,maxChecks:1000000,timeTolerance:.001};
const trial=(avoided,changes={})=>({lead:2,available:true,avoided,collisionTime:avoided===false?4:null,commandTime:2,effectiveBrakeTime:2,diagnostics:[],...changes});
const risk=(full=true,moderate=true)=>({status:'evaluated',baselineCollision:true,options:{...options},trials:[trial(full)],comparison:{model:BRAKING_COMPARISON_MODEL,deceleration:COMPARISON_DECELERATION,status:'evaluated',baselineCollision:true,options:{...options,deceleration:3},trials:[trial(moderate)]}});
function rearEnd({speed=10,collision=2.6,duration=6,offset=0}={}){
 const entity=name=>({name,category:'car',center:[0,0,1],dimensions:{length:4,width:2,height:2}});
 const pose=(name,x,speed)=>({name,position:[x,offset&&name==='NPC'?offset:0,0],heading:0,speed,visible:true});
 const step=.05;
 return {ego:'Ego',ended:true,duration,entities:[entity('Ego'),entity('NPC')],frames:Array.from({length:Math.round(duration/step)+1},(_,i)=>({time:Number((i*step).toFixed(8)),states:[pose('Ego',i*step*speed,speed),pose('NPC',speed*collision+4,0)]}))};
}

test('both actual decelerations use the same source, reaction delay and scan with separate raw evidence',()=>{
 const run=rearEnd(),before=structuredClone(run),result=evaluateScenarioRisk(run);
 assert.equal(result.status,'evaluated');assert.equal(result.level,'low');assert.equal(result.requiredLeadTime,.8);
 assert.equal(result.comparison.model,'dual-braking-v1');assert.equal(result.comparison.deceleration,3);assert.equal(result.comparison.status,'evaluated');
 assert.equal(result.comparison.requiredLeadTime,1.7);assert.equal(result.comparison.trials.length,15);assert.deepEqual(result.comparison.trials.map(item=>item.lead),result.trials.map(item=>item.lead));
 assert.equal(result.comparison.options.reactionTime,result.options.reactionTime);assert.equal(result.comparison.options.leadStep,result.options.leadStep);
 assert.equal(classifyBrakingTrial(result.trials[0],result.comparison.trials[0]),'orange');assert.equal(brakingReferenceOutcome(result).state,'green');
 assert(Math.abs(result.comparison.trials[0].stoppingDistance-100/6)<1e-8);assert(result.comparison.coverage.checks>0);assert(result.coverage.checks>0);
 assert(result.coverage.checks<=options.maxChecks);assert(result.comparison.coverage.checks<=options.maxChecks);assert.equal('frames' in result.comparison,false);assert.deepEqual(run,before);
 assert.deepEqual(JSON.parse(JSON.stringify(result)),result);
 const delayed=evaluateScenarioRisk(rearEnd({collision:4}),{reactionTime:.3});assert.equal(delayed.comparison.options.reactionTime,.3);assert.equal(delayed.comparison.trials[0].effectiveBrakeTime,delayed.trials[0].effectiveBrakeTime);
});

test('full braking collisions are red while matched safe baselines and identical 3 m/s squared evidence need no new scans',()=>{
 assert.equal(brakingReferenceOutcome(evaluateScenarioRisk(rearEnd({speed:40,collision:6,duration:12}))).state,'red');
 const orange=evaluateScenarioRisk(rearEnd({speed:20,collision:5,duration:9}));assert.equal(brakingReferenceOutcome(orange).state,'orange');assert.equal(orange.trials.find(item=>item.lead===2).avoided,true);assert.equal(orange.comparison.trials.find(item=>item.lead===2).avoided,false);
 const same=evaluateScenarioRisk(rearEnd(),{deceleration:3});assert.equal(same.comparison.reusedEvidence,'identical-deceleration');assert.equal(same.comparison.coverage.checks,0);assert.deepEqual(same.trials,same.comparison.trials);assert.notEqual(same.trials,same.comparison.trials);
 same.comparison.trials[0].diagnostics.push('local-change');assert(!same.trials[0].diagnostics.includes('local-change'));
 const safe=evaluateScenarioRisk(rearEnd({offset:5}));assert.equal(safe.baselineCollision,false);assert.equal(safe.comparison.reusedEvidence,'non-colliding-baseline');assert.equal(safe.comparison.coverage.checks,0);assert.equal(safe.comparison.trials.length,0);assert.equal(brakingReferenceOutcome(safe).state,'none');
});

test('a full-braking setting below 3 never masquerades as a stronger comparison',()=>{
 for(const deceleration of [2.9,0,NaN,Infinity]){
  const result=evaluateScenarioRisk(rearEnd(),{deceleration});assert.equal(result.comparison.status,'inconclusive');assert.equal(result.comparison.trials.length,0);assert(result.comparison.diagnostics.includes('full-deceleration-below-comparison-or-invalid'));assert.equal(brakingReferenceOutcome(result).state,'unknown');assert.doesNotThrow(()=>JSON.stringify(result));
 }
 const invalid=evaluateScenarioRisk(null);assert.equal(invalid.comparison.status,'inconclusive');assert.equal(invalid.comparison.trials.length,0);assert(invalid.comparison.diagnostics.includes('full-braking-evidence-unavailable'));
});

test('comparison retains its independent budget when full braking exhausts its own scan',()=>{
 const result=evaluateScenarioRisk(rearEnd(),{maxChecks:4000});
 assert.equal(result.status,'inconclusive');assert(result.diagnostics.includes('check-budget'));
 assert.equal(result.coverage.checks,4001);
 assert.equal(result.comparison.status,'evaluated');assert.equal(result.comparison.requiredLeadTime,1.7);
 assert.equal(result.comparison.coverage.checks,3600);
 assert.equal(result.comparison.firstCollisionTime,result.firstCollisionTime);
 assert.equal(result.trials.length,15);assert.equal(result.comparison.trials.length,15);
});

test('shared baseline preparation does not alias model evidence or cache a later changed run',()=>{
 const run=rearEnd(),before=structuredClone(run),result=evaluateScenarioRisk(run);
 assert.notEqual(result.collisions,result.comparison.collisions);
 assert.notEqual(result.collisions[0].actors,result.comparison.collisions[0].actors);
 assert.notEqual(result.coverage,result.comparison.coverage);
 assert.notEqual(result.coverage.uncertainIntervals,result.comparison.coverage.uncertainIntervals);
 result.comparison.collisions[0].actors.push('comparison-only');result.comparison.coverage.uncertainIntervals.push({reason:'comparison-only'});
 assert.equal(result.collisions[0].actors.includes('comparison-only'),false);
 assert.equal(result.coverage.uncertainIntervals.length,0);assert.deepEqual(run,before);
 for(const frame of run.frames)frame.states[1].position[0]+=10;
 const changed=evaluateScenarioRisk(run);assert(changed.firstCollisionTime>result.firstCollisionTime+.9);
 assert.equal(changed.firstCollisionTime,changed.comparison.firstCollisionTime);
});

test('paired cell classification follows red orange green while retaining unavailable and contradictory evidence',()=>{
 assert.equal(classifyBrakingTrial(trial(false),null),'red');assert.equal(classifyBrakingTrial(trial(false),trial(true)),'red');
 assert.equal(classifyBrakingTrial(trial(true),trial(false)),'orange');assert.equal(classifyBrakingTrial(trial(true),trial(true)),'green');
 assert.equal(classifyBrakingTrial(trial(true),trial(null,{available:false})),'unavailable');assert.equal(classifyBrakingTrial(trial(null,{available:false}),trial(true)),'unavailable');
 for(const full of [null,trial(true,{available:'yes'}),trial(true,{collisionTime:4}),trial(false,{collisionTime:NaN}),trial(false,{commandTime:-1}),trial(true,{effectiveBrakeTime:1}),trial(null,{collisionTime:4}),trial(false,{available:false})])assert.equal(classifyBrakingTrial(full,trial(true)),'unknown');
 for(const moderate of [null,trial(true,{lead:1.9}),trial(true,{commandTime:3}),trial(true,{collisionTime:4}),trial(null)])assert.equal(classifyBrakingTrial(trial(true),moderate),'unknown');
});

test('the reference outcome uses an actual paired 2.0 second trial without interpolation or legacy colour inference',()=>{
 for(const [full,moderate,state] of [[false,false,'red'],[true,false,'orange'],[true,true,'green']]){const input=risk(full,moderate),result=brakingReferenceOutcome(input);assert.equal(result.state,state);assert.equal(result.lead,2);assert.equal(result.full,input.trials[0]);assert.equal(result.moderate,input.comparison.trials[0]);}
 const mutations=[
  item=>delete item.comparison,item=>item.comparison.model='legacy',item=>item.comparison.deceleration=4,item=>item.comparison.options.deceleration=4,
  item=>item.options.deceleration=2,item=>item.comparison.options.reactionTime=.1,item=>item.comparison.options.leadStep=.2,
  item=>item.comparison.status='inconclusive',item=>item.status='inconclusive',item=>item.comparison.baselineCollision=false,
  item=>item.comparison.trials.splice(0,1),item=>item.trials.push(trial(false)),item=>item.options.leadMin=.85,
  item=>{item.trials[0].lead=1.9;item.comparison.trials[0].lead=2.1;}
 ];
 for(const mutate of mutations){const input=risk();mutate(input);assert.equal(brakingReferenceOutcome(input).state,'unknown');}
 assert.equal(brakingReferenceOutcome(risk(),Infinity).state,'unknown');
 const unavailable=risk();unavailable.trials[0]=trial(null,{available:false,commandTime:-.1,effectiveBrakeTime:-.1});unavailable.comparison.trials[0]=structuredClone(unavailable.trials[0]);assert.equal(brakingReferenceOutcome(unavailable).state,'unavailable');
});
