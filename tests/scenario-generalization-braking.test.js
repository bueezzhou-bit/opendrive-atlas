import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateScenarioRisk} from '../src/domain/scenario-risk.js';
import {brakingReferenceOutcome} from '../src/domain/scenario-braking-comparison.js';
import {generateScenarioVariants} from '../src/domain/scenario-generalization.js';
import {evaluateGeneralizationAdmission} from '../src/domain/scenario-generalization-admission.js';
import {nextGeneralizationCandidate,generalizationSearchFeedback} from '../src/domain/scenario-generalization-search.js';
import {projectGeneralizationResults} from '../src/domain/scenario-generalization-snapshot.js';
import {analyzeGeneralization} from '../src/domain/scenario-generalization-analysis.js';
import {buildGeneralizationPackage} from '../src/domain/scenario-generalization-package.js';

const source='<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><ParameterDeclarations><ParameterDeclaration name="Speed" parameterType="double" value="20"/></ParameterDeclarations><CatalogLocations/><RoadNetwork><LogicFile filepath="map.xodr"/></RoadNetwork><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject><ScenarioObject name="NPC"><Vehicle name="target" vehicleCategory="car"/></ScenarioObject></Entities><Storyboard><Init><Actions/></Init><StopTrigger/></Storyboard></OpenSCENARIO>';
const options={kind:'danger',count:1,budget:6,seed:'dual-metric',dimensions:[{id:'parameter:Speed',min:10,max:40,distribution:'uniform'}]};
function replay(speed){const duration=12,step=.05,box=name=>({name,category:'car',center:[0,0,1],dimensions:{length:4,width:2,height:2}});return {ego:'Ego',ended:true,duration,entities:[box('Ego'),box('NPC')],frames:Array.from({length:Math.round(duration/step)+1},(_,i)=>({time:Number((i*step).toFixed(8)),states:[{name:'Ego',position:[i*step*speed,0,0],speed,heading:0,visible:true},{name:'NPC',position:[speed*5+4,0,0],speed:0,heading:0,visible:true}]})),adaptation:{mode:'route',roadFit:{fitted:[],unresolved:[{actor:'NPC',reasons:['outside selected route']}]}}};}
const evaluated=[10,20,40].map(speed=>{const run=replay(speed);return {run,risk:evaluateScenarioRisk(run)};});
function candidate(){return {...generateScenarioVariants(source,options).variants[0],id:'dual-candidate',sourceName:'controlled.xosc',status:'adapted',adaptationStatus:'adapted',target:{level:'any',brakingClass:'any'},sourceRevision:1,mapRevision:1,routeRevision:1,analysisConfig:{version:1,dimensions:[{id:'parameter:Speed',label:'Speed',unit:'m/s',min:10,max:40,distribution:'uniform'}],constraints:[]}};}

test('danger targets use actual paired braking results independently of road correction warnings',()=>{
 const states=evaluated.map(({risk})=>brakingReferenceOutcome(risk,2).state);assert.deepEqual(states,['green','orange','red']);
 for(const {run,risk}of evaluated){const state=brakingReferenceOutcome(risk,2).state,item=candidate(),before=structuredClone({item,run,risk});const admitted=evaluateGeneralizationAdmission(item,{run,risk,target:{level:'any',brakingClass:state}});assert.equal(admitted.accepted,true);assert.equal(admitted.model,'generalization-admission-v3');assert.equal(admitted.metrics.brakingClass,state);assert.equal(admitted.metrics.routeMatched,false);assert(admitted.warnings.some(w=>w.actors.includes('NPC')));for(const wrong of states.filter(value=>value!==state))assert.equal(evaluateGeneralizationAdmission(item,{run,risk,target:{level:'any',brakingClass:wrong}}).accepted,false);assert.deepEqual({item,run,risk},before);}
 const {run,risk}=evaluated[1],legacy=structuredClone(risk);delete legacy.comparison;assert.equal(evaluateGeneralizationAdmission(candidate(),{run,risk:legacy}).accepted,false);assert.equal(evaluateGeneralizationAdmission(candidate(),{run,risk:{...risk,status:'inconclusive'}}).accepted,false);
});

test('snapshot and analysis preserve both brake scans and separate legacy model groups',()=>{
 const rows=evaluated.map(({risk},i)=>({...candidate(),id:'dual-'+i,risk})),snapshot=projectGeneralizationResults(rows);assert.equal(snapshot.entries.length,3);for(const row of snapshot.entries){assert.equal(row.risk.comparison.model,'dual-braking-v1');assert.equal(row.risk.comparison.deceleration,3);assert.equal(row.risk.trials.length,15);assert.equal(row.risk.comparison.trials.length,15);assert(!Object.hasOwn(row.risk.comparison,'frames'));}const analysis=analyzeGeneralization(snapshot);assert.equal(analysis.groups.length,1);assert.deepEqual(analysis.brakingCounts,{red:1,orange:1,green:1,none:0,unknown:0});const legacy=structuredClone(snapshot.entries[1]);legacy.id='legacy';delete legacy.risk.comparison;const combined=analyzeGeneralization({...snapshot,entries:[...snapshot.entries,legacy]});assert.equal(combined.groups.length,2);assert.equal(combined.brakingCounts.unknown,1);assert.equal(combined.marginal.length,analysis.marginal.length);assert.equal(combined.marginal[0].stats.n,4);
});

test('feedback keeps the paired class across worker round trips and search ranks the requested class',()=>{
 const settings={...options,count:4,targetBrakingClass:'orange'};let state,feedback;for(const {risk}of evaluated){const next=nextGeneralizationCandidate(source,settings,state,feedback);state=next.state;feedback={id:next.variant.id,admission:{accepted:false,reasons:[{code:'other-unmet-target'}]},risk,metrics:{ended:true,roadMatched:false}};const compact=generalizationSearchFeedback(feedback);assert.equal(generalizationSearchFeedback(JSON.parse(JSON.stringify(compact))).brakingClass,brakingReferenceOutcome(risk,2).state);}const next=nextGeneralizationCandidate(source,settings,state,feedback);assert.equal(next.state.elites[0].feedback.brakingClass,'orange');assert.throws(()=>nextGeneralizationCandidate(source,{...settings,targetBrakingClass:'blue'}));
});

test('qualified-only packaging rejects a claimed paired verdict when comparison evidence was removed',async()=>{
 const item={...candidate(),risk:structuredClone(evaluated[1].risk),adaptedXml:source,admission:{accepted:true},targetMatched:true};item.target.brakingClass='orange';delete item.risk.comparison;await assert.rejects(buildGeneralizationPackage({entries:[item],summary:{qualifiedOnly:true}}),/双制动评估/);
});
