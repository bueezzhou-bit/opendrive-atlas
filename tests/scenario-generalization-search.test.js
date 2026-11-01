import test from 'node:test';
import assert from 'node:assert/strict';
import {generateScenarioVariants} from '../src/domain/scenario-generalization.js';
import {createGeneralizationSearch,nextGeneralizationCandidate,generalizationSearchFeedback} from '../src/domain/scenario-generalization-search.js';
import {evaluateScenarioRisk} from '../src/domain/scenario-risk.js';
import {evaluateGeneralizationAdmission} from '../src/domain/scenario-generalization-admission.js';

const source='<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><ParameterDeclarations><ParameterDeclaration name="P" parameterType="double" value="0.3"/><ParameterDeclaration name="Q" parameterType="double" value="0.7"/><ParameterDeclaration name="N" parameterType="int" value="2"/></ParameterDeclarations><CatalogLocations/><RoadNetwork><LogicFile filepath="map.xodr"/></RoadNetwork><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject><ScenarioObject name="NPC"><Vehicle name="target" vehicleCategory="car"/></ScenarioObject></Entities><Storyboard><Init><Actions/></Init><StopTrigger/></Storyboard></OpenSCENARIO>';
const dimension=(id,min=0,max=1,extra={})=>({id:'parameter:'+id,min,max,distribution:'uniform',...extra});
const options={kind:'danger',count:12,budget:16,seed:'repeatable-search',dimensions:[dimension('P'),dimension('Q')]};
function feedback(variant,{accepted=false,level='none',collision=false,distance=10,roadMatched=true,ended=true,unresolved=0,codes=['danger-no-collision']}={}){
 return {id:variant.id,admission:{accepted,reasons:accepted?[]:codes.map(code=>({code}))},risk:{status:'evaluated',baselineCollision:collision,level,requiredLeadTime:({low:.8,medium:1.5,high:2,unavoidable:null})[level]??null},metrics:{ended,roadMatched,unresolvedRoadMatches:unresolved,minCenterDistance:distance}};
}
function search(configuration,objective){let state,previous;const variants=[];for(let steps=0;steps<130;steps++){const next=nextGeneralizationCandidate(source,configuration,state,previous);state=JSON.parse(JSON.stringify(next.state));if(next.done)return {variants,state};variants.push(next.variant);previous=objective(next.variant,variants.length);}throw Error('Search did not honor its bound');}

test('the first legal proposal uses the configured source and state remains compact cloneable data',()=>{
 const settings={...options,parameters:{P:'.4'}},initial=createGeneralizationSearch(source,settings),snapshot=structuredClone(initial),first=nextGeneralizationCandidate(source,settings,initial);
 assert.deepEqual(initial,snapshot);assert.deepEqual(first.variant.values,{'parameter:P':.4,'parameter:Q':.7});assert.equal(first.variant.provenance.search.method,'source');assert.equal(first.state.generated,1);assert.equal(first.state.evaluated,0);assert.equal(first.state.accepted,0);assert.equal(first.done,false);assert.deepEqual(JSON.parse(JSON.stringify(first.state)),first.state);
 const next=nextGeneralizationCandidate(source,settings,first.state,feedback(first.variant));assert.equal(next.state.evaluated,1);assert.equal(next.state.elites.length,1);assert(!JSON.stringify(next.state).includes('<OpenSCENARIO'));assert(!JSON.stringify(next.state).includes('frames'));assert(JSON.stringify(next.state).length<8000);
});

test('fixed seed and identical feedback replay exactly across JSON worker round trips',()=>{
 const objective=variant=>feedback(variant,{distance:Math.hypot(variant.values['parameter:P']-.8,variant.values['parameter:Q']-.2)}),a=search(options,objective),b=search(options,objective);
 assert.deepEqual(a,b);assert.equal(a.variants.length,options.budget);assert.equal(a.state.generated,options.budget);assert.equal(a.state.evaluated,options.budget);assert.equal(a.state.stopReason,'candidate-budget');assert(a.variants.some(v=>v.provenance.search.method==='elite-neighborhood'));assert(a.variants.some(v=>v.provenance.search.method==='stratified'));assert.equal(new Set(a.variants.map(v=>JSON.stringify(v.values))).size,a.variants.length);
 assert.notDeepEqual(a.variants.map(v=>v.values),search({...options,seed:'other'},objective).variants.map(v=>v.values));
});

