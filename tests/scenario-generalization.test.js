import test from 'node:test';
import assert from 'node:assert/strict';
import {generalizationDimensions,generateScenarioVariants,recommendNominalSampleCount,generatePlannedNominalVariants} from '../src/domain/scenario-generalization.js';
import {parseXml,descendants} from '../src/domain/xml-lite.js';

const speed=value=>`<LongitudinalAction><SpeedAction><SpeedActionDynamics dynamicsShape="linear" value="$Delay" dynamicsDimension="time"/><SpeedActionTarget><AbsoluteTargetSpeed value="${value}"/></SpeedActionTarget></SpeedAction></LongitudinalAction>`;
const trigger='<StartTrigger><ConditionGroup><Condition name="begin" delay="0" conditionEdge="none"><ByValueCondition><SimulationTimeCondition value="3" rule="greaterOrEqual"/></ByValueCondition></Condition></ConditionGroup></StartTrigger>';
function scene(){return `<?xml version="1.0"?><OpenSCENARIO xmlns:meta="urn:metadata"><FileHeader revMajor="1" revMinor="2"/><!-- Keep source notes. --><ParameterDeclarations><ParameterDeclaration name="Speed" parameterType="double" value="20"><ConstraintGroup><ValueConstraint rule="greaterThan" value="0"/><ValueConstraint rule="lessThan" value="40"/></ConstraintGroup></ParameterDeclaration><ParameterDeclaration name="Delay" parameterType="double" value="1"/><ParameterDeclaration name="Count" parameterType="int" value="2"/><ParameterDeclaration name="Alias" parameterType="double" value="$Speed"/><ParameterDeclaration name="Note" parameterType="string" value="original"/><ParameterDeclaration name="Expression" parameterType="double" value="&#36;{1+2}"/></ParameterDeclarations><CatalogLocations/><RoadNetwork><LogicFile filepath="C:/never-read/original.xodr"/></RoadNetwork><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject><ScenarioObject name="Target"><Vehicle name="target" vehicleCategory="car"/></ScenarioObject></Entities><Storyboard><Init><Actions><Private entityRef="Ego"><PrivateAction>${speed('$Alias')}</PrivateAction></Private><Private entityRef="Target"><PrivateAction>${speed('15')}</PrivateAction></Private></Actions></Init><Story name="Story"><Act name="Act"><ManeuverGroup name="Group"><Actors selectTriggeringEntities="false"><EntityRef entityRef="Target"/></Actors><Maneuver name="M"><Event name="Start" priority="parallel"><Action name="Lane"><PrivateAction><LateralAction><LaneChangeAction><LaneChangeActionDynamics value="2" dynamicsShape="linear" dynamicsDimension="time"/><LaneChangeTarget><RelativeTargetLane value="$Count" entityRef="Ego"/></LaneChangeTarget></LaneChangeAction></LateralAction></PrivateAction></Action><Action name="Second"><PrivateAction>${speed('12')}</PrivateAction></Action>${trigger}</Event></Maneuver><Maneuver name="Local"><ParameterDeclarations><ParameterDeclaration name="Speed" parameterType="double" value="9"/></ParameterDeclarations><Event name="Scoped" priority="parallel"><Action name="LocalSpeed"><PrivateAction>${speed('$Speed')}</PrivateAction></Action>${trigger}</Event></Maneuver></ManeuverGroup></Act></Story><StopTrigger/></Storyboard><meta:Evidence meta:mode="keep">unaltered</meta:Evidence></OpenSCENARIO>`;}
const config=(id,min,max,extra={})=>({id,min,max,distribution:'uniform',...extra});
const run=(options={})=>generateScenarioVariants(scene(),{dimensions:[config('parameter:Speed',10,30)],count:8,seed:'repeatable',...options});
const parameter=(xml,name)=>descendants(parseXml(xml),'ParameterDeclaration').find(p=>p.attributes.name===name).attributes.value;

