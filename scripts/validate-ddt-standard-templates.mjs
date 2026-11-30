import {reviewFunctionalReference} from '../src/domain/functional-template-review.js';
import {createAtlasServer} from '../src/server.js';
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {parseXml,child,children,descendants} from '../src/domain/xml-lite.js';
import {prepareLibraryUpload} from '../src/domain/scenario-library-upload.js';
import {parseViewerRoad,sampleViewerRoad} from '../src/domain/viewer-map.js';
import {signalProgramColor} from '../src/domain/scenario-signals.js';
import {createScenarioRiskDiagnostic} from '../src/domain/scenario-risk.js';

const directory=process.argv[2];if(!directory)throw Error('Pass the isolated package directory');
const parallel=Number(process.argv.find(a=>a.startsWith('--parallel='))?.slice(11)??1);if(!Number.isInteger(parallel)||parallel<1||parallel>4)throw Error('Native validation parallelism must be 1–4');
const ids=new Set(process.argv.slice(3).filter(a=>!a.startsWith('--'))),index=JSON.parse(await readFile(path.join(directory,'index.json'),'utf8'));
const validation=await mkdtemp(path.join(directory,'native-'));await mkdir(path.join(validation,'tmp'));process.env.ATLAS_SCENARIO_TEMP_DIR=path.join(validation,'tmp');
const app=createAtlasServer({dataDirectory:null});await new Promise(r=>app.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+app.address().port,results=[],hash=b=>createHash('sha256').update(b).digest('hex');
async function post(url,body){for(let attempt=0;attempt<120;attempt++){const r=await fetch(base+url,{method:'POST',body});const data=await r.json();if(r.status===409&&attempt<119){await new Promise(resolve=>setTimeout(resolve,250));continue;}if(!r.ok)throw Error(data.error);return data;}}
function entityBox(state,entity){const h=state.heading,c=Math.cos(h),s=Math.sin(h),x=state.position[0]+c*(entity.center?.[0]??0)-s*(entity.center?.[1]??0),y=-state.position[2]+s*(entity.center?.[0]??0)+c*(entity.center?.[1]??0),l=entity.dimensions.length/2,w=entity.dimensions.width/2;return [[l,w],[l,-w],[-l,-w],[-l,w]].map(([a,b])=>[x+c*a-s*b,y+s*a+c*b]);}
function overlaps(a,b){for(const p of [a,b])for(let i=0;i<p.length;i++){const q=p[(i+1)%p.length],axis=[-(q[1]-p[i][1]),q[0]-p[i][0]],range=poly=>{const v=poly.map(r=>r[0]*axis[0]+r[1]*axis[1]);return [Math.min(...v),Math.max(...v)];};const x=range(a),y=range(b);if(x[1]<y[0]||y[1]<x[0])return false;}return true;}
try{
 let saving=Promise.resolve();const validate=async entry=>{
  const id=entry.standardCaseId,folder=path.join(directory,id),result={id,passed:false};
  try{
   const [xml,mapXml,catalog,planText]=await Promise.all(['scene.xosc','map.xodr','FunctionalActors.xosc','execution-plan.json'].map(n=>readFile(path.join(folder,n),'utf8'))),plan=JSON.parse(planText);
   if(hash(xml)!==plan.sceneSha256||hash(mapXml)!==plan.mapSha256)throw Error('Staged package changed');
   const inspected=await prepareLibraryUpload({xml,fileName:id+'.xosc',map:new File([mapXml],'map.xodr'),catalogs:[{name:'FunctionalActors.xosc',xml:catalog}]},{detailed:true});
   if(!inspected.entry.importable)throw Error('Import preflight: '+inspected.entry.issues.join('; '));
   const {token}=await post('/api/scenario/map',mapXml),run=await post('/api/scenario/compile',JSON.stringify({xml,mapToken:token,catalogs:[catalog],duration:plan.duration+.1,terminationPolicy:'stop-trigger'}));
   const checks=[],check=(name,pass,detail='')=>checks.push({name,pass:Boolean(pass),detail});
   check('natural-stop-trigger',run.ended&&Math.abs(run.duration-plan.duration)<.2);check('finite-replay',run.frames.length>=Math.floor(plan.duration*19)&&run.frames.every((f,i)=>Number.isFinite(f.time)&&(!i||f.time>run.frames[i-1].time)&&f.states.every(s=>s.position.every(Number.isFinite)&&Number.isFinite(s.speed))));
   check('complete-actors',plan.actors.every(a=>run.entities.some(e=>e.name===a.name)));
   const states=run.frames.map(f=>f.states.find(s=>s.name==='Ego')).filter(Boolean),entity=run.entities.find(e=>e.name==='Ego');
   const egoDisplacement=Math.hypot(states.at(-1).position[0]-states[0].position[0],states.at(-1).position[2]-states[0].position[2]);check('ego-motion',plan.expectStationary?states.every(s=>Math.hypot(s.position[0]-states[0].position[0],s.position[2]-states[0].position[2])<.05&&Math.abs(s.speed)<.05):egoDisplacement>3);
   check('initial-speed-units',Math.abs(states[2].speed*3.6-plan.egoSpeedKmh)<2,'native m/s converted to km/h');
   if(['WZ-013','WZ-014','WZ-021'].includes(id))check('actual-curved-motion',states.some(s=>Math.abs(Math.atan2(Math.sin(s.heading-states[0].heading),Math.cos(s.heading-states[0].heading)))>.15),'弯道模板必须在原生轨迹中发生航向变化');
   if(id==='WZ-016')check('turning-end-crossing',plan.routeRoadIds.includes('11')&&run.frames.some(f=>f.states.some(s=>s.name==='Ego'&&s.sourceRoadId==='0')));
   if(id==='WZ-017')check('roundabout-entry',states[0].sourceRoadId==='60003'&&states.some(s=>s.sourceRoadId==='1'));
   if(id==='WZ-021'){const first=run.frames.find(f=>f.ruleStates?.RuleState_steeringIntervention==='on');check('steering-ttc-three-seconds',first&&Math.abs(first.time-plan.steeringTTC.triggerTime)<.15&&Math.abs(plan.steeringTTC.referenceDistance/(plan.egoSpeedKmh/3.6)-plan.steeringTTC.triggerTime-3)<1e-8);}
   if(['IX-017','IX-018','IX-019'].includes(id)){const s=run.frames[0].states.find(s=>s.name==='Vulnerable');check('nonmotor-controlled-approach',s?.sourceRoadId===({'IX-017':'0','IX-018':'1','IX-019':'2'})[id]);}
   if(id==='IX-004'){const s=run.frames.filter(f=>f.time>=10.5&&f.time<=11.9).map(f=>f.states.find(s=>s.name==='Ego'));check('wait-inside-waiting-area',s.length&&s.every(s=>s.sourceRoadId==='3'&&s.sourceS>109&&Math.abs(s.speed)<.05));}
   for(const c of plan.controls){const frames=run.frames.filter(f=>f.time>.1&&f.time<plan.duration-.1);check('signal-'+c.signalId,frames.every(f=>f.signals?.[c.signalId]===(c.change&&f.time>=c.change[0]+.1?c.change[1]:c.initial)||c.change&&Math.abs(f.time-c.change[0])<.15));}
   for(const [key,events]of Object.entries(plan.localStates))for(const expected of events){const frame=run.frames.find(f=>f.time>=expected.time+.1);check('input-'+key+'-'+expected.time,frame?.ruleStates?.[key]===String(expected.value));}
   for(const light of plan.observedLights??[])check('native-light-'+light.actor+'-'+light.type,run.frames.some(f=>f.states.find(s=>s.name===light.actor)?.lights?.[light.type]?.emitting));
   const facilityHits=[];for(const facility of plan.facilities.filter(f=>f.kind==='construction-zone')){const polygon=facility.points.map(p=>[p[0],-p[2]]);const hit=run.frames.find(f=>{const s=f.states.find(s=>s.name==='Ego');return s&&overlaps(entityBox(s,entity),polygon);});if(hit)facilityHits.push({label:facility.label,time:hit.time});}
   check('ego-construction-clearance',facilityHits.length===0,JSON.stringify(facilityHits));
   checks.push(...reviewFunctionalReference({run,plan}));
   const diagnostic=createScenarioRiskDiagnostic({...run,ego:'Ego'},{}),collisions=[];for(const f of run.frames){const sample=diagnostic.sample('baseline',f.time),pair=sample.pairs.find(p=>p.overlap);if(pair){collisions.push({time:f.time,clearance:pair.clearance,actor:pair.actor});break;}}
   check('reference-actor-clearance',collisions.length===0,JSON.stringify(collisions));
   const trajectoryHash=r=>hash(JSON.stringify({frames:r.frames,entities:r.entities,ended:r.ended,duration:r.duration})),repetitions=[{number:1,ended:run.ended,duration:run.duration,frames:run.frames.length,trajectorySha256:trajectoryHash(run)}];
   for(let repeat=2;repeat<=3;repeat++){const replay=await post('/api/scenario/compile',JSON.stringify({xml,mapToken:token,catalogs:[catalog],duration:plan.duration+.1,terminationPolicy:'stop-trigger'}));repetitions.push({number:repeat,ended:replay.ended,duration:replay.duration,frames:replay.frames.length,trajectorySha256:trajectoryHash(replay)});}
   check('three-deterministic-native-runs',repetitions.every(r=>r.ended&&r.trajectorySha256===repetitions[0].trajectorySha256),'同一输入重复三次；仅验证参考输入和轨迹，不是被测系统试验');
   const map=parseXml(mapXml),shapes=children(map,'road').map(n=>{const r=parseViewerRoad(n),mesh=sampleViewerRoad(r,Math.max(1,r.length/240),[0,0,0]);return {positions:Array.from(mesh.positions),white:Array.from(mesh.white),yellow:Array.from(mesh.yellow)};});
   const first=run.frames[0],preview={shapes:[],points:first.states.map(s=>({name:s.name,point:s.position,heading:s.heading})),initialFrame:first,signals:run.sourceSignals,tracks:run.entities.map(e=>({name:e.name,points:run.frames.flatMap(f=>f.states.filter(s=>s.name===e.name).map(s=>s.position))})),rulePresentation:plan,label:'送审稿所选参考组合'};
   run.rulePresentation=plan;run.validatedInputs={sceneSha256:hash(xml),mapSha256:hash(mapXml),catalogSha256:hash(catalog),planSha256:hash(planText)};
   Object.assign(result,{passed:checks.every(c=>c.pass),ended:run.ended,duration:run.duration,frames:run.frames.length,checks,repetitions,evidenceInputs:run.validatedInputs,replaySha256:hash(JSON.stringify(run)),diagnostics:run.diagnostics});
   await writeFile(path.join(folder,'map-preview.json'),JSON.stringify({shapes,signals:run.sourceSignals}));await writeFile(path.join(folder,'preview.json'),JSON.stringify(preview));await writeFile(path.join(folder,'replay.bin'),gzipSync(JSON.stringify(run)));
  }catch(error){result.error=error.message;}
  await writeFile(path.join(folder,'native-validation.json'),JSON.stringify(result,null,2));results.push(result);console.log(id,result.error??(result.passed?'PASS':result.checks.filter(c=>!c.pass).map(c=>c.name+': '+c.detail).join('; ')));
  saving=saving.then(()=>writeFile(path.join(validation,'results.json'),JSON.stringify(results,null,2)));await saving;
 };const selected=index.entries.filter(e=>!ids.size||ids.has(e.standardCaseId));for(let offset=0;offset<selected.length;offset+=parallel)await Promise.all(selected.slice(offset,offset+parallel).map(validate));
}finally{await new Promise(r=>app.close(r));await app.cleanup;}
console.log(JSON.stringify({folder:validation,passed:results.filter(r=>r.passed).length,total:results.length}));
if(results.some(r=>!r.passed))process.exitCode=1;
