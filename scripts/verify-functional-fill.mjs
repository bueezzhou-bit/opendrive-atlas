import {readFile,writeFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {decodeProjectValue} from '../src/domain/atlas-project-codec.js';
import {inspectScenario} from '../src/domain/scenario-import.js';
import {createGeneralizationRunCache} from '../src/web/viewer-generalization-run-cache.js';
import {brakingReferenceOutcome} from '../src/domain/scenario-braking-comparison.js';
import {replayEnvironmentInputs} from '../src/domain/scenario-replay-inputs.js';

const root=process.argv[2]??'D:/Atlas-runtime/functional-fill-20261118',perKind=Number(process.argv.find(a=>a.startsWith('--per-kind='))?.slice(11))||Infinity,hash=v=>createHash('sha256').update(v).digest('hex'),database=new DatabaseSync('D:/OpenDRIVE-Atlas/data/atlas.sqlite',{readOnly:true}),jobs=new Map(),contextCache=new Map(),blobCache=new Map();let blobBytes=0;
const reportFile=root+'/archive-verification.json',report=JSON.parse(await readFile(reportFile,'utf8').catch(()=>'{"version":1,"rows":{},"errors":[]}'));
if(process.argv.includes('--fresh'))report.rows={};
for(const file of ['campaign.json','reference-campaign.json','reference-original-campaign.json','reference-supplement-campaign.json','danger-campaign.json','danger-supplement-campaign.json']){
 const state=JSON.parse(await readFile(root+'/'+file,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return '{"jobs":[]}';}));
 for(const row of state.jobs.filter(j=>j.jobId)){const j=JSON.parse(await readFile('D:/OpenDRIVE-Atlas/data/tasks/'+row.jobId+'/job.json','utf8')),version=JSON.parse(database.prepare('SELECT payload FROM project_versions WHERE project_id=? AND version_id=?').get(j.projectId,j.versionId).payload);jobs.set('task-context-'+row.jobId,{...row,plan:version.state.generationRequirements,cohort:file});}
}
const decode=value=>decodeProjectValue(value,async ref=>{
 assert(/^[a-f0-9]{64}$/.test(ref.hash));if(blobCache.has(ref.hash))return blobCache.get(ref.hash);
 const bytes=await readFile('D:/OpenDRIVE-Atlas/data/blobs/'+ref.hash);assert.equal(bytes.length,ref.size);assert.equal(hash(bytes),ref.hash);
 const blob=new Blob([bytes]);while(blobBytes+bytes.length>64*1024*1024&&blobCache.size){const [key,old]=blobCache.entries().next().value;blobBytes-=old.size;blobCache.delete(key);}if(blob.size<=64*1024*1024){blobCache.set(ref.hash,blob);blobBytes+=blob.size;}return blob;
});
async function context(id){if(contextCache.has(id))return contextCache.get(id);const row=database.prepare("SELECT payload FROM library_records WHERE bucket='contexts' AND id=?").get(id);assert(row,'Missing archive context');const value=await decode(JSON.parse(row.payload)),plan=jobs.get(id).plan;
 assert(plan&&plan.originalNativeProof);assert.equal(hash(value.sourceXml),plan.sceneSha256);assert.equal(hash(new Uint8Array(await value.targetMap.arrayBuffer())),plan.mapSha256);assert.equal(hash(value.catalogs[0].xml),plan.catalogSha256);
 if(contextCache.size>=2)contextCache.delete(contextCache.keys().next().value);contextCache.set(id,value);return value;}
