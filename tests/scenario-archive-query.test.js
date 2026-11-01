import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeArchiveQuery,describeTemplateArchive,readTemplateAnalysis} from '../src/web/scenario-asset-storage.js';
test('archive dates have explicit inclusive Beijing day bounds and validate impossible dates',()=>{
 assert.deepEqual(normalizeArchiveQuery({from:'2026-10-29',to:'2026-10-29',batchId:null,kind:'danger'}),{kind:'danger',batchId:null,from:'2026-10-28T16:00:00.000Z',to:'2026-10-29T15:59:59.999Z'});
 for(const query of [null,[],{kind:'red'},{batchId:1},{from:'2026-02-30'},{from:'2026-10-30',to:'2026-10-29'}])assert.throws(()=>normalizeArchiveQuery(query));
});
test('template-specific queries cannot broaden empty or invalid ids to the entire archive',async()=>{for(const id of ['',null,undefined,3,' ']){await assert.rejects(describeTemplateArchive(id),/模板标识/);await assert.rejects(readTemplateAnalysis(id),/模板标识/);}});
