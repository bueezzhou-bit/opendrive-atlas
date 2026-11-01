import test from 'node:test';
import assert from 'node:assert/strict';
import {createGeneralizationReview,hasCurrentGeneralizationReview,generalizationReviewBlock} from '../src/domain/scenario-generalization-review.js';
const entry=()=>({id:'unmet',kind:'danger',xml:'<OpenSCENARIO/>',revision:{source:1,map:2,route:3},status:'failed',adaptationStatus:'failed',error:'Source run failed',admission:{accepted:false,reasons:[{code:'execution-failed',message:'Source run failed'}]},targetMatched:false,values:{speed:20}});
test('human inclusion binds actual output and the unchanged automatic evidence',()=>{
 const item=entry(),before=structuredClone(item);item.manualReview=createGeneralizationReview(item,{reason:'Retain for manual diagnosis',at:'2026-10-25T00:00:00Z'});
 assert(hasCurrentGeneralizationReview(item));assert(hasCurrentGeneralizationReview(structuredClone(item)));const {manualReview,...rest}=item;assert.deepEqual(rest,before);assert.equal(manualReview.automaticAccepted,false);
 for(const patch of [{xml:'<OpenSCENARIO>changed</OpenSCENARIO>'},{values:{speed:21}},{error:'Changed failure'},{admission:{accepted:true}},{adaptedXml:'<OpenSCENARIO/>'},{targetMatched:true},{sourceStale:true},{adaptationStatus:'stale'}])assert.equal(hasCurrentGeneralizationReview({...item,...patch}),false);
 assert.equal(hasCurrentGeneralizationReview(item,{source:1,map:2,route:4}),false);
});
test('manual inclusion requires a reason, current revision and a real scenario, without manufacturing adaptation',()=>{
 for(const reason of ['', ' ', 'x'.repeat(1001)])assert.throws(()=>createGeneralizationReview(entry(),{reason}),/理由/);
 for(const patch of [{xml:undefined},{sourceStale:true},{revision:undefined},{revision:{source:1,map:2,route:NaN}},{kind:'nominal'},{status:'adapting'}])assert(generalizationReviewBlock({...entry(),...patch}));
 assert.throws(()=>createGeneralizationReview(entry(),{reason:'Review',current:{source:2,map:2,route:3}}),/变更/);
 const item=entry();item.manualReview=createGeneralizationReview(item,{reason:'Source-only investigation'});assert.equal(item.adaptedXml,undefined);assert.equal(item.targetMatched,false);assert.equal(item.status,'failed');
});
