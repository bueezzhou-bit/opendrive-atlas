import test from 'node:test';
import assert from 'node:assert/strict';
import {generateScenarioVariants} from '../src/domain/scenario-generalization.js';
import {evaluateScenarioRisk} from '../src/domain/scenario-risk.js';
import {evaluateGeneralizationAdmission} from '../src/domain/scenario-generalization-admission.js';

const source='<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><ParameterDeclarations><ParameterDeclaration name="Speed" parameterType="double" value="20"/><ParameterDeclaration name="Gap" parameterType="double" value="1"/><ParameterDeclaration name="Delay" parameterType="double" value="2"/></ParameterDeclarations><CatalogLocations/><RoadNetwork><LogicFile filepath="map.xodr"/></RoadNetwork><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject><ScenarioObject name="NPC"><Vehicle name="target" vehicleCategory="car"/></ScenarioObject></Entities><Storyboard><Init><Actions/></Init><StopTrigger/></Storyboard></OpenSCENARIO>';
const distributions=[{id:'parameter:Speed',min:10,max:30},{id:'parameter:Gap',min:0,max:2},{id:'parameter:Delay',min:1,max:3}];
function entry(kind='danger',options={}){
 const variant=generateScenarioVariants(source,{kind,count:1,seed:'admission',dimensions:distributions,complexity:2,rarity:.9,constraints:[{left:'parameter:Speed',op:'>',right:'parameter:Delay'}],...options}).variants[0];
 return {...variant,status:'adapted',adaptationStatus:'adapted',target:kind==='edge'?{complexity:2,rarity:.9}:{level:'any'}};
}
function run({targetZ=0}={}){
 const entity=name=>({name,category:'car',center:[0,0,1],dimensions:{length:4,width:2,height:2}}),state=(name,x,speed,z=0)=>({name,position:[x,0,z],heading:0,speed,visible:true});
 return {ego:'Ego',ended:true,duration:6,entities:[entity('Ego'),entity('NPC')],frames:Array.from({length:121},(_,index)=>({time:Number((index*.05).toFixed(8)),states:[state('Ego',index*.5,10),state('NPC',30,0,targetZ)]})),adaptation:{mode:'route',roadFit:{fitted:[{actor:'NPC',samples:121,segments:1}],unresolved:[]}},diagnostics:[]};
}
const codes=result=>result.reasons.map(reason=>reason.code);
test('nominal generation can remain a draft but truncated reference execution cannot qualify',()=>{
 assert.equal(evaluateGeneralizationAdmission({kind:'nominal',status:'generated'}).accepted,true);
 const reference=run();reference.ended=false;const result=evaluateGeneralizationAdmission(entry('nominal'),{run:reference});assert.equal(result.accepted,false);assert(codes(result).includes('execution-incomplete'));
});

test('nominal road warnings and edge targets remain independent of the common dual-braking result',()=>{
 const adapted=run();adapted.adaptation.roadFit={fitted:[],unresolved:[{actor:'NPC',reasons:['outside']} ]};const risk=evaluateScenarioRisk(adapted);
 const nominal=evaluateGeneralizationAdmission(entry('nominal'),{run:adapted,risk});assert.equal(nominal.accepted,true);assert(nominal.warnings.some(w=>w.actors.includes('NPC')));assert.equal(nominal.metrics.needsRoadCorrection,true);
 const edge=entry('edge');const a=evaluateGeneralizationAdmission(edge,{run:adapted,risk}),b=evaluateGeneralizationAdmission(edge,{run:adapted,risk:{...risk,status:'inconclusive',level:'unknown'}});assert.equal(a.accepted,b.accepted);assert.deepEqual(a.reasons,b.reasons);
});

test('a genuine sampled variant and complete collision grade qualify only for the requested danger level',()=>{
 const item=entry(),adapted=run(),risk=evaluateScenarioRisk(adapted),before=structuredClone({item,adapted,risk});
 assert.equal(risk.status,'evaluated');assert.equal(risk.level,'low');
 const accepted=evaluateGeneralizationAdmission(item,{run:adapted,risk});assert.equal(accepted.model,'generalization-admission-v4');assert.equal(accepted.accepted,true);assert.equal(accepted.metrics.level,'low');assert.equal(accepted.metrics.routeMatched,true);
 assert.equal(evaluateGeneralizationAdmission(item,{run:adapted,risk,target:{level:'low'}}).accepted,true);
 assert(codes(evaluateGeneralizationAdmission(item,{run:adapted,risk,target:{level:'medium'}})).includes('danger-level-unmet'));
 assert.deepEqual({item,adapted,risk},before);assert.deepEqual(JSON.parse(JSON.stringify(accepted)),accepted);
});

