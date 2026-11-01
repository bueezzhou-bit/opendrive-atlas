import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {filterLibrary,libraryPage,readTemplate} from '../src/web/scenario-library-data.js';
import {inspectScenario} from '../src/domain/scenario-import.js';
import {parseXml,child} from '../src/domain/xml-lite.js';
import {describeLibraryScenario} from '../src/domain/scenario-library-metadata.js';
const root=new URL('../src/web/assets/scenario-library/',import.meta.url);
const index=JSON.parse(await readFile(new URL('index.json',root),'utf8'));
test('library preserves all bundled resource hashes and every source remains parseable',async()=>{
 assert.equal(index.entries.length,44);assert.equal(new Set(index.entries.map(e=>e.id)).size,44);
 for(const file of index.files){assert(!file.file.includes('..'));const bytes=await readFile(new URL(file.file,root));assert.equal(bytes.length,file.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256);}
 for(const entry of index.entries){const url=entry.scenario.startsWith('/')?new URL('../src/web'+entry.scenario,import.meta.url):new URL(entry.scenario,root),xml=await readFile(url,'utf8');assert.equal(parseXml(xml).name,'OpenSCENARIO');if(entry.importable){assert(entry.map);inspectScenario(xml);for(const catalog of entry.catalogs)assert(child(parseXml(await readFile(new URL(catalog,root),'utf8')),'Catalog'));}else assert(entry.issues.length);if(entry.preview){const p=JSON.parse(await readFile(new URL(entry.preview,root),'utf8'));assert(p.shapes.length);assert(p.shapes.every(s=>s.positions.every(Number.isFinite)));}}
});
test('search, group and readiness filters intersect and pagination never drops filtered rows',()=>{
 const results=filterLibrary(index.entries,{query:'cut-in',group:'换道与切入',status:'ready'});assert(results.length);assert(results.every(e=>e.importable&&e.group==='换道与切入'));
 for(const size of [12,24,48]){const all=[];for(let p=1;p<=Math.ceil(index.entries.length/size);p++)all.push(...libraryPage(index.entries,p,size).rows);assert.deepEqual(all,index.entries);}
 assert.equal(libraryPage(index.entries,99,24).page,2);assert.equal(libraryPage(index.entries,1,128).size,24);assert.equal(filterLibrary(index.entries,{query:'no-such-example-unique'}).length,0);
});
test('blocked template cannot begin fetching or replacing an editable source',async()=>{
 await assert.rejects(readTemplate(index.entries.find(e=>!e.importable)),/不支持直接导入/);
});
test('structured source tags retain behavior and make combined tag searches available',async()=>{
 const cut=index.entries.find(e=>e.id==='esmini-cut-in_simple');assert(cut.facets.participants.includes('主车：轿车'));assert(cut.facets.target.some(t=>t.includes('减速')));assert(cut.facets.target.some(t=>t.includes('变换车道')));
 assert(filterLibrary(index.entries,{tag:'轿车,减速'}).some(e=>e.id===cut.id));assert(!filterLibrary(index.entries,{tag:'不存在的标签'}).length);
 const asam=index.entries.find(e=>e.id==='asam-t');assert(asam.tags.includes('信号灯：按源时序控制'));assert(!asam.tags.includes('信号灯：绿灯'));assert.equal(asam.facets.road[0],'信控 T 字路口');
 const xml=await readFile(new URL(cut.scenario,root),'utf8');assert.deepEqual(describeLibraryScenario(xml,cut).facets,cut.facets);
});
