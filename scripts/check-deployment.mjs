import {readFile,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
if(Number(process.versions.node.split('.')[0])<24)throw Error('Node.js 24 or newer is required');
const required=['package.json','src/server.js','src/domain/xml-lite.js','src/domain/scenario-local/geometry.js','src/web/viewer.html','src/web/viewer.js','src/web/scenario-library.html','src/web/task-center.html','src/web/assets/scenario-library/index.json','scripts/scenario-runtime/run-scenario.py','vendor/three.module.js','vendor/proj4.cjs','vendor/scenario/ESMINI-LICENSE.txt','vendor/scenario/manifest.json'];
// Discover the actual retained bridge path instead of requiring any machine junction target.
const localFiles=await import('node:fs/promises').then(fs=>fs.readdir(path.join(root,'src/domain/scenario-local')));
required.splice(required.indexOf('src/domain/scenario-local/geometry.js'),1,...localFiles.filter(name=>name.endsWith('.js')).map(name=>'src/domain/scenario-local/'+name));
for(const relative of required)if(!(await stat(path.join(root,relative))).isFile())throw Error('Required file missing: '+relative);
const policy=JSON.parse(await readFile(path.join(root,'repository-assets.json'),'utf8'));
for(const [relative,expected]of Object.entries(policy.assets)){const full=path.join(root,relative),info=await stat(full);if(info.size!==expected.bytes)throw Error('Resource size mismatch: '+relative);const hash=createHash('sha256');for await(const bytes of createReadStream(full))hash.update(bytes);if(hash.digest('hex')!==expected.sha256)throw Error('Resource checksum mismatch: '+relative);}
const libraryRoot=path.join(root,'src/web/assets/scenario-library'),library=JSON.parse(await readFile(path.join(libraryRoot,'index.json'),'utf8'));
for(const entry of library.files){const full=path.resolve(libraryRoot,entry.file);if(!full.startsWith(libraryRoot+path.sep))throw Error('Invalid library resource path');const bytes=await readFile(full);if(bytes.length!==entry.bytes||createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error('Library resource mismatch: '+entry.file);}
let native='not requested';if(process.argv.includes('--native')){if(process.platform!=='win32'||process.arch!=='x64')throw Error('Native scenario execution requires Windows x64');const libraryFile=path.join(root,'vendor/scenario/esmini-3.9.0/esmini/bin/esminiLib.dll'),script='import ctypes,os,struct,sys,json,platform; from pathlib import Path; p=Path(sys.argv[1]); assert struct.calcsize("P")==8,"Python must be 64-bit"; cookie=os.add_dll_directory(str(p.parent)); lib=ctypes.CDLL(str(p)); print(json.dumps({"python":platform.python_version(),"bits":64,"dllLoaded":True}))';const result=spawnSync(process.env.ATLAS_SCENARIO_PYTHON??'python',['-c',script,libraryFile],{encoding:'utf8',windowsHide:true,timeout:20000});if(result.error||result.status!==0)throw Error('Python/native library check failed: '+(result.error?.message??result.stderr.trim()));native=JSON.parse(result.stdout.trim());}
console.log(JSON.stringify({status:'passed',node:process.versions.node,requiredFiles:required.length,pinnedLargeAssets:Object.keys(policy.assets).length,libraryResources:library.files.length,native},null,2));