test('no collision, incomplete evidence and unknown levels cannot enter the dangerous result list',()=>{
 const item=entry(),safe=run({targetZ:5}),safeRisk=evaluateScenarioRisk(safe);
 assert.equal(safeRisk.level,'none');assert(codes(evaluateGeneralizationAdmission(item,{run:safe,risk:safeRisk})).includes('danger-no-collision'));
 const adapted=run(),risk=evaluateScenarioRisk(adapted);
 for(const change of [{status:'inconclusive'},{status:'failed'},{status:'evaluated',baselineCollision:true,level:'unknown'},{status:'evaluated',baselineCollision:true,level:'none'}])assert.equal(evaluateGeneralizationAdmission(item,{run:adapted,risk:{...risk,...change}}).accepted,false);
 assert(codes(evaluateGeneralizationAdmission(item,{run:adapted,risk,target:{level:'none'}})).includes('danger-target-invalid'));
 assert.equal(evaluateGeneralizationAdmission(item,{run:adapted,risk:{...risk,level:'unavoidable',requiredLeadTime:null},target:{level:'unavoidable'}}).accepted,true);
});

test('edge admission uses actual simultaneous nonconstant boundaries and configured distribution rarity',()=>{
 const item=entry('edge'),adapted=run(),accepted=evaluateGeneralizationAdmission(item,{run:adapted});assert.equal(accepted.accepted,true);assert(accepted.metrics.complexity>=2);assert(accepted.metrics.rarity>=.9);
 const fixed=entry('edge',{dimensions:distributions.map(d=>({...d,max:d.min})),complexity:2,rarity:0});
 assert.equal(fixed.provenance.complexity,0);assert(codes(evaluateGeneralizationAdmission(fixed,{run:adapted})).includes('edge-complexity-unmet'));
 assert(codes(evaluateGeneralizationAdmission(item,{run:adapted,target:{complexity:2,rarity:1}})).includes('edge-rarity-unmet'));
 const falseCount=structuredClone(item);falseCount.provenance.complexity++;assert(codes(evaluateGeneralizationAdmission(falseCount,{run:adapted})).includes('edge-complexity-evidence'));
 const noEstimate=structuredClone(item);delete noEstimate.provenance.rarityEstimate;assert(codes(evaluateGeneralizationAdmission(noEstimate,{run:adapted})).includes('edge-rarity-evidence'));
});

test('sampler provenance and values must remain traceable instead of promoting manually forged candidates',()=>{
 const adapted=run(),item=entry('edge');
 for(const mutate of [value=>delete value.provenance,value=>{value.provenance.model='manual';},value=>{value.values['parameter:Speed']=1000;},value=>{value.provenance.distributions[0].distribution='empirical';value.provenance.distributions[0].values=[{value:22,weight:1}];}]){
  const modified=structuredClone(item);mutate(modified);assert.equal(evaluateGeneralizationAdmission(modified,{run:adapted}).accepted,false);
 }
});

test('road corrections and unverified matches are warnings independent of edge qualification',()=>{
 const item=entry('edge'),adapted=run();
 for(const [mutate,code,status,actors]of [
  [value=>{value.adaptation.roadFit.unresolved.push({actor:'NPC',reasons:['未找到目标道路']});},'road-match-unresolved','needs-correction',['NPC']],
  [value=>{value.adaptation.roadFit.fitted=[];},'road-match-unverified','unverified',['NPC']],
  [value=>{value.adaptation.roadFit.skipped='reference-only-route';},'road-match-unverified','unverified',['NPC']],
  [value=>{value.adaptation.mode='rigid';},'road-match-unverified','unverified',['NPC']],
  [value=>{delete value.adaptation.roadFit;},'road-match-unverified','unverified',['NPC']],
  [value=>{value.diagnostics.push('以下参与者超出所选路线覆盖，端点附近沿切线延伸：NPC');},'road-coverage-unresolved','needs-correction',['NPC']]
 ]){
  const candidate=structuredClone(adapted);mutate(candidate);const before=structuredClone({item,candidate}),result=evaluateGeneralizationAdmission(item,{run:candidate});
  assert.equal(result.accepted,true);assert.deepEqual(result.reasons,[]);assert.equal(result.metrics.routeMatched,false);assert.equal(result.metrics.roadMatchStatus,status);assert.equal(result.metrics.needsRoadCorrection,status==='needs-correction');assert.deepEqual(result.warnings.find(warning=>warning.code===code)?.actors,actors);assert.deepEqual({item,candidate},before);
 }
 const resolved=structuredClone(adapted);resolved.diagnostics=['已约束在当前方向车道范围内，请核对并行车辆间距。','静态地标未匹配但不属于目标车辆道路拟合。'];assert.equal(evaluateGeneralizationAdmission(item,{run:resolved}).accepted,true);
 const pedestrian=structuredClone(adapted);pedestrian.entities[1].category='pedestrian';pedestrian.adaptation.roadFit.fitted=[];assert.equal(evaluateGeneralizationAdmission(item,{run:pedestrian}).accepted,true);
 const reference=structuredClone(adapted);reference.entities[1].referenceOnly=true;reference.adaptation.roadFit.fitted=[];reference.frames[4].states[1].jump=true;assert.equal(evaluateGeneralizationAdmission(item,{run:reference}).accepted,true);
});

