import {parentPort,workerData} from 'node:worker_threads';
import {createProjectStore} from './atlas-project-store.js';
import {generatePlannedNominalVariants} from '../domain/scenario-generalization.js';
import {nextGeneralizationCandidate} from '../domain/scenario-generalization-search.js';
import {adaptScenario} from '../domain/scenario-adapt.js';
import {readScenarioRoadContext} from '../domain/scenario-road-context.js';
import {prepareUnbrakedRiskRun} from '../domain/scenario-risk-baseline.js';
import {evaluateScenarioRisk} from '../domain/scenario-risk.js';
import {routeSignalBindings} from '../domain/scenario-signal-binding.js';
import {exportAdaptedScenario} from '../domain/scenario-export.js';
import {prepareGeneralizationRunPacket,createGeneralizationRunCache} from '../web/viewer-generalization-run-cache.js';
import {recoveredScenarioAsset} from '../domain/scenario-archive-recovery.js';
import {inspectScenario} from '../domain/scenario-import.js';
import {archiveNeedsWork,archiveBatchKey,archiveRisk,resolveArchiveRisk} from '../domain/scenario-archive-recovery.js';
const store=createProjectStore(workerData.directory);
try{const {action,data}=workerData;let result;
 if(action==='plan-recovery'){
  const version=await store.getVersion(data.projectId,data.versionId),library=await store.decode(version.state.library),models=new Map(),ambiguous=new Set(),items=[];
  for(const row of library.assets??[]){const key=archiveBatchKey(row),model=archiveRisk(row.entry);if(model){const stamp=JSON.stringify(Object.fromEntries(Object.entries(model).sort(([a],[b])=>a.localeCompare(b))));if(models.has(key)&&models.get(key).stamp!==stamp)ambiguous.add(key);else models.set(key,{stamp,model});}}
  const contexts=new Map((library.contexts??[]).map(c=>[c.id,c])),contextRefs=new Map();
  for(const row of library.assets??[]){if(row.templateId!==data.templateId||data.filter?.kind&&row.kind!==data.filter.kind||data.filter?.query&&![row.label,row.analysisRow?.batchId].join(' ').toLowerCase().includes(data.filter.query.toLowerCase())||!archiveNeedsWork(row))continue;
   const context=contexts.get(row.contextId);if(!context)throw Error('项目归档上下文缺失');const legacy=!context.executionSettings,base={...context,executionSettings:context.executionSettings??data.fallback.executionSettings},selected=resolveArchiveRisk(row.entry,ambiguous.has(archiveBatchKey(row))?null:models.get(archiveBatchKey(row))?.model,data.fallback.risk);
   if(!contextRefs.has(row.contextId))contextRefs.set(row.contextId,await store.artifact(base));items.push({id:row.id,label:row.label,kind:row.kind,asset:await store.artifact(row),context:contextRefs.get(row.contextId),riskOptions:selected.risk,configuration:{riskOrigin:selected.origin,executionOrigin:legacy?'fallback':'record',riskOptions:selected.risk,executionSettings:base.executionSettings},reuse:Boolean(row.entry.status==='adapted'&&row.entry.adaptationStatus!=='stale'&&!row.entry.sourceStale&&row.packet&&row.entry.adaptedXml)});
  }result={items};
 }else if(action==='nominal')result=generatePlannedNominalVariants(data.xml,data.options);
 else if(action==='search')result=nextGeneralizationCandidate(data.xml,data.options,data.state,data.feedback);
 else{
  const context=await store.readArtifact(data.context),settings=context.executionSettings??{};
  if(action==='adapt'){
   let run=data.packet?null:await store.readArtifact(data.run);
   if(data.packet){const asset=await store.readArtifact(data.asset),cache=createGeneralizationRunCache(),saved=cache.putPrepared('retained',asset.packet);if(!saved.ok)throw Error('保留轨迹无效');run=await cache.getAsync('retained');}
   else {const ego=settings.ego??inspectScenario(data.xml).entities.find(e=>/^ego|^host|^hero/i.test(e.name))?.name??run.entities.find(e=>e.category!=='landmark')?.name,options={ego,mode:settings.mode??'route',fit:settings.fit===true,models:settings.models??{}};
    if(settings.sourceFormat!=='replay'&&options.mode!=='rigid'){const sourceIds=new Set(run.frames.flatMap(f=>f.states.map(s=>s.sourceRoadId).filter(v=>v!==undefined).map(String))),targetIds=new Set(context.route.dense.map(p=>String(p.roadId)));if(sourceIds.size>4096||targetIds.size>4096)throw Error('场景道路范围超过4096条');const [source,target]=await Promise.all([readScenarioRoadContext(context.sourceMap,sourceIds),readScenarioRoadContext(context.targetMap,targetIds)]);Object.assign(options,{sourceRoads:source.roads,sourceJunctions:source.junctions,targetRoads:target.roads,targetJunctions:target.junctions});}
    run=settings.sourceFormat==='replay'?{...run,ego,adaptation:{mode:'route',source:'edited-source',roadFit:{skipped:'edited-source-replay',fitted:[],unresolved:[]}}}:adaptScenario(run,context.route,options);
   }
   run=prepareUnbrakedRiskRun(run,{route:context.route,maxSampleGap:data.riskOptions?.maxSampleGap??.1});if(settings.timings!==undefined)run.signalTimings=settings.timings;if(settings.bindings!==undefined||!run.bindings)run.bindings=routeSignalBindings(context.route,run,settings.bindings??{});result=await store.artifact(run);
  }else if(action==='assess'){
   const run=await store.readArtifact(data.run),asset=await store.readArtifact(data.asset),risk=evaluateScenarioRisk(run,data.riskOptions),preparedRun=await prepareGeneralizationRunPacket(run),adaptedXml=exportAdaptedScenario(run,context.targetMap.name??'map.xodr',{preserveSamples:true});
   const record=recoveredScenarioAsset(asset,{run,risk,preparedRun,adaptedXml},{riskOptions:data.riskOptions,configuration:data.configuration});result={record,qualified:record.entry.admission.accepted,feedback:{id:record.entry.sampleId??record.entry.id,admission:record.entry.admission,risk},artifact:await store.artifact(record)};delete result.record;
  }else throw Error('任务阶段不受支持');
 }
 parentPort.postMessage({result});
}catch(error){parentPort.postMessage({error:error.message});}
