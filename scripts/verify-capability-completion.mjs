import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
import {decodeProjectValue} from '../src/domain/atlas-project-codec.js';
import {inspectScenario} from '../src/domain/scenario-import.js';
import {createGeneralizationRunCache} from '../src/web/viewer-generalization-run-cache.js';
import {brakingReferenceOutcome} from '../src/domain/scenario-braking-comparison.js';

const [stage,stateFile,reportFile]=process.argv.slice(2),campaign=JSON.parse(await readFile(stateFile,'utf8')),base=new URL(campaign.endpoint);
assert(['127.0.0.1','localhost','[::1]'].includes(base.hostname));
const hash=v=>createHash('sha256').update(v).digest('hex'),get=async p=>{const r=await fetch(base.origin+p);assert(r.ok,p+': '+r.status);return r.json();};
const report={passed:false,verifiedAt:new Date().toISOString(),templates:[],pending:[],scope:'actual stored source inputs, unique classification, model separation, minimum counts and retained replay'};
for(const row of campaign.jobs){
 const job=await get('/api/tasks/'+row.jobId+'?limit=100');if(job.status!=='completed'||job.resultPublishing){report.pending.push({id:row.caseId,status:job.status});continue;}
 const plan=JSON.parse(await readFile(path.join(stage,row.caseId,'execution-plan.json'),'utf8')),counts={nominal:0,danger:0,edge:0},identities=new Set(),blobCache=new Map(),result={id:row.caseId,jobId:job.id,model:plan.riskOptions.baselineModel,passed:false,counts,rows:[],failures:job.counts.failed};
 const decode=value=>decodeProjectValue(value,async ref=>{if(!blobCache.has(ref.hash))blobCache.set(ref.hash,(async()=>{const r=await fetch(base.origin+'/api/projects/blob/'+ref.hash);assert(r.ok);const b=new Uint8Array(await r.arrayBuffer());assert.equal(b.byteLength,ref.size);assert.equal(hash(b),ref.hash);return new Blob([b]);})());return blobCache.get(ref.hash);});
 try{let total=Infinity;for(let offset=0;offset<total;offset+=20){const page=await get(`/api/tasks/${job.id}/results?offset=${offset}&limit=20`);total=page.total;
  for(const raw of page.items){const {record,context}=await decode(raw),entry=record.entry,values=entry.values,identity=JSON.stringify(Object.entries(values).sort());assert(!identities.has(identity),'Duplicate accepted parameters');identities.add(identity);
   for(const d of plan.generalization.dimensions){const v=values[d.id];assert(Number.isFinite(v)&&v>=d.min-1e-8&&v<=d.max+1e-8);assert(Math.abs(v*100-Math.round(v*100))<1e-7);assert(d.step>=.05&&Math.abs((v-d.min)/d.step-Math.round((v-d.min)/d.step))<1e-7);}
   assert.equal(entry.admission.accepted,true);assert.equal(entry.admission.metrics.classifiedKind,record.kind);assert.deepEqual(record.functional.classifications,[record.kind]);assert.equal(record.execution.complete,true);assert.equal(entry.riskOptions.baselineModel,plan.riskOptions.baselineModel);assert.equal(entry.risk.baseline.model,plan.riskOptions.baselineModel);
   const braking=brakingReferenceOutcome(entry.risk,2).state,metrics=entry.admission.metrics;if(record.kind==='danger')assert(['red','orange'].includes(braking));else{assert.equal(metrics.danger,false);assert.equal(metrics[record.kind],true);if(record.kind==='nominal')assert.equal(metrics.edge,false);}
   assert.equal(hash(await context.targetMap.text()),plan.mapSha256);assert(context.route.segments.length&&context.route.dense.length>=2&&context.route.distance>1);
   const cache=createGeneralizationRunCache();assert(cache.putPrepared('record',record.packet).ok);const run=await cache.getAsync('record');assert(run.ended&&run.frames.length>2);assert.equal(run.riskBaseline.model,plan.riskOptions.baselineModel);
   const low=plan.sourceRecipe.lowSpeedModel;if(low){assert.equal(run.riskBaseline.status,'recorded');assert(run.riskBaseline.maximumSpeedMps===4.2);assert(run.frames.every(f=>Math.abs(f.states.find(s=>s.name==='Ego').speed)<=4.2+1e-5));}
   const speed=values['parameter:SpeedFactor'];for(const [key,events]of Object.entries(plan.localStates))for(const expected of events){const time=expected.time/speed,frame=run.frames.find(f=>f.time>=time+.1);if(time>=run.duration-.1)continue;assert(frame,`${record.id}: missing state observation`);const next=events.find(e=>e.time>expected.time);if(next&&(next.time/speed)<frame.time)continue;assert.equal(frame.ruleStates?.[key],String(expected.value),`${record.id}: ${key} at ${time}`);}
   const hazard=run.frames[0].states.find(s=>s.name===plan.trafficInterference.actor);assert(hazard?.visible,'Traffic interference was not enabled');
   const parameters=new Map(run.replayInputs.parameters.map(p=>[p.name,p.value]));assert.equal(parameters.get('TrafficInterference'),'true');assert.equal(parameters.get('FunctionalRiskModel'),plan.riskOptions.baselineModel);
   const xml=inspectScenario(entry.adaptedXml);assert(xml.parameters.some(p=>p.name==='AtlasReplayMotionRole'));const live=await get('/api/storage/record?bucket=assets&id='+encodeURIComponent(record.id));assert(live&&!live.deleted);const stored=await decode(live.value);assert.equal(stored.entry.risk.baseline.model,plan.riskOptions.baselineModel);
   counts[record.kind]++;result.rows.push({id:record.id,kind:record.kind,braking,model:run.riskBaseline.model,databaseVersion:live.version,visibleInterference:true,statesVerified:true});cache.clear();
  }
 }
 assert(counts.nominal>=30&&counts.danger>=10&&counts.edge>=10,'Minimum quantities not reached');assert.equal(counts.nominal,job.progress.nominal);assert.equal(counts.danger,job.progress.danger);assert.equal(counts.edge,job.progress.edge);result.passed=true;
 }catch(error){result.error=error.stack;process.exitCode=1;}
 report.templates.push(result);await writeFile(reportFile,JSON.stringify(report,null,2));console.log(JSON.stringify({id:row.caseId,counts,passed:result.passed,error:result.error}));
}
report.passed=!report.pending.length&&report.templates.length===campaign.jobs.length&&report.templates.every(t=>t.passed);await writeFile(reportFile,JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;