test('dimensions collapse root references and shared Event fields, preserve scope ownership and numeric constraints',()=>{
 const {dimensions,diagnostics}=generalizationDimensions(scene()),speed=dimensions.find(d=>d.id==='parameter:Speed'),delay=dimensions.find(d=>d.id==='parameter:Delay');
 assert.equal(speed.value,20);assert.equal(speed.min,0);assert.equal(speed.exclusiveMin,true);assert.equal(speed.max,40);assert.equal(speed.exclusiveMax,true);assert.equal(speed.unit,'m/s');assert.equal(speed.usage.length,1);assert.equal(delay.min,0);assert.equal(delay.unit,'秒');assert.equal(dimensions.find(d=>d.id==='parameter:Count').integer,true);
 assert(!dimensions.some(d=>d.id==='parameter:Alias'||d.id==='parameter:Note'||d.id==='parameter:Expression'));
 assert(!dimensions.some(d=>d.source==='action'&&d.label.includes('LocalSpeed')&&d.label.includes('绝对目标速度')));assert.equal(new Set(dimensions.map(d=>d.id)).size,dimensions.length);assert.equal(dimensions.filter(d=>d.label.includes('Event 触发时间')).length,2,'One field per actual Event, not per Action');assert(diagnostics.some(d=>d.includes('局部')));assert(diagnostics.some(d=>d.includes('Expression')));
});

test('the same seed materializes the same real XOSC while retaining references, comments and foreign namespaces',()=>{
 const options={parameters:{Delay:'1.5',Note:'configured'},dimensions:[config('parameter:Speed',10,30)],count:7,seed:'same'},a=run(options),b=run(options);assert.deepEqual(a,b);assert.notDeepEqual(a.variants.map(v=>v.values),run({...options,seed:'different'}).variants.map(v=>v.values));
 for(const item of a.variants){assert.equal(Number(parameter(item.xml,'Speed')),item.values['parameter:Speed']);assert.equal(parameter(item.xml,'Delay'),'1.5');assert.equal(parameter(item.xml,'Note'),'configured');assert.equal(parameter(item.xml,'Alias'),'$Speed');assert(item.xml.includes('<!-- Keep source notes. -->'));assert(item.xml.includes('<meta:Evidence meta:mode="keep">unaltered</meta:Evidence>'));assert(item.xml.includes('AbsoluteTargetSpeed value="$Alias"'));assert(item.xml.includes('C:/never-read/original.xodr'));assert.equal(item.provenance.validation.includes('未验证'),true);}
 assert.equal(parameter(scene(),'Speed'),'20');assert.equal(globalThis.Expression,undefined);
 assert.equal(run({parameters:{Expression:'${1+2}'},count:1}).variants.length,1,'An unchanged unsupported expression is retained, never evaluated');
});

test('numeric alias declarations propagate integer and strict constraints to the single sampled root',()=>{
 const xml=scene().replace('name="Alias" parameterType="double" value="$Speed"/>','name="Alias" parameterType="int" value="$Speed"><ConstraintGroup><ValueConstraint rule="greaterThan" value="3"/><ValueConstraint rule="greaterOrEqual" value="3"/><ValueConstraint rule="lessThan" value="30"/><ValueConstraint rule="lessOrEqual" value="30"/></ConstraintGroup></ParameterDeclaration>'),dimension=generalizationDimensions(xml).dimensions.find(d=>d.id==='parameter:Speed');assert.equal(dimension.integer,true);assert.equal(dimension.min,3);assert.equal(dimension.exclusiveMin,true);assert.equal(dimension.max,30);assert.equal(dimension.exclusiveMax,true);assert.throws(()=>generateScenarioVariants(xml,{dimensions:[config(dimension.id,3,20)]}),/允许范围/);assert.throws(()=>generateScenarioVariants(xml,{dimensions:[config(dimension.id,4.1,20)]}),/安全整数/);
});

test('actual inline Action numeric attributes change through the existing safe editing boundary',()=>{
 const dimension=generalizationDimensions(scene()).dimensions.find(d=>d.source==='action'&&d.label.includes('Init · Target')&&d.label.includes('绝对目标速度'));assert(dimension);
 const {variants}=run({dimensions:[config(dimension.id,17,17)],count:1});assert.equal(variants.length,1);const speeds=descendants(parseXml(variants[0].xml),'AbsoluteTargetSpeed').map(n=>n.attributes.value);assert.deepEqual(speeds,['$Alias','17','12','$Speed']);assert.equal(parameter(variants[0].xml,'Speed'),'20');
});

