import {mkdir,mkdtemp,writeFile,readFile,rm,rmdir,stat,statfs} from 'node:fs/promises';
import {createWriteStream,createReadStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepareScenario} from '../domain/scenario-import.js';
import {LIBRARY_REPLAY_DURATION_CAP,SCENARIO_DURATION_CAP} from '../domain/scenario-termination-policy.js';
import {readMapStream,profileValue} from '../domain/viewer-map.js';
import {pointOnRoad} from '../domain/geometry.js';
import {children} from '../domain/xml-lite.js';
import {furnitureKind} from '../domain/road-furniture.js';
import {scenarioLogDiagnostics} from './scenario-log.js';
import {resolveLocalScenarioResources} from './scenario-resources.js';
import {validateScenarioInitialMap,validateScenarioTrajectoryMap} from '../domain/scenario-map-validation.js';
import {parseXml} from '../domain/xml-lite.js';
import {assertScenarioOrigin} from './scenario-origin.js';
import {runScenarioChild} from './scenario-child.js';
import {scenarioMapStationPatches,patchScenarioMapCopy,resolveScenarioSignalReferences} from './scenario-map-compatibility.js';
import {isAtlasTimedReplay} from '../domain/scenario-trajectory-validation.js';
const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const extendedReplaySource='3906d4859a7122648b1b82e359b0bb64ffc1bbc44f0ded7fcfcf21fb5b72e25f';
const failure=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
export function createScenarioService({publicOrigin=''}={}){
 const sameOrigin=req=>assertScenarioOrigin(req,{publicOrigin});
 const maps=new Map();let active=0,uploading=false,foregroundActive=0,foregroundRequestedAt=0;const maxConcurrency=Math.max(1,Math.min(4,Math.floor((os.availableParallelism?.()??os.cpus().length)/2),Math.floor(os.freemem()/(512*1024*1024))));
 const configuration=readFile(path.join(project,'runtime-config.json'),'utf8').then(JSON.parse).catch(error=>{if(error.code==='ENOENT')return {};throw error;});
 const rootPromise=(async()=>{const config=await configuration,temporary=process.env.ATLAS_SCENARIO_TEMP_DIR??(process.platform==='win32'?config.scenarioTemporaryDirectory:null)??os.tmpdir();await mkdir(temporary,{recursive:true});return mkdtemp(path.join(temporary,'atlas-scenarios-'));})();
 async function removeOwned(directory){const root=await rootPromise,resolved=path.resolve(directory);if(!resolved.startsWith(root+path.sep))throw Error('Invalid scenario cleanup path');await rm(resolved,{recursive:true,force:true});}
 async function upload(req){
  sameOrigin(req);
  if(!req.atlasBackground)foregroundRequestedAt=Date.now();
  if(active||uploading)throw failure('场景正在计算或导入来源地图，请稍后再试',409);
  uploading=true;
  try{return await storeMap(req);}finally{uploading=false;}
 }
 async function storeMap(req){
  const root=await rootPromise,free=await statfs(root);if(free.bavail*free.bsize<600*1024*1024)throw failure('临时目录空间不足，请调整 runtime-config.json 的 scenarioTemporaryDirectory',507);
  const id=randomUUID(),file=path.join(root,id+'.xodr');let bytes=0,first='',tail='',scan='';
  const limit=new Transform({transform(chunk,encoding,callback){bytes+=chunk.length;if(bytes>512*1024*1024)return callback(failure('地图超过 512 MiB',413));const text=chunk.toString('utf8');if(first.length<65536)first+=text.slice(0,65536-first.length);scan+=text;if(/<!DOCTYPE|<!ENTITY|<include\b/i.test(scan))return callback(failure('来源地图不允许外部实体或 include'));scan=scan.slice(-128);tail=(tail+text).slice(-256);callback(null,chunk);}});
  try{
   await pipeline(req,limit,createWriteStream(file));if(!/<OpenDRIVE\b/.test(first)||!/<\/OpenDRIVE\s*>\s*$/.test(tail))throw failure('需要完整的 .xodr 来源地图');
   const metadata={objects:[],signals:[],controllers:[],roads:new Map(),diagnostics:[]},patches=[],signalDefinitions=[],signalReferences=[];
   await readMapStream(createReadStream(file,{encoding:'utf8'}),road=>{metadata.roads.set(road.id,{length:road.length,sections:road.sections.map(s=>({s:s.s,lanes:s.lanes.map(l=>l.id)}))});for(const signal of road.signals)signalDefinitions.push({id:signal.id,roadId:road.id});for(const reference of road.signalReferences){if(signalReferences.length>=100000)throw failure('来源地图信号引用数量超过限制');signalReferences.push({id:reference.id,roadId:road.id,s:Math.min(Number(reference.s),road.length),t:reference.t,orientation:reference.orientation,validity:reference.validity});}for(const o of [...road.objects,...road.signals]){const s=Number(o.s??0),p=pointOnRoad(road,s,Number(o.t??0)),position=[p.x,profileValue(road.elevation,s)+Number(o.zOffset??0),-p.y],heading=p.heading+Number(o.hOffset??o.hdg??0)+(o.kind==='signal'&&o.orientation==='+'?Math.PI:0);if(metadata.objects.length<100000)metadata.objects.push({id:o.id,roadId:road.id,position,heading,length:o.length,width:o.width,height:o.height});if(furnitureKind(o)==='light'&&metadata.signals.length<100000)metadata.signals.push({...o,roadId:road.id,position,heading});}},()=>{},()=>{},null,controller=>metadata.controllers.push({id:controller.attributes.id,signals:children(controller,'control').map(c=>c.attributes.signalId)}),{onElement(node,span){patches.push(...scenarioMapStationPatches(node,span));if(patches.length>100000)throw failure('来源地图信号修正数量超过限制');}});
   await patchScenarioMapCopy(file,patches);metadata.diagnostics=patches.slice(0,20).map(p=>p.diagnostic);
   metadata.signalReferences=resolveScenarioSignalReferences(signalReferences,signalDefinitions);
   const unresolved=metadata.signalReferences.filter(r=>r.status!=='resolved').length,crossRoad=metadata.signalReferences.filter(r=>r.nativeScope==='cross-road-unverified').length;
   if(unresolved)metadata.diagnostics.push('信号引用存在 '+unresolved+' 条缺失或歧义，请核对 XODR 中的信号定义与 ID。');
   if(crossRoad)metadata.diagnostics.push('已解析 '+crossRoad+' 条跨路信号引用。保留引用方向和车道范围，当前 esmini 不验证其跨路适用性。');
   if(maps.size>=8){
    const [key,old]=maps.entries().next().value;
    await rm(old.file,{force:true});
    maps.delete(key);
   }
   maps.set(id,{file,bytes,metadata});return {token:id,bytes,signals:metadata.signals,signalReferences:metadata.signalReferences,controllers:metadata.controllers,diagnostics:metadata.diagnostics};
  }catch(error){await rm(file,{force:true});throw error;}
 }
 async function compile(req,res){
  sameOrigin(req);if(!req.atlasBackground)foregroundRequestedAt=Date.now();if(uploading||active>=maxConcurrency)throw failure('场景正在导入地图或并行任务已满，请稍后再试',409);let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>12*1024*1024)throw failure('场景与目录请求超过 12 MiB',413);chunks.push(chunk);}
  const data=JSON.parse(Buffer.concat(chunks).toString('utf8')),map=maps.get(data.mapToken);if(!map)throw failure('来源地图副本已失效，请重新导入或重试');
  const duration=Number(data.duration??30),extended=duration>SCENARIO_DURATION_CAP&&data.libraryReplay===true&&!req.atlasBackground&&!data.automaticExecution&&data.terminationPolicy==='stop-trigger'&&typeof data.xml==='string'&&createHash('sha256').update(data.xml).digest('hex')===extendedReplaySource;
  const durationCap=extended?LIBRARY_REPLAY_DURATION_CAP:SCENARIO_DURATION_CAP;
  if(!Number.isFinite(duration)||duration<.1||duration>durationCap)throw failure('场景预览时长需要 0.1–'+durationCap+' 秒');if(!Array.isArray(data.catalogs??[])||(data.catalogs?.length??0)>16)throw failure('目录文件最多 16 个');
  const terminationPolicy=data.terminationPolicy;if(terminationPolicy!==undefined&&!['stop-trigger','configured-limit'].includes(terminationPolicy))throw failure('场景终止策略无效');
  const automatic=data.automaticExecution;if(automatic&&(!Number.isFinite(automatic.maxDuration)||automatic.maxDuration<duration||automatic.maxDuration>180||!Number.isFinite(automatic.wallSeconds)||automatic.wallSeconds<=0||automatic.wallSeconds>86400||!Array.isArray(automatic.requiredElements)||automatic.requiredElements.length>256||automatic.requiredElements.some(e=>typeof e.name!=='string'||e.name.length>1024||![3,5,6,7].includes(e.kind))))throw failure('自动执行窗口或关键动作配置无效');
  const previewOnly=!req.atlasBackground&&data.previewOnly===true&&!automatic;
  const prepared=prepareScenario(data.xml,map.file,data.catalogs??[],data.parameters??{},map.metadata,data.signalColors??{},{previewOnly}),preparedRoot=parseXml(prepared.xml);validateScenarioInitialMap(preparedRoot,map.metadata.roads);validateScenarioTrajectoryMap(preparedRoot,map.metadata.roads);const library=path.join(project,'vendor/scenario/esmini-3.9.0/esmini/bin/esminiLib.dll');if(process.platform!=='win32'||!(await stat(library).catch(()=>null)))throw failure('当前运行环境缺少已配置的 esmini Windows 内核',503);
  if(uploading||active>=maxConcurrency)throw failure('场景正在导入地图或并行任务已满，请稍后再试',409);
  if(maps.get(data.mapToken)!==map)throw failure('来源地图副本已失效，请重新导入或重试');
  active++;if(!req.atlasBackground)foregroundActive++;let job;
  try{
   job=await mkdtemp(path.join(await rootPromise,'job-'));await mkdir(path.join(job,'catalogs'));await writeFile(path.join(job,'scenario.xosc'),prepared.xml);for(const c of prepared.catalogFiles)await writeFile(path.join(job,'catalogs',c.name+'.xosc'),c.xml);await writeFile(path.join(job,'config.json'),JSON.stringify({library,duration,preserveTrajectoryVertices:isAtlasTimedReplay(preparedRoot)===true,...(terminationPolicy?{terminationPolicy}:{}),signals:prepared.signals,referenceNames:prepared.referenceNames,motionActions:prepared.motionActions,...(prepared.ruleObservations?{ruleObservations:prepared.ruleObservations}:{}),...(automatic?{automaticExecution:automatic}:{})}));
   try{await runScenarioChild({request:req,response:res,spawnChild:()=>spawn(process.env.ATLAS_SCENARIO_PYTHON??'python',[path.join(project,'scripts/scenario-runtime/run-scenario.py'),job],{cwd:job,windowsHide:true,env:{...process.env,PYTHONUTF8:'1'}})});}
   catch(error){
    if(error.statusCode===400){const log=await readFile(path.join(job,'engine.log'),'utf8').catch(()=>''),errors=scenarioLogDiagnostics(log).errors;if(errors.length)error.message+='；内核诊断：'+errors.slice(0,3).map(line=>line.replaceAll(job,'[场景副本]').replaceAll(map.file,'[来源地图]').slice(0,500)).join(' ');}
    throw error;
   }
   const result=JSON.parse(await readFile(path.join(job,'result.json'),'utf8'));
   const logs=await readFile(path.join(job,'engine.log'),'utf8').catch(()=>''),{errors,diagnostics,previewWarnings}=scenarioLogDiagnostics(logs,{previewOnly:previewOnly&&Array.isArray(result.frames)&&result.frames.length>0}),redact=line=>line.replaceAll(job,'[场景副本]').replaceAll(map.file,'[来源地图]');if(errors.length)throw failure('场景存在无法执行的定义：'+errors.slice(0,5).map(redact).join(' '));
   return {...result,...(previewWarnings.length?{previewWarnings}:{}),signalProgram:prepared.signals,sourceSignals:map.metadata.signals,sourceSignalReferences:map.metadata.signalReferences,sourceControllers:map.metadata.controllers,source:prepared.info,diagnostics:[...map.metadata.diagnostics,...diagnostics.map(redact)]};
  }finally{active--;if(!req.atlasBackground)foregroundActive--;if(job)await removeOwned(job);}
 }
 async function dependencies(req){sameOrigin(req);let bytes=0;const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>12*1024*1024)throw failure('场景请求超过 12 MiB',413);chunks.push(chunk);}const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));return resolveLocalScenarioResources((await configuration).scenarioResourceDirectory,data.xml,data.name,data.parameters??{});}
 return {capacity:()=>({maxConcurrency,active,foregroundActive,foregroundRequestedAt}),upload,compile,dependencies,async close(){const root=await rootPromise;for(const file of maps.values())await rm(file.file,{force:true});maps.clear();await rmdir(root).catch(()=>{});}};
}
