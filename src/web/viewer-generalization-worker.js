import {prepareGeneralizationRunPacket} from './viewer-generalization-run-cache.js';
import {generateScenarioVariants,recommendNominalSampleCount,generatePlannedNominalVariants} from '../domain/scenario-generalization.js';
import {evaluateScenarioRisk,createScenarioBrakingPreview} from '../domain/scenario-risk.js';
import {buildGeneralizationPackage} from '../domain/scenario-generalization-package.js';
import {nextGeneralizationCandidate} from '../domain/scenario-generalization-search.js';
import {readDiagnosticRoads} from '../domain/scenario-diagnostic-roads.js';
import {exportAdaptedScenario} from '../domain/scenario-export.js';

// One disposable worker owns one calculation. Terminating it also stops synchronous
// sampling/risk work and asynchronous ZIP compression without a main-thread fallback.
self.onmessage=async({data})=>{
 const startedAt=performance.now();
 const {id,action,payload}=data??{};
 try{
  if(!Number.isSafeInteger(id)||id<1)throw Error('后台任务标识无效');
  let result;
  if(action==='sample')result=generateScenarioVariants(payload.xml,payload.options);
  else if(action==='nominal-plan')result=recommendNominalSampleCount(payload.xml,payload.options);
  else if(action==='nominal-generate')result=generatePlannedNominalVariants(payload.xml,payload.options);
  else if(action==='search-next')result=nextGeneralizationCandidate(payload.xml,payload.options,payload.state,payload.feedback);
  else if(action==='cache-prepare')result=await prepareGeneralizationRunPacket(payload.run);
  else if(action==='diagnostic-roads')result=await readDiagnosticRoads(payload.file,payload.ids);
  else if(action==='source-baseline')result={risk:evaluateScenarioRisk(payload.run,payload.options),preparedRun:await prepareGeneralizationRunPacket(payload.run),adaptedXml:exportAdaptedScenario(payload.run,payload.mapName,{preserveSamples:true})};
  else if(action==='risk')result=evaluateScenarioRisk(payload.run,payload.options);
  else if(action==='braking-preview')result=createScenarioBrakingPreview(payload.run,payload.risk,payload.options);
  else if(action==='package')result=await buildGeneralizationPackage(payload);
  else throw Error('未知的泛化后台任务');
  // ZIPs are already chunked Blobs; clone the Blob handle without flattening it
  // into another full-size ArrayBuffer on either side of the worker boundary.
  self.postMessage({id,type:'result',result,computeMs:performance.now()-startedAt});
 }catch(error){self.postMessage({id,type:'error',message:String(error?.message??error),name:error?.name??'Error'});}
};