test('uniform integer sampling deduplicates exhausted finite spaces and quantifies marginal coverage',()=>{
 const options={dimensions:[config('parameter:Count',1,3)],coverageBins:5,count:20,attemptLimit:80},byCount=run(options);assert.equal(byCount.variants.length,3);assert(byCount.rejections.duplicate>0);assert(byCount.diagnostics.some(d=>d.includes('未达到目标')));assert.deepEqual(new Set(byCount.variants.map(v=>v.values['parameter:Count'])),new Set([1,2,3]));
 const covered=run({...options,goal:'coverage',coverageTarget:1});assert.equal(covered.coverage.reached,true);assert.equal(covered.coverage.model,'marginal-bins-v1');assert.equal(covered.coverage.total,3);assert.equal(covered.coverage.covered,3);assert.equal(covered.variants.length,3);assert(covered.diagnostics.some(d=>d.includes('不代表所有参数组合')));
});

test('bounded Gaussian and weighted empirical sampling follow their configured distributions deterministically',()=>{
 const gaussian=run({count:128,dimensions:[config('parameter:Speed',10,30,{distribution:'gaussian',mean:20,std:3})]}).variants.map(v=>v.values['parameter:Speed']);assert.equal(gaussian.length,128);assert(gaussian.every(v=>v>=10&&v<=30));assert(Math.abs(gaussian.reduce((a,b)=>a+b,0)/gaussian.length-20)<.7);assert(gaussian.filter(v=>Math.abs(v-20)<3).length>70);
 const empirical=run({count:128,dimensions:[config('parameter:Speed',12,24,{distribution:'empirical',values:[{value:12,weight:1},{value:24,weight:9}]}),config('parameter:Delay',0,2)]});assert.equal(empirical.variants.length,128);assert(empirical.variants.every(v=>[12,24].includes(v.values['parameter:Speed'])));assert(empirical.variants.filter(v=>v.values['parameter:Speed']===24).length>100);assert(empirical.variants[0].provenance.distributions[0].values.every(v=>v.weight<=1));
});

test('explicit combination constraints, source value groups and failed targets retain rejection evidence',()=>{
 const impossible=run({dimensions:[config('parameter:Speed',10,20),config('parameter:Delay',0,2)],constraints:[{left:'parameter:Speed',op:'<',right:'parameter:Delay'}],attemptLimit:9});assert.equal(impossible.variants.length,0);assert.equal(impossible.attempted,9);assert.equal(impossible.rejected,9);assert.equal(impossible.rejections.combination,9);assert.equal(impossible.coverage.ratio,0);assert(impossible.diagnostics.some(d=>d.includes('未达到目标')));
 const xml=scene().replace('name="Count" parameterType="int" value="2"/>','name="Count" parameterType="int" value="2"><ConstraintGroup><ValueConstraint rule="greaterOrEqual" value="1"/><ValueConstraint rule="lessOrEqual" value="2"/></ConstraintGroup><ConstraintGroup><ValueConstraint rule="greaterOrEqual" value="7"/><ValueConstraint rule="lessOrEqual" value="8"/></ConstraintGroup></ParameterDeclaration>'),allowed=generateScenarioVariants(xml,{dimensions:[config('parameter:Count',0,9)],count:8,seed:'constraints',attemptLimit:100});assert.deepEqual(new Set(allowed.variants.map(v=>v.values['parameter:Count'])),new Set([1,2,7,8]));assert(allowed.rejections.sourceConstraint>0);
});

test('edge sampling produces requested simultaneous bounds with an explicit distribution-based rarity assumption',()=>{
 const result=run({kind:'edge',complexity:2,count:12,rarity:.9,dimensions:[config('parameter:Speed',10,30),config('parameter:Delay',0,2),config('parameter:Count',1,8)]});assert.equal(result.variants.length,12);for(const item of result.variants){const values=item.values;assert([values['parameter:Speed']===10||values['parameter:Speed']===30,values['parameter:Delay']===0||values['parameter:Delay']===2,values['parameter:Count']===1||values['parameter:Count']===8].filter(Boolean).length>=2);assert(item.provenance.rarityEstimate.score>=.9);assert(item.provenance.rarityEstimate.assumption.includes('不是真实事故概率'));assert(item.provenance.complexity>=2);}
 assert(result.diagnostics.some(d=>d.includes('不能证明真实驾驶博弈')));const impossible=run({kind:'edge',rarity:1,count:2,attemptLimit:10});assert.equal(impossible.variants.length,0);assert.equal(impossible.rejections.rarity,10);
 const flatGaussian=run({kind:'edge',count:2,dimensions:[config('parameter:Speed',10,30,{distribution:'gaussian',mean:20,std:1e300})]});assert.equal(flatGaussian.variants.length,2);assert(flatGaussian.variants.every(item=>Number.isFinite(item.provenance.rarityEstimate.score)&&Math.abs(item.provenance.rarityEstimate.binMass-.2)<1e-12));
});

