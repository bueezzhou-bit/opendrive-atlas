import test from 'node:test';
import assert from 'node:assert/strict';
import {captureGeneralizationAnalysisConfig,projectGeneralizationResults} from '../src/domain/scenario-generalization-snapshot.js';
import {createGeneralizationReview} from '../src/domain/scenario-generalization-review.js';
import {analyzeGeneralization} from '../src/domain/scenario-generalization-analysis.js';
const options={dimensions:[{id:'speed',min:0,max:30,distribution:'uniform'}],constraints:[{left:'speed',op:'>=',value:0}]};
const definition={id:'speed',label:'Speed <script>text</script>',unit:'m/s',integer:false};
const make=()=>({id:'entry-1',label:'Scene',kind:'nominal',xml:'PRIVATE SOURCE XML',adaptedXml:'PRIVATE REPLAY XML',run:{frames:['PRIVATE MOTION']},values:{speed:12},selected:false,status:'generated',sourceRevision:1,mapRevision:2,routeRevision:3,provenance:{sourceFingerprint:'actual-source',distributions:options.dimensions},analysisConfig:captureGeneralizationAnalysisConfig(options,[definition])});
test('analysis capture retains generation units/ranges/constraints without later form edits and does not leak source payloads',()=>{
 const config=captureGeneralizationAnalysisConfig(options,[definition]),item=make(),before=structuredClone(item),snapshot=projectGeneralizationResults([item],{title:'Source',revision:{source:1,map:2,route:3}});assert.equal(snapshot.entries.length,1);assert.equal(snapshot.entries[0].dimensions[0].unit,'m/s');assert.equal(snapshot.entries[0].dimensions[0].label,definition.label);assert.deepEqual(snapshot.entries[0].constraints,config.constraints);assert.deepEqual(item,before);
 const serialized=JSON.stringify(snapshot);for(const secret of ['PRIVATE SOURCE','PRIVATE REPLAY','PRIVATE MOTION','selected','xmlBytes'])assert(!serialized.includes(secret));
 snapshot.entries[0].dimensions[0].min=-100;assert.equal(projectGeneralizationResults([item]).entries[0].dimensions[0].min,0);
 const edit=structuredClone(options),saved=captureGeneralizationAnalysisConfig(edit,[definition]);edit.dimensions[0].max=100;edit.constraints[0].value=99;assert.equal(saved.dimensions[0].max,30);assert.equal(saved.constraints[0].value,0);
});
test('snapshot preserves missing/out-of-range values and manual failures without turning missing risk into safe',()=>{
 const item={...make(),kind:'danger',revision:{source:1,map:2,route:3},status:'failed',adaptationStatus:'failed',error:'Source road not found',admission:{accepted:false,reasons:[{code:'execution-failed',message:'Source road not found'}]},targetMatched:false};item.manualReview=createGeneralizationReview(item,{reason:'Retain diagnostic source'});
 const row=projectGeneralizationResults([item]).entries[0];assert.equal(row.inclusion,'manual-unqualified');assert.equal(row.status,'failed');assert.equal(row.risk,null);assert.equal(row.targetMatched,false);assert.equal(row.manualReview.reason,'Retain diagnostic source');assert(!JSON.stringify(row).includes('sourceStamp'));
 assert.equal(projectGeneralizationResults([{...make(),values:{speed:99}}]).entries[0].values.speed,99);assert.deepEqual(projectGeneralizationResults([{...make(),values:{speed:null}}]).entries[0].values,{});
 const legacy=make();delete legacy.analysisConfig;assert.equal(projectGeneralizationResults([legacy]).entries[0].constraints,null);assert.equal(projectGeneralizationResults([legacy]).entries[0].dimensions[0].integer,null);
});
test('large empirical supports have a complete compact identity without silent partial weight truncation',()=>{
 const support=Array.from({length:1024},(_,value)=>({value,weight:1/1024})),item=make();item.provenance.distributions=[{id:'speed',min:0,max:1023,distribution:'empirical',values:support}];delete item.analysisConfig;
 const a=projectGeneralizationResults([item]).entries[0].dimensions[0];assert.equal(a.empiricalSupportCount,1024);assert.equal(a.empiricalValuesOmitted,true);assert.equal(a.values,undefined);assert.match(a.distributionFingerprint,/^\d+:\d+:\d+$/);
 const changed={...item,provenance:{...item.provenance,distributions:structuredClone(item.provenance.distributions)}};changed.provenance.distributions[0].values[1023].weight=.2;assert.notEqual(projectGeneralizationResults([changed]).entries[0].dimensions[0].distributionFingerprint,a.distributionFingerprint);
 assert.throws(()=>projectGeneralizationResults(Array.from({length:10001},()=>make())),/10000/);assert.throws(()=>captureGeneralizationAnalysisConfig({dimensions:[{id:'x',min:NaN,max:3}]}),/无效/);
});
test('long opaque parameter references retain distinct constraint identities through snapshot and analysis',()=>{
 const prefix='parameter:'+('x'.repeat(5000)),a=prefix+'A',b=prefix+'B',dimensions=[a,b].map(id=>({id,min:0,max:1,distribution:'uniform'})),base={...make(),values:{[a]:.5,[b]:.5},provenance:{sourceFingerprint:'same',distributions:dimensions},batchId:'same'};
 const entries=[a,b].map((left,index)=>({...base,id:'long-'+index,analysisConfig:captureGeneralizationAnalysisConfig({dimensions,constraints:[{left,op:'>=',value:0}]})})),snapshot=projectGeneralizationResults(entries);
 assert.notEqual(snapshot.entries[0].constraints[0].left,snapshot.entries[1].constraints[0].left);assert.equal(analyzeGeneralization(snapshot).groups.length,2);assert.equal(snapshot.entries[0].values[a],.5);
});


test('combination targets retain exact critical identities, immutable settings and separate coverage cohorts',()=>{
 const ids=['A','B','C'].map(suffix=>'parameter:'+'x'.repeat(5000)+suffix),dimensions=ids.map(id=>({id,min:0,max:1,distribution:'uniform'})),settings={dimensions,coverageModel:'pairwise-bins-v1',coverageBins:2,coverageTarget:1,criticalDimensions:ids},config=captureGeneralizationAnalysisConfig(settings),base={...make(),analysisConfig:config,values:Object.fromEntries(ids.map(id=>[id,.5])),provenance:{sourceFingerprint:'common',distributions:dimensions}};
 settings.criticalDimensions.reverse();const first=projectGeneralizationResults([base]).entries[0];assert.equal(first.coveragePlan.criticalDimensions[0],ids[2]);assert.equal(new Set(first.coveragePlan.criticalDimensions).size,3);assert(first.coveragePlan.criticalDimensions.every(id=>id.length>5000));
 const second={...structuredClone(first),id:'changed',coveragePlan:{...first.coveragePlan,bins:3}};assert.equal(analyzeGeneralization({...projectGeneralizationResults([]),entries:[first,second]}).groups.length,2);
 assert.throws(()=>analyzeGeneralization({...projectGeneralizationResults([]),entries:[{...first,coveragePlan:{...first.coveragePlan,criticalDimensions:[ids[0],ids[0],ids[2]]}}]}),/组合覆盖/);
});
