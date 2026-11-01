import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectScenarioActions,applyScenarioActionEdit} from '../src/domain/scenario-action-edit.js';
import {parseXml,descendants} from '../src/domain/xml-lite.js';

const speed=value=>`<LongitudinalAction><SpeedAction><SpeedActionDynamics dynamicsShape="step" value="0" dynamicsDimension="time"/><SpeedActionTarget><AbsoluteTargetSpeed value="${value}"/></SpeedActionTarget></SpeedAction></LongitudinalAction>`;
const dynamic='<LaneChangeActionDynamics dynamicsShape="sinusoidal" value="2" dynamicsDimension="time"/>';
const storyActions=[
 ['RelativeSpeed','<LongitudinalAction><SpeedAction><SpeedActionDynamics dynamicsShape="linear" value="1" dynamicsDimension="rate"/><SpeedActionTarget><RelativeTargetSpeed entityRef="Car1" value="1.2" speedTargetValueType="factor" continuous="true"/></SpeedActionTarget></SpeedAction></LongitudinalAction>'],
 ['AbsoluteLane',`<LateralAction><LaneChangeAction targetLaneOffset="0">${dynamic}<LaneChangeTarget><AbsoluteTargetLane value="-2"/></LaneChangeTarget></LaneChangeAction></LateralAction>`],
 ['RelativeLane',`<LateralAction><LaneChangeAction>${dynamic}<LaneChangeTarget><RelativeTargetLane entityRef="Car1" value="1"/></LaneChangeTarget></LaneChangeAction></LateralAction>`],
 ['AbsoluteOffset','<LateralAction><LaneOffsetAction continuous="false"><LaneOffsetActionDynamics dynamicsShape="cubic" maxLateralAcc="2"/><LaneOffsetTarget><AbsoluteTargetLaneOffset value="0.3"/></LaneOffsetTarget></LaneOffsetAction></LateralAction>'],
 ['RelativeOffset','<LateralAction><LaneOffsetAction continuous="true"><LaneOffsetActionDynamics dynamicsShape="linear" maxLateralAcc="1"/><LaneOffsetTarget><RelativeTargetLaneOffset entityRef="Car1" value="0.4"/></LaneOffsetTarget></LaneOffsetAction></LateralAction>'],
 ['Trajectory','<RoutingAction><FollowTrajectoryAction><TrajectoryRef><Trajectory name="T" closed="false"><Shape><Polyline><Vertex time="0"><Position><WorldPosition x="0" y="0"/></Position></Vertex><Vertex time="1"><Position><WorldPosition x="5" y="0"/></Position></Vertex></Polyline></Shape></Trajectory></TrajectoryRef><TimeReference><Timing domainAbsoluteRelative="absolute" scale="1" offset="0"/></TimeReference><TrajectoryFollowingMode followingMode="position"/></FollowTrajectoryAction></RoutingAction>'],
 ['ReadOnly','<VisibilityAction graphics="true" traffic="true" sensors="true"/>']
];
const trigger='<StartTrigger><ConditionGroup><Condition name="begin" delay="0" conditionEdge="rising"><ByValueCondition><SimulationTimeCondition value="5" rule="greaterThan"/></ByValueCondition></Condition></ConditionGroup></StartTrigger>';
function scenario({story=true}={}){return `<?xml version="1.0" encoding="UTF-8"?>
<OpenSCENARIO xmlns:user="urn:example:metadata"><FileHeader revMajor="1" revMinor="2" description="preserve &amp; source"/><ParameterDeclarations><ParameterDeclaration name="Speed" parameterType="double" value="20"/></ParameterDeclarations><CatalogLocations/><RoadNetwork><LogicFile filepath="maps/original.xodr"/></RoadNetwork><Entities>${Array.from({length:5},(_,i)=>`<ScenarioObject name="Car${i+1}"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject>`).join('')}</Entities>
<!-- Keep this comment and unrelated formatting exactly. -->
<Storyboard><Init><Actions>${Array.from({length:5},(_,i)=>`<Private entityRef="Car${i+1}"><PrivateAction><TeleportAction><Position>${i===0?'<LanePosition roadId="7" laneId="-1" s="20" offset="0"/>':`<WorldPosition x="${i*10}" y="0"/>`}</Position></TeleportAction></PrivateAction><PrivateAction>${speed(i===0?'12.5':10+i)}</PrivateAction></Private>`).join('')}</Actions></Init>${story?`<Story name="Story"><Act name="Act"><ManeuverGroup name="Group" maximumExecutionCount="1"><Actors selectTriggeringEntities="false"><EntityRef entityRef="Car2"/></Actors><Maneuver name="M">${storyActions.map(([name,action])=>`<Event name="${name}" priority="overwrite"><Action name="${name}"><PrivateAction>${action}</PrivateAction></Action>${trigger}</Event>`).join('')}</Maneuver></ManeuverGroup></Act></Story>`:''}<StopTrigger><ConditionGroup><Condition name="stop" delay="0" conditionEdge="none"><ByValueCondition><SimulationTimeCondition value="30" rule="greaterThan"/></ByValueCondition></Condition></ConditionGroup></StopTrigger></Storyboard><user:Meta user:value='untouched'>kept</user:Meta></OpenSCENARIO>`;}
const action=(xml,name)=>inspectScenarioActions(xml).actions.find(a=>a.name===name);
const field=(action,label)=>{const found=action.fields.find(f=>f.label===label);assert.ok(found,label);return found;};
const edit=(xml,selected,label,value)=>applyScenarioActionEdit(xml,selected,{values:{[field(selected,label).key]:value}}).xml;

