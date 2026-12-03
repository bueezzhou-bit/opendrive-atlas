import test from 'node:test';
import assert from 'node:assert/strict';
import {assessReferenceBaseline,referenceVehicleGroup,referenceBaselineAdmission,referenceAttachedVehicleNames} from '../src/domain/scenario-reference-classification.js';
import {applySceneTagClassification} from '../src/domain/scenario-labels.js';
const xml='<OpenSCENARIO><Entities><ScenarioObject name="Ego"><Vehicle name="tractor"><Trailer><Trailer name="attached"><Vehicle name="trailer"/></Trailer></Trailer></Vehicle></ScenarioObject></Entities></OpenSCENARIO>';
const entity=(name,model=name)=>({name,model,category:'car',dimensions:{length:4,width:2,height:2},center:[0,0,0]});
const frame=(time,names)=>({time,states:names.map((name,i)=>({name,position:[time*5-i*2,0,0],heading:0,speed:5,visible:true}))});
const compound=()=>({ego:'Ego',ended:true,duration:3,entities:[entity('Ego','tractor'),entity('Ego+','trailer')],frames:Array.from({length:61},(_,i)=>frame(i*.05,['Ego','Ego+']))});
test('declared attached bodies are checked independently against external targets, without treating own joint overlap as a crash',()=>{
 const run=compound(),before=structuredClone(run),assessment=assessReferenceBaseline({xml,run,ego:'Ego'});assert.deepEqual(assessment.vehicleGroup.members,['Ego','Ego+']);assert.equal(assessment.bodyProfiles.length,2);assert.equal(assessment.kind,'nominal');assert(assessment.accepted);assert.deepEqual(run,before);assert.equal(referenceBaselineAdmission(assessment,'danger').accepted,false);
});
test('a plus suffix or mismatched model alone cannot justify excluding another vehicle',()=>{
 const run=compound();run.entities[1].model='unrelated';assert.deepEqual(referenceVehicleGroup(xml,[],run,'Ego').members,['Ego']);assert.equal(assessReferenceBaseline({xml,run,ego:'Ego'}).kind,null);
 const explicit=xml.replace('</Entities>','<ScenarioObject name="Ego+"><Vehicle name="trailer"/></ScenarioObject></Entities>');assert.deepEqual(referenceVehicleGroup(explicit,[],compound(),'Ego').members,['Ego']);
});

test('passive-body geometry exclusions require declaration and native model proof for every independent towing group',()=>{
 const source=xml.replace('</Entities>','<ScenarioObject name="Truck"><Vehicle name="truck"><Trailer><Trailer><Vehicle name="cargo"/></Trailer></Trailer></Vehicle></ScenarioObject></Entities>'),run=compound();
 run.entities.push(entity('Truck','truck'),entity('Truck+','cargo'),entity('Unrelated+','cargo'));
 assert.deepEqual(new Set(referenceAttachedVehicleNames(source,[],run)),new Set(['Ego+','Truck+']));
 run.entities.find(e=>e.name==='Truck+').model='unrelated';assert.deepEqual(referenceAttachedVehicleNames(source,[],run),['Ego+']);
});
test('verified ego components retain raw motion but do not receive independent environmental-vehicle assertions',()=>{
 const document={actors:[{id:'Ego',role:'ego',category:'car',actor_scope:'ego_vehicle'},{id:'Ego+',role:'other',category:'truck',actor_scope:'traffic_participant',speed_mps:{min:1,max:2}}],tags:[{source_row:823,scope:{actor_id:'Ego+'}},{source_row:513,scope:{actor_id:'Ego'}}],functions:{confirmed:[]},observations:{},taxonomy_coverage:{}};applySceneTagClassification(document,{model:'fixed-authored-reference-dual-braking-v1',vehicleGroup:{members:['Ego','Ego+'],links:[{from:'Ego',to:'Ego+',evidence:'Declared inline trailer confirmed against native model'}]}});assert.equal(document.actors[1].actor_scope,'ego_vehicle_component');assert.deepEqual(document.actors[1].speed_mps,{min:1,max:2});assert.equal(document.actors[1].category,'truck');assert(!document.tags.some(t=>t.source_row===823));assert(document.tags.some(t=>t.source_row===513));
});
test('a confirmed danger can be scoped after final visibility activation without asserting that the earlier hidden phase was safe',()=>{
 const run={ego:'Ego',ended:true,duration:8,entities:[entity('Ego'),entity('NPC')],frames:Array.from({length:161},(_,i)=>({time:i*.05,states:[{name:'Ego',position:[i,0,0],heading:0,speed:20,visible:true},{name:'NPC',position:[90,0,0],heading:0,speed:0,visible:i>=6}]}))};const a=assessReferenceBaseline({xml:'<OpenSCENARIO><Entities/></OpenSCENARIO>',run,ego:'Ego'});assert.equal(a.kind,'danger');assert(a.window.start>=.3);assert.equal(a.window.end,8);assert(a.scope.includes('reference'));assert.equal(run.frames[0].states[1].visible,false);
});
