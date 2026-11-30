import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {inspectLibraryUpload,prepareLibraryUpload} from '../src/domain/scenario-library-upload.js';
const xml=await readFile(new URL('../src/web/assets/scenarios/cut-in/scene.xosc',import.meta.url),'utf8'),catalog=await readFile(new URL('../src/web/assets/scenarios/cut-in/VehicleCatalog.xosc',import.meta.url),'utf8'),map=new File([await readFile(new URL('../src/web/assets/scenarios/cut-in/map.xodr',import.meta.url))],'source.xodr');
test('upload accepts a source scene, derives metadata and rejects catalogs/entities',()=>{
 const result=inspectLibraryUpload(xml,'custom.xosc');assert.equal(result.entry.title,'custom');assert.equal(result.entry.actors.length,2);assert(result.entry.facets.target.length);
 assert.throws(()=>inspectLibraryUpload(catalog,'catalog.xosc'),/Storyboard/);assert.throws(()=>inspectLibraryUpload('<!DOCTYPE x><OpenSCENARIO/>','bad.xosc'),/DTD/);assert.throws(()=>inspectLibraryUpload('<wrong/>','bad.xosc'),/Storyboard/);
});
test('upload retains missing dependencies as ineligible and validates actual catalog entries',async()=>{
 const missing=await prepareLibraryUpload({xml,fileName:'scene.xosc'});assert.equal(missing.importable,false);assert(missing.issues.some(i=>i.includes('XODR')));assert(missing.issues.some(i=>i.includes('目录条目')));
 const ready=await prepareLibraryUpload({xml,fileName:'scene.xosc',map,catalogs:[{name:'VehicleCatalog.xosc',xml:catalog}]});assert(ready.importable,ready.issues.join(';'));assert.equal(ready.road,'source.xodr');assert(ready.facets.participants.includes('主车：轿车'));assert.equal(ready.templateType,'source');
 const wrong=await prepareLibraryUpload({xml,fileName:'scene.xosc',map,catalogs:[{name:'empty.xosc',xml:'<OpenSCENARIO><Catalog name="VehicleCatalog"/></OpenSCENARIO>'}]});assert(!wrong.importable);assert(wrong.issues.some(i=>i.includes('目录条目')));
 await assert.rejects(prepareLibraryUpload({xml,fileName:'scene.xosc',map,catalogs:[{name:'bad.xosc',xml:'<!DOCTYPE x><OpenSCENARIO><Catalog name="Cars"/></OpenSCENARIO>'}]}),/Catalog/);
});

test('repair diagnoses conflicting catalog entries and produces normalized dependencies after removal',async()=>{
 const changed=catalog.replace(/maxSpeed="[^"]+"/,'maxSpeed="123"');assert.notEqual(changed,catalog);
 const data={xml,fileName:'scene.xosc',map,catalogs:[{name:'original.xosc',xml:catalog},{name:'duplicate.xosc',xml:changed}]};
 const conflict=await prepareLibraryUpload(data,{detailed:true});
 assert(!conflict.entry.importable);
 assert(conflict.entry.issues.some(issue=>/目录条目冲突.*original.*duplicate/.test(issue)));
 const ready=await prepareLibraryUpload({...data,catalogs:data.catalogs.slice(0,1)},{detailed:true});
 assert(ready.entry.importable);assert.equal(ready.catalogs.length,1);
 assert.deepEqual(ready.restrictedActions,[]);
});
