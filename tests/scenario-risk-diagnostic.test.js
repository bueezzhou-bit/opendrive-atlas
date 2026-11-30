import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateScenarioRisk,createScenarioRiskDiagnostic,createScenarioBrakingPreview} from '../src/domain/scenario-risk.js';
const entity=name=>({name,center:[.3,0,1],dimensions:{length:4,width:2,height:2}});
function replay(){return {ego:'Ego',ended:true,duration:12,entities:[entity('Ego'),entity('Target')],frames:Array.from({length:241},(_,i)=>({time:i/20,states:[{name:'Ego',position:[i,0,0],heading:0,speed:20,visible:true},{name:'Target',position:[124,0,0],heading:0,speed:0,visible:true}]}))};}
test('diagnostic reproduces both evaluated brake tracks and first-contact OBB without mutating evidence',()=>{
 const run=replay(),risk=evaluateScenarioRisk(run),saved=structuredClone({run,risk}),d=createScenarioRiskDiagnostic(run,risk);
 assert.equal(d.modes.find(mode=>mode.id==='baseline').label,'已记录参考运动（保留原减速）');
 assert(d.sample('baseline',risk.firstCollisionTime).pairs[0].overlap);
 for(const [id,evidence]of [['full',risk],['moderate',risk.comparison]]){
  const preview=createScenarioBrakingPreview(run,evidence);assert.equal(preview.status,'ready');const trace=preview.run.brakingPreview,mode=d.modes.find(m=>m.id===id);assert.equal(mode.stopTime,trace.stopTime);
  for(const t of [trace.effectiveBrakeTime,trace.effectiveBrakeTime+.5,8,12]){const box=d.sample(id,t).boxes[0],dt=Math.max(0,Math.min(t-trace.effectiveBrakeTime,20/evidence.options.deceleration)),x=trace.commandTime*20+20*dt-evidence.options.deceleration*dt*dt/2;assert(Math.abs(box.position[0]-x)<1e-7);assert.equal(box.corners.length,8);assert.equal(box.center[0],box.position[0]+.3);}
  if(Number.isFinite(mode.collisionTime))assert(d.sample(id,mode.collisionTime).pairs[0].overlap);
 }
 assert.equal(d.sample('full',12).pairs[0].overlap,false);assert.equal(risk.comparison.trials.find(t=>t.lead===2).avoided,false);assert.deepEqual({run,risk},saved);
});
test('diagnostic respects vertical separation and refuses missing scans and out-of-window times',()=>{
 const run=replay();for(const frame of run.frames)frame.states[1].position[1]=10;
 const risk=evaluateScenarioRisk(run),d=createScenarioRiskDiagnostic(run,risk);assert.equal(risk.baselineCollision,false);assert.equal(d.sample('baseline',6).pairs[0].overlap,false);assert.equal(d.sample('moderate',6),null);assert.throws(()=>d.sample('baseline',13),RangeError);
 const early=replay();for(const f of early.frames)f.states[1].position[0]=14;const e=createScenarioRiskDiagnostic(early,evaluateScenarioRisk(early));assert.equal(e.modes.find(m=>m.id==='full').available,false);
});