test('the next native candidate requires one matching unused feedback and unchanged source/configuration',()=>{
 const first=nextGeneralizationCandidate(source,options);assert.throws(()=>nextGeneralizationCandidate(source,options,first.state),/先评估/);assert.throws(()=>nextGeneralizationCandidate(source,options,first.state,{...feedback(first.variant),id:'other'}),/不属于/);assert.throws(()=>nextGeneralizationCandidate(source,{...options,seed:'changed'},first.state,feedback(first.variant)),/已改变/);assert.throws(()=>nextGeneralizationCandidate(source+' ',options,first.state,feedback(first.variant)),/已改变/);
 const ended=search({...options,count:1},variant=>feedback(variant,{accepted:true,collision:true,level:'low'}));assert.equal(ended.variants.length,1);assert.equal(ended.state.stopReason,'target-reached');assert.throws(()=>nextGeneralizationCandidate(source,{...options,count:1},ended.state,feedback(ended.variants[0])),/已消费/);
});

test('an illegal source point is skipped through all original cross and declaration constraints',()=>{
 const settings={...options,constraints:[{left:'parameter:P',op:'>',right:'parameter:Q'}]},result=search(settings,variant=>feedback(variant));assert.equal(result.variants.length,settings.budget);assert(result.state.rejections.combination>0);assert(result.variants.every(v=>v.values['parameter:P']>v.values['parameter:Q']));assert.notEqual(result.variants[0].provenance.search.method,'source');
 const impossible=nextGeneralizationCandidate(source,{...options,attemptLimit:9,constraints:[{left:'parameter:P',op:'>',value:2}]});assert.equal(impossible.done,true);assert.equal(impossible.variant,null);assert.equal(impossible.state.generated,0);assert.equal(impossible.state.proposals,9);assert.equal(impossible.state.rejections.combination,9);
});

test('strict explicit proposals do not bypass integer, empirical support or source constraints',()=>{
 const withBound=source.replace('name="P" parameterType="double" value="0.3"/>','name="P" parameterType="double" value="0.3"><ConstraintGroup><ValueConstraint rule="greaterThan" value="0"/><ValueConstraint rule="lessThan" value="1"/></ConstraintGroup></ParameterDeclaration>');
 const result=generateScenarioVariants(withBound,{dimensions:[dimension('N',1,3),dimension('P',.1,.9)],proposals:[{'parameter:N':1.5,'parameter:P':.5},{'parameter:N':2,'parameter:P':1},{'parameter:N':2,'parameter:P':.6,extra:1},{'parameter:N':2,'parameter:P':.6}],count:3});assert.equal(result.variants.length,1);assert.equal(result.rejections.distribution,3);assert.equal(result.variants[0].values['parameter:P'],.6);
 const empirical=generateScenarioVariants(source,{dimensions:[dimension('P',0,1,{distribution:'empirical',values:[.2,.8]})],proposals:[{'parameter:P':0},{'parameter:P':.2}],count:2});assert.equal(empirical.variants.length,1);assert.equal(empirical.rejections.distribution,1);
});

test('edge search never manufactures empirical endpoints or spends native budget on impossible complexity',()=>{
 const invalid={...options,kind:'edge',complexity:1,dimensions:[dimension('P',0,1,{distribution:'empirical',values:[.2,.8]})]},result=nextGeneralizationCandidate(source,invalid);assert.equal(result.done,true);assert.equal(result.state.generated,0);assert.equal(result.state.stopReason,'boundary-support');
 const legacy=generateScenarioVariants(source,{...invalid,count:4,attemptLimit:8});assert(legacy.variants.every(v=>[.2,.8].includes(v.values['parameter:P'])));assert(legacy.diagnostics.some(text=>text.includes('支持不足')));
 const valid={...options,kind:'edge',complexity:1,rarity:.8,dimensions:[dimension('P',0,1,{distribution:'empirical',values:[{value:0,weight:1},{value:.8,weight:9}]}),dimension('Q')]},samples=search(valid,variant=>feedback(variant,{codes:['execution-incomplete']}));assert.equal(samples.variants.length,valid.budget);for(const variant of samples.variants){assert(variant.values['parameter:P']===0||variant.values['parameter:Q']===0||variant.values['parameter:Q']===1);assert([0,.8].includes(variant.values['parameter:P']));assert(variant.provenance.complexity>=1);assert(variant.provenance.rarityEstimate.score>=.8);}
});

