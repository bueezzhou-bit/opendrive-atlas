import {createAtlasServer} from '../src/server.js';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {evaluateRuleExecution} from '../src/domain/road-rule-execution.js';
import {ruleDigest,nativeRuleDigest} from './rule-native-evidence.mjs';
const staged=process.argv[2];if(!staged)throw Error('Pass isolated staging directory');
const only=new Set(process.argv.slice(3));
const manifest=JSON.parse(await readFile(staged+'/manifest.json','utf8')).filter(i=>!only.size||only.has(i.id));
const folder=await mkdtemp(staged+'/validation-');console.log(folder);
await mkdir(folder+'/tmp');process.env.ATLAS_SCENARIO_TEMP_DIR=folder+'/tmp';
const app=createAtlasServer({dataDirectory:folder+'/data'});await new Promise(r=>app.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+app.address().port,results=[];
async function post(path,body){const response=await fetch(base+path,{method:'POST',body});const data=await response.json();if(!response.ok)throw Error(data.error);return data;}
try{
 for(const item of manifest){
  const dir=staged+'/'+item.id;let result={id:item.id};
  try{
   const xml=await readFile(dir+'/scene.xosc','utf8'),map=await readFile(dir+'/map.xodr'),plan=JSON.parse(await readFile(dir+'/execution-plan.json','utf8'));
   const hash=value=>createHash('sha256').update(value).digest('hex');
   if(hash(xml)!==plan.sceneSha256||hash(map)!==plan.mapSha256)throw Error('Staging content hash changed');
   const uploaded=await post('/api/scenario/map',map),catalog=await readFile(dir+'/RuleActors.xosc','utf8');
   const run=await post('/api/scenario/compile',JSON.stringify({xml,mapToken:uploaded.token,catalogs:[catalog],duration:plan.duration+.1,terminationPolicy:'stop-trigger'}));
   if(!run.ended||run.frames.length<200)throw Error('Reference did not naturally end');
   const evidenceInputs={sceneSha256:ruleDigest(xml),mapSha256:ruleDigest(map),planSha256:ruleDigest(await readFile(dir+'/execution-plan.json'))};run.validatedInputs=evidenceInputs;
   const evaluation={...evaluateRuleExecution({xml,mapXml:map.toString('utf8'),plan,run}),evidenceInputs,nativeEvidenceSha256:nativeRuleDigest(run)};
   run.rulePresentation={id:item.id,scope:plan.scope,selectedCase:plan.selectedCase,facilities:plan.facilities,environments:plan.environments,controls:plan.controls,localStates:plan.localStates,limitations:plan.limitations};
   const preview={shapes:[],signals:run.sourceSignals,points:run.frames[0].states.map(s=>({name:s.name,point:s.position,heading:s.heading,lights:s.lights})),tracks:run.entities.map(e=>({name:e.name,points:run.frames.flatMap(f=>f.states.filter(s=>s.name===e.name&&s.visible!==false).map(s=>s.position))})),initialFrame:run.frames[0],rulePresentation:run.rulePresentation,label:'修复参考场景 · '+item.id};
   await writeFile(dir+'/preview.json',JSON.stringify(preview));await writeFile(dir+'/replay.bin',gzipSync(JSON.stringify(run)));
   await writeFile(dir+'/execution-validation.json',JSON.stringify(evaluation,null,2)+'\n');
   result={...result,ended:run.ended,duration:run.duration,frames:run.frames.length,actors:run.entities.length,diagnostics:run.diagnostics,sceneSha256:plan.sceneSha256,mapSha256:plan.mapSha256,observationModel:run.ruleObservationModel,evaluationPassed:evaluation.passed,failed:evaluation.failed};
  }catch(error){result.error=error.message;}
  results.push(result);await writeFile(folder+'/results.json',JSON.stringify(results,null,2)+'\n');console.log(item.id,result.error??(result.evaluationPassed?'native + assertions OK':'native ended; FAILED '+result.failed.join(', ')));
 }
}finally{await new Promise(r=>app.close(r));await app.cleanup;}
