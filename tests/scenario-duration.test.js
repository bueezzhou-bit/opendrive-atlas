import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseXml} from '../src/domain/xml-lite.js';
import {inferScenarioDuration} from '../src/domain/scenario-import.js';

const condition=(value,{delay=0,edge='none',rule='greaterThan'}={})=>`<Condition name="end" delay="${delay}" conditionEdge="${edge}"><ByValueCondition><SimulationTimeCondition value="${value}" rule="${rule}"/></ByValueCondition></Condition>`;
const group=(...conditions)=>`<ConditionGroup>${conditions.join('')}</ConditionGroup>`;
const root=(groups,{declarations='',nested='',actions=''}={})=>parseXml(`<OpenSCENARIO><ParameterDeclarations>${declarations}</ParameterDeclarations><Storyboard><Init><Actions>${actions}</Actions></Init><Story><Act>${nested}</Act></Story><StopTrigger>${groups}</StopTrigger></Storyboard></OpenSCENARIO>`);
const parameter=(name,value)=>`<ParameterDeclaration name="${name}" parameterType="double" value="${value}"/>`;

test('scenario duration uses only the global StopTrigger and includes simulation-condition delay',()=>{
 const nested=`<StopTrigger>${group(condition(2))}</StopTrigger>`;
 assert.equal(inferScenarioDuration(root(group(condition(12.5,{delay:1.25,edge:'rising'})),{nested})),13.75);
 assert.equal(inferScenarioDuration(root('',{nested})),null);
 assert.equal(inferScenarioDuration(parseXml('<OpenSCENARIO><Storyboard/></OpenSCENARIO>')),null);
});

test('duration honors persistent AND groups and chooses a guaranteed time-only OR bound',()=>{
 const entity='<Condition delay="0" conditionEdge="none"><ByEntityCondition><EntityCondition><SpeedCondition value="0" rule="lessThan"/></EntityCondition></ByEntityCondition></Condition>';
 assert.equal(inferScenarioDuration(root(group(condition(4,{delay:2}),condition(8,{rule:'greaterOrEqual'})))),8);
 assert.equal(inferScenarioDuration(root(group(condition(4),entity))),null);
 assert.equal(inferScenarioDuration(root(group(condition(4),entity)+group(condition(20),condition(25))+group(condition(9,{delay:.5})))),9.5);
 assert.equal(inferScenarioDuration(root(group(condition(5,{edge:'rising'}),condition(10,{edge:'rising'})))),null);
});

test('duration resolves root parameter overrides and alias chains without evaluating expressions or dynamic values',()=>{
 const declarations=parameter('endTime',12)+parameter('alias','$endTime')+parameter('delay',.75),r=root(group(condition('$alias',{delay:'$delay'})),{declarations});
 assert.equal(inferScenarioDuration(r),12.75);assert.equal(inferScenarioDuration(r,{endTime:'18.5'}),19.25);
 assert.equal(inferScenarioDuration(root(group(condition('$endTime',{delay:'$endTime'})),{declarations})),24);
 assert.equal(inferScenarioDuration(r,{endTime:'$alias'}),null);assert.equal(inferScenarioDuration(r,{endTime:'${12 + 5}'}),null);assert.equal(inferScenarioDuration(r,{endTime:''}),null);
 const actions='<GlobalAction><ParameterAction parameterRef="endTime"><SetAction value="30"/></ParameterAction></GlobalAction>';
 assert.equal(inferScenarioDuration(root(group(condition('$alias')),{declarations,actions})),null);
 const catalog='<ManeuverGroup name="external"><Actors/><CatalogReference catalogName="Actions" entryName="ChangeStopTime"/></ManeuverGroup>';
 assert.equal(inferScenarioDuration(root(group(condition('$alias')),{declarations,nested:catalog})),null,'external maneuvers may change the stop parameter');
 assert.equal(inferScenarioDuration(root(group(condition('$alias'))+group(condition(25)),{declarations,nested:catalog})),25,'literal time-only groups remain valid upper bounds');
 assert.equal(inferScenarioDuration(root(group(condition('$missing')))),null);
});

test('unsupported or indeterminate stop conditions retain manual/default duration instead of truncating real scenes',async()=>{
 for(const options of [{rule:'equalTo'},{rule:'lessThan'},{edge:'falling'},{delay:-1}])assert.equal(inferScenarioDuration(root(group(condition(5,options)))),null);
 for(const value of ['NaN','Infinity','-1',''])assert.equal(inferScenarioDuration(root(group(condition(value)))),null);
 assert.equal(inferScenarioDuration(root(group(condition(0,{rule:'greaterOrEqual',edge:'rising'})))),null);
 assert.equal(inferScenarioDuration(root(group(condition(250)))),250,'keep the source time; the UI must disclose its execution cap');
 const cut=await readFile(new URL('../src/web/assets/scenarios/cut-in/scene.xosc',import.meta.url),'utf8');assert.equal(inferScenarioDuration(parseXml(cut)),null,'cut-in also waits for a completed event and cannot be bounded by its time condition alone');
});