test('rarity is measured against original configured distributions after adaptive proposals',()=>{
 const settings={...options,kind:'edge',complexity:1,rarity:.7,dimensions:[dimension('P',0,1,{distribution:'gaussian',mean:.5,std:.2}),dimension('Q',0,1,{distribution:'empirical',values:[{value:0,weight:2},{value:.5,weight:6},{value:1,weight:2}]})]},result=search(settings,variant=>feedback(variant,{codes:['execution-incomplete']}));
 assert.equal(result.variants.length,settings.budget);for(const variant of result.variants){const [normal,empirical]=variant.provenance.distributions;assert.equal(normal.min,0);assert.equal(normal.max,1);assert.equal(normal.mean,.5);assert.equal(normal.std,.2);assert.deepEqual(empirical.values,[{value:0,weight:.2},{value:.5,weight:.6},{value:1,weight:.2}]);assert.equal(variant.provenance.rarityEstimate.score,1-variant.provenance.rarityEstimate.binMass);assert(variant.provenance.search.assumption.includes('不是原配置分布的独立抽样'));}
});

test('danger feedback ranks the exact requested evaluated grade without admitting rejected executions',()=>{
 const settings={...options,targetLevel:'medium',budget:16};let state,previous;const levels=['low','unavoidable','high','medium'];for(let i=0;i<levels.length;i++){const next=nextGeneralizationCandidate(source,settings,state,previous);state=next.state;previous=feedback(next.variant,{collision:true,level:levels[i],codes:['execution-discontinuous']});}
 const next=nextGeneralizationCandidate(source,settings,state,previous);assert.equal(next.state.elites[0].feedback.risk.level,'medium');assert.equal(next.state.accepted,0);assert.equal(next.state.elites[0].feedback.accepted,false);assert(next.state.elites.every(item=>item.score.every(Number.isFinite)));
});

test('a genuinely admitted anchor is used immediately, excludes rejected parents and retains global restarts',()=>{
 // The trace is synthetic; use the real risk and admission gates rather than stubbing acceptance.
 const settings={...options,count:4,budget:4,targetLevel:'medium'},first=nextGeneralizationCandidate(source,settings),entity=name=>({name,category:'car',center:[0,0,1],dimensions:{length:4,width:2,height:2}}),run={ego:'Ego',ended:true,duration:9,entities:[entity('Ego'),entity('NPC')],frames:Array.from({length:181},(_,index)=>({time:index*.05,states:[{name:'Ego',position:[index,0,0],heading:0,speed:20,visible:true},{name:'NPC',position:[104,0,0],heading:0,speed:0,visible:true}]})),adaptation:{mode:'route',roadFit:{fitted:[{actor:'NPC',samples:181,segments:1}],unresolved:[]}},diagnostics:[]},entry={...first.variant,status:'adapted',adaptationStatus:'adapted',target:{level:'medium'}},risk=evaluateScenarioRisk(run),admission=evaluateGeneralizationAdmission(entry,{run,risk});
 assert.equal(risk.level,'medium');assert.equal(admission.accepted,true);
 const second=nextGeneralizationCandidate(source,settings,first.state,{id:first.variant.id,admission,risk,run});assert.equal(second.variant.provenance.search.method,'elite-neighborhood');assert.equal(second.variant.provenance.search.parentId,first.variant.id);assert.equal(second.state.evaluated,1);assert.notDeepEqual(second.variant.values,first.variant.values);
 const third=nextGeneralizationCandidate(source,settings,second.state,feedback(second.variant,{codes:['execution-failed']}));assert.equal(third.variant.provenance.search.method,'elite-neighborhood');assert.equal(third.variant.provenance.search.parentId,first.variant.id);assert.notDeepEqual(third.variant.values,first.variant.values);
 const fourth=nextGeneralizationCandidate(source,settings,third.state,feedback(third.variant,{codes:['execution-failed']}));assert.equal(fourth.variant.provenance.search.method,'stratified');assert.equal(fourth.variant.provenance.search.parentId,null);assert.equal(fourth.state.accepted,1);assert.equal(fourth.state.evaluated,3);assert.equal(new Set([...fourth.state.seen]).size,4);
});

