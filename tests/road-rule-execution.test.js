import test from 'node:test';
import assert from 'node:assert/strict';
import {parseXml} from '../src/domain/xml-lite.js';
import {scenarioRuleObservations,scenarioRuleInputProgram} from '../src/domain/scenario-rule-observations.js';
import {bridgeScenarioSignals,signalProgramColor} from '../src/domain/scenario-signals.js';
import {boundSignalStates} from '../src/domain/scenario-signal-binding.js';
import {evaluateRuleExecution} from '../src/domain/road-rule-execution.js';
import {resolveTrafficLight,isCatalogTrafficLight} from '../src/domain/traffic-lights.js';
import {drawRuleConditions} from '../src/web/scenario-rule-preview.js';
const declarations='<ParameterDeclaration name="RuleObservationProfile" parameterType="string" value="rule-template-v1"/><ParameterDeclaration name="RuleState_door" parameterType="string" value="open"/>';
const inputXml=`<OpenSCENARIO><ParameterDeclarations>${declarations}</ParameterDeclarations><Entities><ScenarioObject name="Ego"/></Entities><Storyboard><Story><Act><ManeuverGroup><Maneuver><Event name="CloseDoor"><Action name="SetDoor"><GlobalAction><ParameterAction parameterRef="RuleState_door"><SetAction value="closed"/></ParameterAction></GlobalAction></Action><StartTrigger><ConditionGroup><Condition delay="0" conditionEdge="none"><ByValueCondition><SimulationTimeCondition value="6" rule="greaterOrEqual"/></ByValueCondition></Condition></ConditionGroup></StartTrigger></Event></Maneuver></ManeuverGroup></Act></Story></Storyboard></OpenSCENARIO>`;

test('a fresh trial replay displays observed state changes without requiring packaged presentation metadata',()=>{
 const labels=[],ctx={fillRect(){},measureText(text){return {width:text.length*7};},fillText(text){labels.push(text);}};
 const data={run:{source:{ruleInputs:scenarioRuleInputProgram(parseXml(inputXml))},frames:[{time:0,ruleStates:{RuleState_door:'open'}},{time:6,ruleStates:{RuleState_door:'closed'}}]}};
 drawRuleConditions(ctx,data,p=>p,8,1,300);
 assert(labels.some(s=>s.includes('车门输入：关闭')));assert(!labels.some(s=>s.includes('开启')));
 labels.length=0;data.run.frames=[];drawRuleConditions(ctx,data,p=>p,8,1,300);
 assert.equal(labels.length,0,'a source declaration is not a substitute for an observed runtime state');
});

test('rule state initial values and changes come from explicit XOSC fields without inventing external interface success',()=>{
 const program=scenarioRuleInputProgram(parseXml(inputXml));assert.equal(program.definitions[0].initialValue,'open');
 assert.equal(program.definitions[0].externalInterfaceVerified,false);assert.equal(program.changes[0].value,'closed');assert.equal(program.changes[0].time,6);
 const dynamic=inputXml.replace('<SimulationTimeCondition value="6" rule="greaterOrEqual"/>','<ParameterCondition parameterRef="Trigger" value="yes" rule="equalTo"/>');
 assert.equal(scenarioRuleInputProgram(parseXml(dynamic)).changes[0].time,null);
 assert.equal(scenarioRuleInputProgram(parseXml(dynamic)).changes[0].conditionKnown,false);
 assert.equal(scenarioRuleObservations(parseXml(inputXml.replace('rule-template-v1','ordinary-source'))),null);
 assert.throws(()=>scenarioRuleObservations(parseXml(inputXml.replace('value="open"','value="'+ 'x'.repeat(257)+'"'))),/有界/);
});

