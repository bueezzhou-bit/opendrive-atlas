import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {buildSceneTagTree,sceneTagValue} from '../src/web/scenario-tag-tree-model.js';

const root='output/scene-tag-full-regression-20261125',base='src/web/assets/scenario-labels';
const index=JSON.parse(await readFile('output/scenario-tagging-20261124/published-index.json','utf8'));
const taxonomy=JSON.parse(await readFile(base+'/tag-dictionary.json','utf8'));
const definitions=new Map(taxonomy.tags.map(d=>[d.id,d]));
const dictionaryBefore=JSON.stringify(taxonomy),errors=[],counts={templates:0,cases:0,assertions:0,treeRecords:0};
const visit=(node,path=[])=>{
 assert.deepEqual(node.path,path);
 const records=[...node.records];
 for(const record of node.records)assert.deepEqual(record.definition.path_zh,path);
 for(const [name,child]of node.children)records.push(...visit(child,[...path,name]));
 assert.equal(node.total,records.length);
 assert.equal(node.asserted,records.filter(r=>r.matches.length).length);
 return records;
};
for(const type of ['templates','cases'])for(const row of index[type]){
 try{
  const bytes=await readFile(base+'/'+row.file);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),row.sha256);
  const label=JSON.parse(gunzipSync(bytes)),before=JSON.stringify(label);
  assert.equal(label.scenario.id,row.id);
  const matches=new Map();
  for(const assertion of label.tags){
   const definition=definitions.get(assertion.tag_id);assert(definition);
   for(const key of ['source_row','key','label_zh','path_zh'])assert.deepEqual(assertion[key],definition[key]);
   const rendered=sceneTagValue(assertion);assert.equal(typeof rendered,'string');assert(!rendered.includes('undefined'));
   const list=matches.get(assertion.tag_id)??[];list.push(assertion);matches.set(assertion.tag_id,list);
  }
  const full=buildSceneTagTree(taxonomy.tags,label.tags),records=visit(full);
  assert.equal(full.total,825);assert.equal(full.asserted,label.taxonomy_coverage.asserted_definition_count);
  assert.deepEqual(records.map(r=>r.definition.id).sort(),[...definitions.keys()].sort());
  for(const record of records)assert.deepEqual(record.matches,matches.get(record.definition.id)??[]);
  const unresolved=records.filter(r=>!r.matches.length).map(r=>r.definition.source_row).sort((a,b)=>a-b);
  assert.deepEqual(unresolved,[...label.taxonomy_coverage.unresolved_source_rows].sort((a,b)=>a-b));
  const confirmed=buildSceneTagTree(taxonomy.tags,label.tags,{onlyAsserted:true});
  assert.equal(confirmed.total,matches.size);assert.equal(confirmed.asserted,matches.size);
  const selected=taxonomy.tags[row.id.length%taxonomy.tags.length];
  assert.equal(buildSceneTagTree(taxonomy.tags,label.tags,{query:'第'+selected.source_row+'行'}).total,1);
  assert.equal(JSON.stringify(label),before);assert.equal(JSON.stringify(taxonomy),dictionaryBefore);
  counts[type]++;counts.assertions+=label.tags.length;counts.treeRecords+=records.length;
 }catch(error){errors.push({id:row.id,error:error.message});}
 if((counts.templates+counts.cases+errors.length)%1000===0)console.log(JSON.stringify({counts,errors:errors.length}));
}
const report={passed:errors.length===0&&counts.templates===index.templates.length&&counts.cases===index.cases.length,
 counts,definitions:definitions.size,originalPathsAndUnknownsPreserved:true,filterDoesNotMutateSource:true,errors};
await writeFile(root+'/presentation-data.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));assert(report.passed);
