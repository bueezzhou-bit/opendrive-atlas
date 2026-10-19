import test from 'node:test';
import assert from 'node:assert/strict';
import {parseXml} from '../src/domain/xml-lite.js';
import {prepareScenario} from '../src/domain/scenario-import.js';
import {validateScenarioInitialMap} from '../src/domain/scenario-map-validation.js';

const parameter=(name,value,type='double')=>`<ParameterDeclaration name="${name}" parameterType="${type}" value="${value}"/>`;
const lane=(roadId='0',laneId='-3',s='50')=>`<LanePosition roadId="${roadId}" laneId="${laneId}" s="${s}" offset="0"/>`;
function scene(position,{parameters='',initActions='',later=''}={}){return `<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><ParameterDeclarations>${parameters}</ParameterDeclarations><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject></Entities><Storyboard><Init><Actions>${initActions}<Private entityRef="Ego"><PrivateAction><TeleportAction><Position>${position}</Position></TeleportAction></PrivateAction></Private></Actions></Init><Story>${later}</Story><StopTrigger/></Storyboard></OpenSCENARIO>`;}
const roads=(length=500,sections=[{s:0,lanes:[0,-1,-2,-3]}])=>new Map([['0',{length,sections}]]);

test('initial road, station and lane checks reject a short target map replacing the original source',()=>{
 const root=parseXml(scene(lane()));assert.doesNotThrow(()=>validateScenarioInitialMap(root,roads()));
 assert.throws(()=>validateScenarioInitialMap(root,roads(4.93723)),/s=50.*4\.937/);
 assert.throws(()=>validateScenarioInitialMap(root,roads(500,[{s:0,lanes:[0,-1]}])),/初始车道 -3 不存在/);
 assert.throws(()=>validateScenarioInitialMap(root,new Map()),/初始道路 0 不存在/);
 assert.throws(()=>validateScenarioInitialMap(parseXml(scene(lane('0','-1','-0.01'))),roads()),/s=-0\.01/);
 assert.doesNotThrow(()=>validateScenarioInitialMap(parseXml(scene(lane('0','-1','500'))),roads()),'the exact road end is a valid initial station');
});

test('lane availability is checked at the initial station rather than any section or lane sign',()=>{
 const map=roads(100,[{s:0,lanes:[0,-1,1]},{s:50,lanes:[0,-1,-3]}]);
 assert.doesNotThrow(()=>validateScenarioInitialMap(parseXml(scene(lane('0','1','25'))),map));
 assert.doesNotThrow(()=>validateScenarioInitialMap(parseXml(scene(lane('0','-3','50'))),map));
 assert.throws(()=>validateScenarioInitialMap(parseXml(scene(lane('0','-3','25'))),map),/初始车道 -3/);
 assert.throws(()=>validateScenarioInitialMap(parseXml(scene(lane('0','1','75'))),map),/初始车道 1/);
 assert.doesNotThrow(()=>validateScenarioInitialMap(parseXml(scene('<RoadPosition roadId="0" s="75" t="0"/>')),map),'RoadPosition does not require a lane ID');
});

test('initial coordinate parameters honor alias chains and the values actually prepared for execution',()=>{
 const xml=scene(lane('$road','$lane','$start'),{parameters:parameter('road','0','string')+parameter('lane','-3','int')+parameter('start','50')+parameter('alias','$start','string')});
 assert.throws(()=>validateScenarioInitialMap(parseXml(xml),roads(4.93723)),/s=50/);
 const prepared=prepareScenario(xml,'source.xodr',[],{start:'3.5'});assert.doesNotThrow(()=>validateScenarioInitialMap(parseXml(prepared.xml),roads(4.93723)));
 const alias=xml.replace('s="$start"','s="$alias"');assert.throws(()=>validateScenarioInitialMap(parseXml(alias),roads(4.93723)),/s=50/);
 const later='<Act><ManeuverGroup><Maneuver><Event><Action><GlobalAction><ParameterAction parameterRef="start"><SetAction value="2"/></ParameterAction></GlobalAction></Action></Event></Maneuver></ManeuverGroup></Act>';
 assert.throws(()=>validateScenarioInitialMap(parseXml(scene(lane('0','-1','$start'),{parameters:parameter('start','50'),later})),roads(4.93723)),/s=50/,'a later action does not make the initial value unknown');
});

test('unknown expressions and Init-time parameter actions remain the native engine responsibility',()=>{
 for(const s of ['${25 + 25}','$missing','$cycle']){
  const xml=scene(lane('0','-1',s),{parameters:parameter('cycle','$cycle','string')});assert.doesNotThrow(()=>validateScenarioInitialMap(parseXml(xml),roads(4.93723)));
 }
 assert.doesNotThrow(()=>validateScenarioInitialMap(parseXml(scene(lane('${roadId + 1}','-3','50'))),new Map()),'dynamic road expressions cannot be compared as literal IDs');
 const initActions='<GlobalAction><ParameterAction parameterRef="start"><SetAction value="2"/></ParameterAction></GlobalAction>';
 assert.doesNotThrow(()=>validateScenarioInitialMap(parseXml(scene(lane('0','-1','$start'),{parameters:parameter('start','50'),initActions})),roads(4.93723)));
 const sections=roads(100,[{s:0,lanes:[0,-1]},{s:50,lanes:[0,-1,-3]}]);assert.doesNotThrow(()=>validateScenarioInitialMap(parseXml(scene(lane('0','-3','${dynamicS}'))),sections),'an unresolved station must not select the wrong lane section');
});
