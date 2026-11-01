import {evaluateGeneralizationAdmission} from './scenario-generalization-admission.js';
import {projectGeneralizationResults} from './scenario-generalization-snapshot.js';
export const DEFAULT_ARCHIVE_RISK=Object.freeze({deceleration:8,reactionTime:0,comparisonDeceleration:3,comparisonModel:'dual-braking-v1',baselineModel:'unbraked-route-v1'});
export function archiveNeedsWork(record){
 const entry=record.entry??record.analysisRow??record,risk=entry.risk;
 return Boolean(!entry.isSource&&(entry.sourceStale||entry.status!=='adapted'||entry.adaptationStatus==='stale'||record.recovery?.status==='failed'||!(risk&&['evaluated','inconclusive'].includes(risk.status)&&risk.comparison?.model==='dual-braking-v1'&&risk.baseline?.model==='unbraked-route-v1')||(record.entry&&(!entry.adaptedXml||!record.packet))));
}
export function validArchiveRisk(value){return value&&Number.isFinite(value.deceleration)&&value.deceleration>=3&&value.deceleration<=30&&Number.isFinite(value.reactionTime)&&value.reactionTime>=0&&value.reactionTime<=5;}
export function archiveRisk(entry){const value=[entry?.riskOptions,entry?.target?.riskOptions,entry?.risk?.options].find(validArchiveRisk);return value?{...value,comparisonDeceleration:3,comparisonModel:'dual-braking-v1',baselineModel:'unbraked-route-v1'}:null;}
export const archiveBatchKey=row=>JSON.stringify([row.contextId,row.analysisRow?.batchId??row.entry?.archiveBatchKey??row.entry?.batchId??'']);
export function resolveArchiveRisk(entry,inherited,fallback){const own=archiveRisk(entry);const risk=own??(validArchiveRisk(inherited)?inherited:null)??fallback;if(!validArchiveRisk(risk))throw Error('补算制动参数无效：减速度3–30 m/s²，反应延迟0–5秒');return {risk:{...risk,comparisonDeceleration:3,comparisonModel:'dual-braking-v1',baselineModel:'unbraked-route-v1'},origin:own?'record':inherited?'batch':'fallback'};}
/** Stable archive ID and batch provenance survive recomputation. Old human approvals do not. */
export function recoveredScenarioAsset(asset,result,{riskOptions,configuration,at=new Date().toISOString()}={}){
 if(!result?.run||!result.adaptedXml||!result.preparedRun||!result.risk?.comparison)throw Error('补算未返回完整轨迹、场景及双制动证据');
 const entry={...asset.entry};if(entry.manualReview){entry.historicalManualReview=entry.manualReview;delete entry.manualReview;}if(entry.risk)entry.historicalRisk=entry.risk;if(entry.admission)entry.historicalAdmission=entry.admission;
 Object.assign(entry,{risk:result.risk,riskOptions:{...riskOptions},adaptedXml:result.adaptedXml,status:'adapted',adaptationStatus:'adapted',sourceStale:false,error:'',diagnostics:[...(result.run.diagnostics??[])]});
 entry.target={...entry.target,riskOptions:{...riskOptions}};entry.admission=evaluateGeneralizationAdmission(entry,{run:result.run,risk:result.risk,target:entry.target});entry.targetMatched=entry.admission.accepted;if(entry.kind!=='nominal')entry.reached=entry.targetMatched;
 entry.warning=(entry.admission.warnings??[]).map(w=>w.message).join('\n');
 const projected=projectGeneralizationResults([entry],{revision:{source:'archived',map:'archived',route:'archived'}}).entries[0];
 return {...asset,entry,packet:result.preparedRun,status:entry.status,adaptationStatus:entry.adaptationStatus,sourceStale:false,analysisRow:{...projected,id:asset.id,batchId:asset.analysisRow?.batchId??entry.archiveBatchKey??entry.batchId},recovery:{status:'completed',at,configuration,qualified:entry.admission.accepted}};
}
