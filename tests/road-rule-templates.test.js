import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {inspectScenario} from '../src/domain/scenario-import.js';
import {parseXml,child} from '../src/domain/xml-lite.js';
const base=new URL('../src/web/assets/scenario-library/',import.meta.url);
test('each supplied rule item has one executable reference package with explicit semantic review status',async()=>{
 const rules=JSON.parse(await readFile(new URL('road-rules-outline.json',base),'utf8'));
 const {entries}=JSON.parse(await readFile(new URL('road-rules/index.json',base),'utf8'));
 assert.equal(rules.length,111);assert.equal(entries.length,111);
 assert.equal(new Set(entries.map(e=>e.ruleItemId)).size,111);
 for(const rule of rules){
  const entry=entries.find(e=>e.ruleItemId===rule.id);assert(entry,rule.id);
  assert.equal(entry.ruleCategory,rule.category);
  assert.equal(entry.libraryStatus,entry.semanticPending?'reference-pending':entry.executionValidated?'reference-validated':'draft');
  assert.equal(entry.importable,Boolean(entry.executionValidated));
  if(entry.executionValidated||entry.nativeExecutionValidated){
   const review=JSON.parse(await readFile(new URL(entry.executionReview,base),'utf8'));
   assert.equal(review.acceptance,entry.semanticPending?'native-visual-validated-pending-semantics':'selected-case-validated');assert.equal(review.scope,'selected-reference-subcase');
   assert(review.native.passed&&review.visual.passed);assert(review.native.checks.every(c=>c.pass));
   assert.equal(review.sceneSha256,createHash('sha256').update(await readFile(new URL(entry.scenario,base))).digest('hex'));
   assert.equal(review.mapSha256,createHash('sha256').update(await readFile(new URL(entry.map,base))).digest('hex'));
  }
  assert(entry.issues.includes(rule.explanation));
  const xml=await readFile(new URL(entry.scenario,base),'utf8'),info=inspectScenario(xml);
  assert.equal(info.sourceMap,'map.xodr');
  const map=parseXml(await readFile(new URL(entry.map,base),'utf8'));assert.equal(map.name,'OpenDRIVE');
  const catalog=child(parseXml(await readFile(new URL(entry.catalogs[0],base),'utf8')),'Catalog');
  assert.equal(catalog.attributes.name,'RuleActors');
  const run=JSON.parse(gunzipSync(await readFile(new URL(entry.referenceReplay.file,base))));
  assert(run.ended&&run.frames.length>200,rule.id);
  assert(run.frames.every(f=>f.states.every(s=>s.position.every(Number.isFinite))),rule.id);
 }
});

test('rule classification, requirements and official article links agree across all package metadata',async()=>{
 const read=async path=>JSON.parse(await readFile(new URL(path,base),'utf8'));
 const rules=await read('road-rules-outline.json'),{entries}=await read('road-rules/index.json');
 const specifications=await read('road-rules/specifications.json');
 const catalogue=await read('road-rules/reference-catalogue.json');
 assert.equal(entries.filter(e=>e.ruleSubject==='motor').length,104);
 assert.equal(entries.filter(e=>e.ruleSubject==='delivery').length,7);
 assert.equal(catalogue.articles.length,37);
 assert(catalogue.sources.every(s=>/^[a-f\d]{64}$/.test(s.sha256)));
 const clarified=catalogue.references.filter(r=>r.decisionId==='x6-opposite-signal-group');
 assert.equal(clarified.length,3);assert(clarified.every(r=>r.sourceClarification&&!r.sourceWarning));
 const keys=new Set(catalogue.references.map(r=>r.key));assert.equal(keys.size,catalogue.references.length);
 for(const r of catalogue.references){
  assert(r.sheet&&Number.isInteger(r.row)&&r.row>1&&r.title&&r.sourceId);
  assert(!Object.hasOwn(r,'passed')&&!Object.hasOwn(r,'historicalResults'));
 }
 for(const rule of rules){
  const entry=entries.find(e=>e.ruleItemId===rule.id),evidence=await read(entry.ruleEvidence),spec=await read('road-rules/'+rule.id+'/specification.json');
  assert.equal(entry.title,rule.title);assert.equal(spec.title,rule.title);assert.equal(evidence.title,rule.title);
  assert.equal(specifications.find(s=>s.id===rule.id).title,spec.title);
  assert.equal(spec.expectedBehavior,rule.title);assert.equal(evidence.category,rule.category);
  assert.equal(entry.ruleSubcategory,evidence.subcategory);assert.equal(entry.ruleSubject,evidence.subject);
  assert.equal(rule.ruleSubject,entry.ruleSubject);assert.equal(rule.subcategory,entry.ruleSubcategory);
  assert.deepEqual(entry.requiredTags,spec.requiredTags);assert.deepEqual(spec.requiredTags,evidence.requiredTags);
  if(entry.ruleSubject==='motor'){
   assert.equal(evidence.legalStatus,'article-linked');assert.equal(evidence.lawIds.length,1);
   const article=catalogue.articles.find(a=>a.id===evidence.lawIds[0]);assert(article);
   assert(article.text.startsWith(article.article));assert(article.text.length>=20);
   assert(['2021-04-29','2017-10-07'].includes(article.version));
  }else{
   assert.equal(evidence.legalStatus,'jurisdiction-pending');assert.deepEqual(evidence.lawIds,[]);
  }
  for(const references of Object.values(evidence.references))for(const reference of references)assert(keys.has(reference.key));
  assert.equal(entry.semanticFindings,evidence.packageAudit.findings.length);
  assert.equal(evidence.packageAudit.acceptance,entry.semanticPending?'native-visual-validated-pending-semantics':entry.executionValidated?'selected-case-validated':'reference-only');
  assert.equal(createHash('sha256').update(await readFile(new URL(entry.scenario,base))).digest('hex'),evidence.packageAudit.sceneSha256);
  assert.equal(entry.libraryStatus,entry.semanticPending?'reference-pending':entry.executionValidated?'reference-validated':'draft');assert.equal(entry.importable,Boolean(entry.executionValidated));
  const map=await readFile(new URL(entry.map,base));assert.equal(createHash('sha256').update(map).digest('hex'),entry.mapMatch.mapSha256);
  assert.equal(entry.mapMatch.native.ended,true);assert(entry.mapPreview);
 }
 const safetyLaw=catalogue.articles.find(a=>a.id==='law:56');assert(safetyLaw.text.includes('停车泊位除外'));
 const signalLaw=catalogue.articles.find(a=>a.id==='regulation:38');assert(signalLaw.text.includes('不妨碍被放行'));
 const greenRule=await read('road-rules/RR-039/evidence.json');assert.deepEqual(greenRule.lawIds,['regulation:40']);
 const unknown=await read('road-rules/RR-105/evidence.json');assert.equal(unknown.references['book-2'].length,0);
 const noSignal=await read('road-rules/RR-020/evidence.json');
 for(const reference of noSignal.references['book-1'])assert(/非灯控|无信控|没有交通信号|无交通信号/.test(catalogue.references.find(r=>r.key===reference.key).title+' '+catalogue.references.find(r=>r.key===reference.key).description));
});
