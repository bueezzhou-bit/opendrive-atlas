import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import data from '../src/domain/data/functional-framework.json' with {type:'json'};
import {productUnitEvidence,validateTemplateFunctionalRelations,templateRelationCounts} from '../src/domain/functional-framework.js';
test('May baseline preserves 43 units, all product cells, explicit aliases and unknown mappings',async()=>{
 assert.deepEqual(JSON.parse(await readFile(new URL('../src/web/assets/functional-framework.json',import.meta.url),'utf8')),data);
 assert.equal(data.units.length,43);assert.equal(new Set(data.units.map(u=>u.id)).size,43);assert.equal(data.products.length,18);assert.equal(data.products.filter(p=>p.defined).length,15);assert.equal(data.productRelations.length,43*18);assert.equal(new Set(data.productRelations.map(r=>r.unitId+'/'+r.productId)).size,43*18);assert(data.nameDifferences.some(d=>d.original==='绿波同行控制功能'));assert.equal(data.semantics.capabilities,'design-reference-not-minimum-requirements');
 const blank=data.productRelations.find(r=>r.sourceMark===null);assert.equal(productUnitEvidence(data,blank.unitId,blank.productId).state,'unspecified');assert.throws(()=>productUnitEvidence(data,'missing',blank.productId),/未知/);
});
test('templates independently bind multiple contexts, units and their own capabilities',()=>{
 const tunnel=data.units.find(u=>u.name==='隧道通行功能'),work=data.units.find(u=>u.name==='作业区通行功能'),base=data.units[0],record={id:'tunnel-work',contextFamilies:['隧道通行','作业区通行'],relations:[{unitId:tunnel.id,role:'primary',capabilityIds:[tunnel.capabilities[0].id],evidence:'reference-executed'},{unitId:work.id,role:'associated',capabilityIds:[],evidence:'input-only'},{unitId:base.id,role:'prerequisite',capabilityIds:[],evidence:'definition-only'}]};assert.equal(validateTemplateFunctionalRelations(data,record),record);
 const invalid=structuredClone(record);invalid.relations[1].capabilityIds=[tunnel.capabilities[0].id];assert.throws(()=>validateTemplateFunctionalRelations(data,invalid),/属于/);invalid.relations[1].capabilityIds=[];invalid.relations[1].role='primary';assert.throws(()=>validateTemplateFunctionalRelations(data,invalid),/主归属/);
});
test('cross functional counts deduplicate templates and never promote prerequisites into coverage',()=>{
 const link=(unitId,role='associated')=>({unitId,role});const stats=templateRelationCounts([{id:'a',relations:[link('tunnel','primary'),link('work'),link('base','prerequisite')]},{id:'a',relations:[link('work')]},{id:'b',relations:[link('work','primary')]}]);assert.equal(stats.templates,2);assert.deepEqual(stats.unitTemplateCounts,{tunnel:1,work:2});assert.equal(stats.additive,false);
});
