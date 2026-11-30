import test from 'node:test';
import assert from 'node:assert/strict';
import {matchingRuntimeReview} from '../src/domain/scenario-runtime-review.js';
test('runtime reviews apply only to the exact retained archive, never to a newer edit or an unknown version',()=>{
 const review={archiveVersion:'a1',status:'incomplete',reason:'Not naturally ended'},doc={schema_version:'atlas-runtime-review-1.0',records:{case:review}};
 assert.equal(matchingRuntimeReview(doc,{id:'case',archiveVersion:'a1'}),review);assert.equal(matchingRuntimeReview(doc,{id:'case',archiveVersion:'a2'}),null);assert.equal(matchingRuntimeReview(doc,{id:'case'}),null);assert.equal(matchingRuntimeReview({records:doc.records},{id:'case',archiveVersion:'a1'}),null);
});
