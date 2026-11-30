import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateScenarioRisk} from '../src/domain/scenario-risk.js';

const entity=(name,changes={})=>({name,category:'car',center:[0,0,1],dimensions:{length:4,width:2,height:2},...changes});
const state=(name,x,{y=0,z=0,heading=0,speed=0,...changes}={})=>({name,position:[x,y,z],heading,speed,visible:true,...changes});
function rearEnd({speed=10,collision=2.6,duration=6,step=.05,targetY=0,targetZ=0}={}){
 const targetX=speed*collision+4;
 return {ego:'Ego',ended:true,duration,entities:[entity('Ego'),entity('NPC')],frames:Array.from({length:Math.round(duration/step)+1},(_,i)=>({time:Number((i*step).toFixed(8)),states:[state('Ego',i*step*speed,{speed}),state('NPC',targetX,{y:targetY,z:targetZ})]}))};
}
const hasDiagnostic=(result,prefix)=>result.diagnostics.some(item=>item.startsWith(prefix));

test('kinematic full-brake model finds a rear-end collision, scans all leads and leaves source unchanged',()=>{
 const run=rearEnd(),snapshot=structuredClone(run),risk=evaluateScenarioRisk(run);
 assert.equal(risk.status,'evaluated');assert.equal(risk.baselineCollision,true);assert(Math.abs(risk.firstCollisionTime-2.6)<.001);
 assert.equal(risk.level,'low');assert.equal(risk.requiredLeadTime,.8);assert.equal(risk.trials.length,15);assert(risk.trials.every(trial=>trial.available&&trial.avoided));
 assert(Math.abs(risk.trials[0].stoppingDistance-6.25)<1e-8);assert.deepEqual(run,snapshot);assert.deepEqual(JSON.parse(JSON.stringify(risk)),risk);
});

test('deceleration and reaction delay change the minimum successful sampled lead',()=>{
 const run=rearEnd({collision:4}),base=evaluateScenarioRisk(run),slower=evaluateScenarioRisk(run,{deceleration:4}),delayed=evaluateScenarioRisk(run,{reactionTime:1});
 assert.equal(base.requiredLeadTime,.8);assert.equal(slower.level,'medium');assert(slower.requiredLeadTime>=1.3&&slower.requiredLeadTime<=1.4);
 assert.equal(delayed.level,'medium');assert(delayed.requiredLeadTime>=1.6&&delayed.requiredLeadTime<=1.7);
 assert(delayed.trials.filter(trial=>trial.lead<=1).every(trial=>trial.available&&trial.avoided===false));
 assert(delayed.trials.some(trial=>trial.diagnostics.includes('reaction-finishes-after-baseline-collision')));
});

test('risk levels describe the minimum avoidable braking lead and do not imply physical crash severity',()=>{
 const medium=evaluateScenarioRisk(rearEnd({speed:20,collision:5,duration:9})),high=evaluateScenarioRisk(rearEnd({speed:30,collision:5,duration:10})),unavoidable=evaluateScenarioRisk(rearEnd({speed:40,collision:6,duration:12}));
 assert.equal(medium.level,'medium');assert.equal(high.level,'high');assert.equal(unavoidable.status,'evaluated');assert.equal(unavoidable.level,'unavoidable');assert(unavoidable.trials.every(trial=>trial.avoided===false));assert.equal(unavoidable.requiredLeadTime,null);
 assert(unavoidable.assumptions.some(text=>text.includes('Engineering heuristic')));
});

test('a complete run without geometric baseline collision is not classified dangerous',()=>{
 const risk=evaluateScenarioRisk(rearEnd({targetZ:5}));assert.equal(risk.status,'evaluated');assert.equal(risk.level,'none');assert.equal(risk.baselineCollision,false);assert.equal(risk.trials.length,0);
});

test('a complete single-actor run evaluates an explicitly empty collision-pair set',()=>{
 const run=rearEnd();run.entities=run.entities.slice(0,1);for(const frame of run.frames)frame.states=frame.states.slice(0,1);
 const risk=evaluateScenarioRisk(run);
 assert.equal(risk.status,'evaluated');assert.equal(risk.baselineCollision,false);
 assert.equal(risk.coverage.declaredTargetActors,0);assert.equal(risk.level,'none');
 assert(risk.assumptions.some(s=>s.includes('unmodelled obstacles')));
 const incomplete=structuredClone(run);incomplete.ended=false;
 assert.equal(evaluateScenarioRisk(incomplete).status,'inconclusive');
 const missing=structuredClone(run);missing.frames[2].states=[];
 assert.equal(evaluateScenarioRisk(missing).status,'inconclusive');
 const invalid=structuredClone(run);delete invalid.entities[0].dimensions;
 assert.equal(evaluateScenarioRisk(invalid).status,'inconclusive');
});

