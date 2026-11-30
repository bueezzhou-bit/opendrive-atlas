import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {checkSurfaceResources,requiredSurfaceFiles} from '../scripts/deployment-surfaces.mjs';

async function fixture(t){const root=await mkdtemp(path.join(tmpdir(),'atlas-surfaces-'));t.after(()=>rm(root,{recursive:true,force:true}));const folder=path.join(root,'src/web/assets/surfaces');await mkdir(folder,{recursive:true});const files=[];for(const [i,file]of requiredSurfaceFiles.entries()){const data='texture-'+i;await writeFile(path.join(root,file),data);files.push({file,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});}const manifest=path.join(folder,'manifest.json');await writeFile(manifest,JSON.stringify({files}));return {root,manifest};}
test('deployment verifies every declared surface texture and rejects the missing asphalt normal map',async t=>{
 const {root}=await fixture(t);assert.equal((await checkSurfaceResources(root)).hashedResources,6);await rm(path.join(root,'src/web/assets/surfaces/asphalt_02_nor_gl.jpg'));await assert.rejects(checkSurfaceResources(root),/Surface resource missing.*asphalt_02_nor_gl/);
});
test('surface checks reject changed bytes, missing slot declarations and unsafe paths',async t=>{
 const {root,manifest}=await fixture(t);const file=path.join(root,requiredSurfaceFiles[0]);await writeFile(file,'changed!!');await assert.rejects(checkSurfaceResources(root),/checksum mismatch/);
 const data=JSON.parse(await readFile(manifest,'utf8'));data.files.shift();await writeFile(manifest,JSON.stringify(data));await assert.rejects(checkSurfaceResources(root),/not declared/);
 data.files.push({file:'../../outside.jpg',bytes:1,sha256:'0'.repeat(64)});await writeFile(manifest,JSON.stringify(data));await assert.rejects(checkSurfaceResources(root),/resource path/);
});
