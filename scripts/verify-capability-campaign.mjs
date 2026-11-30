import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {decodeProjectValue} from '../src/domain/atlas-project-codec.js';
import {inspectScenario} from '../src/domain/scenario-import.js';
import {createGeneralizationRunCache} from '../src/web/viewer-generalization-run-cache.js';
import {capabilityQuotaStatus} from '../src/domain/functional-capability-campaign.js';

/** Read-only verification of actual archived packets, not a second simulation or publication. */
export async function verifyCapabilityCampaign({stage,stateFile,reportFile}){
 const campaign=JSON.parse(await readFile(stateFile,'utf8')),base=new URL(campaign.endpoint);
 assert(['127.0.0.1','localhost','[::1]'].includes(base.hostname));
 const get=async p=>{const r=await fetch(base.origin+p,{headers:{'Cache-Control':'no-cache'}});assert(r.ok,`${p}: ${r.status}`);return r.json();};
 const report={passed:false,verifiedAt:new Date().toISOString(),templates:[],pending:[]};
 for(const row of campaign.jobs){
  const job=await get('/api/tasks/'+row.jobId+'?limit=100');
  if(job.status!=='completed'||job.resultPublishing){report.pending.push({id:row.caseId,status:job.status});continue;}
  const plan=JSON.parse(await readFile(path.join(stage,row.caseId,'execution-plan.json'),'utf8'));
  const verified={id:row.caseId,jobId:job.id,counts:{nominal:0,danger:0,edge:0},nativeCompleted:job.counts.completed,nativeFailed:job.counts.failed,rows:[],coverage:job.progress.coverage};
  const identities=new Set(),blobCache=new Map();let total=Infinity;
  const decode=raw=>decodeProjectValue(raw,async ref=>{
   if(!blobCache.has(ref.hash))blobCache.set(ref.hash,(async()=>{const r=await fetch(base.origin+'/api/projects/blob/'+ref.hash);assert(r.ok);const bytes=await r.arrayBuffer();assert.equal(bytes.byteLength,ref.size);assert.equal(createHash('sha256').update(new Uint8Array(bytes)).digest('hex'),ref.hash);return new Blob([bytes]);})());
   return blobCache.get(ref.hash);
  });
  for(let offset=0;offset<total;offset+=20){
   const page=await get(`/api/tasks/${job.id}/results?offset=${offset}&limit=20`);total=page.total;
   for(const raw of page.items){
    const {record,context}=await decode(raw),values=record.entry.values;
    for(const d of plan.generalization.dimensions){const v=values[d.id];assert(Number.isFinite(v)&&v>=d.min-1e-8&&v<=d.max+1e-8);assert(Math.abs(v-Math.round(v*100)/100)<1e-8);assert(Math.abs((v-d.min)/d.step-Math.round((v-d.min)/d.step))<1e-7);}
    const identity=JSON.stringify(Object.entries(values).sort());assert(!identities.has(identity),'Duplicate accepted input');identities.add(identity);
    assert.equal(record.functional.classifications.length,1);assert.equal(record.functional.classifications[0],record.kind);assert.equal(record.entry.admission.accepted,true);
    assert.equal(record.entry.admission.metrics.classifiedKind,record.kind);assert.equal(record.execution.complete,true);
    const metrics=record.entry.admission.metrics;
    if(record.kind==='danger')assert(['red','orange'].includes(metrics.brakingReference));
    else{assert.equal(metrics.danger,false);assert.equal(metrics[record.kind],true);if(record.kind==='nominal')assert.equal(metrics.edge,false);}
    assert(context.route.segments.length&&context.route.waypoints.length>=2&&context.route.distance>1700);
    inspectScenario(record.entry.adaptedXml);
    const cache=createGeneralizationRunCache();assert(cache.putPrepared('case',record.packet).ok);const run=await cache.getAsync('case');assert(run.ended);assert(run.frames.length>2);
    const speed=values['parameter:SpeedFactor'],onset=values['parameter:InputOnset'];
    assert(Math.abs(run.frames[1].states.find(s=>s.name==='Ego').speed-plan.referenceSpeedKmh/3.6*speed)<.15,'Executable speed must agree with the declared multiplier and m/s conversion');
    for(const [key,events]of Object.entries(plan.localStates))for(const expected of events){
     const time=plan.synchronizedTimes?.includes(expected.time)?expected.time/speed:plan.requestRelativeTimes?.includes(expected.time)||expected.time>=4&&expected.time<=5.2?(onset+expected.time-5)/speed:expected.time;
     const frame=run.frames.find(f=>f.time>=time+.1);assert(frame,`${row.caseId}: missing input observation at ${time}`);assert.equal(frame.ruleStates[key],String(expected.value),`${record.id}: ${key}`);
    }
    if(plan.safeDisableTime){const disabled=run.frames.filter(f=>f.ruleStates?.RuleState_systemAvailability==='disabled-local'),sourceProfile=run.riskBaseline?.model==='unbraked-route-v1'&&run.riskBaseline.changed?new Map(run.riskBaseline.sourceProfile.map(p=>[p.time,p.speed])):null;assert(disabled.length&&disabled.every(f=>Math.abs(sourceProfile?sourceProfile.get(f.time):f.states.find(s=>s.name==='Ego').speed)<.05),'Disable state preceded the source reference stop');}
    for(const step of plan.lightSequence??[]){const frame=run.frames.find(f=>f.time>step.time+.1),mode=step.mode==='off'?0:step.mode==='flashing'?2:1;assert.equal(frame.states.find(s=>s.name==='Ego').lights?.[step.type]?.mode,mode,`${record.id}: native ${step.type} at ${step.time}`);}
    if(plan.matrixCase?.state?.key==='light'){
     const type=plan.matrixCase.state.changed,flashing=['warningLights','indicatorLeft','indicatorRight'].includes(type),start=onset/speed,end=plan.lightSequence?.find(s=>s.type===type&&s.mode==='off')?.time??Infinity,lights=run.frames.filter(f=>f.time>start+.1&&f.time<end).map(f=>f.states.find(s=>s.name==='Ego').lights?.[type]);
     assert.equal(run.frames[0].states.find(s=>s.name==='Ego').lights?.[type]?.mode,0);assert(lights.length&&lights.every(l=>l?.mode===(flashing?2:1)),'Native light mode differs from the functional state');if(flashing)assert.equal(new Set(lights.map(l=>l.emitting)).size,2);
    }
    const obstacle=run.frames[0].states.find(s=>s.name===plan.trafficInterference.actor);assert(obstacle);assert(Math.abs(obstacle.position[0]-(40+values['parameter:ObstacleDistance']))<.05);
    const archived=await get('/api/storage/record?bucket=assets&id='+encodeURIComponent(record.id));assert(archived&&!archived.deleted);
    verified.counts[record.kind]++;
    verified.rows.push({id:record.id,kind:record.kind,values,frames:run.frames.length,naturalEnd:true,routeRestorable:true,statesVerified:true});cache.clear();
   }
  }
  verified.quota=capabilityQuotaStatus(verified.counts);assert(verified.quota.reached);assert.equal(total,job.counts.qualified);
  // A queued job may finish while earlier templates are audited; read its index after publication.
  const inventory=await get('/api/storage/template-counts'),group=inventory.groups.find(g=>g.id===row.templateId);assert(group);assert.equal(group.total,total);
  const checkpointItems=[...job.items];for(let offset=job.items.length;offset<job.filteredTotal;offset+=100){const page=await get(`/api/tasks/${job.id}?offset=${offset}&limit=100`);checkpointItems.push(...page.items);}
  if(job.counts.failed===0){assert.equal(job.pipeline.executed,job.counts.completed);assert(checkpointItems.every(i=>i.attempts===1&&i.dispatchRounds?.length===1),'Unexpected repeated execution in a fresh campaign task');}
  verified.inventory=group;verified.completedCheckpoint=checkpointItems.map(i=>({id:i.id,status:i.status,attempts:i.attempts,dispatchRounds:i.dispatchRounds}));
  report.templates.push(verified);console.log(JSON.stringify({verified:row.caseId,counts:verified.counts,nativeFailed:verified.nativeFailed}));
 }
 report.passed=report.templates.length>0;report.complete=report.pending.length===0;
 await writeFile(reportFile,JSON.stringify(report,null,2));return report;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [stage,stateFile,reportFile]=process.argv.slice(2);if(!reportFile)throw Error('Pass stage, campaign state and report files');
 await verifyCapabilityCampaign({stage,stateFile,reportFile});
}
