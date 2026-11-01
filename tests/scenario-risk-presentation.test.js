import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeBrakingRisk} from '../src/domain/scenario-risk-presentation.js';

const options={leadMin:.8,leadMax:2.2,leadStep:.1,deceleration:8,reactionTime:0,maxSampleGap:.1,timeTolerance:.001,maxChecks:1000000};
const series=(threshold=.8,step=.1)=>Array.from({length:Math.round(1.4/step)+1},(_,index)=>{const lead=Number((.8+index*step).toFixed(3)),avoided=lead>=threshold-1e-8;return {lead,available:true,avoided,collisionTime:avoided?null:4,commandTime:5-lead,effectiveBrakeTime:5-lead,diagnostics:[]};});
const minimum=threshold=>Number.isFinite(threshold)?threshold:null;
const fixture=(full=.8,moderate=full)=>({status:'evaluated',level:'original-grade',baselineCollision:true,requiredLeadTime:minimum(full),options:{...options},trials:series(full),comparison:{model:'dual-braking-v1',deceleration:3,status:'evaluated',baselineCollision:true,requiredLeadTime:minimum(moderate),options:{...options,deceleration:3},trials:series(moderate),diagnostics:[]}});

test('green scores use the moderate minimum lead and preserve the original risk grade',()=>{
 const scores=[];
 for(const threshold of [.8,1.2,1.7,2]){
  const risk=fixture(.8,threshold),before=structuredClone(risk),summary=summarizeBrakingRisk(risk);
  assert.equal(summary.requiredLeadTime,.8);assert.equal(summary.moderateRequiredLeadTime,threshold);assert.equal(summary.extreme,false);assert.equal(summary.scoreVersion,'dual-brake-lead-v1');assert.deepEqual(summary.reference,{min:.8,extreme:2});assert.equal(summary.referenceOutcome.state,'green');assert.equal(summary.label,'双制动均可避碰');assert.equal(summary.level,'low');assert.deepEqual(risk,before);assert.equal(risk.level,'original-grade');scores.push(summary.score);
 }
 assert.deepEqual(scores,[0,16,37,49]);
});

test('orange scores occupy a distinct higher band and follow the full-braking minimum',()=>{
 const scores=[];
 for(const threshold of [.8,1.2,1.7,2]){
  const summary=summarizeBrakingRisk(fixture(threshold,Infinity));scores.push(summary.score);
  assert.equal(summary.referenceOutcome.state,'orange');assert.equal(summary.level,'high');assert.equal(summary.label,'仅全力制动可避碰');assert.equal(summary.moderateRequiredLeadTime,null);assert.equal(summary.extreme,false);
 }
 assert.deepEqual(scores,[50,65,84,95]);
 assert(summarizeBrakingRisk(fixture(2,2)).score<summarizeBrakingRisk(fixture(.8,Infinity)).score);
});

test('recorded paired cells show red, orange and green without changing the raw evidence',()=>{
 const summary=summarizeBrakingRisk(fixture(1.2,1.7));
 assert.deepEqual(summary.trials.map(trial=>trial.state),['red','red','red','red','orange','orange','orange','orange','orange','green','green','green','green','green','green']);
 assert.equal(summary.trials[0].full.collisionTime,4);assert.equal(summary.trials[0].moderate.collisionTime,4);
 assert.equal(summary.trials[4].full.state,'avoided');assert.equal(summary.trials[4].moderate.state,'collision');
 assert.equal(summary.trials[9].full.state,'avoided');assert.equal(summary.trials[9].moderate.state,'avoided');
});

test('failure through two seconds is extreme only within that window and retains later successes',()=>{
 const later=summarizeBrakingRisk(fixture(2.1,2.2));assert.equal(later.score,100);assert.equal(later.level,'extreme');assert.equal(later.requiredLeadTime,2.1);assert.equal(later.moderateRequiredLeadTime,2.2);assert.equal(later.extreme,true);assert(later.reason.includes('2.1 秒可避碰'));assert.equal(later.trials.find(trial=>trial.lead===2.1).state,'orange');assert.equal(later.trials.find(trial=>trial.lead===2.2).state,'green');
 const failed=summarizeBrakingRisk(fixture(Infinity,Infinity));assert.equal(failed.score,100);assert.equal(failed.requiredLeadTime,null);assert(failed.reason.includes('不表示所有更早制动或其他避险行为都无效'));
});

