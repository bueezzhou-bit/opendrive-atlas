import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {DatabaseSync} from 'node:sqlite';
import {decodeProjectValue} from '../src/domain/atlas-project-codec.js';
import {buildScenarioPackage} from '../src/domain/scenario-package.js';
import {retainScenarioReplayInputs} from '../src/domain/scenario-replay-inputs.js';
const root='D:/Atlas-runtime/road-rules-20261123',data='D:/OpenDRIVE-Atlas/data',db=new DatabaseSync(data+'/atlas.sqlite',{readOnly:true});
await mkdir(root+'/packages',{recursive:true});
try{for(const suffix of ['001','013']){
 const id='RTC-2025007785-C-'+suffix+'-01',raw=db.prepare("SELECT payload FROM library_records WHERE bucket='assets' AND id=?").get('standard-20261123-'+id),record=await decodeProjectValue(JSON.parse(raw.payload),async ref=>new Blob([await readFile(data+'/blobs/'+ref.hash)]));
 const rawContext=db.prepare("SELECT payload FROM library_records WHERE bucket='contexts' AND id=?").get(record.contextId),context=await decodeProjectValue(JSON.parse(rawContext.payload),async ref=>new Blob([await readFile(data+'/blobs/'+ref.hash)]));
 let run=JSON.parse(gunzipSync(await readFile(root+'/native/'+id+'.bin')));run.bindings=(run.sourceSignals??[]).filter(h=>run.signalProgram?.signals?.some(s=>s.id===h.id&&s.controlled)).map(h=>({...h,key:JSON.stringify([h.roadId,h.id]),source:'signal:'+h.id}));run=retainScenarioReplayInputs({...run,ego:'Ego',adaptation:{mode:'rigid',source:'edited-source'}},record.entry.xml,record.entry.parameters);
 const zip=await buildScenarioPackage({xml:record.entry.xml,name:id+'.xosc',parameters:record.entry.parameters,catalogs:context.catalogs,sourceMap:context.sourceMap,targetMap:context.targetMap,run});await writeFile(root+'/packages/'+id+'.zip',Buffer.from(await zip.arrayBuffer()));
} }finally{db.close();}
console.log(JSON.stringify({packages:2,source:'canonical-new-archives',profiles:['1.3','1.4']}));
