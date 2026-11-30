import {prepareGeneralizationRunPacket,createGeneralizationRunCache} from './viewer-generalization-run-cache.js';
import {exportAdaptedScenario} from '/domain/scenario-export.js';
import {retainScenarioReplayInputs} from '/domain/scenario-replay-inputs.js';
import {routeSignalBindings} from '/domain/scenario-signal-binding.js';
import {adaptScenario} from '/domain/scenario-adapt.js';
import {readScenarioRoadContext} from '/domain/scenario-road-context.js';
import {prepareLowSpeedRiskRun,LOW_SPEED_BASELINE_MODEL} from '/domain/scenario-low-speed-risk.js';
import {prepareUnbrakedRiskRun} from '/domain/scenario-risk-baseline.js';
import {validateReplayPedestrianMotion} from '/domain/scenario-trajectory-validation.js';
self.onmessage=async({data})=>{try{
 if(data.packet){const cache=createGeneralizationRunCache(),stored=cache.putPrepared('archive',data.packet);if(!stored.ok)throw Error('归档轨迹损坏或超出读取容量');data.run=await cache.getAsync('archive');cache.clear();if(!data.run)throw Error('归档轨迹不可读取');}
 const options={...data.options};
 if(!data.reuseAdaptation&&!options.preserveSourceGeometry&&options.mode!=='rigid'){
  const sourceIds=new Set(data.run.frames.flatMap(frame=>frame.states.map(state=>state.sourceRoadId).filter(id=>id!==undefined).map(String))),targetIds=new Set(data.route.dense.map(point=>String(point.roadId)));
  if(sourceIds.size>4096||targetIds.size>4096)throw Error('场景道路匹配范围过大，请使用更短路线或地图分区');
  const [source,target]=await Promise.all([readScenarioRoadContext(data.sourceFile,sourceIds),readScenarioRoadContext(data.targetFile,targetIds)]);
  options.sourceRoads=source.roads;options.sourceJunctions=source.junctions;options.targetRoads=target.roads;options.targetJunctions=target.junctions;
 }
 const adapted=data.reuseAdaptation?data.run:options.preserveSourceGeometry?{...data.run,ego:options.ego,adaptation:{mode:'route',source:'edited-source',roadFit:{skipped:'edited-source-replay',fitted:[],unresolved:[]}}}:adaptScenario(data.run,data.route,options);
 if(options.riskBaseline)validateReplayPedestrianMotion(adapted);
 const prepared=options.riskBaseline?data.riskOptions?.baselineModel===LOW_SPEED_BASELINE_MODEL?prepareLowSpeedRiskRun(adapted):prepareUnbrakedRiskRun(adapted,{route:data.route,maxSampleGap:data.riskOptions?.maxSampleGap??.1}):adapted,run=retainScenarioReplayInputs(prepared,data.sourceXml,data.parameters),risk=data.riskOptions?(await import('/domain/scenario-risk.js')).evaluateScenarioRisk(run,data.riskOptions):undefined;
 if(data.finalize){if(data.finalize.timings!==undefined)run.signalTimings=data.finalize.timings;if(data.finalize.links!==undefined||!data.reuseAdaptation||!run.bindings)run.bindings=routeSignalBindings(data.route,run,data.finalize.links);}
 const adaptedXml=data.finalize?exportAdaptedScenario(run,data.finalize.targetName,{preserveSamples:true}):undefined;
 const preparedRun=data.finalize?await prepareGeneralizationRunPacket(run):undefined;
 self.postMessage({run,risk,adaptedXml,preparedRun});
}catch(error){self.postMessage({error:error.message});}};