const refs=database.prepare("SELECT id,version,json_extract(payload,'$.contextId') AS contextId,json_extract(payload,'$.kind') AS kind FROM library_records WHERE bucket='assets' AND json_extract(payload,'$.deletedAt') IS NULL ORDER BY id").all().filter(r=>jobs.has(r.contextId)),checked={nominal:0,danger:0,edge:0},identities=new Map(Object.entries(report.rows).filter(([,r])=>r.identity).map(([id,r])=>[r.identity,id]));report.errors=[];
try{for(const ref of refs){
 if(checked[ref.kind]>=perKind)continue;
 const saved=report.rows[ref.id];if(saved?.version===ref.version&&saved.identity){checked[ref.kind]++;continue;}
 try{const row=database.prepare("SELECT payload,version FROM library_records WHERE bucket='assets' AND id=?").get(ref.id),record=await decode(JSON.parse(row.payload)),entry=record.entry,info=jobs.get(record.contextId),plan=info.plan,ctx=await context(record.contextId);
  assert(!record.deletedAt);assert.equal(record.templateId,info.templateId);assert.equal(entry.admission.accepted,true);assert.equal(entry.admission.metrics.valid,true);assert.equal(entry.admission.metrics.classifiedKind,record.kind);assert.deepEqual(record.functional.classifications,[record.kind]);assert.equal(record.execution.complete,true);assert.equal(entry.risk.status,'evaluated');assert.equal(entry.risk.baseline.model,plan.riskOptions.baselineModel);
  const identity=record.templateId+'\0'+record.functional.planId+'\0'+record.functional.sampleKey;assert(!identities.has(identity)||identities.get(identity)===record.id,'Duplicate accepted input in one semantic plan');identities.set(identity,record.id);
  for(const d of plan.generalization.dimensions){const v=entry.values[d.id];assert(Number.isFinite(v)&&v>=d.min-1e-8&&v<=d.max+1e-8);assert(Math.abs((v-d.min)/d.step-Math.round((v-d.min)/d.step))<1e-7);if(d.integer)assert(Number.isInteger(v));}
  if(plan.refinement)assert(!plan.refinement.excludedSpeedPercentValues.includes(entry.values['parameter:AtlasSpeedPercent']));
  const braking=brakingReferenceOutcome(entry.risk,2).state;if(record.kind==='danger')assert(['red','orange'].includes(braking));else{assert(['none','green'].includes(braking));assert.equal(entry.admission.metrics.danger,false);assert.equal(entry.admission.metrics[record.kind],true);if(record.kind==='nominal')assert.equal(entry.admission.metrics.edge,false);}
  const cache=createGeneralizationRunCache();assert(cache.putPrepared('archive',record.packet).ok);const run=await cache.getAsync('archive');assert.equal(run.ended,true);assert(run.frames.length>2);assert.equal(run.riskBaseline.model,plan.riskOptions.baselineModel);
  if(plan.riskOptions.baselineModel==='low-speed-signed-motion-v1'){assert.equal(run.riskBaseline.status,'recorded');assert(run.frames.every(f=>Math.abs(f.states.find(s=>s.name===run.ego).speed)<=4.2+1e-5));}
  const parameters=new Map(run.replayInputs.parameters.map(p=>[p.name,p.value]));for(const [id,value]of Object.entries(entry.values))if(id.startsWith('parameter:'))assert(Math.abs(Number(parameters.get(id.slice(10)))-value)<1e-8,'Retained parameter differs from execution');
  const environment=replayEnvironmentInputs(run)[0];if(entry.values['parameter:AtlasVisibilityM']!==undefined)assert.equal(environment.visibility,entry.values['parameter:AtlasVisibilityM']);if(entry.values['parameter:AtlasFriction']!==undefined)assert(Math.abs(environment.friction-entry.values['parameter:AtlasFriction'])<1e-8);
  if(plan.generalization.parameters.AtlasTrafficInterference){const actor=run.entities.find(e=>['AtlasInteractionVehicle','AtlasRampFollowingVehicle'].includes(e.name));assert(actor);assert(run.frames.some(f=>f.states.some(s=>s.name===actor.name&&s.visible)));}
  const replay=inspectScenario(entry.adaptedXml);assert(replay.parameters.some(p=>p.name==='AtlasReplayMotionRole'));assert(!record.templateTitle.includes('\uFFFD'));
  report.rows[record.id]={version:row.version,identity,caseId:info.caseId,templateId:record.templateId,kind:record.kind,braking,model:run.riskBaseline.model,frames:run.frames.length,naturalEnd:true,hashesVerified:true,parameters:entry.values,environment,contextId:record.contextId};cache.clear();checked[record.kind]++;
 }catch(error){report.errors.push({id:ref.id,contextId:ref.contextId,error:error.stack});}
 if((checked.nominal+checked.danger+checked.edge)%50===0){report.checkedAt=new Date().toISOString();await writeFile(reportFile,JSON.stringify(report,null,2));console.log(JSON.stringify({checked,errors:report.errors.length}));}
}
 report.checkedAt=new Date().toISOString();report.currentSnapshotRecords=refs.length;report.verifiedRecords=Object.keys(report.rows).length;report.checkedRecordsPassed=report.errors.length===0;report.completeSnapshot=refs.every(r=>report.rows[r.id]?.version===r.version);report.passed=report.checkedRecordsPassed&&report.completeSnapshot;await writeFile(reportFile,JSON.stringify(report,null,2));console.log(JSON.stringify({snapshotRecords:refs.length,verified:report.verifiedRecords,checked,passed:report.passed,completeSnapshot:report.completeSnapshot,errors:report.errors.slice(0,5)}));if(report.errors.length)process.exitCode=1;
}finally{database.close();}
