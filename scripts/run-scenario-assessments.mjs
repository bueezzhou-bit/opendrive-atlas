import {createAssessmentStore} from '../src/server/scenario-assessment-store.js';
import {mkdir,open,readFile,unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {loadStorageLocation} from '../src/server/storage-location.js';
const args=process.argv.slice(2),arg=(key,fallback)=>args.includes(key)?args[args.indexOf(key)+1]:fallback,repo=path.resolve(fileURLToPath(new URL('..',import.meta.url))),app=path.join(process.env.LOCALAPPDATA??os.homedir(),'OpenDRIVE-Atlas'),data=args.includes('--data-dir')?arg('--data-dir'):loadStorageLocation(path.join(app,'data'),path.join(app,'storage-location.json')).localPath,output=arg('--output',path.join(repo,'src/web/assets/scenario-assessments')),labels=arg('--labels',path.join(repo,'src/web/assets/scenario-labels'));
await mkdir(output,{recursive:true});const lock=path.join(output,'worker.lock');let handle;
try{handle=await open(lock,'wx');}catch(e){if(e.code!=='EEXIST')throw e;const pid=Number(await readFile(lock,'utf8'));let live=true;try{process.kill(pid,0);}catch{live=false;}if(live){console.log('Assessment worker already running');process.exit(0);}await unlink(lock);handle=await open(lock,'wx');}
await handle.writeFile(String(process.pid));await handle.close();let stop=false;for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{stop=true;});let store,selectedData=data;
const openStore=()=>createAssessmentStore({dataDirectory:selectedData,outputDirectory:output,labelDirectory:labels,databaseFile:arg('--assessment-db',path.join(repo,'output/scenario-assessment-20261125/scene-assessments.sqlite'))});
try{store=await openStore();do{if(!args.includes('--data-dir')){const next=loadStorageLocation(path.join(app,'data'),path.join(app,'storage-location.json')).localPath;if(next!==selectedData){store.close();selectedData=next;store=await openStore();}}const summary=await store.scan({onProgress:s=>{if(s.updated)console.log(JSON.stringify({updated:s.updated,total:s.total,errors:s.errors.length}));}});console.log(JSON.stringify(summary));if(args.includes('--once')){if(!summary.passed)process.exitCode=1;break;}await new Promise(resolve=>setTimeout(resolve,15000));}while(!stop);}finally{store?.close();await unlink(lock).catch(()=>{});}
