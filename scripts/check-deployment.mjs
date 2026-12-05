import {readFile,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {checkLibraryResources} from './deployment-library.mjs';
import {verifyBaseline} from './project-baseline.mjs';
import {checkSurfaceResources} from './deployment-surfaces.mjs';
import {checkRenderResources} from './deployment-render-assets.mjs';
import {checkSceneLabelResources} from './deployment-scene-labels.mjs';
const args=process.argv.slice(2),rootIndex=args.indexOf('--root');
if(rootIndex>=0&&(!args[rootIndex+1]||args[rootIndex+1].startsWith('--')))throw Error('--root requires a directory');
const root=rootIndex<0?fileURLToPath(new URL('../',import.meta.url)):path.resolve(args[rootIndex+1]);
if(Number(process.versions.node.split('.')[0])<24)throw Error('Node.js 24 or newer is required');
const baselineFile=await stat(path.join(root,'atlas-baseline.json')).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
const baseline=baselineFile?await verifyBaseline(root):null;
const required=['package.json','LICENSE','NOTICE.md','src/server.js','src/domain/xml-lite.js','src/domain/scenario-local/geometry.js','src/web/viewer.html','src/web/viewer.js','src/web/scenario-library.html','src/web/task-center.html','src/web/assets/scenario-library/index.json','scripts/scenario-runtime/run-scenario.py','vendor/three.module.js','vendor/proj4.cjs','vendor/scenario/ESMINI-LICENSE.txt','vendor/scenario/manifest.json'];
// Discover the actual retained bridge path instead of requiring any machine junction target.
const localFiles=await import('node:fs/promises').then(fs=>fs.readdir(path.join(root,'src/domain/scenario-local')));
required.splice(required.indexOf('src/domain/scenario-local/geometry.js'),1,...localFiles.filter(name=>name.endsWith('.js')).map(name=>'src/domain/scenario-local/'+name));
for(const relative of required)if(!(await stat(path.join(root,relative))).isFile())throw Error('Required file missing: '+relative);
const policy=JSON.parse(await readFile(path.join(root,'repository-assets.json'),'utf8'));
for(const [relative,expected]of Object.entries(policy.assets)){const full=path.join(root,relative),info=await stat(full);if(info.size!==expected.bytes)throw Error('Resource size mismatch: '+relative);const hash=createHash('sha256');for await(const bytes of createReadStream(full))hash.update(bytes);if(hash.digest('hex')!==expected.sha256)throw Error('Resource checksum mismatch: '+relative);}
const library=await checkLibraryResources(root);
const surfaces=await checkSurfaceResources(root);
const renderAssets=await checkRenderResources(root);
const sceneLabels=await checkSceneLabelResources(root);
let native='not requested';if(process.argv.includes('--native')){if(process.platform!=='win32'||process.arch!=='x64')throw Error('Native scenario execution requires Windows x64');const libraryFile=path.join(root,'vendor/scenario/esmini-3.9.0/esmini/bin/esminiLib.dll'),script='import ctypes,os,struct,sys,json,platform; from pathlib import Path; p=Path(sys.argv[1]); assert struct.calcsize("P")==8,"Python must be 64-bit"; cookie=os.add_dll_directory(str(p.parent)); lib=ctypes.CDLL(str(p)); print(json.dumps({"python":platform.python_version(),"bits":64,"dllLoaded":True}))';const result=spawnSync(process.env.ATLAS_SCENARIO_PYTHON??'python',['-c',script,libraryFile],{encoding:'utf8',windowsHide:true,timeout:60000});if(result.error||result.status!==0)throw Error('Python/native library check failed: '+(result.error?.message??result.stderr.trim()));native=JSON.parse(result.stdout.trim());}
console.log(JSON.stringify({status:'passed',node:process.versions.node,requiredFiles:required.length,pinnedLargeAssets:Object.keys(policy.assets).length,libraryResources:library.resources,library,surfaces,renderAssets,sceneLabels,baseline,native},null,2));
