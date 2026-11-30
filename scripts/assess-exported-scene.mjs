import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {createHash} from 'node:crypto';
import {decodeProjectValue} from '../src/domain/atlas-project-codec.js';
import {buildSceneAssessment} from '../src/domain/scenario-assessment.js';
const data=process.argv.includes('--data-dir')?process.argv[process.argv.indexOf('--data-dir')+1]:'D:/OpenDRIVE-Atlas/data',db=new DatabaseSync(data+'/atlas.sqlite',{readOnly:true}),hash=v=>createHash('sha256').update(v).digest('hex'),contexts=new Map();
async function decoded(value){return decodeProjectValue(value,async ref=>{const bytes=await readFile(data+'/blobs/'+ref.hash);if(bytes.length!==ref.size||hash(bytes)!==ref.hash)throw Error('Archive evidence blob checksum mismatch');return new Blob([bytes]);});}
const mapReplay=xml=>xml.replace(/<(?:\w+:)?LogicFile\b[^>]*\/>/g,tag=>tag.replace(/\bfilepath\s*=\s*(['"])[\s\S]*?\1/,'filepath="maps/source.xodr"')).replace(/<(?:\w+:)?Directory\b[^>]*\/>/g,tag=>tag.replace(/\bpath\s*=\s*(['"])[\s\S]*?\1/,'path="catalogs"'));
try{for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
 try{const {scene,label}=JSON.parse(line),row=db.prepare("SELECT version,payload FROM library_records WHERE bucket='assets' AND id=?").get(scene.id);let entry={},binding={status:'unmatched',reason:'No exact immutable archive version available'};
  if(row?.version===scene.version){const asset=JSON.parse(row.payload);let context=contexts.get(asset.contextId);if(!context){const raw=db.prepare("SELECT payload FROM library_records WHERE bucket='contexts' AND id=?").get(asset.contextId);if(!raw)throw Error('Matching record context missing');context=JSON.parse(raw.payload);if(contexts.size>128)contexts.delete(contexts.keys().next().value);contexts.set(asset.contextId,context);}
   const target=context.targetMap??context.sourceMap,mapFile=label.resources.package_files.find(f=>f.path.endsWith('.xodr'));
   const xml=await decoded(asset.entry.adaptedXml??asset.entry.xml),rewritten=mapReplay(String(xml)),mapMatch=target?.hash===mapFile?.sha256,xmlMatch=hash(rewritten)===label.resources.source_xosc_sha256;
   const valuesMatch=Object.entries(scene.values??{}).every(([key,value])=>asset.entry.values?.[key]===value),sameIdentity=asset.templateId===scene.templateId&&asset.kind===scene.kind;
   binding={status:mapMatch&&xmlMatch&&valuesMatch&&sameIdentity?'exact_match':'unmatched',recordVersion:row.version,expectedRecordVersion:scene.version,replayTextSha256:hash(rewritten),mapSha256:target?.hash??null,mapMatch,xmlMatch,valuesMatch,sameIdentity};
   if(binding.status==='exact_match')entry=asset.entry;
  }
  const assessment=buildSceneAssessment({entry,labels:label,id:scene.id,templateId:scene.templateId});assessment.existingKind=scene.kind;assessment.evidence_binding={...binding,scope:'Exact archived record version plus path-rewritten exported replay, map hash and sample values; retained historical model evaluation, no fresh simulation'};assessment.export_snapshot=scene.version;assessment.artifact_binding={source_xosc_sha256:label.resources.source_xosc_sha256,map_sha256:label.resources.map_sha256,package_files:label.resources.package_files};
  process.stdout.write(JSON.stringify({assessment})+'\n');
 }catch(error){process.stdout.write(JSON.stringify({error:error.stack})+'\n');}
}}finally{db.close();}
