import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import path from 'node:path';
import {decodeProjectValue} from '../domain/atlas-project-codec.js';
import {createSceneTags} from '../domain/scenario-labels.js';
import {buildSceneAssessment,TEST_ASSESSMENT_POLICY} from '../domain/scenario-assessment.js';
const hash=value=>createHash('sha256').update(value).digest('hex');
export const assessmentFile=id=>hash(id)+'.json.gz';
export async function createAssessmentStore({dataDirectory,outputDirectory,labelDirectory,databaseFile=path.join(outputDirectory,'assessments.sqlite')}={}){
 await mkdir(outputDirectory,{recursive:true});await mkdir(path.dirname(databaseFile),{recursive:true});const source=new DatabaseSync(path.join(dataDirectory,'atlas.sqlite'),{readOnly:true}),derived=new DatabaseSync(databaseFile);derived.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS assessments(id TEXT PRIMARY KEY, input_key TEXT NOT NULL, payload TEXT NOT NULL);');
 const labelGroups=new Map();let labelsManifest;let assessmentManifest={schema_version:'atlas-assessment-files-1.0',files:{}};try{assessmentManifest=JSON.parse(await readFile(path.join(outputDirectory,'manifest.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
 if(labelDirectory){try{labelsManifest=JSON.parse(await readFile(path.join(labelDirectory,'manifest.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}}
 const decode=value=>decodeProjectValue(value,async ref=>{const b=await readFile(path.join(dataDirectory,'blobs',ref.hash));if(b.length!==ref.size||hash(b)!==ref.hash)throw Error('评估资源摘要不匹配');return new Blob([b]);});
 const contexts=new Map(),texts=new Map();
 async function text(encoded){const key=JSON.stringify(encoded);if(texts.has(key))return texts.get(key);const decoded=await decode(encoded),value=decoded instanceof Blob?await decoded.text():String(decoded??'');if(texts.size>32)texts.delete(texts.keys().next().value);texts.set(key,value);return value;}
 async function labelFor(row,asset,sourceHash,mapHash){if(!labelsManifest?.templates?.[asset.templateId])return null;let group=labelGroups.get(asset.templateId);if(!group){group=JSON.parse(await readFile(path.join(labelDirectory,labelsManifest.templates[asset.templateId].index),'utf8'));labelGroups.set(asset.templateId,group);}const ref=group.cases[row.id];if(ref?.version!==row.version)return null;const bytes=await readFile(path.join(labelDirectory,ref.file));if(hash(bytes)!==ref.sha256)throw Error('评估输入标签摘要错误');const doc=JSON.parse(gunzipSync(bytes));return doc.resources.source_xosc_sha256===sourceHash&&doc.resources.map_sha256===mapHash?doc:null;}
 async function scan({onProgress=()=>{}}={}){
  if(labelDirectory){try{labelsManifest=JSON.parse(await readFile(path.join(labelDirectory,'manifest.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;labelsManifest=null;}labelGroups.clear();}
  const summary={policyVersion:TEST_ASSESSMENT_POLICY,total:0,updated:0,unchanged:0,errors:[],active:0,deleted:0,traits:{representativeness:{scored:0,high:0},danger:{scored:0,high:0},edge:{scored:0,high:0}},allocations:{}};
  for(const r of source.prepare("SELECT id,version,stamp,json_extract(payload,'$.contextId') contextId,json_extract(payload,'$.templateId') templateId,json_extract(payload,'$.deletedAt') deletedAt,json_extract(payload,'$.archiveVersion') archiveVersion FROM library_records WHERE bucket='assets' ORDER BY rowid").all()){
   try{let context=contexts.get(r.contextId);const cr=source.prepare("SELECT version,payload,updated_at FROM library_records WHERE bucket='contexts' AND id=?").get(r.contextId);if(!cr)throw Error('场景上下文缺失');if(!context||context.version!==cr.version){context={version:cr.version,value:JSON.parse(cr.payload),updated:cr.updated_at,contentHash:hash(cr.payload)};if(contexts.size>64)contexts.delete(contexts.keys().next().value);contexts.set(r.contextId,context);}
    let labelRevision=null;const indexRef=labelsManifest?.templates?.[r.templateId];if(indexRef?.index){let group=labelGroups.get(r.templateId);if(!group){group=JSON.parse(await readFile(path.join(labelDirectory,indexRef.index),'utf8'));labelGroups.set(r.templateId,group);}const ref=group.cases?.[r.id];if(ref?.version===r.version)labelRevision=ref.sha256;}
    const key=hash(JSON.stringify([TEST_ASSESSMENT_POLICY,r.version,context.contentHash,labelRevision])),old=derived.prepare('SELECT input_key,payload FROM assessments WHERE id=?').get(r.id);let assessment;
    if(old?.input_key===key){assessment=JSON.parse(old.payload);summary.unchanged++;}
    else{const raw=source.prepare("SELECT payload,updated_at FROM library_records WHERE bucket='assets' AND id=? AND version=?").get(r.id,r.version);if(!raw)continue;const asset=JSON.parse(raw.payload),entry=asset.entry??{},xml=await text(entry.xml),mapXml=await text(context.value.targetMap??context.value.sourceMap),sourceHash=hash(xml),mapHash=hash(mapXml);let labels=await labelFor(r,asset,sourceHash,mapHash);if(!labels)labels=await createSceneTags({id:r.id,templateId:asset.templateId,xml,mapXml});const changedContext=old&&JSON.parse(old.payload).binding?.recordVersion===r.version&&JSON.parse(old.payload).binding?.contextHash!==context.contentHash;const assessmentEntry=changedContext?{...entry,sourceStale:true}:entry;
     assessment=buildSceneAssessment({entry:assessmentEntry,labels,id:r.id,templateId:asset.templateId});assessment.binding={recordVersion:r.version,archiveVersion:r.archiveVersion??null,source_xosc_sha256:sourceHash,map_sha256:mapHash,contextVersion:context.version,contextHash:context.contentHash,inputKey:key,labelSha256:labelRevision};assessment.deleted=Boolean(r.deletedAt);assessment.evaluatedAt=new Date().toISOString();
     if(source.prepare("SELECT version FROM library_records WHERE bucket='assets' AND id=?").get(r.id)?.version!==r.version)continue;
     const digest=hash(r.id),pointer=assessmentManifest.files[digest],versioned=digest+'-'+key+'.json.gz',name=pointer?versioned:assessmentFile(r.id),file=path.join(outputDirectory,name),bytes=gzipSync(JSON.stringify(assessment));await writeFile(file+'.tmp',bytes);
     try{await rename(file+'.tmp',file);}catch(e){if(!['EPERM','EACCES','EBUSY'].includes(e.code)||pointer)throw e;const next=path.join(outputDirectory,versioned);await writeFile(next+'.tmp',bytes);await rename(next+'.tmp',next);assessmentManifest.files[digest]={file:versioned,archiveVersion:r.archiveVersion??null};}
     if(pointer)assessmentManifest.files[digest]={file:versioned,archiveVersion:r.archiveVersion??null};
     if(pointer||assessmentManifest.files[digest]){const index=path.join(outputDirectory,'manifest.json');await writeFile(index+'.tmp',JSON.stringify(assessmentManifest));await rename(index+'.tmp',index);}
     derived.prepare('INSERT INTO assessments VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET input_key=excluded.input_key,payload=excluded.payload').run(r.id,key,JSON.stringify(assessment));summary.updated++;
    }
    summary.total++;summary[r.deletedAt?'deleted':'active']++;if(!r.deletedAt){for(const [key,value]of Object.entries(assessment.evaluation.traits)){if(value.score!==null)summary.traits[key].scored++;if(value.score!==null&&value.score>=80)summary.traits[key].high++;}const name=assessment.allocation.recommendation;summary.allocations[name]=(summary.allocations[name]??0)+1;}
   }catch(error){summary.errors.push({id:r.id,message:error.message});}
   if((summary.total+summary.errors.length)%500===0)await onProgress(summary);
  }
  summary.finishedAt=new Date().toISOString();summary.passed=summary.errors.length===0;await writeFile(path.join(outputDirectory,'status.json.tmp'),JSON.stringify(summary));await rename(path.join(outputDirectory,'status.json.tmp'),path.join(outputDirectory,'status.json'));return summary;
 }
 return {scan,close(){source.close();derived.close();},get(id){const row=derived.prepare('SELECT payload FROM assessments WHERE id=?').get(id);return row?JSON.parse(row.payload):null;}};
}