test('invalid ranges, injected fields, distributions, integer values and dangerous XML fail before generation',()=>{
 for(const options of [{count:10001},{count:0},{dimensions:[]},{dimensions:[config('unknown',0,1)]},{dimensions:[config('parameter:Count',1.5,3)]},{dimensions:[config('parameter:Speed',0,30)]},{dimensions:[config('parameter:Delay',-1,2)]},{dimensions:[config('parameter:Speed',30,10)]},{dimensions:[config('parameter:Speed',10,30,{distribution:'gaussian',std:0})]},{dimensions:[config('parameter:Speed',10,30,{distribution:'empirical',values:[{value:NaN,weight:1}]})]},{parameters:{Injected:'2'}},{constraints:[{left:'parameter:Speed',op:'eval',value:1}]},{attemptLimit:262145}])assert.throws(()=>run(options));
 assert.throws(()=>generalizationDimensions('<!DOCTYPE OpenSCENARIO>'+scene()),/DTD/);assert.throws(()=>run({parameters:{Delay:'1;globalThis.secret=1'}}),/有限数值/);assert.equal(globalThis.secret,undefined);assert.equal(run({kind:'danger',count:1}).diagnostics.some(d=>d.includes('危险候选')),true);
});


test('nominal recommendation is the first seeded coverage prefix and requested count never stops early',()=>{
 const options={coverageModel:'pairwise-bins-v1',seed:'coverage-plan',dimensions:[config('parameter:Speed',10,30),config('parameter:Delay',0,2)],coverageBins:4,coverageTarget:1},plan=recommendNominalSampleCount(scene(),options);
 assert(plan.minimum>=16&&plan.minimum<120);assert.deepEqual(recommendNominalSampleCount(scene(),options),plan);
 const prior=generateScenarioVariants(scene(),{...options,count:plan.minimum-1,attemptLimit:8192});assert.equal(prior.coverage.reached,false);
 const result=generatePlannedNominalVariants(scene(),{...options,count:plan.minimum+3});assert.equal(result.variants.length,plan.minimum+3);assert.equal(result.coverage.reached,true);assert.equal(result.samplePlan.minimum,plan.minimum);assert.throws(()=>generatePlannedNominalVariants(scene(),{...options,count:plan.minimum-1}),/不得小于/);
});

test('nominal planning uses effective integer and fixed bins rather than dimension products',()=>{
 const options={seed:'effective-bins',dimensions:[config('parameter:Count',1,3),config('parameter:Speed',20,20)],coverageBins:12,coverageTarget:1},plan=recommendNominalSampleCount(scene(),options);
 assert.equal(plan.coverage.total,3);assert.equal(plan.coverage.perDimension.reduce((n,d)=>n+d.bins,0),4);assert.equal(plan.minimum,3);assert.equal(generatePlannedNominalVariants(scene(),{...options,count:3}).variants.length,3);
});

test('unsupported empirical bins and contradictory constraints never receive a fabricated minimum',()=>{
 const options={seed:'unsupported',dimensions:[config('parameter:Speed',10,30,{distribution:'empirical',values:[10,30]})],coverageBins:4,coverageTarget:1},plan=recommendNominalSampleCount(scene(),options);
 assert.equal(plan.minimum,null);assert.equal(plan.coverage.ratio,.5);assert.throws(()=>generatePlannedNominalVariants(scene(),{...options,count:128}),/未达到/);
 assert.equal(recommendNominalSampleCount(scene(),{...options,coverageTarget:.5}).minimum,2);
 const constrained=recommendNominalSampleCount(scene(),{...options,constraints:[{left:'parameter:Speed',op:'<',value:0}]});assert.equal(constrained.minimum,null);assert.equal(constrained.coverage.covered,0);
});


