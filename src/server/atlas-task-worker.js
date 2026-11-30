import {assessReferenceBaseline} from '../domain/scenario-reference-classification.js';
import {scenarioName} from '../domain/scenario-naming.js';
import {buildSceneAssessment} from '../domain/scenario-assessment.js';
import {automaticClassMatches} from '../domain/automatic-classification.js';
import {createHash} from 'node:crypto';
import {stableAutomaticJSON} from '../domain/automatic-generalization.js';
import {exclusiveAutomaticKind} from '../domain/automatic-generalization.js';
import {generateAutomaticSample,automaticCoverageProofs} from '../domain/automatic-sampling.js';
import {scenarioExecutionPreflight,scenarioExecutionState} from '../domain/scenario-execution-evidence.js';
import {parentPort,workerData} from 'node:worker_threads';
import {createProjectStore} from './atlas-project-store.js';
import {generalizationSearchSpace,generatePlannedNominalVariants,generateScenarioVariants} from '../domain/scenario-generalization.js';
import {evaluateGeneralizationAdmission} from '../domain/scenario-generalization-admission.js';
import {projectGeneralizationResults} from '../domain/scenario-generalization-snapshot.js';
import {nextGeneralizationCandidate} from '../domain/scenario-generalization-search.js';
import {adaptScenario} from '../domain/scenario-adapt.js';
import {validateReplayPedestrianMotion} from '../domain/scenario-trajectory-validation.js';
import {readScenarioRoadContext} from '../domain/scenario-road-context.js';
import {prepareLowSpeedRiskRun,LOW_SPEED_BASELINE_MODEL} from '../domain/scenario-low-speed-risk.js';
import {prepareUnbrakedRiskRun} from '../domain/scenario-risk-baseline.js';
import {evaluateScenarioRisk} from '../domain/scenario-risk.js';
import {routeSignalBindings} from '../domain/scenario-signal-binding.js';
import {exportAdaptedScenario} from '../domain/scenario-export.js';
import {retainScenarioReplayInputs} from '../domain/scenario-replay-inputs.js';
import {prepareGeneralizationRunPacket,createGeneralizationRunCache} from '../domain/scenario-run-cache.js';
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
 }else if(action==='automatic-preflight')result={...scenarioExecutionPreflight(data.xml,data.options),dimensions:generalizationSearchSpace(data.xml,data.options).dimensions};
 else if(action==='automatic-proofs')result=automaticCoverageProofs(data.xml,data.options);
 else if(action==='automatic-sample')result=generateAutomaticSample(data.xml,data.options,data.samples,data.attempts);
 else if(action==='nominal')result=generatePlannedNominalVariants(data.xml,data.options);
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
   validateReplayPedestrianMotion(run);
   run=data.riskOptions?.baselineModel==='recorded-ego-motion-v1'?run:data.riskOptions?.baselineModel===LOW_SPEED_BASELINE_MODEL?prepareLowSpeedRiskRun(run):prepareUnbrakedRiskRun(run,{route:context.route,maxSampleGap:data.riskOptions?.maxSampleGap??.1});if(settings.timings!==undefined)run.signalTimings=settings.timings;if(settings.bindings!==undefined||!run.bindings)run.bindings=routeSignalBindings(context.route,run,settings.bindings??{});result=await store.artifact(run);
  }else if(action==='assess'){
   const retained=await store.readArtifact(data.run),asset=await store.readArtifact(data.asset),run=retainScenarioReplayInputs(retained,asset.entry?.configuredXml??asset.entry?.xml??context.sourceXml,asset.entry?.parameters??context.parameters??{});
   validateReplayPedestrianMotion(run);
   const referenceAssessment=asset.entry?.provenance?.model==='authored-reference-v1'?assessReferenceBaseline({xml:asset.entry.xml,catalogs:context.catalogs??[],run,ego:run.ego,riskOptions:data.riskOptions}):null,risk=referenceAssessment?.risk??evaluateScenarioRisk(run,data.riskOptions),preparedRun=await prepareGeneralizationRunPacket(run),adaptedXml=exportAdaptedScenario(run,context.targetMap.name??'map.xodr',{preserveSamples:true});
   const record=recoveredScenarioAsset(asset,{run,risk,preparedRun,adaptedXml,referenceAssessment},{riskOptions:data.riskOptions,configuration:data.configuration});
   if(asset.functional?.planId){
    const entry=record.entry,settings=asset.functional.settings??asset.functional.evaluation,complexity=(entry.provenance?.distributions??[]).filter(d=>d.min!==d.max&&(entry.values?.[d.id]===d.min||entry.values?.[d.id]===d.max)).length;
    const danger=evaluateGeneralizationAdmission({...entry,kind:'danger'},{run,risk,target:{level:settings.dangerLevel??'any',brakingClass:settings.brakingClass??'any',riskOptions:data.riskOptions}}),edge=evaluateGeneralizationAdmission({...entry,kind:'edge',provenance:{...entry.provenance,complexity}},{run,risk,target:{complexity:settings.complexity,rarity:settings.rarity}});
    const execution=asset.functional.preflight?scenarioExecutionState(run,asset.functional.preflight):null;
    if(execution&&!execution.complete){const reason={code:execution.stage,message:({"trigger-unobserved":'关键动作未触发',"action-running":'关键动作未完成',"observation-pending":'动作完成但场景观察尚未结束',"evidence-unavailable":'缺少关键动作执行证据'})[execution.stage]??'执行证据不完整'};if(execution.termination==='resource-limit')reason.message+='；原StopTrigger尚未满足，已到执行资源保护上限';else if(execution.termination==='configured-limit')reason.message+='；无全局StopTrigger，已到配置的观察窗口上限';else if(execution.termination==='round-budget')reason.message+='；本轮实际运行预算已用尽';danger.accepted=false;edge.accepted=false;danger.reasons.push(reason);edge.reasons.push(reason);}
    const valid=danger.reasons.filter(r=>!r.code.startsWith('danger-')).length===0,policy=settings.policyVersion===3?automaticClassMatches({valid,risk,danger,edge}):null,nominal=policy?policy.nominal:valid&&risk.status==='evaluated'&&risk.baselineCollision===false,matches=policy?policy.matches:[...(nominal?['nominal']:[]),...(danger.accepted?['danger']:[]),...(edge.accepted?['edge']:[])];if(policy){if(!policy.danger&&danger.accepted){danger.accepted=false;danger.reasons.push({code:'danger-policy-green',message:'新分类中危险只包括红/橙；绿色须复核标称或边缘条件'});}if(!policy.evidence&&edge.accepted){edge.accepted=false;edge.reasons.push({code:'edge-risk-evidence-insufficient',message:'双制动或完整执行证据不足，不计为正式边缘场景'});}}
    const selectedKind=exclusiveAutomaticKind(matches),classifications=selectedKind&&(settings.targets[selectedKind]||selectedKind==='nominal'&&settings.targets.nominalCount)?[selectedKind]:[];
    if(selectedKind&&!settings.targets[selectedKind]&&!(selectedKind==='nominal'&&settings.targets.nominalCount))danger.reasons.push({code:'priority-target-disabled',message:'判为'+({danger:'危险',edge:'边缘',nominal:'标称'}[selectedKind])+'，本任务未启用该类目标，保留候选记录'});
    record.execution=execution;
    const riskChanged=asset.entry.riskOptions&&stableAutomaticJSON(asset.entry.riskOptions)!==stableAutomaticJSON(data.riskOptions);
    record.functional={...asset.functional,classifications,evaluation:{policyVersion:settings.policyVersion,targets:settings.targets,dangerLevel:settings.dangerLevel,brakingClass:settings.brakingClass,complexity:settings.complexity,rarity:settings.rarity}};delete record.functional.settings;if(riskChanged){record.functional.originalPlanId=record.functional.planId;record.functional.planId='recomputed-'+createHash('sha256').update(record.functional.planId+stableAutomaticJSON(data.riskOptions)).digest('hex');}entry.functional=record.functional;entry.kind=classifications[0]??entry.kind;record.kind=entry.kind;if(settings.policyVersion===3&&asset.functional.namingCode){record.label=scenarioName(context.template.title,entry.kind,asset.functional.namingCode,(asset.functional.ordinal??0)+1);entry.label=record.label;}
    entry.admission={...entry.admission,accepted:classifications.length>0,reasons:classifications.length?[]:[...danger.reasons,...edge.reasons],metrics:{valid,nominal,danger:danger.accepted,edge:edge.accepted,classifiedKind:selectedKind??null,brakingReference:policy?.braking??null}};
    record.automaticAssessment={valid,danger,edge,nominal,classifications,...(policy?{policy}:{})};entry.targetMatched=classifications.length>0;entry.reached=entry.targetMatched;entry.provenance={...entry.provenance,complexity};entry.target=entry.kind==='danger'?{level:settings.dangerLevel??'any',brakingClass:settings.brakingClass??'any',riskOptions:data.riskOptions}:entry.kind==='edge'?{complexity:settings.complexity,rarity:settings.rarity,riskOptions:data.riskOptions}:{};
    record.analysisRow={...projectGeneralizationResults([entry]).entries[0],id:record.id,batchId:entry.batchId};record.recovery.qualified=entry.targetMatched;
   }
   record.testAssessment=buildSceneAssessment({entry:record.entry,run,id:record.id,templateId:record.templateId});
   result={qualified:record.entry.admission.accepted,feedback:{id:record.entry.sampleId??record.entry.id,admission:record.entry.admission,risk,execution:record.execution},artifact:await store.artifact(record)};
  }else throw Error('任务阶段不受支持');
 }
 parentPort.postMessage({result});
}catch(error){parentPort.postMessage({error:error.message});}
