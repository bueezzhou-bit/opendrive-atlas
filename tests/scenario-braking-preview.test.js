import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateScenarioRisk,createScenarioBrakingPreview} from '../src/domain/scenario-risk.js';
import {sampleScenario,scenarioFrameIndex} from '../src/domain/scenario-adapt.js';
const entity=name=>({name,category:'car',center:[0,0,1],dimensions:{length:4,width:2,height:2}});
function replay(speed=20,collision=6){return {ego:'Ego',duration:12,ended:true,entities:[entity('Ego'),entity('Target')],frames:Array.from({length:241},(_,i)=>({time:i/20,states:[{name:'Ego',position:[speed*i/20,0,0],distance:speed*i/20,speed,heading:0,visible:true},{name:'Target',position:[speed*collision+4,0,0],speed:0,heading:0,visible:true}]}))};}

test('2s full-brake preview uses the evaluated law, stops short and leaves baseline, risk and targets unchanged',()=>{
 const run=replay(),risk=evaluateScenarioRisk(run),saved=structuredClone({run,risk}),preview=createScenarioBrakingPreview(run,risk);assert.equal(preview.status,'ready');const trace=preview.run.brakingPreview;
 assert.equal(trace.avoided,true);assert.equal(trace.commandTime,risk.firstCollisionTime-2);assert.equal(trace.effectiveBrakeTime,trace.commandTime);assert(Math.abs(trace.stoppingDistance-25)<1e-8);
 for(const dt of [0,.1,.7,1.6,2.5,3.5]){const time=trace.effectiveBrakeTime+dt,state=sampleScenario(preview.run,time).find(item=>item.name==='Ego'),tau=Math.min(dt,2.5),position=trace.commandTime*20+20*tau-4*tau*tau;assert(Math.abs(state.position[0]-position)<=trace.maxInterpolationError+1e-7);assert(Math.abs(state.speed-Math.max(0,20-8*dt))<1e-7);}
 for(const frame of run.frames)assert.deepEqual(sampleScenario(preview.run,frame.time).find(s=>s.name==='Target'),sampleScenario(run,frame.time).find(s=>s.name==='Target'));
 assert(Math.abs(preview.run.frames.at(-1).states[0].distance-(trace.commandTime*20+25))<1e-7);assert.equal(evaluateScenarioRisk(preview.run).baselineCollision,false);assert.deepEqual({run,risk},saved);
});

test('a red 2s trial is reproduced by actual braked playback contact, with named collision actors',()=>{
 const run=replay(40),risk=evaluateScenarioRisk(run),preview=createScenarioBrakingPreview(run,risk),trace=preview.run.brakingPreview;assert.equal(trace.avoided,false);assert.deepEqual(trace.collisionActors,['Ego','Target']);assert(trace.collisionTime>risk.firstCollisionTime);const states=sampleScenario(preview.run,trace.collisionTime),ego=states[0],target=states[1];assert(Math.abs(ego.position[0]-target.position[0])<4.01);const observed=evaluateScenarioRisk(preview.run);assert(Math.abs(observed.firstCollisionTime-trace.collisionTime)<.003);
});

test('preview retains baseline motion during reaction delay and never fabricates a before-start 2s brake',()=>{
 const run=replay(),risk=evaluateScenarioRisk(run,{reactionTime:.4}),preview=createScenarioBrakingPreview(run,risk),trace=preview.run.brakingPreview,state=sampleScenario(preview.run,trace.commandTime+.2)[0];assert(Math.abs(state.speed-20)<1e-8);assert(Math.abs(state.position[0]-(trace.commandTime+.2)*20)<1e-7);assert(Math.abs(trace.effectiveBrakeTime-trace.commandTime-.4)<1e-8);
 const early=replay(20,1),unavailable=createScenarioBrakingPreview(early,evaluateScenarioRisk(early));assert.equal(unavailable.status,'unavailable');assert.equal(unavailable.run,null);const altered=structuredClone(risk);altered.trials.find(t=>t.lead===2).commandTime+=1;assert.equal(createScenarioBrakingPreview(run,altered).reason,'braking-timing-mismatch');
});

test('inserted observation samples retain original frame signal metadata without changing bindings',()=>{
 const run=replay();run.bindings=[{signal:'head'}];for(const frame of run.frames)frame.signals=[{id:'head',state:frame.time<5?'green':'red'}];const preview=createScenarioBrakingPreview(run,evaluateScenarioRisk(run));assert.deepEqual(preview.run.bindings,run.bindings);for(const frame of preview.run.frames)assert.equal(frame.signals[0].state,frame.time<5?'green':'red');assert.notEqual(preview.run.frames[0].signals,run.frames[0].signals);
});
test('seeking interpolates matching actors through reordered samples and keeps jumps discrete',()=>{
 const actor=(name,x,extra={})=>({name,position:[x,0,0],heading:0,speed:1,steer:0,wheel:0,...extra});
 const frames=[
  {time:0,states:[actor('A',0),actor('B',10)]},
  {time:1,states:[actor('B',12,{jump:true}),actor('A',2)]}
 ];
 assert.equal(scenarioFrameIndex(frames,-1),0);
 assert.equal(scenarioFrameIndex(frames,1),1);
 assert.deepEqual(sampleScenario({frames},.5).map(state=>state.position[0]),[1,10]);
 assert.deepEqual(sampleScenario({frames},2),frames[1].states);
});
