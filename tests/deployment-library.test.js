import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {checkLibraryResources,libraryIndexes,libraryResourcePath} from '../scripts/deployment-library.mjs';

async function fixture(t){
 const root=await mkdtemp(path.join(tmpdir(),'atlas-deployment-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const base=path.join(root,'src/web/assets/scenario-library');await mkdir(base,{recursive:true});
 for(const [n,index]of libraryIndexes.entries()){
  const folder=path.posix.dirname(index),file=(folder==='.'?'':folder+'/')+'scene.xosc';
  await mkdir(path.dirname(path.join(base,index)),{recursive:true});await writeFile(path.join(base,file),'scene-'+n);
  const row={id:'template-'+n,scenario:file,map:file,catalogs:[],importable:true};
  await writeFile(path.join(base,index),JSON.stringify({entries:[row]}));
 }
 const change=async(index,edit)=>{const file=path.join(base,index),data=JSON.parse(await readFile(file,'utf8'));edit(data);await writeFile(file,JSON.stringify(data));};
 return {root,base,change};
}
test('deployment checks every configured index and separates existence from declared hash evidence',async t=>{
 const {root,change}=await fixture(t);
 await change('index.json',d=>{d.files=[{file:'scene.xosc',bytes:7,sha256:createHash('sha256').update('scene-0').digest('hex')}];});
 const value=await checkLibraryResources(root);assert.equal(value.templates,libraryIndexes.length);assert.equal(value.resources,libraryIndexes.length);assert.equal(value.hashedResources,1);assert.equal(value.existenceOnlyResources,libraryIndexes.length-1);
});
test('missing supplemental index, replay, catalog and evidence references fail with their paths',async t=>{
 for(const field of ['index','referenceReplay','catalogs','standardEvidence','originalInputReference']){
  const {root,base,change}=await fixture(t),index='functional-capabilities/index.json';
  if(field==='index'){await rm(path.join(base,index));await assert.rejects(checkLibraryResources(root),/functional-capabilities\/index.json/);continue;}
  await change(index,d=>{const e=d.entries[0];if(field==='referenceReplay')e.referenceReplay={file:'missing.bin'};else if(field==='catalogs')e.catalogs=['missing.xosc'];else if(field==='originalInputReference')e.originalInputReference={scenario:'missing.xosc',map:e.map,catalogs:[]};else e.standardEvidence='missing.json';});
  await assert.rejects(checkLibraryResources(root),/missing\./);
 }
});
test('duplicate IDs across indexes and changed declared resource hashes are rejected',async t=>{
 const {root,base,change}=await fixture(t);
 await change('road-rules/index.json',d=>{d.entries[0].id='template-0';});await assert.rejects(checkLibraryResources(root),/duplicate template ID/);
 await change('road-rules/index.json',d=>{d.entries[0].id='template-1';d.files=[{file:'road-rules/scene.xosc',bytes:7,sha256:createHash('sha256').update('scene-1').digest('hex')}];});
 await writeFile(path.join(base,'road-rules/scene.xosc'),'changed');await assert.rejects(checkLibraryResources(root),/Library resource mismatch: road-rules\/scene.xosc/);
});
test('reference-only entries retain nullable maps and optional execution scenario',async t=>{
 const {root,change}=await fixture(t);await change('index.json',d=>Object.assign(d.entries[0],{map:null,executionScenario:null,importable:false}));assert.equal((await checkLibraryResources(root)).templates,libraryIndexes.length);
 await change('index.json',d=>{d.entries[0].importable=true;});await assert.rejects(checkLibraryResources(root),/Missing scenario\/map/);
});
test('asset references reject traversal, URLs, Windows paths and external junction escapes',async t=>{
 const {root,base}=await fixture(t);
 for(const value of ['../outside','sub/../../outside','C:/outside','C:\\outside','https://example.test/a','/etc/passwd','a%2f..','a?query'])await assert.rejects(libraryResourcePath(root,value),/Invalid library resource path/);
 const outside=path.join(root,'outside');await mkdir(outside);await writeFile(path.join(outside,'scene.xosc'),'outside');
 await symlink(outside,path.join(base,'escape'),process.platform==='win32'?'junction':'dir');await assert.rejects(libraryResourcePath(root,'escape/scene.xosc'),/escapes its asset root/);
});
test('absolute bundled scenario references use the same resource root as the page loader',async t=>{
 const {root}=await fixture(t),file=path.join(root,'src/web/assets/scenarios/example/scene.xosc');await mkdir(path.dirname(file),{recursive:true});await writeFile(file,'scene');assert.equal(await libraryResourcePath(root,'/assets/scenarios/example/scene.xosc'),file);
});