test('slow rear closure in a moving traffic stream retains a bounded first collision and braking failure',()=>{
 const hit=10.013,gap=4+.8*hit,run={ego:'Ego',ended:true,duration:25,entities:[entity('Ego'),entity('Follower')],frames:Array.from({length:501},(_,i)=>{const t=i/20;return {time:t,states:[state('Ego',10*t,{speed:10}),state('Follower',-gap+10.8*t,{speed:10.8})]};})};
 const risk=evaluateScenarioRisk(run,{deceleration:6,reactionTime:.2});
 assert.equal(risk.status,'evaluated');assert.equal(risk.baselineCollision,true);
 assert(Math.abs(risk.firstCollisionTime-hit)<=.001);
 assert.equal(risk.coverage.uncertainIntervals.length,0);
 assert(risk.trials.every(t=>t.available&&t.avoided===false));
 // Adding common translation cannot alter baseline OBB contact time.
 const shifted=structuredClone(run);for(const f of shifted.frames)for(const s of f.states){s.position[0]+=30*f.time;s.speed+=30;}
 const translated=evaluateScenarioRisk(shifted,{deceleration:6,reactionTime:.2});
 assert(Math.abs(translated.firstCollisionTime-risk.firstCollisionTime)<=.001);
});

test('braking before the captured start is unavailable, never credited as avoidance',()=>{
 const risk=evaluateScenarioRisk(rearEnd({collision:.5,duration:3}));
 assert.equal(risk.baselineCollision,true);assert.equal(risk.status,'inconclusive');assert.equal(risk.level,'unknown');assert.equal(risk.requiredLeadTime,null);
 assert(risk.trials.every(trial=>!trial.available&&trial.avoided===null&&trial.commandTime<0&&trial.diagnostics.includes('brake-before-observed-start')));
 const overlap=rearEnd({collision:0,duration:3});assert.equal(evaluateScenarioRisk(overlap).firstCollisionTime,0);
});

test('missing dimensions or centre offsets never receive fabricated safe geometry',()=>{
 for(const change of [e=>delete e.dimensions,e=>e.dimensions.width=0,e=>delete e.center,e=>e.center={},e=>e.dimensions.height=NaN]){
  const run=rearEnd();change(run.entities[1]);const risk=evaluateScenarioRisk(run);assert.equal(risk.status,'inconclusive');assert.equal(risk.baselineCollision,null);assert.equal(risk.level,'unknown');assert(hasDiagnostic(risk,'missing-or-invalid-bounding-box:NPC'));
 }
});

test('full three-dimensional boxes distinguish stacked roads, rotated centre offsets and pitched boxes',()=>{
 const bridge=evaluateScenarioRisk(rearEnd({targetY:5}));assert.equal(bridge.baselineCollision,false);assert.equal(bridge.level,'none');
 const offset=rearEnd({targetZ:3});offset.entities[1].center=[3,0,1];for(const frame of offset.frames)frame.states[1].heading=Math.PI/2;
 assert.equal(evaluateScenarioRisk(offset).baselineCollision,true,'native local X centre offset rotates with actor heading into negative scene Z');
 const pitched=rearEnd({duration:1,collision:0,targetY:3});for(const frame of pitched.frames){frame.states[0].position=[0,0,0];frame.states[0].speed=0;frame.states[1].position=[0,3,0];frame.states[1].pitch=Math.PI/2;}pitched.entities[1].dimensions.length=8;
 assert.equal(evaluateScenarioRisk(pitched).baselineCollision,true,'pitch tilts length into the vertical dimension');
});

test('continuous-time sweep detects high-speed collisions between non-overlapping endpoints',()=>{
 const run={ego:'Ego',ended:true,duration:.05,entities:[entity('Ego'),entity('NPC')],frames:[{time:0,states:[state('Ego',-40,{speed:2000}),state('NPC',0)]},{time:.05,states:[state('Ego',60,{speed:2000}),state('NPC',0)]}]};
 const risk=evaluateScenarioRisk(run);assert.equal(risk.baselineCollision,true);assert(risk.firstCollisionTime>.017&&risk.firstCollisionTime<.019);assert(risk.collisions[0].timeBounds[1]-risk.collisions[0].timeBounds[0]<=.0021);
});

test('visible teleport boundaries are not swept through space or used as continuous braking paths',()=>{
 const run=rearEnd({duration:3});for(const frame of run.frames){const ego=frame.states[0];ego.position=[frame.time<1?-50:50,0,0];ego.speed=0;ego.jump=frame.time===1;frame.states[1].position=[0,0,0];}
 const risk=evaluateScenarioRisk(run);assert.equal(risk.baselineCollision,false);assert.equal(risk.status,'inconclusive');assert.equal(risk.level,'unknown');assert(hasDiagnostic(risk,'visible-jump:Ego'));
});