test('no baseline collision is distinct from green and does not fabricate trials or need a legacy comparison',()=>{
 const risk={status:'evaluated',baselineCollision:false,trials:[]},summary=summarizeBrakingRisk(risk);
 assert.equal(summary.score,0);assert.equal(summary.level,'none');assert.deepEqual(summary.trials,[]);assert.equal(summary.requiredLeadTime,null);assert.equal(summary.moderateRequiredLeadTime,null);
 assert.equal(summarizeBrakingRisk({...risk,trials:fixture().trials}).score,null);
 assert.equal(summarizeBrakingRisk({...risk,comparison:{baselineCollision:true,trials:[]}}).score,null);
});

test('legacy full-braking evidence remains visible but never invents moderate success or a new score',()=>{
 const risk=fixture(1.2);delete risk.comparison;
 const summary=summarizeBrakingRisk(risk);assert.equal(summary.score,null);assert(summary.reason.includes('重新评估'));assert.equal(summary.trials.length,15);assert.equal(summary.trials[0].state,'red');assert.equal(summary.trials[4].state,'unknown');assert.equal(summary.trials[4].full.state,'avoided');assert.equal(summary.trials[4].moderate,null);
});

test('incomplete overall assessments, unavailable evidence and mismatched models are unscored',()=>{
 assert.equal(summarizeBrakingRisk(null).score,null);
 assert.equal(summarizeBrakingRisk({...fixture(),status:'inconclusive'}).score,null);
 assert.equal(summarizeBrakingRisk({...fixture(),baselineCollision:null}).score,null);
 for(const mutate of [risk=>risk.comparison.status='inconclusive',risk=>risk.comparison.baselineCollision=false,risk=>risk.comparison.options.reactionTime=.2,risk=>risk.comparison.options.deceleration=4,risk=>risk.comparison.deceleration=4,risk=>delete risk.comparison.options,risk=>risk.comparison.trials[12].commandTime+=.1]){
  const risk=fixture();mutate(risk);assert.equal(summarizeBrakingRisk(risk).score,null);
 }
 for(const change of [{available:false,avoided:null},{available:true,avoided:null},{available:undefined,avoided:true}]){
  const risk=fixture();Object.assign(risk.comparison.trials[4],change);const summary=summarizeBrakingRisk(risk);assert.equal(summary.score,null);assert(['unknown','unavailable'].includes(summary.trials[4].state));
 }
});

test('either non-monotonic series is unscored while individual outcomes remain visible',()=>{
 for(const select of [risk=>risk,risk=>risk.comparison]){
  const risk=fixture();Object.assign(select(risk).trials[8],{avoided:false,collisionTime:3});const summary=summarizeBrakingRisk(risk);assert.equal(summary.score,null);assert.equal(summary.nonMonotonic,true);assert.equal(summary.extreme,false);assert.equal(summary.trials[8].state,select(risk)===risk?'red':'orange');assert.equal(summary.trials[0].state,'green');
  select(risk).diagnostics=['non-monotonic-avoidance-window'];assert.equal(summarizeBrakingRisk(risk).score,null);
 }
});

test('incomplete, coarse or misconfigured scans cannot manufacture a two-second score',()=>{
 for(const select of [risk=>risk,risk=>risk.comparison])for(const mutate of [part=>part.trials.splice(5,1),part=>part.trials.splice(12,1),part=>part.trials=part.trials.filter((_,i)=>i%2===0),part=>part.options.leadMax=1.9,part=>part.options.leadMin=1,part=>part.options.leadStep=.2,part=>part.options.leadStep=null]){
  const risk=fixture(Infinity,Infinity);mutate(select(risk));const summary=summarizeBrakingRisk(risk);assert.equal(summary.score,null);assert.equal(summary.extreme,false);
 }
 const reordered=fixture(1.2,1.7);reordered.trials.reverse();reordered.comparison.trials.reverse();assert.equal(summarizeBrakingRisk(reordered).score,37);
});

