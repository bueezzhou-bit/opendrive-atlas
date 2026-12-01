import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {baselinePathAllowed,createBaseline,verifyBaseline} from '../scripts/project-baseline.mjs';

async function fixture(t){
 const folder=await mkdtemp(path.join(tmpdir(),'atlas-baseline-')),root=path.join(folder,'source');await mkdir(root);
 t.after(()=>rm(folder,{recursive:true,force:true,maxRetries:10,retryDelay:50}));
 const put=async(name,text)=>{const file=path.join(root,name);await mkdir(path.dirname(file),{recursive:true});await writeFile(file,text);};
 await put('package.json','{"type":"module"}');await put('repository-assets.json','{"assets":{},"syntheticExceptions":[]}');await put('README.md','Baseline fixture');await put('src/domain/scenario-local/bridge.js','export const bridge=1;');
 const git=(...args)=>execFileSync('git',args,{cwd:root,stdio:'pipe'});
 git('init');git('add','package.json','repository-assets.json','README.md','src');git('-c','user.name=Atlas Fixture','-c','user.email=fixture@example.invalid','commit','-m','Fixture');
 await put('scripts/new.mjs','export const latest=2;');await put('.env','EXCLUDED');await put('runtime-config.json','EXCLUDED');await put('docs/MEMORY.md','EXCLUDED');await put('output/private.txt','EXCLUDED');await put('deliverables/private.txt','EXCLUDED');
 return {folder,root,put};
}
test('baseline captures modified and untracked code, excludes private paths and has deterministic content identity',async t=>{
 const {folder,root,put}=await fixture(t);await put('README.md','Updated working tree');
 await put('LICENSE','Noncommercial license fixture');await put('NOTICE.md','Third-party notices fixture');
 const a=await createBaseline(root,path.join(folder,'one')),b=await createBaseline(root,path.join(folder,'two'));
 assert.equal(a.baselineId,b.baselineId);assert.equal(await readFile(path.join(a.directory,'README.md'),'utf8'),'Updated working tree');
 const manifest=JSON.parse(await readFile(path.join(a.directory,'atlas-baseline.json'),'utf8'));assert(manifest.files.some(f=>f.path==='scripts/new.mjs'));assert(!manifest.files.some(f=>/EXCLUDED|\.env|MEMORY|private/.test(f.path)));
 assert.equal(await readFile(path.join(a.directory,'LICENSE'),'utf8'),'Noncommercial license fixture');assert.equal(await readFile(path.join(a.directory,'NOTICE.md'),'utf8'),'Third-party notices fixture');
 await assert.rejects(createBaseline(root,a.directory),/EEXIST/);
 const token=['ghp','a'.repeat(36)].join('_');await put('scripts/private.mjs','const token="'+token+'";');
 await assert.rejects(createBaseline(root,path.join(folder,'rejected')),error=>{assert.match(error.message,/sensitive findings/);assert(!error.message.includes(token));return true;});
 await assert.rejects(readFile(path.join(folder,'rejected/scripts/private.mjs')),/ENOENT/);
});
test('baseline detects changed supplemental bytes, added files and a corrupted manifest',async t=>{
 const {folder,root,put}=await fixture(t);await put('src/web/assets/scenario-library/functional-matrix/scene.xosc','original');
 const {directory}=await createBaseline(root,path.join(folder,'baseline'));
 const file=path.join(directory,'src/web/assets/scenario-library/functional-matrix/scene.xosc');await writeFile(file,'modified');await assert.rejects(verifyBaseline(directory),/checksum mismatch.*functional-matrix/);
 await writeFile(file,'original');const extra=path.join(directory,'extra.txt');await writeFile(extra,'extra');await assert.rejects(verifyBaseline(directory),/file set differs/);await rm(extra);
 const mf=path.join(directory,'atlas-baseline.json'),manifest=JSON.parse(await readFile(mf,'utf8'));manifest.files[0].sha256='0'.repeat(64);await writeFile(mf,JSON.stringify(manifest));await assert.rejects(verifyBaseline(directory),/Invalid baseline identity/);
});
test('baseline materializes approved runtime junctions as ordinary files',async t=>{
 const {folder,root}=await fixture(t),target=path.join(folder,'bridge'),bridge=path.join(root,'src/domain/scenario-local');
 await mkdir(target);await writeFile(path.join(target,'bridge.js'),'export const bridge=1;');await rm(bridge,{recursive:true});await symlink(target,bridge,process.platform==='win32'?'junction':'dir');
 const result=await createBaseline(root,path.join(folder,'baseline'));assert.equal((await verifyBaseline(result.directory)).status,'passed');
 // Verification rejects links even when they are added after baseline creation.
 await symlink(target,path.join(result.directory,'unexpected'),process.platform==='win32'?'junction':'dir');await assert.rejects(verifyBaseline(result.directory),/non-regular path/);
});
test('baseline file policy rejects traversal, credentials, local data and hidden asset backups',()=>{
 for(const name of ['../README.md','src/../../.env','C:/private','src\\file.js','.env','runtime-config.json','docs/MEMORY.md','src/data.sqlite','src/.backup/file.js','output/a.txt','deliverables/a.pptx'])assert.equal(baselinePathAllowed(name),false,name);
 for(const name of ['src/server.js','scripts/scenario-runtime/run-scenario.py','.githooks/pre-commit','vendor/scenario/esminiLib.dll','docs/product-manual.md'])assert.equal(baselinePathAllowed(name),true,name);
});