test('road warnings cannot mask unmet danger or edge metrics and never alter their risk evidence',()=>{
 const adapted=run();adapted.adaptation.roadFit.unresolved.push({actor:'NPC',reasons:['未找到目标道路']});adapted.diagnostics.push('以下参与者超出所选路线覆盖，端点附近沿切线延伸：NPC');
 const danger=entry(),risk=evaluateScenarioRisk(adapted),before=structuredClone({danger,adapted,risk});
 const accepted=evaluateGeneralizationAdmission(danger,{run:adapted,risk});assert.equal(accepted.accepted,true);assert.equal(accepted.metrics.routeMatched,false);assert.equal(accepted.metrics.level,risk.level);assert.equal(accepted.metrics.needsRoadCorrection,true);
 for(const [changed,code]of [[{...risk,status:'inconclusive'},'danger-inconclusive'],[{...risk,baselineCollision:false},'danger-no-collision']]){
  const rejected=evaluateGeneralizationAdmission(danger,{run:adapted,risk:changed});assert.equal(rejected.accepted,false);assert(codes(rejected).includes(code));assert(rejected.warnings.some(warning=>warning.code==='road-match-unresolved'));
 }
 const wrongLevel=evaluateGeneralizationAdmission(danger,{run:adapted,risk,target:{level:'high'}});assert.equal(wrongLevel.accepted,false);assert(codes(wrongLevel).includes('danger-level-unmet'));
 const edge=entry('edge');for(const [target,code]of [[{complexity:4,rarity:.9},'edge-complexity-unmet'],[{complexity:2,rarity:1},'edge-rarity-unmet']]){const rejected=evaluateGeneralizationAdmission(edge,{run:adapted,target});assert.equal(rejected.accepted,false);assert(codes(rejected).includes(code));assert.equal(rejected.metrics.needsRoadCorrection,true);}
 assert.deepEqual({danger,adapted,risk},before);
});

test('missing road-fit evidence is unknown rather than an asserted off-road trajectory',()=>{
 const item=entry('edge'),adapted=run();delete adapted.adaptation;
 const result=evaluateGeneralizationAdmission(item,{run:adapted});assert.equal(result.accepted,true);assert.equal(result.metrics.roadMatchStatus,'unverified');assert.equal(result.metrics.needsRoadCorrection,false);assert.equal(result.metrics.routeMatched,false);assert.deepEqual(result.warnings.map(warning=>warning.code),['road-match-unverified']);
 const missing=evaluateGeneralizationAdmission(item);assert.equal(missing.accepted,false);assert.equal(missing.metrics.roadMatchStatus,'unverified');assert.equal(missing.metrics.needsRoadCorrection,false);assert(codes(missing).includes('execution-evidence-missing'));assert(missing.warnings.some(warning=>warning.code==='road-match-unverified'));
});

test('finished finite continuous execution is required independently of apparent sampling and risk success',()=>{
 const item=entry('edge'),adapted=run();
 for(const mutate of [value=>{value.ended=false;},value=>{value.frames[4].states[1].position[0]=Infinity;},value=>{value.frames[4].states[1].jump=true;},value=>{value.frames[4].time=value.frames[3].time;},value=>{value.duration=10;},value=>{for(const frame of value.frames)frame.states.pop();}]){
  const candidate=structuredClone(adapted);mutate(candidate);assert.equal(evaluateGeneralizationAdmission(item,{run:candidate}).accepted,false);
 }
 assert(codes(evaluateGeneralizationAdmission({...item,adaptationStatus:'stale'},{run:adapted})).includes('adaptation-not-ready'));
 assert(codes(evaluateGeneralizationAdmission(item)).includes('execution-evidence-missing'));
 assert.doesNotThrow(()=>evaluateGeneralizationAdmission(item,{run:{...adapted,entities:[null]}}));
});

test('nominal generation remains available before adaptation and unsupported kinds fail closed',()=>{
 assert.equal(evaluateGeneralizationAdmission({kind:'nominal',status:'generated'}).accepted,true);
 const result=evaluateGeneralizationAdmission({kind:'future'});assert.equal(result.accepted,false);assert.deepEqual(codes(result),['unsupported-kind']);
});