test('Init is a real action source: five participants yield ten editable Teleport and Speed actions',()=>{
 const listed=inspectScenarioActions(scenario({story:false})).actions;assert.equal(listed.length,10);assert.equal(listed.filter(a=>a.type==='TeleportAction').length,5);assert.equal(listed.filter(a=>a.type==='SpeedAction').length,5);assert.equal(new Set(listed.map(a=>a.actor)).size,5);assert.ok(listed.every(a=>a.initial&&!a.readonlyReason&&a.fields.length));assert.ok(listed.every(a=>a.path.includes('Init')));
});

test('Action edits patch only selected source attributes and retain comments, namespaces, paths and unrelated values',()=>{
 const xml=scenario(),selected=inspectScenarioActions(xml).actions.find(a=>a.actor==='Car1'&&a.type==='SpeedAction'),result=edit(xml,selected,'绝对目标速度','19.25');assert.equal(result,xml.replace('AbsoluteTargetSpeed value="12.5"','AbsoluteTargetSpeed value="19.25"'));assert.equal(xml.includes('value="19.25"'),false);assert.ok(result.includes('<!-- Keep this comment'));assert.ok(result.includes("<user:Meta user:value='untouched'>kept</user:Meta>"));
 const world=inspectScenarioActions(xml).actions.find(a=>a.actor==='Car2'&&a.type==='TeleportAction'),moved=edit(xml,world,'世界坐标 X','25');assert.equal(moved,xml.replace('<WorldPosition x="10" y="0"/>','<WorldPosition x="25" y="0"/>'));assert.equal(applyScenarioActionEdit(xml,world,{values:Object.fromEntries(world.fields.map(f=>[f.key,f.value]))}).xml,xml,'Optional absent attributes are not inserted by an unchanged form');
});

test('supported relative speed, lane changes, offsets, World/Lane teleport and trajectory timing expose constrained fields',()=>{
 let xml=scenario(),selected=action(xml,'RelativeSpeed');xml=edit(xml,selected,'相对速度数值','0.9');assert.equal(descendants(parseXml(xml),'RelativeTargetSpeed')[0].attributes.value,'0.9');selected=action(xml,'RelativeSpeed');xml=edit(xml,selected,'参照参与者','Car3');assert.equal(descendants(parseXml(xml),'RelativeTargetSpeed')[0].attributes.entityRef,'Car3');
 for(const [name,label,value,node,attribute]of [['AbsoluteLane','绝对目标车道 ID','-3','AbsoluteTargetLane','value'],['RelativeLane','相对车道变化量','-1','RelativeTargetLane','value'],['AbsoluteOffset','绝对目标车道偏移','0.8','AbsoluteTargetLaneOffset','value'],['RelativeOffset','相对目标偏移','-0.8','RelativeTargetLaneOffset','value'],['Trajectory','时间缩放比例','2','Timing','scale'],['Trajectory','轨迹跟随方式','follow','TrajectoryFollowingMode','followingMode']]){selected=action(xml,name);xml=edit(xml,selected,label,value);assert.equal(descendants(parseXml(xml),node)[0].attributes[attribute],value);}
 const lane=inspectScenarioActions(xml).actions.find(a=>a.actor==='Car1'&&a.type==='TeleportAction');xml=edit(xml,lane,'道路 s 坐标','45');assert.equal(descendants(parseXml(xml),'LanePosition')[0].attributes.s,'45');
});

