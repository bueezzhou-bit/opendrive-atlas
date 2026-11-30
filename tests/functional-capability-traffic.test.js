import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {buildCapabilityInputs} from '../scripts/build-functional-capability-inputs.mjs';
import {parseXml,child,children,descendants} from '../src/domain/xml-lite.js';
import framework from '../src/domain/data/functional-framework.json' with {type:'json'};

test('traffic inputs retain authored functional states and the already accepted physical template unchanged',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'atlas-capability-traffic-'));
 assert.equal(path.dirname(path.resolve(root)),path.resolve(tmpdir()));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const {writeFile}=await import('node:fs/promises');
 const checklist={catalogueVersion:framework.version,rows:framework.units.flatMap(unit=>unit.capabilities.map(c=>({...c,unitId:unit.id,inputExamples:[]})))};
 const file=path.join(root,'checklist.json');await writeFile(file,JSON.stringify(checklist));
 const stage=path.join(root,'stage');await buildCapabilityInputs(stage,file,{trafficInterference:true});
 const index=JSON.parse(await readFile(path.join(stage,'index.json'),'utf8'));
 const existing=new URL('../src/web/assets/scenario-library/functional-capabilities/',import.meta.url);
 for(const entry of index.entries){
  const id=entry.standardCaseId;
  if(id==='FC-002-006'){
   for(const name of ['scene.xosc','map.xodr','FunctionalActors.xosc'])assert.equal(await readFile(path.join(stage,id,name),'utf8'),await readFile(new URL(id+'/'+name,existing),'utf8'));
   continue;
  }
  const before=parseXml(await readFile(new URL(id+'/scene.xosc',existing),'utf8')),after=parseXml(await readFile(path.join(stage,id,'scene.xosc'),'utf8'));
  const states=root=>children(child(root,'ParameterDeclarations'),'ParameterDeclaration').filter(n=>n.attributes.name.startsWith('RuleState_')).map(n=>n.attributes);
  assert.deepEqual(states(after),states(before),id+' must retain the original functional input values');
  assert(descendants(after,'ScenarioObject').some(n=>n.attributes.name===entry.trafficInterference.actor));
  const plan=JSON.parse(await readFile(path.join(stage,id,'execution-plan.json'),'utf8'));
  assert.equal(plan.trafficInterference.originalStateInputsRetained,true);
  assert.deepEqual(plan.generalization.dimensions.map(d=>d.id),['parameter:SpeedFactor','parameter:InputOnset','parameter:ObstacleDistance']);
  const route=JSON.parse(await readFile(path.join(stage,id,'route.json'),'utf8'));
  assert(route.distance>1700);assert(route.segments.length);assert(route.waypoints.length>=2);
  assert(route.dense.every((p,i)=>p.position.every(Number.isFinite)&&(!i||p.distance>=route.dense[i-1].distance)));
 }
});

test('vehicle-light capability inputs contain executable beam transitions, oncoming traffic and matching weather',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'atlas-capability-lights-'));assert.equal(path.dirname(path.resolve(root)),path.resolve(tmpdir()));t.after(()=>rm(root,{recursive:true,force:true}));
 const {writeFile}=await import('node:fs/promises'),checklist={catalogueVersion:framework.version,rows:framework.units.flatMap(unit=>unit.capabilities.map(c=>({...c,unitId:unit.id,inputExamples:[]})))};
 const file=path.join(root,'checklist.json');await writeFile(file,JSON.stringify(checklist));const stage=path.join(root,'stage');await buildCapabilityInputs(stage,file,{trafficInterference:true,unitNumbers:[37]});
 const index=JSON.parse(await readFile(path.join(stage,'index.json'),'utf8'));assert.equal(index.entries.length,5);
 for(const entry of index.entries){const id=entry.standardCaseId,xml=parseXml(await readFile(path.join(stage,id,'scene.xosc'),'utf8')),plan=JSON.parse(await readFile(path.join(stage,id,'execution-plan.json'),'utf8'));
  assert(descendants(xml,'LightStateAction').length>=2);assert(plan.localStates.RuleState_lightingDemand.length>=2);
  if(id==='FC-037-004'){
   assert.equal(descendants(xml,'TimeOfDay')[0].attributes.dateTime,'2026-06-01T21:00:00');assert(descendants(xml,'ScenarioObject').some(n=>n.attributes.name==='NightOncoming'));
   assert.deepEqual(plan.localStates.RuleState_light.slice(-2),[{time:9,value:'highBeam'},{time:13,value:'lowBeam'}]);
   assert.deepEqual(plan.lightSequence.map(s=>[s.time,s.type,s.mode]),[[9,'lowBeam','off'],[9,'highBeam','on'],[13,'highBeam','off'],[13,'lowBeam','on']]);
   const fields=descendants(xml,'ParameterAction').filter(n=>n.attributes.parameterRef==='RuleState_light').map(n=>child(n,'SetAction').attributes.value);assert.deepEqual(fields,['lowBeam','highBeam','lowBeam']);
  }
  if(id==='FC-037-005')assert.equal(descendants(xml,'Fog')[0].attributes.visualRange,'60');
 }
});

