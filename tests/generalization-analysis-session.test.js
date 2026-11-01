import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeGeneralization,createGeneralizationAnalysisSession} from '../src/domain/scenario-generalization-analysis.js';
const dimensions=[{id:'speed',label:'Speed',unit:'m/s',min:0,max:10,distribution:'uniform'},{id:'gap',label:'Gap',unit:'m',min:0,max:20,distribution:'uniform'},{id:'acc',label:'Acceleration',unit:'m/s2',min:-5,max:5,distribution:'uniform'}];
const snapshot=()=>({schemaVersion:1,entries:Array.from({length:60},(_,i)=>({id:'row-'+i,label:'Row '+i,kind:['nominal','danger','edge'][i%3],dimensions:structuredClone(dimensions),constraints:[],values:{speed:i%11,gap:i%21,acc:i%11-5},sourceFingerprint:'same',sourceRevision:1,mapRevision:1,routeRevision:1,batchId:i%2?'a':'b',status:i%4?'adapted':'failed',inclusion:i%3?'automatic-qualified':'nominal'}))});
test('prepared cache preserves exact complete statistics and selection across all filters',()=>{
 const source=snapshot(),before=structuredClone(source),session=createGeneralizationAnalysisSession(source);
 for(const options of [{bins:6,axes:['speed','gap','acc']},{kind:'danger',bins:3},{status:'adapted',batchId:'b'},{kind:'edge',ranges:{speed:{min:2,max:8}}},{inclusion:'automatic-qualified',boundaryRatio:.1}]){
  assert.deepEqual(session.analyze(options),analyzeGeneralization(source,options));const result=session.analyze(options),d=result.marginal[0];if(!d)continue;const selection={dimensionId:d.id,bin:0};assert.deepEqual(session.analyze({...options,selection}),analyzeGeneralization(source,{...options,selection}));assert.deepEqual(session.analyze(options).summary,result.summary);
 }
 assert.deepEqual(source,before);assert(session.inspect().hits>=10);assert.equal(session.inspect().computations,5);
});
test('session bounds cache allocation and validates options, axes and group resolution',()=>{
 const source=snapshot();for(const cacheEntries of [-1,0,1.5,Infinity,13])assert.throws(()=>createGeneralizationAnalysisSession(source,{cacheEntries}));const session=createGeneralizationAnalysisSession(source,{cacheEntries:2});for(const options of [null,[],1])assert.throws(()=>session.analyze(options));
 const resolved=session.analyze({groupId:'missing',fallbackGroup:true,axes:['missing','gap'],resolveAxes:true,axisCount:3});assert.equal(resolved.groupId,'all');assert.equal(resolved.joint.axes.length,3);assert.equal(new Set(resolved.joint.axes.map(d=>d.id)).size,3);
 for(const bins of [2,3,4])session.analyze({bins});assert.equal(session.inspect().cached,2);
});
