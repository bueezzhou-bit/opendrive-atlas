import assert from 'node:assert/strict';
import test from 'node:test';
import {summarizeScenarioAssets} from '../src/domain/scenario-asset-summary.js';
test('Template asset counts preserve categories, exclude source and deduplicate stable identifiers',()=>{
 const s=summarizeScenarioAssets([{id:'a',title:'A'},{id:'b',title:'B'}],[{id:'source',templateId:'a',kind:'nominal',isSource:true},{id:'1',templateId:'a',kind:'nominal',status:'adapted'},{id:'1',templateId:'a',kind:'nominal',status:'adapted'},{id:'2',templateId:'a',kind:'danger',status:'adapted',sourceStale:true},{id:'3',templateId:'b',kind:'edge',status:'failed'}]);
 assert.deepEqual([s.templates,s.withResults,s.total,s.nominal,s.danger,s.edge,s.adapted,s.pending,s.failed],[2,2,3,1,1,1,1,1,1]);
 assert.equal(s.groups[0].total,2);
});
test('Empty and historical templates remain visible',()=>{
 const s=summarizeScenarioAssets([{id:'empty',title:'Empty'}],[{id:'1',templateId:'old',templateTitle:'Historical',kind:'edge'}]);
 assert.equal(s.templates,2);assert.equal(s.groups[0].total,0);assert.equal(s.groups[1].title,'Historical');assert.equal(s.pending,1);
});
