import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseXml,child,descendants,children} from '../src/domain/xml-lite.js';
import {validateTemplateFunctionalRelations} from '../src/domain/functional-framework.js';
const base=new URL('../src/web/assets/scenario-library/',import.meta.url),json=async p=>JSON.parse(await readFile(new URL(p,base),'utf8')),folder='functional-unit-standards-20261123/';
test('four standard series retain source evidence and verified mutually exclusive quotas',async()=>{
 const index=await json(folder+'index.json'),proof=await json(folder+'validation-evidence.json'),framework=JSON.parse(await readFile(new URL('../src/web/assets/functional-framework.json',import.meta.url),'utf8'));assert.equal(index.entries.length,50);assert.equal(proof.cases.length,2500);assert.equal(proof.sutEvaluated,false);assert.equal(new Set(index.entries.map(e=>e.id)).size,50);
 for(const entry of index.entries){assert.equal(entry.importable,true);validateTemplateFunctionalRelations(framework,entry.functionalRelations);const evidence=await json(entry.unitStandardEvidence),cases=proof.cases.filter(c=>c.templateId===entry.id);assert.equal(evidence.cases.length,50);assert.match(evidence.sourceRequirement.source.sha256,/^[a-f0-9]{64}$/);assert(evidence.sourceRequirement.parameterRows.length>0);for(const [kind,count]of [['nominal',30],['danger',10],['edge',10]])assert.equal(cases.filter(c=>c.kind===kind&&c.accepted).length,count);for(const c of cases){assert.equal(c.nativeRepeats,3);assert.equal(c.repeatable,true);assert.equal(c.engineeringExtension,c.kind==='danger');if(c.kind==='danger')assert(['red','orange'].includes(c.braking));else assert.equal(c.baselineCollision,false);const data=await readFile(new URL(evidence.cases.find(i=>i.id===c.id).scenario,base));assert.equal(createHash('sha256').update(data).digest('hex'),c.sceneSha256);const doc=parseXml(data.toString('utf8'));assert.equal(descendants(doc,'LogicFile')[0].attributes.filepath,'../map.xodr');assert(descendants(doc,'CatalogReference').length>0);for(const v of descendants(doc,'WorldPosition'))for(const a of Object.values(v.attributes))if(a.startsWith('${'))assert(!/\d[eE][+-]?\d/.test(a),'Native coordinate expression uses unsupported scientific literal');}
  const map=parseXml(await readFile(new URL(entry.map,base),'utf8'));assert.equal(child(map,'header').attributes.revMinor,'8');assert(children(map,'road').length>0);
 }
});
