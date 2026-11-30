import {buildSceneAssessment} from './scenario-assessment.js';
import {MAX_GENERALIZATION_ENTRIES} from './scenario-generalization-budget.js';
import {hasCurrentGeneralizationReview} from './scenario-generalization-review.js';

const text=(value,limit=512)=>typeof value==='string'?value.slice(0,limit):'';
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const scalar=value=>typeof value==='string'?text(value):finite(value)?value:null;
const dimensionCache=new WeakMap();
function distributionFingerprint(value){const input=JSON.stringify(value);let a=2166136261,b=2246822519;for(let i=0;i<input.length;i++){const code=input.charCodeAt(i);a=Math.imul(a^code,16777619);b=Math.imul(b^code,16777619);}return `${input.length}:${a>>>0}:${b>>>0}`;}
function distributionValues(values){if(!Array.isArray(values)||values.length>1024)throw Error('经验分布支持点超过分析上限');return values.map(item=>({value:item.value,weight:item.weight})).sort((a,b)=>a.value-b.value||a.weight-b.weight);}
function constraintsOf(value){
 if(!Array.isArray(value)||value.length>64)throw Error('分析约束最多 64 项');
 const identifier=id=>typeof id==='string'&&id.length>0&&id.length<=8192;
 return value.map(item=>{if(!item||!identifier(item.left)||!['<','<=','>','>=','==','!='].includes(item.op)||!(item.right!==undefined?identifier(item.right):finite(item.value)))throw Error('分析约束标识或数值无效');return item.right!==undefined?{left:item.left,op:item.op,right:item.right}:{left:item.left,op:item.op,value:item.value};});
}
function safeRecord(value,depth=0){
 if(value===null||typeof value==='boolean'||finite(value))return value;
 if(typeof value==='string')return text(value,4096);
 if(depth>=5)return null;
 if(Array.isArray(value))return value.slice(0,128).map(item=>safeRecord(item,depth+1));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).slice(0,64).filter(([key])=>!['__proto__','prototype','constructor','xml','adaptedXml','run','adaptedRun','frames','evidence','token','auth'].includes(key)).map(([key,item])=>[text(key,256),safeRecord(item,depth+1)]));
 return null;
}
/** Preserve the generation settings, not the form after a later user edit. */
export function captureGeneralizationAnalysisConfig(options,definitions=[]){
 const selected=options.dimensions??[];if(!Array.isArray(selected)||selected.length>12)throw Error('分析维度需要不超过 12 项');
 return {version:1,dimensions:selected.map(d=>{if(!d||typeof d.id!=='string'||!d.id||d.id.length>8192||!finite(d.min)||!finite(d.max)||d.min>d.max)throw Error('分析参数标识或范围无效');const definition=definitions.find(item=>item.id===d.id)??d;return {id:d.id,label:text(definition.label??d.id),unit:text(definition.unit,80),integer:definition.integer===true,min:d.min,max:d.max,distribution:d.distribution,...(d.step!==undefined?{step:d.step}:{}),...(d.distribution==='gaussian'?{mean:d.mean,std:d.std}:{}),...(d.distribution==='empirical'?{values:distributionValues(d.values)}:{})};}),constraints:constraintsOf(options.constraints??[]),...(options.coverageModel==='pairwise-bins-v1'?{coverage:{model:options.coverageModel,bins:options.coverageBins,target:options.coverageTarget,criticalDimensions:[...(options.criticalDimensions??[])]}}:{})};
}
function dimensionsOf(entry){
 const cached=dimensionCache.get(entry);if(cached&&cached.config===entry.analysisConfig&&cached.distributions===entry.provenance?.distributions&&cached.labels===entry.parameterLabels)return structuredClone(cached.result);
 const saved=entry.analysisConfig?.version===1?entry.analysisConfig.dimensions:entry.provenance?.distributions;
 if(!Array.isArray(saved))return [];
 const result=saved.slice(0,12).filter(d=>d&&typeof d.id==='string'&&finite(d.min)&&finite(d.max)&&d.min<=d.max).map(savedDimension=>{const actual=entry.provenance?.distributions?.find(d=>d.id===savedDimension.id),d={...savedDimension,...actual},support=Array.isArray(d.values)?distributionValues(d.values):null;if(d.id.length>8192)throw Error('分析参数标识过长');return {id:d.id,label:text(savedDimension.label??entry.parameterLabels?.[d.id]??d.id),unit:text(savedDimension.unit,80),integer:typeof savedDimension.integer==='boolean'?savedDimension.integer:null,min:d.min,max:d.max,distribution:text(d.distribution,40),distributionFingerprint:distributionFingerprint({min:d.min,max:d.max,distribution:d.distribution,mean:d.mean,std:d.std,values:support}),...(finite(d.mean)?{mean:d.mean}:{}),...(finite(d.std)?{std:d.std}:{}),...(support?{empiricalSupportCount:support.length,...(support.length<=64?{values:support}:{empiricalValuesOmitted:true})}:{})};});
 dimensionCache.set(entry,{config:entry.analysisConfig,distributions:entry.provenance?.distributions,labels:entry.parameterLabels,result});return structuredClone(result);
}
/** Explicit projection: source XML, maps, raw motion and review checksum text never leave the editor. */
export function projectGeneralizationResults(entries,{title='泛化结果',revision={},id=globalThis.crypto.randomUUID(),createdAt=new Date().toISOString()}={}){
 if(!Array.isArray(entries)||entries.length>MAX_GENERALIZATION_ENTRIES)throw Error('结果详情最多分析 10000 项最终结果');
 const rows=entries.map(entry=>{
  if(!entry||typeof entry.id!=='string'||!['nominal','danger','edge'].includes(entry.kind))throw Error('结果详情条目无效');
  const manual=hasCurrentGeneralizationReview(entry),dimensions=dimensionsOf(entry),values=Object.fromEntries(dimensions.filter(d=>finite(entry.values?.[d.id])).map(d=>[d.id,entry.values[d.id]])),risk=entry.risk;
  return {testAssessment:buildSceneAssessment({entry}),functional:safeRecord(entry.functional??null),id:text(entry.id,256),label:text(entry.label),kind:entry.kind,isSource:entry.isSource===true,batchId:text(entry.batchId,256),createdAt:text(entry.createdAt,80),sourceName:text(entry.sourceName),sourceFingerprint:text(entry.provenance?.sourceFingerprint,128),sourceRevision:scalar(entry.sourceRevision),mapRevision:scalar(entry.mapRevision),routeRevision:scalar(entry.routeRevision),status:text(entry.status,40),adaptationStatus:text(entry.adaptationStatus,40),sourceStale:entry.sourceStale===true,inclusion:manual?'manual-unqualified':entry.kind!=='nominal'&&entry.admission?.accepted===true?'automatic-qualified':'nominal',targetMatched:entry.targetMatched===true,reached:entry.reached===true,coveragePlan:entry.analysisConfig?.coverage?{model:entry.analysisConfig.coverage.model,bins:entry.analysisConfig.coverage.bins,target:entry.analysisConfig.coverage.target,criticalDimensions:[...(entry.analysisConfig.coverage.criticalDimensions??[])]}:null,values,dimensions,constraints:entry.analysisConfig?.version===1?constraintsOf(entry.analysisConfig.constraints??[]):null,
   risk:risk?{baseline:safeRecord(risk.baseline??null),status:text(risk.status,40),level:text(risk.level,40),baselineCollision:typeof risk.baselineCollision==='boolean'?risk.baselineCollision:null,requiredLeadTime:finite(risk.requiredLeadTime)?risk.requiredLeadTime:null,firstCollisionTime:finite(risk.firstCollisionTime)?risk.firstCollisionTime:null,options:safeRecord(risk.options??entry.riskOptions??entry.target?.riskOptions??{}),trials:safeRecord(risk.trials??[]),comparison:risk.comparison?{baseline:safeRecord(risk.comparison.baseline??risk.baseline??null),firstCollisionTime:finite(risk.comparison.firstCollisionTime)?risk.comparison.firstCollisionTime:null,model:text(risk.comparison.model,80),deceleration:finite(risk.comparison.deceleration)?risk.comparison.deceleration:null,status:text(risk.comparison.status,40),baselineCollision:typeof risk.comparison.baselineCollision==='boolean'?risk.comparison.baselineCollision:null,requiredLeadTime:finite(risk.comparison.requiredLeadTime)?risk.comparison.requiredLeadTime:null,options:safeRecord(risk.comparison.options??{}),trials:safeRecord(risk.comparison.trials??[]),diagnostics:safeRecord(risk.comparison.diagnostics??[]),coverage:safeRecord(risk.comparison.coverage??{})}:null,diagnostics:(risk.diagnostics??[]).slice(0,64).map(item=>text(item,4096))}:null,
   riskOptions:safeRecord(entry.riskOptions??entry.target?.riskOptions??{}),target:safeRecord(entry.target??{}),provenance:{model:text(entry.provenance?.model,80),seed:text(entry.provenance?.seed,256),search:safeRecord(entry.provenance?.search??null),complexity:finite(entry.provenance?.complexity)?entry.provenance.complexity:null,rarityEstimate:safeRecord(entry.provenance?.rarityEstimate??null)},admission:safeRecord(entry.admission??null),manualReview:entry.manualReview?{reason:text(entry.manualReview.reason,1000),at:text(entry.manualReview.at,80),current:manual}:null,error:text(entry.error,4096),warning:text(entry.warning,4096),diagnostics:(entry.diagnostics??[]).slice(0,64).map(item=>text(item,4096))};
 });
 return {schemaVersion:1,id:text(id,128),createdAt:text(createdAt,80),title:text(title),revision:Object.fromEntries(['source','map','route'].map(key=>[key,scalar(revision[key])])),entries:rows};
}