test('pairwise coverage rejects diagonal-only marginal coverage and an average hiding a deficient pair',()=>{
 const dimensions=[config('parameter:Speed',10,20),config('parameter:Delay',0,1),config('parameter:Count',1,2)],values=(a,b)=>({'parameter:Speed':a?20:10,'parameter:Delay':b,'parameter:Count':b+1});
 const options={dimensions,coverageModel:'pairwise-bins-v1',coverageBins:2,coverageTarget:.75,count:4,proposals:[values(0,0),values(0,1),values(1,0),values(1,1)]},result=generateScenarioVariants(scene(),options);
 assert(result.coverage.perDimension.every(d=>d.covered===d.bins));assert(result.coverage.ratio>=.75);assert.equal(result.coverage.minimumGroupRatio,.5);assert.equal(result.coverage.reached,false);assert.equal(result.coverage.combinations.length,3);
});

test('a critical triple adds an independently required eight-cell goal and detects batch lower bounds',()=>{
 const options={dimensions:[config('parameter:Speed',10,20),config('parameter:Delay',0,1),config('parameter:Count',1,2)],criticalDimensions:['parameter:Speed','parameter:Delay','parameter:Count'],coverageBins:2,coverageTarget:1,seed:'critical-three'},plan=recommendNominalSampleCount(scene(),options);
 assert.equal(plan.coverage.combinations.length,4);assert.equal(plan.lowerBound,8);assert(plan.minimum>=8);assert.equal(plan.coverage.reached,true);const result=generatePlannedNominalVariants(scene(),{...options,count:plan.minimum});assert.equal(result.coverage.combinations.at(-1).covered,8);
 const large=recommendNominalSampleCount(scene(),{...options,criticalDimensions:[],coverageBins:12});assert.equal(large.lowerBound,144);assert(large.minimum>=144);assert(large.coverage.reached);
 assert.throws(()=>recommendNominalSampleCount(scene(),{...options,criticalDimensions:['parameter:Speed','parameter:Speed','parameter:Delay']}),/三个不同/);
});


test('bundled negative braking rate ranges and target speeds are sampleable with precise diagnostics',async()=>{
 const {readFileSync}=await import('node:fs');
 const {generalizationRangeIssue}=await import('../src/domain/scenario-generalization.js');
 const xml=readFileSync(new URL('../src/web/assets/scenarios/cut-in/scene.xosc',import.meta.url),'utf8');
 const dimensions=generalizationDimensions(xml).dimensions;
 const rate=dimensions.find(d=>d.label.includes('BrakeAction')&&d.rateConvention);
 const target=dimensions.find(d=>d.label.includes('BrakeAction')&&d.label.includes('绝对目标速度'));
 assert(rate);assert(target);assert.equal(rate.max,0);assert.equal(rate.min,undefined);
 const options={dimensions:[config(rate.id,-5,-1),config(target.id,0,5)],count:8,seed:'negative-source'};
 const result=generateScenarioVariants(xml,options);assert.equal(result.variants.length,8);
 for(const variant of result.variants){assert(variant.values[rate.id]>=-5&&variant.values[rate.id]<=-1);assert(variant.values[target.id]>=0&&variant.values[target.id]<=5);}
 assert.equal(generalizationRangeIssue(rate,{min:-5,max:-1}),null);
 const issue=generalizationRangeIssue(rate,{min:-5,max:1});assert.deepEqual(issue.fields,['max']);assert(issue.message.includes(rate.label));assert(issue.message.includes('最大值必须小于或等于 0'));
 assert.throws(()=>generateScenarioVariants(xml,{dimensions:[config(rate.id,-5,1)],count:1}),/最大值必须小于或等于 0/);
 const plan=recommendNominalSampleCount(xml,{...options,coverageModel:'pairwise-bins-v1',coverageBins:2,coverageTarget:1});assert(plan.minimum>=4);
});


test('six-bin critical triple plans and materializes more than 128 actual scenarios',()=>{
 const options={dimensions:[config('parameter:Speed',10,20),config('parameter:Delay',0,1),config('parameter:Count',1,6)],criticalDimensions:['parameter:Speed','parameter:Delay','parameter:Count'],coverageBins:6,coverageTarget:1,seed:'six-bins'};
 const plan=recommendNominalSampleCount(scene(),options);assert.equal(plan.lowerBound,216);assert(plan.minimum>=216);assert(plan.minimum<=plan.maxCount);assert.equal(plan.coverage.minimumGroupRatio,1);
 const generated=generatePlannedNominalVariants(scene(),{...options,count:plan.minimum+1});assert.equal(generated.variants.length,plan.minimum+1);assert(generated.variants.every(v=>v.xml.includes('<OpenSCENARIO')));assert(generated.coverage.reached);
});