test('danger metrics outrank road matching while failed execution remains ineligible',()=>{
 const first=nextGeneralizationCandidate(source,options);let next=nextGeneralizationCandidate(source,options,first.state,feedback(first.variant,{distance:20}));const closeId=next.variant.id;
 const unresolved=feedback(next.variant,{distance:0,collision:true,level:'high',roadMatched:false,unresolved:3,codes:['danger-level-unmet']});unresolved.admission.warnings=[{code:'road-match-unresolved',actors:['NPC']}];
 next=nextGeneralizationCandidate(source,options,next.state,unresolved);assert.equal(next.state.elites[0].id,closeId);assert.equal(next.state.accepted,0);assert.deepEqual(next.state.elites[0].feedback.warningCodes,['road-match-unresolved']);assert.equal(next.state.elites[0].feedback.roadMatchStatus,'needs-correction');
 const failedId=next.variant.id;next=nextGeneralizationCandidate(source,options,next.state,feedback(next.variant,{distance:0,collision:true,level:'high',roadMatched:true,codes:['execution-failed']}));assert.notEqual(next.state.elites[0].id,failedId);assert.equal(next.state.accepted,0);
});

test('road-fit warning changes do not change search scores, parents or proposals',()=>{
 const first=nextGeneralizationCandidate(source,options),matched=feedback(first.variant,{distance:2,collision:true,level:'medium'}),unmatched=structuredClone(matched);unmatched.metrics.roadMatched=false;unmatched.metrics.unresolvedRoadMatches=7;unmatched.admission.warnings=[{code:'road-match-unresolved',message:'Needs correction',actors:['NPC']}];
 const a=nextGeneralizationCandidate(source,options,first.state,matched),b=nextGeneralizationCandidate(source,options,first.state,unmatched);assert.deepEqual(a.state.elites[0].score,b.state.elites[0].score);assert.deepEqual(a.variant,b.variant);assert.equal(b.state.elites[0].feedback.roadMatched,false);assert.equal(b.state.elites[0].feedback.needsRoadCorrection,true);
 const compact=generalizationSearchFeedback(unmatched);assert.deepEqual(generalizationSearchFeedback(JSON.parse(JSON.stringify(compact))),compact);
 const before=structuredClone(unmatched);generalizationSearchFeedback(unmatched);assert.deepEqual(unmatched,before);
});

test('verified negative road-match admission is not overwritten by an apparently empty unresolved list',()=>{
 const input={id:'sample',admission:{accepted:true,reasons:[],warnings:[{code:'road-coverage-unresolved',actors:['NPC']}],metrics:{routeMatched:false,roadMatchStatus:'needs-correction',needsRoadCorrection:true}},run:{adaptation:{mode:'route',roadFit:{fitted:[{actor:'NPC',samples:1,segments:1}],unresolved:[]}}}},compact=generalizationSearchFeedback(input);
 assert.equal(compact.accepted,true);assert.equal(compact.roadMatched,false);assert.equal(compact.needsRoadCorrection,true);assert.equal(compact.roadMatchStatus,'needs-correction');assert.deepEqual(compact.warningCodes,['road-coverage-unresolved']);
});

test('full-run feedback extracts only bounded three-dimensional observed centre proximity',()=>{
 const run={ego:'Ego',ended:true,entities:[{name:'Ego'},{name:'NPC'},{name:'Pole',referenceOnly:true}],frames:[{time:0,states:[{name:'Ego',visible:true,position:[0,0,0]},{name:'NPC',visible:true,position:[3,4,0]},{name:'Pole',visible:true,position:[0,0,0]}]},{time:1,states:[{name:'Ego',visible:true,position:[0,0,0]},{name:'NPC',visible:false,position:[0,0,0]}]}],adaptation:{mode:'route',roadFit:{fitted:[{actor:'NPC'}],unresolved:[]}}},compact=generalizationSearchFeedback({id:'sample',admission:{accepted:false,reasons:[{code:'danger-no-collision'}]},run});assert.equal(compact.minCenterDistance,5);assert.equal(compact.roadMatched,true);assert.equal(compact.ended,true);assert(!Object.hasOwn(compact,'run'));assert(!Object.hasOwn(compact,'frames'));assert.deepEqual(JSON.parse(JSON.stringify(compact)),compact);
});

