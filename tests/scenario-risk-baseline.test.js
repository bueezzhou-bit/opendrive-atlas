import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareUnbrakedRiskRun,UNBRAKED_BASELINE_MODEL} from '../src/domain/scenario-risk-baseline.js';
import {adaptScenario,sampleScenario} from '../src/domain/scenario-adapt.js';
import {evaluateScenarioRisk} from '../src/domain/scenario-risk.js';
import {brakingReferenceOutcome} from '../src/domain/scenario-braking-comparison.js';
import {projectGeneralizationResults} from '../src/domain/scenario-generalization-snapshot.js';
import {analyzeGeneralization} from '../src/domain/scenario-generalization-analysis.js';
import {evaluateGeneralizationAdmission} from '../src/domain/scenario-generalization-admission.js';
import {buildGeneralizationPackage} from '../src/domain/scenario-generalization-package.js';

const entity=name=>({name,category:'car',center:[0,0,1],dimensions:{length:4,width:2,height:2}});
const route={geometryEdited:true,provenanceMode:'reference-only',distance:240,dense:Array.from({length:241},(_,i)=>({distance:i,position:[200*Math.sin(i/200),0,-200*(1-Math.cos(i/200))],roadId:'r',surfaceRoads:['r'],bank:0}))};
function source({unbraked=false}={}){return {ego:'Ego',ended:true,duration:12,entities:[entity('Ego'),entity('Target')],frames:Array.from({length:241},(_,i)=>{const time=i/20,tau=Math.max(0,Math.min(5,time-1));return {time,states:[{name:'Ego',position:[unbraked?20*time:time<=1?20*time:20+20*tau-2*tau*tau,0,0],heading:0,speed:unbraked||time<=1?20:Math.max(0,20-4*(time-1)),visible:true},{name:'Target',position:[124,0,0],heading:0,speed:0,visible:true}]};})};}
const model={baselineModel:UNBRAKED_BASELINE_MODEL,deceleration:8,reactionTime:.15};

test('source braking cannot hide an unbraked curved-route collision; preview and both scans share its first collision',()=>{
 const input=adaptScenario(source(),route),before=structuredClone(input),prepared=prepareUnbrakedRiskRun(input,{route}),risk=evaluateScenarioRisk(prepared,model),oracle=evaluateScenarioRisk(prepareUnbrakedRiskRun(adaptScenario(source({unbraked:true}),route)),model);
 assert.equal(evaluateScenarioRisk(input).baselineCollision,false);assert.equal(prepared.riskBaseline.status,'prepared');assert.equal(risk.status,'evaluated');assert.equal(risk.baselineCollision,true);
 assert(Math.abs(risk.firstCollisionTime-6)<.002);assert(Math.abs(risk.firstCollisionTime-oracle.firstCollisionTime)<.002);assert.equal(risk.comparison.firstCollisionTime,risk.firstCollisionTime);
 assert.equal(brakingReferenceOutcome(risk).state,'orange');assert.equal(risk.baseline.model,UNBRAKED_BASELINE_MODEL);
 for(const scan of [risk,risk.comparison])for(const trial of scan.trials){assert(Math.abs(trial.commandTime-(risk.firstCollisionTime-trial.lead))<1e-10);assert(Math.abs(trial.effectiveBrakeTime-trial.commandTime-.15)<1e-10);}
 for(const [i,frame]of prepared.frames.entries()){assert.equal(frame.states[0].speed,20);assert.deepEqual(frame.states[1],input.frames[i].states[1]);}
 const preview=sampleScenario(prepared,risk.firstCollisionTime).find(state=>state.name==='Ego');assert.equal(preview.speed,20);assert(Math.abs(preview.distance-120)<.04);assert.deepEqual(input,before);
});

test('launch and acceleration are retained; already nondecreasing trajectories remain exact',()=>{
 const accelerating=source({unbraked:true});for(const frame of accelerating.frames){const t=frame.time,speed=Math.min(20,t*10),distance=t<2?5*t*t:20*t-20;Object.assign(frame.states[0],{speed,position:[distance,0,0]});}
 const prepared=prepareUnbrakedRiskRun(accelerating);assert.equal(prepared.riskBaseline.status,'unchanged');assert.deepEqual(prepared.frames,accelerating.frames);assert.equal(prepared.frames[0].states[0].speed,0);assert.equal(prepared.frames[20].states[0].speed,10);
});

