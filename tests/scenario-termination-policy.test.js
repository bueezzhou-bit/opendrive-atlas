import test from 'node:test';
import assert from 'node:assert/strict';
import {parseXml} from '../src/domain/xml-lite.js';
import {scenarioStopTrigger,scenarioTerminationPlan} from '../src/domain/scenario-termination-policy.js';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createProjectStore} from '../src/server/atlas-project-store.js';
import {createTaskService} from '../src/server/atlas-task-service.js';

const root=stop=>parseXml('<OpenSCENARIO><ParameterDeclarations><ParameterDeclaration name="End" value="75"/></ParameterDeclarations><Storyboard><Story><Act><StopTrigger><ConditionGroup><Condition><ByValueCondition><SimulationTimeCondition value="2" rule="greaterThan"/></ByValueCondition></Condition></ConditionGroup></StopTrigger></Act></Story>'+stop+'</Storyboard></OpenSCENARIO>');
const timed=value=>'<StopTrigger><ConditionGroup><Condition delay="0" conditionEdge="rising"><ByValueCondition><SimulationTimeCondition value="'+value+'" rule="greaterThan"/></ByValueCondition></Condition></ConditionGroup></StopTrigger>';

test('global XOSC time stop wins over a shorter configured fallback and retains parameter overrides',()=>{
 const plan=scenarioTerminationPlan(root(timed('$End')),{parameters:{End:90},fallbackDuration:5});
 assert.equal(plan.source,'stop-trigger');assert.equal(plan.duration,90.02);assert.equal(plan.stopTrigger.fixedDuration,90);
});

test('dynamic global stops receive the resource window even without early action progress',()=>{
 const stop='<StopTrigger><ConditionGroup><Condition><ByValueCondition><StoryboardElementStateCondition storyboardElementRef="LateAction" storyboardElementType="action" state="endTransition"/></ByValueCondition></Condition></ConditionGroup></StopTrigger>';
 const plan=scenarioTerminationPlan(root(stop),{fallbackDuration:3});
 assert.equal(plan.duration,180);assert.equal(plan.source,'stop-trigger');assert.equal(plan.stopTrigger.fixedDuration,null);
});

test('absent and empty global stops use the configured window while Act stops do not override it',()=>{
 for(const stop of ['', '<StopTrigger/>','<StopTrigger><ConditionGroup/></StopTrigger>']){
  assert.equal(scenarioStopTrigger(root(stop)).present,false);
  const plan=scenarioTerminationPlan(root(stop),{fallbackDuration:120});assert.equal(plan.source,'configured-limit');assert.equal(plan.duration,120);
 }
});

test('known stops beyond native capacity fail explicitly rather than using a shorter fallback',()=>{
 assert.throws(()=>scenarioTerminationPlan(root(timed('240')),{fallbackDuration:30}),/超过当前.*未按备用时长提前截断/);
 assert.throws(()=>scenarioTerminationPlan(root(''),{fallbackDuration:0}),/无StopTrigger/);
 assert.throws(()=>scenarioTerminationPlan(root(''),{maxDuration:Infinity}),/资源上限/);
});

test('durable execution forwards StopTrigger-first policy while historical contexts retain their original manual ceiling',async()=>{
 for(const [stop,policy,expected,termination]of [[timed('65'),'xosc-first-v1',65.02,'stop-trigger'],['<StopTrigger/>','xosc-first-v1',5,'configured-limit'],[timed('65'),undefined,5,undefined]]){
  const directory=await mkdtemp(path.join(tmpdir(),'atlas-stop-policy-')),store=createProjectStore(directory);let service,captured;
  try{
   const xml='<OpenSCENARIO><FileHeader revMajor="1"/><Entities><ScenarioObject name="Ego"><Vehicle vehicleCategory="car"/></ScenarioObject></Entities><Storyboard>'+stop+'</Storyboard></OpenSCENARIO>';
   const context={id:'context',template:{id:'template',title:'Stop policy'},sourceMap:new File(['map'],'source.xodr'),targetMap:new File(['map'],'target.xodr'),executionSettings:{stopPolicy:policy,manualDuration:true,duration:5}};
   const asset={id:'item',kind:'nominal',templateId:'template',contextId:'context',entry:{xml},analysisRow:{}},contextRef=await store.artifact(context),assetRef=await store.artifact(asset);
   const version=await store.saveVersion({state:await store.encode({library:{templates:[],contexts:[],assets:[]}})});
   const scenarios={capacity:()=>({maxConcurrency:1}),upload:async()=>({token:'map'}),compile:async request=>{const chunks=[];for await(const chunk of request)chunks.push(chunk);captured=JSON.parse(Buffer.concat(chunks).toString());return {};}};
   service=createTaskService(store,scenarios,{stageWorker:async action=>{
    if(action==='plan-recovery')return {items:[{id:'item',kind:'nominal',asset:assetRef,context:contextRef}]};
    if(action==='adapt')return store.artifact({});
    if(action==='assess')return {qualified:true,artifact:assetRef};
    throw Error(action);
   }});
   const job=await service.create({type:'recovery',...version});let settled=false;
   for(let n=0;n<200;n++){const state=await service.get(job.id);if(state.error)throw Error(state.error);if(state.resultVersionId&&!state.resultPublishing){settled=true;break;}await new Promise(r=>setTimeout(r,10));}
   assert(settled);assert.equal(captured.duration,expected);assert.equal(captured.terminationPolicy,termination);
  }finally{await service?.close();await rm(directory,{recursive:true,force:true});}
 }
});
