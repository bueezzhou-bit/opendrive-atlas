import test from 'node:test';
import assert from 'node:assert/strict';
import {exportAdaptedScenario} from '../src/domain/scenario-export.js';
import {retainScenarioReplayInputs,replayEnvironmentInputs} from '../src/domain/scenario-replay-inputs.js';
import {parseXml,child,descendants} from '../src/domain/xml-lite.js';

const actor={name:'Ego',category:'car',model:'car',dimensions:{length:4,width:2,height:1.5}};
test('configured native tail lights export as OpenSCENARIO 1.4 without inventing an older alias',()=>{
 const value=run();for(const frame of value.frames)frame.states[0].lights={tailLights:{mode:1,emitting:true}};
 const root=parseXml(exportAdaptedScenario(value,'map.xodr'));assert.equal(child(root,'FileHeader').attributes.revMinor,'4');assert(descendants(root,'VehicleLight').some(n=>n.attributes.vehicleLightType==='tailLights'));
 for(const frame of value.frames)frame.states[0].lights={tailLights:{mode:3,emitting:false}};
 const untouched=parseXml(exportAdaptedScenario(value,'map.xodr'));assert.equal(child(untouched,'FileHeader').attributes.revMinor,'2');assert.equal(descendants(untouched,'VehicleLight').length,0);
});
const source='<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><ParameterDeclarations><ParameterDeclaration name="SpeedFactor" parameterType="double" value="1"/><ParameterDeclaration name="FunctionalDisableDefinition" parameterType="string" value="engineering-example"/><ParameterDeclaration name="RuleState_disable" parameterType="string" value="enabled"/></ParameterDeclarations><Storyboard><Init><Actions><GlobalAction><EnvironmentAction><Environment name="Night"><TimeOfDay animation="false" dateTime="2026-11-16T22:00:00"/><Weather cloudState="free"><Fog visualRange="60"/></Weather></Environment></EnvironmentAction></GlobalAction></Actions></Init><Story name="Functional"><Act name="Inputs"><ManeuverGroup name="Inputs"><Actors selectTriggeringEntities="false"/><Maneuver name="Inputs"><Event name="Disable"><Action name="Set"><GlobalAction><ParameterAction parameterRef="RuleState_disable"><SetAction value="disabled"/></ParameterAction></GlobalAction></Action></Event></Maneuver></ManeuverGroup></Act></Story><StopTrigger/></Storyboard></OpenSCENARIO>';
function run(){return {duration:2,entities:[actor],bindings:[],frames:[0,.5,1,1.5,2].map(time=>({time,ruleStates:{RuleState_disable:time>=1?'disabled':'enabled'},states:[{name:'Ego',position:[time*10,0,0],heading:0,speed:10,visible:true,lights:{highBeam:{mode:time>=1?1:3,emitting:time>=1}}}]})),executionEvidence:{elements:[{kind:7,path:'Functional/Inputs/Inputs/Inputs/Disable/Set',time:.99,started:true,completed:true}]}};}

test('execution exports retain local input transitions, environmental input and engineering definitions',()=>{
 const original=run(),snapshot=structuredClone(original),xml=exportAdaptedScenario(original,'map.xodr',{sourceXml:source,parameters:{SpeedFactor:2}}),root=parseXml(xml),params=descendants(child(root,'ParameterDeclarations'),'ParameterDeclaration');
 assert.deepEqual(original,snapshot);assert.equal(descendants(root,'EnvironmentAction').length,1);assert.equal(descendants(root,'Fog')[0].attributes.visualRange,'60');assert.equal(descendants(root,'TimeOfDay')[0].attributes.dateTime,'2026-11-16T22:00:00');
 assert.equal(params.find(p=>p.attributes.name==='FunctionalDisableDefinition').attributes.value,'engineering-example');assert(!params.some(p=>p.attributes.name==='SpeedFactor'));
 const provenance=JSON.parse(params.find(p=>p.attributes.name==='AtlasReplaySourceParameters').attributes.value);assert.equal(provenance.find(p=>p.name==='SpeedFactor').value,'2');
 const event=descendants(root,'Event').find(n=>descendants(n,'ParameterAction').length);assert.equal(descendants(event,'SetAction')[0].attributes.value,'disabled');assert.equal(Number(descendants(event,'SimulationTimeCondition')[0].attributes.value),.989999);
 assert.equal(Number(descendants(child(child(root,'Storyboard'),'Init'),'AbsoluteTargetSpeed')[0].attributes.value),10);
 const environment=replayEnvironmentInputs(retainScenarioReplayInputs(original,source));assert.equal(environment[0].night,true);assert.equal(environment[0].visibility,60);assert.equal(environment[0].fog,true);
});

