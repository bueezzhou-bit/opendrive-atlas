import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {decodeProjectValue} from '../src/domain/atlas-project-codec.js';
import {createGeneralizationRunCache} from '../src/web/viewer-generalization-run-cache.js';
import {createAtlasServer} from '../src/server.js';
import {exportAdaptedScenario} from '../src/domain/scenario-export.js';
import {evaluateScenarioRisk} from '../src/domain/scenario-risk.js';
import {brakingReferenceOutcome} from '../src/domain/scenario-braking-comparison.js';
import assert from 'node:assert/strict';

const [stateFile,reportFile]=process.argv.slice(2);if(!reportFile)throw Error('Pass a campaign state file and round-trip report file');
const campaign=JSON.parse(await readFile(stateFile,'utf8')),origin=new URL(campaign.endpoint);assert(['127.0.0.1','localhost','[::1]'].includes(origin.hostname));
const get=async p=>{const r=await fetch(origin.origin+p,{headers:{'Cache-Control':'no-cache'}});assert(r.ok);return r.json();};
const report=await readFile(reportFile,'utf8').then(JSON.parse).catch(e=>{if(e.code!=='ENOENT')throw e;return {passed:false,templates:[]};});
const temporary=path.join(path.dirname(path.resolve(reportFile)),'roundtrip-temp');await mkdir(temporary,{recursive:true});process.env.ATLAS_SCENARIO_TEMP_DIR=temporary;
const app=createAtlasServer({dataDirectory:null});await new Promise(r=>app.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.address().port;
const post=async(p,body)=>{const r=await fetch(base+p,{method:'POST',body}),v=await r.json();if(!r.ok)throw Error(v.error);return v;};
try{
 report.pending=[];
 for(const row of campaign.jobs){
  const job=await get('/api/tasks/'+row.jobId);if(job.status!=='completed'||job.resultPublishing){report.pending.push(row.caseId);continue;}
  if(report.templates.some(t=>t.jobId===job.id&&t.resultVersionId===job.resultVersionId&&t.passed))continue;
  const picked=new Map();let total=Infinity;
  for(let offset=0;offset<total&&picked.size<3;offset+=20){const page=await get(`/api/tasks/${job.id}/results?offset=${offset}&limit=20`);total=page.total;for(const item of page.items)if(!picked.has(item.record.kind))picked.set(item.record.kind,item);}
  const result={id:row.caseId,jobId:job.id,resultVersionId:job.resultVersionId,passed:false,cases:[]};
  try{
   for(const kind of ['nominal','danger','edge']){
    assert(picked.has(kind));const readBlob=ref=>fetch(origin.origin+'/api/projects/blob/'+ref.hash).then(r=>{assert(r.ok);return r.blob();}),sample=await decodeProjectValue(picked.get(kind),readBlob),{context}=sample;
    const database=process.argv.includes('--database')?await get('/api/storage/record?bucket=assets&id='+encodeURIComponent(sample.record.id)):null,record=database?await decodeProjectValue(database.value,readBlob):sample.record;
    const cache=createGeneralizationRunCache();assert(cache.putPrepared('case',record.packet).ok);const saved=await cache.getAsync('case');
    const xml=process.argv.includes('--rebuild')?exportAdaptedScenario(saved,context.targetMap.name,{preserveSamples:true,sourceXml:record.entry.xml,parameters:record.entry.parameters}):record.entry.adaptedXml;
    const exportFile=path.join(path.dirname(path.resolve(reportFile)),row.caseId+'-'+kind+'-roundtrip.xosc');await writeFile(exportFile,xml);
    const {token}=await post('/api/scenario/map',await context.targetMap.text()),native=await post('/api/scenario/compile',JSON.stringify({xml,mapToken:token,catalogs:context.catalogs.map(c=>c.xml),duration:saved.duration+.1,terminationPolicy:'stop-trigger'}));
    assert(native.ended);let positionError=0,speedError=0;
    for(const time of [1,2,6,9.5,13.5,20,35]){const a=saved.frames.find(f=>f.time>=time),b=native.frames.find(f=>f.time>=time);assert(a&&b);assert.deepEqual(b.ruleStates,a.ruleStates,`Exported state differs at ${time}`);
     for(const actor of a.states){const actual=b.states.find(s=>s.name===actor.name);assert(actual);positionError=Math.max(positionError,Math.hypot(...actor.position.map((v,i)=>v-actual.position[i])));speedError=Math.max(speedError,Math.abs(actor.speed-actual.speed));for(const [type,light]of Object.entries(actor.lights??{})){assert.equal(actual.lights?.[type]?.mode,light.mode);assert.equal(actual.lights?.[type]?.emitting,light.emitting,`${actor.name}/${type} emission differs at ${time}`);}}
    }
    assert(positionError<.03,`Exported trajectory error ${positionError}m`);assert(speedError<.15,`Exported speed error ${speedError}m/s`);
    let brakingClass;
    if(process.argv.includes('--risk')){const risk=evaluateScenarioRisk({...native,ego:saved.ego,riskBaseline:saved.riskBaseline},record.entry.riskOptions??record.entry.risk?.options);assert.equal(risk.status,'evaluated');brakingClass=brakingReferenceOutcome(risk,2).state;assert.equal(brakingClass,brakingReferenceOutcome(record.entry.risk,2).state,'Exported paired-braking outcome differs');}
    if(process.argv.includes('--require-role'))assert(xml.includes('name="AtlasReplayMotionRole"'));
    result.cases.push({id:record.id,kind,naturalEnd:true,positionError,speedError,statesEqual:true,exportFile,...(brakingClass?{brakingClass}:{}),...(database?{databaseVersion:database.version}:{} )});cache.clear();
   }
   result.passed=true;
  }catch(error){result.error=error.stack;process.exitCode=1;}
  report.templates=report.templates.filter(t=>t.jobId!==job.id);report.templates.push(result);report.passed=report.templates.every(t=>t.passed);report.verifiedAt=new Date().toISOString();await writeFile(reportFile,JSON.stringify(report,null,2));console.log(JSON.stringify({id:row.caseId,passed:result.passed,error:result.error,cases:result.cases.length}));
 }
 report.complete=report.pending.length===0;await writeFile(reportFile,JSON.stringify(report,null,2));
}finally{await new Promise(r=>app.close(r));await app.cleanup;}
