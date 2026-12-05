const hasMissingRouteStation=risk=>Array.isArray(risk?.baseline?.diagnostics)&&risk.baseline.diagnostics.includes('unbraked-route-station-unavailable');
import {evaluateGeneralizationAdmission} from './scenario-generalization-admission.js';
import {projectGeneralizationResults} from './scenario-generalization-snapshot.js';
import {referenceBaselineAdmission} from './scenario-reference-classification.js';
import {automationLevel} from './driving-automation.js';
export function normalizeArchiveRecoveryFilter(filter={}){
 if(!filter||typeof filter!=='object'||Array.isArray(filter))throw Error('归档补算筛选无效');
 const {kind='',query='',level='',unitId=''}=filter;
 if(!['','nominal','danger','edge'].includes(kind)||typeof query!=='string'||query.length>512||typeof unitId!=='string'||unitId.length>512||(level!==''&&level!=='unspecified'&&!automationLevel(level)))throw Error('归档补算筛选无效');
 return {kind,query:query.trim(),level,unitId};
}
export function archiveMatchesFilter(row,{kind='',query='',level='',unitId=''}={}){
 const functional=row.functional??row.entry?.functional,recordLevel=automationLevel(functional?.automationLevel);
 if(kind&&row.kind!==kind)return false;
 if(level&&(level==='unspecified'?Boolean(recordLevel):recordLevel!==level))return false;
 if(unitId&&(unitId==='unassigned'?functional?.primaryUnitId:!(functional?.primaryUnitId===unitId||functional?.associatedUnitIds?.includes(unitId))))return false;
 const term=query.trim().toLowerCase();
 return !term||[row.label,row.analysisRow?.batchId].join(' ').toLowerCase().includes(term);
}
export const DEFAULT_ARCHIVE_RISK=Object.freeze({deceleration:8,reactionTime:0,comparisonDeceleration:3,comparisonModel:'dual-braking-v1',baselineModel:'unbraked-route-v1'});
export function archiveNeedsWork(record){
 if(record.kind==='quarantined'||record.entry?.motionReview?.passed===false)return false;
 const entry=record.entry??record.analysisRow??record,risk=entry.risk;
 const missingReplayStation=risk?.status==='inconclusive'&&hasMissingRouteStation(risk)&&!record.recovery?.routeStationRepairAttempted;
 return Boolean(!entry.isSource&&(entry.sourceStale||entry.status!=='adapted'||entry.adaptationStatus==='stale'||record.recovery?.status==='failed'||risk?.coverage?.naturalEnd===false||missingReplayStation||!(risk&&['evaluated','inconclusive'].includes(risk.status)&&risk.comparison?.model==='dual-braking-v1'&&(['unbraked-route-v1','low-speed-signed-motion-v1'].includes(risk.baseline?.model)||risk.baseline?.model==='recorded-ego-motion-v1'&&entry.provenance?.model==='authored-reference-v1'))||(record.entry&&(!entry.adaptedXml||!record.packet))));
}
export function validArchiveRisk(value){return value&&Number.isFinite(value.deceleration)&&value.deceleration>=3&&value.deceleration<=30&&Number.isFinite(value.reactionTime)&&value.reactionTime>=0&&value.reactionTime<=5&&(value.baselineModel===undefined||['unbraked-route-v1','low-speed-signed-motion-v1','recorded-ego-motion-v1'].includes(value.baselineModel));}
export function archiveRisk(entry){const value=[entry?.riskOptions,entry?.target?.riskOptions,entry?.risk?.options].find(validArchiveRisk);return value?{...value,comparisonDeceleration:3,comparisonModel:'dual-braking-v1',baselineModel:value.baselineModel??(entry?.risk?.baseline?.model==='low-speed-signed-motion-v1'?'low-speed-signed-motion-v1':'unbraked-route-v1')}:null;}
export const archiveBatchKey=row=>JSON.stringify([row.contextId,row.analysisRow?.batchId??row.entry?.archiveBatchKey??row.entry?.batchId??'']);
export function resolveArchiveRisk(entry,inherited,fallback){const own=archiveRisk(entry);const risk=own??(validArchiveRisk(inherited)?inherited:null)??fallback;if(!validArchiveRisk(risk))throw Error('补算制动参数无效：减速度3–30 m/s²，反应延迟0–5秒');return {risk:{...risk,comparisonDeceleration:3,comparisonModel:'dual-braking-v1',baselineModel:risk.baselineModel??'unbraked-route-v1'},origin:own?'record':inherited?'batch':'fallback'};}
/** Stable archive ID and batch provenance survive recomputation. Old human approvals do not. */
export function recoveredScenarioAsset(asset,result,{riskOptions,configuration,at=new Date().toISOString()}={}){
 if(!result?.run||!result.adaptedXml||!result.preparedRun||!result.risk?.comparison)throw Error('补算未返回完整轨迹、场景及双制动证据');
 const entry={...asset.entry};if(entry.manualReview){entry.historicalManualReview=entry.manualReview;delete entry.manualReview;}if(entry.risk)entry.historicalRisk=entry.risk;if(entry.admission)entry.historicalAdmission=entry.admission;
 Object.assign(entry,{risk:result.risk,riskOptions:{...riskOptions},adaptedXml:result.adaptedXml,status:'adapted',adaptationStatus:'adapted',sourceStale:false,error:'',diagnostics:[...(result.run.diagnostics??[])]});
 entry.target={...entry.target,riskOptions:{...riskOptions}};entry.admission=result.referenceAssessment?referenceBaselineAdmission(result.referenceAssessment,entry.kind):evaluateGeneralizationAdmission(entry,{run:result.run,risk:result.risk,target:entry.target});entry.targetMatched=entry.admission.accepted;if(entry.kind!=='nominal')entry.reached=entry.targetMatched;
 entry.warning=(entry.admission.warnings??[]).map(w=>w.message).join('\n');
 const projected=projectGeneralizationResults([entry],{revision:{source:'archived',map:'archived',route:'archived'}}).entries[0];
 const routeStationRepairAttempted=hasMissingRouteStation(asset.entry.risk)||asset.recovery?.routeStationRepairAttempted;
 return {...asset,entry,packet:result.preparedRun,status:entry.status,adaptationStatus:entry.adaptationStatus,sourceStale:false,analysisRow:{...projected,id:asset.id,batchId:asset.analysisRow?.batchId??entry.archiveBatchKey??entry.batchId},recovery:{status:'completed',at,configuration,qualified:entry.admission.accepted,...(routeStationRepairAttempted?{routeStationRepairAttempted:true}:{})}};
}