test('identical on states retain the colour and lens of each exact single-lamp head',()=>{
 const root=parseXml('<OpenSCENARIO><Storyboard><Init><Actions>'+['G','R'].map(id=>`<GlobalAction><InfrastructureAction><TrafficSignalAction><TrafficSignalStateAction name="${id}" state="on"/></TrafficSignalAction></InfrastructureAction></GlobalAction>`).join('')+'</Actions></Init></Storyboard></OpenSCENARIO>');
 const program=bridgeScenarioSignals(root,[],{},[{id:'G',type:'1000021',country:'OpenDRIVE'},{id:'R',type:'1000023',country:'OpenDRIVE'}]);
 assert.equal(signalProgramColor(program,'G','on').green,true);assert.equal(signalProgramColor(program,'R','on').red,true);
 const run={signalProgram:JSON.parse(JSON.stringify(program)),frames:[]},frame={time:0,signals:{G:'on',R:'on'}};run.frames.push(frame);
 const heads=boundSignalStates(run,frame,[{id:'G',source:'signal:G'},{id:'R',source:'signal:R'}]);assert(heads[0].green&&!heads[0].red);assert(heads[1].red&&!heads[1].green);
 assert.equal(signalProgramColor(program,'__proto__','constructor'),undefined);
 assert.equal(resolveTrafficLight({country:'OpenDRIVE',type:'1000023'}),'lane-cross');
 assert.equal(resolveTrafficLight({country:'OpenDRIVE',type:'1000021'}),'lane-down');
 assert.equal(isCatalogTrafficLight({country:'OpenDRIVE',type:'1000023'}),true);
 assert.notEqual(resolveTrafficLight({country:'CN',type:'1000021'}),'lane-down');
});

function fixture(check){
 const run={ended:true,ruleObservationModel:'native-rule-inputs-v1',entities:[{name:'Ego',dimensions:{length:4.5,width:1.8},center:[1.2,0,0]}],executionEvidence:{termination:'natural-end'},frames:Array.from({length:241},(_,i)=>({time:i*.05,states:[{name:'Ego',position:[7,0,0],sourceRoadId:'1',sourceS:7,sourceLaneId:-1,speed:0}]}))};
 return {xml:'<OpenSCENARIO/>',mapXml:'<OpenDRIVE/>',plan:{id:'test',scope:'selected-reference-subcase',duration:12,checks:[check]},run};
}
test('stopping tests use the native body reference offset and do not pass an overhanging front bumper',()=>{
 const data=fixture({kind:'stop-before-line',roadId:'1',lineS:10});assert(evaluateRuleExecution(data).failed.includes('stop-before-line'));
 for(const f of data.run.frames)f.states[0].sourceS=5.5;
 assert.equal(evaluateRuleExecution(data).passed,true);
 data.run.ended=false;assert(evaluateRuleExecution(data).failed.includes('native-natural-end'));
});
test('railroad metadata alone and absent runtime state tracks cannot satisfy execution checks',()=>{
 const data=fixture({kind:'rail-crossing',roadId:'1',crossS:80});data.mapXml='<OpenDRIVE><road id="1"><railroad/></road></OpenDRIVE>';
 assert(evaluateRuleExecution(data).failed.includes('rail-crossing'));
 data.plan.checks=[{kind:'state',name:'RuleState_door',value:'open',from:0,to:12}];assert(evaluateRuleExecution(data).failed.includes('state'));
 for(const f of data.run.frames)f.ruleStates={RuleState_door:'open'};assert.equal(evaluateRuleExecution(data).passed,true);
});
test('environment acceptance compares the actual declared values instead of only finding an EnvironmentAction tag',()=>{
 const data=fixture({kind:'state',name:'RuleState_door',value:'open',from:0,to:12});for(const f of data.run.frames)f.ruleStates={RuleState_door:'open'};
 data.plan.environments=[{id:'fog',time:0,visibility:30,night:false}];data.xml='<OpenSCENARIO><EnvironmentAction><Environment name="fog"><TimeOfDay dateTime="2026-11-12T12:00:00"/><Weather><Sun illuminance="80000"/><Fog visualRange="10000"/></Weather><RoadCondition frictionScaleFactor="1" wetness="dry"/></Environment></EnvironmentAction></OpenSCENARIO>';
 assert(evaluateRuleExecution(data).failed.includes('environment-input-fog'));
 data.xml=data.xml.replace('visualRange="10000"','visualRange="30"');assert.equal(evaluateRuleExecution(data).passed,true);
});