test('simple Event time edits stay within that Event; compound/entity triggers and unsupported actions remain read-only',()=>{
 const xml=scenario(),selected=action(xml,'RelativeSpeed'),changed=edit(xml,selected,'Event 触发时间（同 Event 动作共用）','8');const times=descendants(parseXml(changed),'SimulationTimeCondition').map(n=>n.attributes.value);assert.equal(times[0],'8');assert.equal(times.at(-1),'30');assert.ok(times.slice(1,-1).every(value=>value==='5'));
 const compound=xml.replace(trigger,trigger.replace('</ConditionGroup>','<Condition name="extra" delay="0" conditionEdge="none"><ByValueCondition><SimulationTimeCondition value="7" rule="greaterThan"/></ByValueCondition></Condition></ConditionGroup>'));assert.equal(action(compound,'RelativeSpeed').fields.some(f=>f.label.includes('Event 触发')),false);
 const unsupported=action(xml,'ReadOnly');assert.ok(unsupported.readonlyReason);assert.equal(unsupported.fields.length,0);assert.throws(()=>applyScenarioActionEdit(xml,unsupported,{values:{}}),/尚未提供/);
});

test('stale fingerprints, unknown fields, unsafe XML and invalid literal values cannot alter the source',()=>{
 const xml=scenario(),selected=action(xml,'RelativeSpeed');assert.throws(()=>applyScenarioActionEdit(xml+'\n',selected,{values:{}}),/源文件已变化/);assert.throws(()=>applyScenarioActionEdit(xml,selected,{values:{'0@unexpected':'1'}}),/未知动作属性/);
 for(const value of ['NaN','Infinity','1;globalThis.compromised=true','${2+2}',''])assert.throws(()=>edit(xml,selected,'相对速度数值',value),/需要|不能为空|范围/);assert.equal(globalThis.compromised,undefined);
 assert.throws(()=>edit(xml,selected,'动态形状','unknown'),/允许选项/);assert.throws(()=>edit(xml,selected,'参照参与者','Missing'),/允许选项/);assert.throws(()=>edit(xml,action(xml,'AbsoluteLane'),'绝对目标车道 ID','1.5'),/整数/);assert.throws(()=>edit(xml,action(xml,'Trajectory'),'时间缩放比例','0'),/范围/);assert.throws(()=>edit(xml,selected,'动态数值（time 秒 / distance 米 / rate m/s²）','-1'),/范围/);
 for(const unsafe of ['<!DOCTYPE OpenSCENARIO>'+xml,xml.replace('<Storyboard>','<Storyboard><CustomCommandAction/>')])assert.throws(()=>inspectScenarioActions(unsafe),/DTD|自定义动作/);
});

