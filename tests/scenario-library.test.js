import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {filterLibrary,libraryPage,readTemplate} from '../src/web/scenario-library-data.js';
import {inspectScenario} from '../src/domain/scenario-import.js';
import {resolveScenarioDependencies} from '../src/domain/scenario-dependencies.js';
import {readDeterministicScenarioDistribution} from '../src/domain/scenario-parameter-distribution.js';
import {parseXml,child,descendants} from '../src/domain/xml-lite.js';
import {describeLibraryScenario} from '../src/domain/scenario-library-metadata.js';
const root=new URL('../src/web/assets/scenario-library/',import.meta.url);
const index=JSON.parse(await readFile(new URL('index.json',root),'utf8'));
test('cut-in parameter distribution expands the twelve declared combinations',async()=>{
 const entry=index.entries.find(e=>e.parameterDistribution);
 const distribution=readDeterministicScenarioDistribution(await readFile(new URL(entry.scenario,root),'utf8'));
 assert.equal(distribution.file,'cut-in.xosc');
 assert.equal(distribution.rows.length,12);
 assert.equal(new Set(distribution.rows.map(row=>JSON.stringify(row))).size,12);
 assert.deepEqual(distribution.rows[0],{HostVehicle:'car_blue',TargetVehicle:'car_yellow',EgoSpeed:'70.0',TargetSpeedFactor:'1.1'});
 assert.deepEqual(distribution.rows.at(-1),{TargetVehicle:'van_red',EgoSpeed:'110.0',TargetSpeedFactor:'1.5'});
});
test('library execution copies keep the originals and isolate compatibility changes',async()=>{
 const readTree=async file=>parseXml(await readFile(new URL(file,root),'utf8'));
 const lights=index.entries.find(e=>e.id==='esmini-traffic_lights'),trailers=index.entries.find(e=>e.id==='esmini-trailers');
 const pedestrianRed=tree=>descendants(tree,'ParameterDeclaration').find(n=>n.attributes.name==='PedestrianLightRed').attributes.value;
 assert.equal(pedestrianRed(await readTree(lights.scenario)),'on;off');
 assert.equal(pedestrianRed(await readTree(lights.executionScenario)),'on;off;off');
 const before=await readTree(trailers.scenario),after=await readTree(trailers.executionScenario);
 assert.equal(descendants(before,'TeleportAction').length-descendants(after,'TeleportAction').length,3);
 assert.deepEqual(descendants(after,'ParameterAssignment'),descendants(before,'ParameterAssignment'));
});
test('library preserves all bundled resource hashes and every source remains parseable',async()=>{
 assert.equal(index.entries.length,44);assert.equal(new Set(index.entries.map(e=>e.id)).size,44);
 for(const file of index.files){assert(!file.file.includes('..'));const bytes=await readFile(new URL(file.file,root));assert.equal(bytes.length,file.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256);}
 for(const entry of index.entries){const url=entry.scenario.startsWith('/')?new URL('../src/web'+entry.scenario,import.meta.url):new URL(entry.scenario,root),xml=await readFile(url,'utf8');assert.equal(parseXml(xml).name,'OpenSCENARIO');if(entry.importable){assert(entry.map);inspectScenario(xml);for(const catalog of entry.catalogs)assert(child(parseXml(await readFile(new URL(catalog,root),'utf8')),'Catalog'));}else if(entry.replayWithoutRoad){assert(!entry.map);assert(!inspectScenario(xml).sourceMap);}else assert(entry.issues.length);if(entry.preview){const p=JSON.parse(await readFile(new URL(entry.preview,root),'utf8'));if(entry.replayWithoutRoad)assert(p.tracks.some(track=>track.points.length>1));else if(entry.sceneGraphOnly)assert(p.points.length);else assert(p.shapes.length);assert(p.shapes.every(s=>s.positions.every(Number.isFinite)));}}
});
test('restricted built-in controllers have a readable recording without enabling editable import',async()=>{
 const restricted=index.entries.filter(entry=>entry.issues.some(issue=>issue.includes('控制器')));
 assert.equal(restricted.length,15);
 for(const entry of restricted){
  assert.equal(entry.importable,false,entry.id);
  const recording=entry.controllerRecording;
  const run=JSON.parse(gunzipSync(await readFile(new URL(recording.file,root))));
  assert.equal(run.engine,'esmini 3.9.0');
  assert.equal(run.ended,recording.ended,entry.id);
  assert.equal(run.frames.at(-1).time,recording.duration,entry.id);
  assert(run.frames.some(frame=>frame.states.length),entry.id);
 }
});
test('bundled esmini dependencies match the declared XODR and referenced catalog entries',async()=>{
 const entries=index.files.map(({file,bytes})=>({path:'library/'+file,getFile:async()=>({size:bytes,text:()=>readFile(new URL(file,root),'utf8')})}));
 for(const entry of index.entries.filter(e=>e.id.startsWith('esmini-'))){
  const xml=await readFile(new URL(entry.scenario,root),'utf8');
  const result=await resolveScenarioDependencies(xml,entry.file,entries,{inspectOnly:true,collectConflicts:true});
  assert.equal(result.mapPath,entry.map??'',entry.id);
  assert.equal(result.mapWarning,'',entry.id);
  assert.deepEqual(result.missing,[],entry.id);
  assert.deepEqual(result.conflicts,[],entry.id);
  assert(result.catalogs.every(catalog=>catalog.paths.some(path=>entry.catalogs.includes(path))),entry.id);
 }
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
