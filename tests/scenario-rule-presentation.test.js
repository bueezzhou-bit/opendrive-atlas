import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {rulePresentationData} from '../src/web/scenario-rule-presentation-data.js';
import {presentRuleEntry} from '../src/web/scenario-rule-presentation.js';
import {filterLibrary} from '../src/web/scenario-library-data.js';
const base='src/web/assets/scenario-library/',json=async p=>JSON.parse(await readFile(base+p,'utf8'));
test('all road-rule templates have contextual names, scene subcategories and traceable law tags without changing payload links',async()=>{
 const old=await json('road-rules/index.json'),standard=await json('road-rule-standard-20261123/index.json'),source=[...old.entries.map(e=>({...e,...standard.annotations[e.id]})),...standard.entries];
 assert.equal(source.length,317);assert.equal(Object.keys(rulePresentationData).length,317);
 for(const e of source){const copy=structuredClone(e),p=presentRuleEntry(e);assert.notEqual(p.title,p.ruleRequirement,e.id);assert.equal(p.ruleRequirement,p.legalReferences[0].requirement);assert(!/《|第.+条/.test(p.title));assert(!/《|第.+条/.test(p.ruleSubcategory));assert.equal(p.legalReferences.length,1);assert(p.tags.includes('对应法条：'+p.legalReferences[0].label));for(const key of ['id','scenario','map','catalogs','standardDefinitionFile','referenceReplay','importable','facets'])assert.deepEqual(p[key],e[key],e.id+' '+key);assert.deepEqual(e,copy);}
 const entries=source.map(e=>presentRuleEntry(e)),lane=entries.find(e=>e.id==='rule-RR-045'),tag='对应法条：'+lane.legalReferences[0].label,matched=filterLibrary(entries,{tag});assert(matched.length>1);assert(matched.every(e=>e.tags.includes(tag)));assert(filterLibrary(entries,{query:'变更车道不得影响'}).some(e=>e.id===lane.id));
});
test('user names, classification and tags survive presentation while required law tags remain searchable',()=>{
 const base={id:'rule-RR-045',title:'old',tags:['old'],ruleSubcategory:'old'},metadata={title:'我的并线场景',tags:['用户标签'],ruleSubcategory:'我的子类'};const p=presentRuleEntry(base,metadata);assert.equal(p.title,metadata.title);assert.equal(p.ruleSubcategory,metadata.ruleSubcategory);assert(p.tags.includes('用户标签'));assert(p.tags.some(t=>t.startsWith('对应法条：')));assert.equal(presentRuleEntry(base,{ruleSubcategory:'《法》第四十四条'}).ruleSubcategory,'变道与汇入交互');
 const custom={id:'local-user-template',title:'用户模板',tags:['自定义']};assert.deepEqual(presentRuleEntry(custom),custom);
});