test('existing parameter expressions are preserved without evaluation and only declared new references are accepted',()=>{
 const xml=scenario().replace('AbsoluteTargetSpeed value="12.5"',"AbsoluteTargetSpeed value='${$Speed + 1}'"),selected=inspectScenarioActions(xml).actions.find(a=>a.actor==='Car1'&&a.type==='SpeedAction');const values=Object.fromEntries(selected.fields.map(f=>[f.key,f.value]));values[field(selected,'动态形状').key]='linear';const result=applyScenarioActionEdit(xml,selected,{values}).xml;assert.ok(result.includes("AbsoluteTargetSpeed value='${$Speed + 1}'"));assert.equal(globalThis.Speed,undefined);
 const newReference=edit(scenario(),inspectScenarioActions(scenario()).actions.find(a=>a.actor==='Car1'&&a.type==='SpeedAction'),'绝对目标速度','$Speed');assert.ok(newReference.includes('AbsoluteTargetSpeed value="$Speed"'));assert.throws(()=>edit(scenario(),inspectScenarioActions(scenario()).actions.find(a=>a.actor==='Car1'&&a.type==='SpeedAction'),'绝对目标速度','$Missing'),/未声明参数/);
 const supplied={Injected:'10'},listed=inspectScenarioActions(scenario(),{parameters:supplied}),initialSpeed=listed.actions.find(a=>a.actor==='Car1'&&a.type==='SpeedAction');assert.equal(initialSpeed.parameterNames.includes('Injected'),false);assert.throws(()=>applyScenarioActionEdit(scenario(),initialSpeed,{parameters:supplied,values:{[field(initialSpeed,'绝对目标速度').key]:'$Injected'}}),/未声明参数/,'Runtime overrides cannot declare new source parameters');
});

test('catalog actions are listed with source provenance and an explicit read-only ownership boundary',()=>{
 const xml=scenario(),catalogs=[{name:'ManeuverCatalog.xosc',xml:`<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><Catalog name="ManeuverCatalog"><Maneuver name="CatalogCutIn"><Event name="CatalogEvent" priority="overwrite"><Action name="CatalogSpeed"><PrivateAction>${speed('15')}</PrivateAction></Action>${trigger}</Event></Maneuver></Catalog></OpenSCENARIO>`}];
 const listed=inspectScenarioActions(xml,{catalogs}),catalogAction=listed.actions.find(a=>a.name==='CatalogSpeed');assert.equal(catalogAction.sourceKind,'catalog');assert.match(catalogAction.source,/ManeuverCatalog/);assert.match(catalogAction.readonlyReason,/目录动作只读/);assert.deepEqual(catalogAction.fields,[]);assert.throws(()=>applyScenarioActionEdit(xml,catalogAction,{catalogs,values:{}}),/目录动作只读/);
 const inline=listed.actions.find(a=>a.sourceKind==='scenario'&&a.type==='SpeedAction');assert.throws(()=>applyScenarioActionEdit(xml,inline,{catalogs:[{...catalogs[0],xml:catalogs[0].xml+'\n'}],values:{}}),/源文件已变化/);assert.equal(applyScenarioActionEdit(xml,inline,{catalogs,values:{}}).catalogs,catalogs);assert.throws(()=>inspectScenarioActions(xml,{catalogs:[{name:'unsafe',xml:'<!DOCTYPE OpenSCENARIO>'+catalogs[0].xml}]}),/DTD/);
 const referenced=xml.replace('<Maneuver name="M">','<CatalogReference catalogName="ManeuverCatalog" entryName="CatalogCutIn"/><Maneuver name="M">'),reference=inspectScenarioActions(referenced).actions.find(a=>a.type==='CatalogReference');assert.ok(reference);assert.match(reference.readonlyReason,/目录调用只读/);assert.equal(reference.fields.length,0,'A source catalog call is explicit even before its file is loaded');
});


test('negative speed-rate convention stays source scoped while time remains nonnegative',()=>{
 const base=scenario();
 const xml=base.replace('value="1" dynamicsDimension="rate"','value="-5" dynamicsDimension="rate"');
 const a=action(xml,'RelativeSpeed'),f=a.fields.find(f=>f.attribute==='value'&&f.rateConvention);
 assert(f);assert.equal(f.max,0);assert.equal(f.min,undefined);
 const original=action(base,'RelativeSpeed').fields.find(f=>f.attribute==='value'&&f.label.includes('动态'));
 assert.equal(original.min,0);assert.equal(original.max,undefined);
 const timed=inspectScenarioActions(xml).actions.flatMap(a=>a.fields).filter(f=>f.attribute==='value'&&f.unit==='秒');
 assert(timed.length);assert(timed.every(f=>f.min===0));
});