test('hidden actors and reference landmarks are excluded while visibility/spawn transitions remain explicit',()=>{
 const hidden=rearEnd();for(const frame of hidden.frames)frame.states[1].visible=false;assert.equal(evaluateScenarioRisk(hidden).baselineCollision,false);
 const boundary=rearEnd();for(const frame of boundary.frames)if(frame.time<1)frame.states[1].visible=false;const risk=evaluateScenarioRisk(boundary);assert.equal(risk.status,'inconclusive');assert.equal(risk.baselineCollision,true);assert(hasDiagnostic(risk,'actor-visibility-boundary:NPC'));
 const spawned=rearEnd();for(const frame of spawned.frames)if(frame.time<1)frame.states.splice(1,1);const spawnRisk=evaluateScenarioRisk(spawned);assert.equal(spawnRisk.status,'inconclusive');assert(hasDiagnostic(spawnRisk,'actor-presence-boundary:NPC'));
});

test('unnatural end, sparse source samples and bounded sweep budgets do not claim full coverage',()=>{
 const cut=rearEnd();cut.ended=false;const cutRisk=evaluateScenarioRisk(cut);assert.equal(cutRisk.status,'inconclusive');assert.equal(cutRisk.baselineCollision,true);assert.equal(cutRisk.level,'unknown');assert(hasDiagnostic(cutRisk,'scenario-not-naturally-ended'));
 const sparse=evaluateScenarioRisk(rearEnd({step:.5}));assert.equal(sparse.status,'inconclusive');assert.equal(sparse.baselineCollision,true);assert(hasDiagnostic(sparse,'source-sample-gap-exceeded'));
 const bounded=evaluateScenarioRisk(rearEnd(),{maxChecks:1});assert.equal(bounded.status,'inconclusive');assert.equal(bounded.baselineCollision,null);assert(bounded.coverage.uncertainIntervals.length>0);
});

test('nonfinite motion, duplicate identities and invalid options return serializable diagnostics',()=>{
 for(const mutate of [run=>run.frames[2].states[0].position[0]=Infinity,run=>run.frames[2].time=0,run=>run.frames[2].states.push({...run.frames[2].states[0]}),run=>run.frames[2].states[0].heading=NaN,run=>run.frames[2].states[0].speed=NaN]){
  const run=rearEnd();mutate(run);const risk=evaluateScenarioRisk(run);assert.equal(risk.status,'inconclusive');assert.equal(risk.level,'unknown');assert.equal(risk.baselineCollision,null);assert.doesNotThrow(()=>JSON.stringify(risk));
 }
 for(const options of [{deceleration:0},{reactionTime:-1},{leadStep:0},{deceleration:Infinity},{maxChecks:Infinity},{extra:1n,reactionTime:NaN}]){const risk=evaluateScenarioRisk(rearEnd(),options);assert.equal(risk.status,'inconclusive');assert(risk.diagnostics.includes('invalid-options'));assert.doesNotThrow(()=>JSON.stringify(risk));}
});

test('brake model rejects unreliable speed and insufficient captured path instead of freezing at its last point',()=>{
 const mismatch=rearEnd();for(const frame of mismatch.frames)frame.states[0].speed=100;const wrong=evaluateScenarioRisk(mismatch);assert.equal(wrong.status,'inconclusive');assert(wrong.trials.every(trial=>trial.avoided===null&&trial.diagnostics.includes('ego-path-speed-disagreement')));
 const short=rearEnd({speed:10,collision:2.6,duration:3});for(const frame of short.frames)if(frame.time>2.7){frame.states[0].position=[27,0,0];frame.states[0].speed=0;}
 // Weak braking would need a longer geometric path than the captured one provides.
 const risk=evaluateScenarioRisk(short,{deceleration:.1});assert.equal(risk.status,'inconclusive');assert(risk.trials.some(trial=>trial.diagnostics.includes('ego-brake-path-exhausted')));assert(risk.trials.every(trial=>trial.avoided!==true));
});

test('all braking leads are scanned even when an earlier successful window is followed by collisions',()=>{
 const run=rearEnd({collision:4});run.entities.push(entity('Crossing'));
 for(const frame of run.frames)frame.states.push(state('Crossing',25,{z:(3.2-frame.time)*20,heading:Math.PI/2,speed:20}));
 const risk=evaluateScenarioRisk(run);assert.equal(risk.status,'evaluated');assert.equal(risk.requiredLeadTime,.8);assert.equal(risk.trials.length,15);assert.equal(risk.trials[0].avoided,true);assert(risk.trials.slice(1).some(trial=>trial.avoided===false));assert(risk.diagnostics.includes('non-monotonic-avoidance-window'));
});

test('a declared actor with no recorded track is retained as missing coverage',()=>{
 const run=rearEnd();for(const frame of run.frames)frame.states.splice(1,1);
 const risk=evaluateScenarioRisk(run);assert.equal(risk.status,'inconclusive');assert.equal(risk.level,'unknown');assert(risk.diagnostics.includes('missing-actor-track:NPC'));
});
