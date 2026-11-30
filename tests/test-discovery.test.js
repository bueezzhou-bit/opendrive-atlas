import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import path from 'node:path';

test('default test command runs project tests without executing exported baseline tests',async t=>{
 const folder=await mkdtemp(path.join(tmpdir(),'atlas-discovery-'));t.after(()=>rm(folder,{recursive:true,force:true}));
 await mkdir(path.join(folder,'tests'));await mkdir(path.join(folder,'output/baseline/tests'),{recursive:true});
 await writeFile(path.join(folder,'tests/current.test.js'),"const test=require('node:test');test('current project',()=>{require('node:fs').writeFileSync('executed.txt','current project');});");
 await writeFile(path.join(folder,'output/baseline/tests/poison.test.js'),"throw Error('Exported baseline test must not execute');");
 const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
 const [runtime,...args]=pkg.scripts.test.split(' ');assert.equal(runtime,'node');
 // A nested runner must not inherit the parent's internal test-worker protocol.
 const env={...process.env};delete env.NODE_TEST_CONTEXT;
 const {stdout,stderr}=await promisify(execFile)(process.execPath,args,{cwd:folder,env,windowsHide:true});
 assert.equal(await readFile(path.join(folder,'executed.txt'),'utf8'),'current project');assert(!stdout.includes('poison.test.js'));assert(!stderr.includes('must not execute'));
});