test('finite supports are deduplicated even when different proposal paths reach the same values',()=>{
 const result=search({...options,attemptLimit:64,dimensions:[dimension('N',1,3)]},variant=>feedback(variant));assert.equal(result.variants.length,3);assert.equal(result.state.generated,3);assert.equal(new Set(result.variants.map(v=>v.values['parameter:N'])).size,3);assert(result.state.rejections.duplicate>0);assert.equal(result.state.stopReason,'proposal-budget');
});

test('skipping already existing final entries preserves the entire native evaluation budget',()=>{
 const settings={...options,count:128,budget:8},native=[],skipped=[];let state,previous;
 for(let i=0;i<32;i++){const next=nextGeneralizationCandidate(source,settings,state,previous);state=next.state;if(next.done)break;if(skipped.length<3){skipped.push(next.variant);previous={id:next.variant.id,skipped:true};}else{native.push(next.variant);previous=generalizationSearchFeedback(feedback(next.variant));}}
 assert.equal(state.done,true);assert.equal(state.stopReason,'candidate-budget');assert.equal(state.generated,11);assert.equal(state.skipped,3);assert.equal(state.evaluated,8);assert.equal(native.length,8);assert.equal(state.elites.length,6);assert(state.elites.every(item=>!skipped.some(variant=>variant.id===item.id)));assert.equal(new Set([...native,...skipped].map(variant=>JSON.stringify(variant.values))).size,11);
});

test('external duplicate skipping retains the native evaluation budget beyond 128 rows',()=>{
 const settings={...options,count:128,budget:2};let state,previous;for(let steps=0;steps<140;steps++){const next=nextGeneralizationCandidate(source,settings,state,previous);state=next.state;if(next.done)break;previous=state.skipped<130?{id:next.variant.id,skipped:true}:feedback(next.variant);}
 assert.equal(state.stopReason,'candidate-budget');assert.equal(state.skipped,130);assert.equal(state.evaluated,2);assert.equal(state.generated,132);assert.equal(state.accepted,0);assert.equal(state.pending,null);assert(JSON.stringify(state).length<32000);
});

test('feedback search improves a synthetic proximity surrogate under the same 32-evaluation budget',t=>{
 // This synthetic objective tests search direction only, not native scenario success or collision validity.
 const goals=[[.77,.31],[.14,.86],[.65,.72]],budget=32;let guidedHits=0,randomHits=0,guidedBest=0,randomBest=0;
 for(let seed=0;seed<6;seed++)for(const [p,q]of goals){const settings={...options,count:128,budget,seed:'comparison-'+seed},distance=variant=>Math.hypot(variant.values['parameter:P']-p,variant.values['parameter:Q']-q),guided=search(settings,variant=>feedback(variant,{distance:distance(variant)})).variants,random=generateScenarioVariants(source,{...settings,count:budget}).variants;assert.equal(guided.length,budget);assert.equal(random.length,budget);const a=Math.min(...guided.map(distance)),b=Math.min(...random.map(distance));guidedBest+=a;randomBest+=b;guidedHits+=guided.filter(v=>distance(v)<.07).length;randomHits+=random.filter(v=>distance(v)<.07).length;}
 t.diagnostic(`Synthetic surrogate only: 18 landscapes x 32 evaluations; radius .07 hits guided=${guidedHits}, iid=${randomHits}; sum of best distances guided=${guidedBest.toFixed(6)}, iid=${randomBest.toFixed(6)}.`);assert(guidedHits>randomHits,`surrogate hits guided=${guidedHits}, iid=${randomHits}`);assert(guidedBest<randomBest,`surrogate minimum-distance sums guided=${guidedBest}, iid=${randomBest}`);
});