test('local message capabilities retain structured XOSC definitions, real actor references and moving lead geometry',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'atlas-capability-messages-'));assert.equal(path.dirname(path.resolve(root)),path.resolve(tmpdir()));t.after(()=>rm(root,{recursive:true,force:true}));
 const {writeFile}=await import('node:fs/promises'),checklist={catalogueVersion:framework.version,rows:framework.units.flatMap(unit=>unit.capabilities.map(c=>({...c,unitId:unit.id,inputExamples:[]})))};
 const file=path.join(root,'checklist.json');await writeFile(file,JSON.stringify(checklist));const stage=path.join(root,'stage');await buildCapabilityInputs(stage,file,{trafficInterference:true,unitNumbers:[38,39,40]});
 const index=JSON.parse(await readFile(path.join(stage,'index.json'),'utf8'));assert.equal(index.entries.length,12);
 for(const entry of index.entries){const id=entry.standardCaseId,xml=parseXml(await readFile(path.join(stage,id,'scene.xosc'),'utf8')),plan=JSON.parse(await readFile(path.join(stage,id,'execution-plan.json'),'utf8')),parameters=children(child(xml,'ParameterDeclarations'),'ParameterDeclaration');
  const definition=JSON.parse(parameters.find(p=>p.attributes.name==='FunctionalMessageDefinition').attributes.value);assert.equal(definition.transport,'local-engineering-input');assert.equal(definition.realInterfaceVerified,false);assert.equal(definition.capability,entry.functional.capability);
  const payload=plan.localStates.RuleState_messagePayload.at(-1).value;assert(payload.length<=256);assert.equal(JSON.parse(payload).definition,'FunctionalMessageDefinition');
  const actors=descendants(xml,'ScenarioObject').map(n=>n.attributes.name);for(const name of [definition.actor,definition.object,definition.occluder,definition.leader,...definition.members??[]].filter(Boolean))assert(actors.includes(name),id+': '+name);
  if(id.startsWith('FC-039')){assert.equal(plan.trafficInterference.type,'braking-lead-vehicle');assert(!actors.includes('StaticObstacle'));assert.equal(parameters.find(p=>p.attributes.name==='ObstacleDistance').attributes.value,'80');const group=descendants(xml,'ManeuverGroup').find(g=>descendants(g,'EntityRef').some(e=>e.attributes.entityRef==='MessageLead'));const xs=descendants(group,'WorldPosition').map(p=>p.attributes.x);assert(new Set(xs).size>20,'Lead trajectory must not collapse into a stationary actor');assert(xs.every(x=>x.includes('$ObstacleDistance')));}
 }
});

test('disable engineering examples keep requests before braking and disable states after the reference stop',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'atlas-capability-risk-'));assert.equal(path.dirname(path.resolve(root)),path.resolve(tmpdir()));t.after(()=>rm(root,{recursive:true,force:true}));
 const {writeFile}=await import('node:fs/promises'),checklist={catalogueVersion:framework.version,rows:framework.units.flatMap(unit=>unit.capabilities.map(c=>({...c,unitId:unit.id,inputExamples:[]})))};
 const file=path.join(root,'checklist.json');await writeFile(file,JSON.stringify(checklist));const stage=path.join(root,'stage');await buildCapabilityInputs(stage,file,{trafficInterference:true,unitNumbers:[25,26,28]});
 const index=JSON.parse(await readFile(path.join(stage,'index.json'),'utf8'));assert.equal(index.entries.length,5);
 for(const entry of index.entries){const id=entry.standardCaseId,plan=JSON.parse(await readFile(path.join(stage,id,'execution-plan.json'),'utf8'));const onset=plan.generalization.dimensions.find(d=>d.id==='parameter:InputOnset');assert.equal(onset.max,5);
  if(!id.startsWith('FC-028'))continue;
  assert.equal(onset.min,4);assert.equal(plan.disableDefinition.pendingConfirmation,true);assert.deepEqual(plan.localStates.RuleState_violationCount.map(s=>s.value),['0','1','2','3']);
  if(plan.safeDisableTime){assert(plan.safeDisableTime>9.8);assert.equal(plan.localStates.RuleState_systemAvailability.find(s=>s.value==='disabled-local').time,plan.safeDisableTime);assert(plan.synchronizedTimes.includes(plan.safeDisableTime));}
  if(id==='FC-028-003')assert(plan.localStates.RuleState_transitionStage.at(-1).time-plan.localStates.RuleState_transitionStage.at(-2).time>=.5);
 }
});
