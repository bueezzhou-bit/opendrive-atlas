import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
import {decodeProjectValue,encodeProjectValue} from '../src/domain/atlas-project-codec.js';
import {createGeneralizationRunCache,prepareGeneralizationRunPacket} from '../src/web/viewer-generalization-run-cache.js';
import {retainScenarioReplayInputs} from '../src/domain/scenario-replay-inputs.js';
import {exportAdaptedScenario} from '../src/domain/scenario-export.js';

// Only derivative exports change. Keep source actions, native evidence, classification and immutable job history.
const [stateFile,audit]=process.argv.slice(2);if(!audit)throw Error('Pass a campaign state and audit directory');
const campaign=JSON.parse(await readFile(stateFile,'utf8')),origin=new URL(campaign.endpoint),model='sampled-functional-inputs-v1';
assert(['127.0.0.1','localhost','[::1]'].includes(origin.hostname));assert(!origin.username&&!origin.password);
await mkdir(audit,{recursive:true});const apply=process.argv.includes('--apply'),hash=v=>createHash('sha256').update(v).digest('hex');
const request=async(p,body)=>{const r=await fetch(origin.origin+p,{headers:{'Cache-Control':'no-cache',Origin:origin.origin,'Content-Type':'application/json'},...(body?{method:'POST',body:JSON.stringify(body)}:{})}),v=await r.json();if(!r.ok)throw Error(v.error??r.status);return v;};
const decode=raw=>decodeProjectValue(raw,async ref=>{const r=await fetch(origin.origin+'/api/projects/blob/'+ref.hash);assert(r.ok);return r.blob();});
const put=async blob=>{const r=await fetch(origin.origin+'/api/projects/blob',{method:'POST',headers:{Origin:origin.origin},body:blob});const ref=await r.json();if(!r.ok)throw Error(ref.error);return ref;};
const report={model,apply,at:new Date().toISOString(),passed:false,templates:[]};
try{
 for(const row of campaign.jobs){
  const job=await request('/api/tasks/'+row.jobId);assert.equal(job.status,'completed');assert(!job.resultPublishing);
  const result={id:row.caseId,jobId:job.id,updated:0,alreadyCurrent:0,records:[]};let total=Infinity;
  for(let offset=0;offset<total;offset+=20){
   const page=await request(`/api/tasks/${job.id}/results?offset=${offset}&limit=20`);total=page.total;
   for(const historical of page.items){
    const original=await decode(historical),id=original.record.id,current=await request('/api/storage/record?bucket=assets&id='+encodeURIComponent(id));
    assert(current&&!current.value.deletedAt,'Missing or user-deleted archive: '+id);const asset=await decode(current.value);
    assert.equal(asset.templateId,row.templateId);assert.equal(asset.contextId,original.record.contextId);assert.equal(asset.entry.xml,original.record.entry.xml,'User changed source; review needed');
    if(asset.exportRepair?.model===model&&asset.exportRepair.motionRoleRecorded){result.alreadyCurrent++;continue;}
    const cache=createGeneralizationRunCache();assert(cache.putPrepared(id,asset.packet).ok);const before=await cache.getAsync(id),run=retainScenarioReplayInputs(before,asset.entry.configuredXml??asset.entry.xml,asset.entry.parameters??{});
    assert.deepEqual(run.frames,before.frames);assert.deepEqual(run.executionEvidence,before.executionEvidence);
    const xml=exportAdaptedScenario(run,original.context.targetMap.name,{preserveSamples:true}),packet=await prepareGeneralizationRunPacket(run),stamp=randomUUID();
    assert(xml.includes('sampled functional inputs'));const updated={...asset,entry:{...asset.entry,adaptedXml:xml},packet,archiveVersion:stamp,exportRepair:{model,motionRoleRecorded:true,at:report.at,previousVersion:current.version,previousXmlSha256:hash(asset.entry.adaptedXml),sourceSha256:hash(asset.entry.xml),nativeReexecuted:false}};
    assert.deepEqual(updated.entry.risk,asset.entry.risk);assert.deepEqual(updated.entry.admission,asset.entry.admission);assert.equal(updated.kind,asset.kind);
    if(apply){
     // Back up the exact encoded record before an optimistic commit. No content-addressed blob is overwritten.
     await writeFile(path.join(audit,encodeURIComponent(id)+'.'+current.version+'.before.json'),JSON.stringify(current),'utf8');
     const encoded=await encodeProjectValue(updated,put),committed=await request('/api/storage/commit',{records:[{bucket:'assets',id,expectedVersion:current.version,value:encoded,stamp}]});
     const after=await request('/api/storage/record?bucket=assets&id='+encodeURIComponent(id));assert.equal(after.stamp,stamp);assert.equal(after.version,committed.records[0].version);
     result.records.push({id,version:after.version,previousVersion:current.version,xmlSha256:hash(xml),classificationUnchanged:true,nativeReexecuted:false});
    }else result.records.push({id,previousVersion:current.version,xmlSha256:hash(xml)});
    result.updated++;cache.clear();
   }
  }
  report.templates.push(result);await writeFile(path.join(audit,'repair-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({id:result.id,updated:result.updated,alreadyCurrent:result.alreadyCurrent}));
 }
 report.passed=true;
}finally{await writeFile(path.join(audit,'repair-report.json'),JSON.stringify(report,null,2));}