test('unknown route continuation, jumps, reverse and inconsistent speeds cannot become safe or qualified evidence',()=>{
 const input=adaptScenario(source(),route);
 const short={...route,dense:route.dense.slice(0,100),distance:99};
 for(const [run,path]of [[input,undefined],[input,short],[{...input,frames:input.frames.map((frame,i)=>i===40?{...frame,states:frame.states.map(state=>state.name==='Ego'?{...state,jump:true}:state)}:frame)},route]]){
  const prepared=prepareUnbrakedRiskRun(run,{route:path}),risk=evaluateScenarioRisk(prepared,model);assert.equal(prepared.riskBaseline.status,'inconclusive');assert.equal(risk.status,'inconclusive');assert.equal(risk.baselineCollision,null);assert.equal(brakingReferenceOutcome(risk).state,'unknown');assert.equal(risk.trials.length,0);
 }
 for(const change of [state=>state.speed=-1,state=>state.speed=100]){const run=source();change(run.frames[30].states[0]);assert.equal(prepareUnbrakedRiskRun(run,{route}).riskBaseline.status,'inconclusive');}
 assert.equal(evaluateScenarioRisk(input,model).diagnostics[0],'required-unbraked-baseline-missing');
});

test('the earliest collision across targets anchors all trials independently of target order',()=>{
 const input=source({unbraked:true});input.entities.push(entity('Earlier'));for(const frame of input.frames)frame.states.push({name:'Earlier',position:[84,0,0],heading:0,speed:0,visible:true});const risk=evaluateScenarioRisk(prepareUnbrakedRiskRun(input),model);assert(Math.abs(risk.firstCollisionTime-4)<.002);assert.deepEqual(risk.collisions[0].actors,['Ego','Earlier']);assert(risk.trials.every(trial=>Math.abs(trial.commandTime-(risk.firstCollisionTime-trial.lead))<1e-10));
});

test('snapshots preserve compact baseline provenance, separate old models, and admission/export reject missing baseline',async()=>{
 const run=prepareUnbrakedRiskRun(adaptScenario(source(),route),{route}),risk=evaluateScenarioRisk(run,model),entry={id:'new',kind:'danger',status:'adapted',adaptationStatus:'adapted',revision:{source:1,map:1,route:1},sourceRevision:1,mapRevision:1,routeRevision:1,analysisConfig:{version:1,dimensions:[],constraints:[]},provenance:{model:'parameter-sampling-v1',sourceFingerprint:'same',distributions:[{id:'speed',min:10,max:30,distribution:'uniform'}]},values:{speed:20},target:{level:'any',brakingClass:'orange',riskOptions:model},risk,adaptedXml:'<OpenSCENARIO/>'};entry.admission=evaluateGeneralizationAdmission(entry,{run,risk});entry.targetMatched=entry.admission.accepted;assert.equal(entry.targetMatched,true);
 const snapshot=projectGeneralizationResults([entry]);assert.equal(snapshot.entries[0].risk.baseline.model,UNBRAKED_BASELINE_MODEL);assert.equal(snapshot.entries[0].risk.comparison.firstCollisionTime,risk.firstCollisionTime);assert(!JSON.stringify(snapshot).includes('sourceProfile'));assert(!JSON.stringify(snapshot).includes('frames'));
 const legacy=structuredClone(snapshot.entries[0]);legacy.id='old';delete legacy.risk.baseline;assert.equal(analyzeGeneralization({...snapshot,entries:[...snapshot.entries,legacy]}).groups.length,2);
 const missing=structuredClone(risk);delete missing.baseline;assert.equal(evaluateGeneralizationAdmission(entry,{run,risk:missing}).accepted,false);await assert.rejects(buildGeneralizationPackage({entries:[{...entry,risk:missing}],summary:{qualifiedOnly:true}}),/不减速基准/);
});

test('replay station is reconstructed only on a unique aligned route tail',()=>{
 const input=adaptScenario(source(),route),last=input.frames.at(-1).states.find(state=>state.name==='Ego'),expected=last.distance;
 input.adaptation.source='edited-source';delete last.distance;
 const recovered=prepareUnbrakedRiskRun(input,{route});
 assert.equal(recovered.riskBaseline.status,'prepared');
 assert(Math.abs(recovered.riskBaseline.recoveredRouteStation-expected)<.02);
 assert.equal(last.distance,undefined);
 const ambiguous={...route,dense:[...route.dense,...route.dense.map(p=>({...p,distance:p.distance+250}))]};
 assert(prepareUnbrakedRiskRun(input,{route:ambiguous}).riskBaseline.diagnostics.includes('unbraked-route-station-unavailable'));
});

test('recovering a stopped replay tail preserves the original lateral completion test',()=>{
 const input=source();input.adaptation={source:'edited-source'};
 for(const frame of input.frames)frame.states[0].localLateral=.12;
 const straight={dense:Array.from({length:301},(_,i)=>({position:[i,0,0],distance:i,roadId:'r',bank:0}))};
 const result=prepareUnbrakedRiskRun(input,{route:straight});
 assert.equal(result.riskBaseline.status,'prepared');
 assert.equal(input.frames.at(-1).states[0].localLateral,.12);
 const moving=input.frames.filter((f,i,all)=>i===0||f.states[0].position[0]>all[i-1].states[0].position[0]);
 moving.at(-1).states[0].localLateral=.2;
 assert(prepareUnbrakedRiskRun(input,{route:straight}).riskBaseline.diagnostics.includes('unbraked-local-path-incomplete'));
});