test('unconfigured native light mode remains unconfigured until a recorded command',()=>{
 const root=parseXml(exportAdaptedScenario(run(),'map.xodr',{sourceXml:source})),init=child(child(root,'Storyboard'),'Init');assert.equal(descendants(init,'LightStateAction').length,0);
 assert.equal(descendants(root,'LightStateAction').length,1);assert.equal(descendants(root,'LightState')[0].attributes.mode,'on');
 const invalid=run();invalid.frames.at(-1).states[0].lights.highBeam={mode:3,emitting:false};assert.throws(()=>exportAdaptedScenario(invalid,'map.xodr'),/未配置/);
});

test('input retention uses actual parameters, explicit overrides and stable re-export provenance',()=>{
 const native=run();native.source={parameters:[{name:'SpeedFactor',value:'1.5'}]};assert.equal(retainScenarioReplayInputs(native,source).replayInputs.parameters[0].value,'1.5');
 const retained=retainScenarioReplayInputs(native,source,{SpeedFactor:2}),first=exportAdaptedScenario(retained,'map.xodr'),second=exportAdaptedScenario(retained,'map.xodr',{sourceXml:first});
 const provenance=xml=>descendants(child(parseXml(xml),'ParameterDeclarations'),'ParameterDeclaration').find(p=>p.attributes.name==='AtlasReplaySourceParameters').attributes.value;assert.equal(provenance(first),provenance(second));
 const missing=run();missing.frames.forEach(f=>delete f.ruleStates);missing.source={ruleInputs:{definitions:[{}]}};assert.throws(()=>exportAdaptedScenario(missing,'map.xodr'),/观察证据/);
 assert.throws(()=>retainScenarioReplayInputs(native,'<!DOCTYPE OpenSCENARIO><OpenSCENARIO/>'),/安全/);
});

test('actors first observed later stay hidden until their recorded appearance',()=>{
 const saved=run();saved.entities.push({...actor,name:'Traffic'});for(const frame of saved.frames)if(frame.time>=1)frame.states.push({...frame.states[0],name:'Traffic'});
 const root=parseXml(exportAdaptedScenario(saved,'map.xodr')),initial=descendants(child(child(root,'Storyboard'),'Init'),'Private').find(n=>n.attributes.entityRef==='Traffic');
 assert.equal(descendants(initial,'VisibilityAction')[0].attributes.graphics,'false');
 const group=descendants(root,'ManeuverGroup').find(n=>descendants(n,'EntityRef').some(r=>r.attributes.entityRef==='Traffic')),appearance=descendants(group,'Event').find(n=>descendants(n,'VisibilityAction').some(a=>a.attributes.graphics==='true'));
 assert.equal(Number(descendants(appearance,'SimulationTimeCondition')[0].attributes.value),1);
});

test('counterfactual motion is explicitly identified without changing source states or trajectories',()=>{
 const native=run();native.riskBaseline={model:'unbraked-route-v1',changed:true};const original=structuredClone(native),xml=exportAdaptedScenario(native,'map.xodr',{sourceXml:source}),root=parseXml(xml),role=descendants(child(root,'ParameterDeclarations'),'ParameterDeclaration').find(p=>p.attributes.name==='AtlasReplayMotionRole');
 assert.equal(role.attributes.value,'unbraked-risk-counterfactual');assert.match(child(root,'FileHeader').attributes.description,/motion unbraked-risk-counterfactual/);assert.deepEqual(native,original);
 const second=parseXml(exportAdaptedScenario({...native,riskBaseline:undefined},'map.xodr',{sourceXml:xml}));assert.equal(descendants(child(second,'ParameterDeclarations'),'ParameterDeclaration').find(p=>p.attributes.name==='AtlasReplayMotionRole').attributes.value,'unbraked-risk-counterfactual');
});
