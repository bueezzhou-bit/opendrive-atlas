import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {createAtlasServer} from '../src/server.js';
import {prepareUnbrakedRiskRun} from '../src/domain/scenario-risk-baseline.js';
import {prepareLowSpeedRiskRun,LOW_SPEED_BASELINE_MODEL} from '../src/domain/scenario-low-speed-risk.js';
import {evaluateScenarioRisk} from '../src/domain/scenario-risk.js';
import {brakingReferenceOutcome} from '../src/domain/scenario-braking-comparison.js';
import {scenarioExecutionPreflight,scenarioExecutionState} from '../src/domain/scenario-execution-evidence.js';
import {retainScenarioReplayInputs,replayEnvironmentInputs} from '../src/domain/scenario-replay-inputs.js';

const [stage,output,...args]=process.argv.slice(2),ids=args.filter(a=>!a.startsWith('--')),parallel=Math.max(1,Math.min(4,Number(args.find(a=>a.startsWith('--parallel='))?.slice(11))||4)),index=JSON.parse(await readFile(stage+'/index.json','utf8')),entries=index.entries.filter(e=>!ids.length||ids.includes(e.standardCaseId)),hash=v=>createHash('sha256').update(v).digest('hex');
await mkdir(output,{recursive:true});process.env.ATLAS_SCENARIO_TEMP_DIR=path.join(output,'native');
const app=createAtlasServer({dataDirectory:null});await new Promise(r=>app.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.address().port;
const post=async(p,body)=>{for(let i=0;i<300;i++){const r=await fetch(base+p,{method:'POST',body}),v=await r.json();if(r.status===409){await new Promise(r=>setTimeout(r,200));continue;}if(!r.ok)throw Error(v.error??r.status);return v;}throw Error('Native capacity unavailable');};
const rows=[];let cursor=0;
async function worker(){for(;;){const e=entries[cursor++];if(!e)return;const dir=path.join(stage,e.standardCaseId),row={id:e.id,caseId:e.standardCaseId};try{
 const xml=await readFile(dir+'/scene.xosc','utf8'),map=await readFile(dir+'/map.xodr','utf8'),catalog=await readFile(dir+'/FunctionalActors.xosc','utf8'),plan=JSON.parse(await readFile(dir+'/execution-plan.json','utf8')),route=JSON.parse(await readFile(dir+'/route.json','utf8')),sf=plan.generalization.dimensions.find(d=>d.id===(plan.speedDimension??'parameter:AtlasSpeedFactor'));
 const parameters={...plan.generalization.parameters,[sf.id.slice(10)]:sf.max,...plan.validationParameters},preflight=scenarioExecutionPreflight(xml,{parameters,catalogs:[catalog]}),{token}=await post('/api/scenario/map',map);
 let run=await post('/api/scenario/compile',JSON.stringify({xml,mapToken:token,catalogs:[catalog],parameters,duration:Math.ceil(plan.duration/(sf.min*(plan.speedScale??1))+1),terminationPolicy:'stop-trigger'}));run={...run,ego:'Ego',adaptation:{source:'edited-source'}};row.maximumSpeed=Math.max(...run.frames.map(f=>Math.abs(f.states.find(s=>s.name==='Ego').speed)));row.execution=scenarioExecutionState(run,preflight);row.ended=run.ended;row.parameters=parameters;
 run=plan.riskOptions.baselineModel===LOW_SPEED_BASELINE_MODEL?prepareLowSpeedRiskRun(run):prepareUnbrakedRiskRun(run,{route});run=retainScenarioReplayInputs(run,xml,parameters);const risk=evaluateScenarioRisk(run,plan.riskOptions);
 Object.assign(row,{riskStatus:risk.status,braking:brakingReferenceOutcome(risk,2).state,baselineStatus:run.riskBaseline?.status,baselineDiagnostics:run.riskBaseline?.diagnostics,riskDiagnostics:risk.diagnostics,sceneSha256:hash(xml),mapSha256:hash(map),environment:replayEnvironmentInputs(run)});
 const allowed=plan.minimums.nominalCount===0&&plan.minimums.danger>0?['none','green','orange','red']:['none','green'];
 row.passed=row.execution.complete&&run.ended&&risk.status==='evaluated'&&allowed.includes(row.braking);
 await writeFile(path.join(output,e.standardCaseId+'.bin'),gzipSync(JSON.stringify(run)));await writeFile(path.join(output,e.standardCaseId+'.json'),JSON.stringify({...row,risk},null,2));
 }catch(error){row.passed=false;row.error=error.stack;}rows.push(row);await writeFile(path.join(output,'progress-'+e.standardCaseId+'.json'),JSON.stringify(row,null,2));console.log(JSON.stringify(row));}}
try{await Promise.all(Array.from({length:parallel},worker));await writeFile(path.join(output,'summary.json'),JSON.stringify({tested:rows.length,passed:rows.filter(r=>r.passed).length,rows},null,2));}finally{await new Promise(r=>app.close(r));await app.cleanup;}