test('corrupt identities, contradictory trial states or reported minima never receive scores',()=>{
 for(const select of [risk=>risk,risk=>risk.comparison])for(const mutate of [part=>part.trials.push({...part.trials[0]}),part=>part.trials.push({...part.trials[0],avoided:false}),part=>part.trials[0].lead=NaN,part=>part.trials[0].lead='0.8',part=>part.trials[0].lead=-1,part=>part.trials[0].available=false,part=>part.trials[0].collisionTime=3,part=>part.trials[0].commandTime=Infinity,part=>part.trials[0].effectiveBrakeTime=-1,part=>part.requiredLeadTime=1.5,part=>part.requiredLeadTime=null,part=>part.trials[0].lead=.85,part=>part.trials=null]){
  const risk=fixture();mutate(select(risk));assert.equal(summarizeBrakingRisk(risk).score,null);
 }
 const duplicated=fixture();duplicated.comparison.trials.push({...duplicated.comparison.trials[0]});assert.equal(summarizeBrakingRisk(duplicated).trials[0].state,'unknown');
 const invalidModerate=fixture(Infinity,Infinity);invalidModerate.comparison.trials[0].collisionTime=Infinity;assert.equal(summarizeBrakingRisk(invalidModerate).score,null,'a red full result must not hide corrupt moderate scoring evidence');
});

test('sub-tenth scans retain all configured points in both series',()=>{
 const risk=fixture(1.2,1.7);risk.options.leadStep=.05;risk.comparison.options.leadStep=.05;risk.trials=series(1.2,.05);risk.comparison.trials=series(1.7,.05);assert.equal(summarizeBrakingRisk(risk).score,37);assert.equal(summarizeBrakingRisk(risk).trials.length,29);
 risk.comparison.trials.splice(3,1);assert.equal(summarizeBrakingRisk(risk).score,null,'a gap under 0.1 s still lacks a configured 0.05 s trial');
});

test('merged display uses only observed leads and does not invent a missing counterpart',()=>{
 const risk=fixture(1.2,1.7);risk.trials.splice(4,1);risk.comparison.trials.splice(5,1);const summary=summarizeBrakingRisk(risk);assert.equal(summary.trials.length,15);assert.equal(summary.trials[4].state,'unknown');assert.equal(summary.trials[4].full,null);assert.equal(summary.trials[5].moderate,null);assert.equal(summary.score,null);
 risk.trials=risk.trials.filter(trial=>trial.lead!==1.6);risk.comparison.trials=risk.comparison.trials.filter(trial=>trial.lead!==1.6);assert.equal(summarizeBrakingRisk(risk).trials.some(trial=>trial.lead===1.6),false);
 const tolerant=fixture(1.2,1.7);tolerant.comparison.trials[1].lead+=1e-9;assert.equal(summarizeBrakingRisk(tolerant).trials.length,15);assert.equal(summarizeBrakingRisk(tolerant).score,37);
});

test('dual display times and diagnostics are bounded copies including the reference point',()=>{
 const risk=fixture(1.2,1.7);Object.assign(risk.trials[0],{commandTime:3.2,effectiveBrakeTime:3.5,diagnostics:['first',null,42,'x'.repeat(700),...Array.from({length:10},(_,i)=>`diagnostic-${i}`)]});risk.comparison.trials[0].diagnostics=['moderate'];risk.trials[12].diagnostics=['reference'];
 const before=structuredClone(risk),summary=summarizeBrakingRisk(risk),first=summary.trials[0].full;
 assert.equal(first.collisionTime,4);assert.equal(first.commandTime,3.2);assert.equal(first.effectiveBrakeTime,3.5);assert.equal(first.diagnostics.length,8);assert.equal(first.diagnostics[1].length,512);assert(first.diagnostics.every(item=>typeof item==='string'));assert.deepEqual(risk,before);
 first.diagnostics[0]='changed';summary.trials[0].moderate.diagnostics.push('local-only');summary.referenceOutcome.full.diagnostics[0]='reference-edited';summary.fullTrials[0].diagnostics[0]='series-edited';assert.deepEqual(risk,before);assert.equal(summarizeBrakingRisk(risk).trials[0].full.diagnostics[0],'first');assert.doesNotThrow(()=>JSON.stringify(summary));
});
