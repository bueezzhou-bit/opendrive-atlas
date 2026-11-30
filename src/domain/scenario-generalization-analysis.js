import {canonicalAnalysisUnit} from './scenario-analysis-units.js';
import {MAX_GENERALIZATION_ENTRIES} from './scenario-generalization-budget.js';
import {brakingReferenceOutcome} from './scenario-braking-comparison.js';

const kinds=new Set(['nominal','danger','edge']);
const inclusions=new Set(['nominal','automatic-qualified','manual-unqualified']);
const levels=['low','medium','high','unavoidable','none','unknown'];
const own=(value,key)=>value&&typeof value==='object'&&Object.hasOwn(value,key);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const string=(value,fallback='')=>typeof value==='string'?value:fallback;
const ratio=(covered,total)=>total?covered/total:0;
const compareText=(a,b)=>a<b?-1:a>b?1:0;

function stable(value){
 if(Array.isArray(value))return '['+value.map(stable).join(',')+']';
 if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+stable(value[key])).join(',')+'}';
 return JSON.stringify(value??null);
}
function hash(text,seed=2166136261){let value=seed;for(let i=0;i<text.length;i++)value=Math.imul(value^text.charCodeAt(i),16777619);return (value>>>0).toString(16).padStart(8,'0');}
function scalar(value){return typeof value==='string'||finite(value)?value:null;}
function groupLabel(group,index){
 const first=group.records[0],entry=first.entry,short=value=>String(value).replace(/\s+/g,' ').slice(0,48),fingerprint=string(entry.sourceFingerprint).slice(0,8),source=string(entry.sourceName)?short(entry.sourceName)+(fingerprint?` [${fingerprint}]`:''):fingerprint||'来源未知';
 const versions=['sourceRevision','mapRevision','routeRevision'].map(key=>short(scalar(entry[key])??'?').slice(0,20)),leading=entry.dimensions.slice(0,2).map(d=>first.dimensions.find(item=>item.id===d.id)),ranges=leading.map(d=>`${short(d.label)} ${d.min}～${d.max}${d.unit?' '+short(d.unit):''}`).join('；'),risk=entry.risk?.options??entry.riskOptions,model=risk&&typeof risk==='object'&&(finite(risk.deceleration)||finite(risk.reactionTime))?`制动 ${finite(risk.deceleration)?risk.deceleration+' m/s²':'未记录'} / 反应 ${finite(risk.reactionTime)?risk.reactionTime+' s':'未记录'}`:'';
 return [`分析组 ${index+1} · ${source}`,`S${versions[0]}/M${versions[1]}/R${versions[2]}`,ranges,model,`${first.dimensions.length} 个参数 · ${group.records.length} 项`].filter(Boolean).join(' | ').slice(0,400);
}
function dimension(input){
 if(!input||typeof input!=='object'||typeof input.id!=='string'||!input.id||input.id.length>8192||!finite(input.min)||!finite(input.max)||input.min>input.max)throw Error('分析参数需要唯一标识及有效设定范围。');
 const result={id:input.id,label:string(input.label,input.id),unit:canonicalAnalysisUnit(string(input.unit)),integer:input.integer===true,min:input.min,max:input.max,distribution:string(input.distribution,'unknown')};
 if(result.integer&&(!Number.isSafeInteger(result.min)||!Number.isSafeInteger(result.max)))throw Error('整数参数的分析范围需要安全整数。');
 if(input.distributionFingerprint!==undefined){if(typeof input.distributionFingerprint!=='string'||!input.distributionFingerprint||input.distributionFingerprint.length>256)throw Error('分析分布指纹无效。');result.distributionFingerprint=input.distributionFingerprint;}
 if(input.empiricalSupportCount!==undefined){if(!Number.isInteger(input.empiricalSupportCount)||input.empiricalSupportCount<0||input.empiricalSupportCount>1024)throw Error('经验分布支持数量无效。');result.empiricalSupportCount=input.empiricalSupportCount;}
 if(input.empiricalValuesOmitted===true){if(!result.distributionFingerprint)throw Error('省略经验分布取值时需要保留完整配置指纹。');result.empiricalValuesOmitted=true;}
 if(finite(input.mean))result.mean=input.mean;if(finite(input.std))result.std=input.std;
 if(input.values!==undefined){
  if(!Array.isArray(input.values)||input.values.length>1024)throw Error('分析经验分布最多包含 1024 个取值。');
  result.values=input.values.map(item=>{if(!item||!finite(item.value)||!finite(item.weight)||item.weight<=0)throw Error('分析经验分布需要有限取值和正权重。');return {value:item.value,weight:item.weight};}).sort((a,b)=>a.value-b.value||a.weight-b.weight);
 }
 return result;
}
function normalizedConstraints(input){
 if(input===undefined||input===null)return null;
 if(!Array.isArray(input)||input.length>64)throw Error('分析组合约束最多 64 项。');
 return input.map(item=>{
  if(!item||typeof item.left!=='string'||!['<','<=','>','>=','==','!='].includes(item.op)||!(typeof item.right==='string'||finite(item.value)))throw Error('分析组合约束无效。');
  return typeof item.right==='string'?{left:item.left,op:item.op,right:item.right}:{left:item.left,op:item.op,value:item.value};
 }).sort((a,b)=>compareText(stable(a),stable(b)));
}
function record(entry){
 if(!entry||typeof entry!=='object'||typeof entry.id!=='string'||!entry.id||entry.id.length>512||!kinds.has(entry.kind)||!Array.isArray(entry.dimensions)||entry.dimensions.length>12)throw Error('泛化结果分析条目无效。');
 const dimensions=entry.dimensions.map(dimension).sort((a,b)=>compareText(a.id,b.id));if(new Set(dimensions.map(d=>d.id)).size!==dimensions.length)throw Error('分析参数标识重复。');
 const constraints=normalizedConstraints(entry.constraints),risk=entry.risk?.options??entry.riskOptions;
 const modelKeys=['deceleration','reactionTime','leadMin','leadMax','leadStep','maxSampleGap','timeTolerance','maxChecks'],comparison=entry.risk?.comparison,model=risk&&typeof risk==='object'?{baseline:{model:string(entry.risk?.baseline?.model,'recorded-ego-motion-v1'),speedPolicy:string(entry.risk?.baseline?.speedPolicy,'recorded-timed-motion')},...Object.fromEntries(modelKeys.filter(key=>finite(risk[key])).map(key=>[key,risk[key]])),comparison:comparison?{model:string(comparison.model),deceleration:scalar(comparison.deceleration),options:Object.fromEntries(modelKeys.filter(key=>finite(comparison.options?.[key])).map(key=>[key,comparison.options[key]]))}:{model:'legacy-single-braking'}}:null;
 const coveragePlan=entry.coveragePlan;if(coveragePlan&&(coveragePlan.model!=='pairwise-bins-v1'||!Number.isInteger(coveragePlan.bins)||coveragePlan.bins<2||coveragePlan.bins>12||!finite(coveragePlan.target)||coveragePlan.target<=0||coveragePlan.target>1||!Array.isArray(coveragePlan.criticalDimensions)||![0,3].includes(coveragePlan.criticalDimensions.length)||new Set(coveragePlan.criticalDimensions).size!==coveragePlan.criticalDimensions.length||coveragePlan.criticalDimensions.some(id=>!dimensions.some(d=>d.id===id))))throw Error('组合覆盖目标快照无效');
 const configuration={source:string(entry.sourceFingerprint)||'unknown-source:'+entry.id,sourceRevision:scalar(entry.sourceRevision),mapRevision:scalar(entry.mapRevision),routeRevision:scalar(entry.routeRevision),dimensions:dimensions.map(({label,...d})=>d),constraints,unknownConstraintBatch:constraints===null?string(entry.batchId)||entry.id:null,unknownDistributionBatch:dimensions.some(d=>d.distribution==='empirical'&&!d.values&&!d.distributionFingerprint)?string(entry.batchId)||entry.id:null,riskModel:model,coveragePlan:coveragePlan?{model:coveragePlan.model,bins:coveragePlan.bins,target:coveragePlan.target,criticalDimensions:[...coveragePlan.criticalDimensions].sort()}:null};
 if(entry.functional?.evaluation?.policyVersion===3)configuration.classification={model:'dual-braking-exclusive-v2',planId:string(entry.functional.planId)};
 // Label changes do not change parameter semantics. Units, model and revisions do.
 const key=stable(configuration),groupId='group-'+hash(key)+hash(key,2246822519);
 return {entry,dimensions,constraints,key,groupId};
}
function status(entry){
 if(entry.sourceStale||entry.status==='stale'||entry.adaptationStatus==='stale')return 'stale';
 if([entry.status,entry.adaptationStatus].some(value=>['failed','cancelled','invalid','rejected','inconclusive'].includes(value)))return 'failed';
 return (entry.adaptationStatus??entry.status)==='adapted'?'adapted':'pending';
}
function inclusion(entry){return inclusions.has(entry.inclusion)?entry.inclusion:entry.kind==='nominal'?'nominal':'unknown';}
function summary(records){
 const result={count:records.length,uniqueCount:0,automatic:0,manual:0,adapted:0,pending:0,failed:0,stale:0},unique=new Set();
 for(const record of records){const {entry,dimensions}=record;result[status(entry)]++;if(inclusion(entry)==='automatic-qualified')result.automatic++;if(inclusion(entry)==='manual-unqualified')result.manual++;
  if(dimensions.length&&dimensions.every(d=>own(entry.values,d.id)&&finite(entry.values[d.id])))unique.add(record.groupId+':'+stable(dimensions.map(d=>entry.values[d.id])));
 }
 result.uniqueCount=unique.size;return result;
}
function quantile(values,p){const offset=(values.length-1)*p,index=Math.floor(offset),weight=offset-index;return values[index]*(1-weight)+values[Math.min(values.length-1,index+1)]*weight;}
function statistics(input){
 const values=[...input].sort((a,b)=>a-b),n=values.length;if(!n)return {n:0,min:null,max:null,mean:null,median:null,p05:null,p95:null,std:null};
 const scale=Math.max(...values.map(Math.abs)),scaled=scale?values.map(value=>value/scale):values,mean=scaled.reduce((sum,value)=>sum+value,0)/n,variance=scaled.reduce((sum,value)=>sum+(value-mean)**2,0)/n;
 return {n,min:values[0],max:values.at(-1),mean:mean*scale,median:quantile(values,.5),p05:quantile(values,.05),p95:quantile(values,.95),std:Math.sqrt(variance)*scale};
}
function ranged(d,ranges){
 if(!own(ranges,d.id))return {...d};const range=ranges[d.id];if(!range||!finite(range.min)||!finite(range.max)||range.min>range.max||d.integer&&(!Number.isSafeInteger(range.min)||!Number.isSafeInteger(range.max)))throw Error('自定义分析范围无效：'+d.label);
 return {...d,min:range.min,max:range.max};
}
function binCount(d,bins){return d.min===d.max?1:d.integer?Math.min(bins,d.max-d.min+1):bins;}
function binIndex(value,d,bins){
 if(!finite(value)||d.integer&&!Number.isSafeInteger(value))return null;
 if(value<d.min||value>d.max)return -1;if(d.min===d.max)return 0;
 const count=binCount(d,bins),scale=Math.max(Math.abs(d.min),Math.abs(d.max),1),fraction=d.integer?(value-d.min)/(d.max-d.min+1):(value/scale-d.min/scale)/(d.max/scale-d.min/scale);
 return Math.min(count-1,Math.max(0,Math.floor(fraction*count)));
}
function marginal(records,d,bins,boundaryRatio){
 const total=binCount(d,bins),counts=Array(total).fill(0),entryIds=Array.from({length:total},()=>[]),values=[];let missing=0,outOfRange=0,lower=0,upper=0;
 const scale=Math.max(Math.abs(d.min),Math.abs(d.max),1),span=d.max/scale-d.min/scale;
 for(const {entry}of records){const value=own(entry.values,d.id)?entry.values[d.id]:undefined,index=binIndex(value,d,bins);if(index===null){missing++;continue;}if(index<0){outOfRange++;continue;}counts[index]++;entryIds[index].push(entry.id);values.push(value);
  const relative=d.min===d.max?0:(value/scale-d.min/scale)/span;if(relative<=boundaryRatio)lower++;if(relative>=1-boundaryRatio||d.min===d.max)upper++;
 }
 const covered=counts.filter(Boolean).length,boundaryTotal=d.min===d.max?1:2,boundaryCovered=d.min===d.max?(values.length?1:0):Number(lower>0)+Number(upper>0);
 return {...d,bins:total,counts,entryIds,covered,total,ratio:ratio(covered,total),boundary:{lower,upper,covered:boundaryCovered,total:boundaryTotal,ratio:ratio(boundaryCovered,boundaryTotal)},stats:statistics(values),outOfRange,missing};
}
function jointDistribution(records,axes,bins){
 if(axes.length<2)return null;const shape=axes.map(d=>binCount(d,bins)),cells=[];
 function enumerate(index){if(index.length===shape.length){cells.push({key:index.join(':'),index:[...index],count:0,ids:[]});return;}for(let i=0;i<shape[index.length];i++)enumerate([...index,i]);}enumerate([]);
 const byKey=new Map(cells.map(cell=>[cell.key,cell]));let missing=0,outOfRange=0,sampleCount=0;
 for(const {entry}of records){const index=axes.map(d=>binIndex(own(entry.values,d.id)?entry.values[d.id]:undefined,d,bins));if(index.some(value=>value===null)){missing++;continue;}if(index.some(value=>value<0)){outOfRange++;continue;}const cell=byKey.get(index.join(':'));cell.count++;cell.ids.push(entry.id);sampleCount++;}
 const covered=cells.filter(cell=>cell.count).length;return {axes:axes.map(d=>({...d})),shape,cells,covered,total:cells.length,ratio:ratio(covered,cells.length),sampleCount,missing,outOfRange};
}
// Parameter coverage is independent of braking models and sampling distributions.
// Use saved configured bounds, never observed extrema, for a common comparison grid.
function aggregateDimensions(records,warn){
 const definitions=new Map();for(const item of records)for(const d of item.dimensions){if(!definitions.has(d.id))definitions.set(d.id,[]);definitions.get(d.id).push({d,groupId:item.groupId,source:string(item.entry.sourceFingerprint)||'unknown:'+item.entry.id});}
 const result=[];for(const [id,items]of definitions){const first=items[0].d;if(items.some(item=>item.source!==items[0].source||item.d.unit!==first.unit||item.d.integer!==first.integer)){const variants=[...new Map(items.map(({d,source})=>[stable({source,unit:d.unit,integer:d.integer}),{source,unit:d.unit,integer:d.integer}])).values()];warn('parameter-conflict',`参数“${first.label}”存在来源或单位冲突，未混入统一网格；可选择原分析组查看。`,{parameterId:id,label:first.label,groupIds:[...new Set(items.map(item=>item.groupId))],variants:variants.slice(0,12),variantCount:variants.length});continue;}
  const min=Math.min(...items.map(item=>item.d.min)),max=Math.max(...items.map(item=>item.d.max)),mixed=items.some(item=>stable(item.d)!==stable(first));result.push({...first,id,min,max,distribution:mixed?'mixed':first.distribution,aggregation:'configured-envelope'});
 }
 if(result.length>12)warn('dimension-limit','跨组参数超过 12 个，当前展示前 12 个；其余参数可选择原分析组查看。');return result.slice(0,12).sort((a,b)=>compareText(a.id,b.id));
}
function riskStatistics(records){
 const riskCounts=Object.fromEntries(levels.map(level=>[level,0])),brakingCounts=Object.fromEntries(['red','orange','green','none','unknown'].map(level=>[level,0])),complexityCounts=Object.create(null),rarities=[];
 for(const {entry}of records){const risk=entry.risk,level=risk?.status==='evaluated'&&levels.includes(risk.level)?risk.level:'unknown';riskCounts[level]++;const state=brakingReferenceOutcome(risk,2).state;brakingCounts[Object.hasOwn(brakingCounts,state)?state:'unknown']++;
  if(entry.kind==='edge'){const complexity=entry.provenance?.complexity;if(Number.isInteger(complexity)&&complexity>=0&&complexity<=12)complexityCounts[complexity]=(complexityCounts[complexity]??0)+1;const rarity=entry.provenance?.rarityEstimate?.score;if(finite(rarity)&&rarity>=0&&rarity<=1)rarities.push(rarity);}
 }
 return {riskCounts,brakingCounts,complexityCounts,rarityStats:statistics(rarities)};
}

export function prepareGeneralizationAnalysis(snapshot){
 if(!snapshot||snapshot.schemaVersion!==1||!Array.isArray(snapshot.entries)||snapshot.entries.length>MAX_GENERALIZATION_ENTRIES)throw Error('详情快照需要 0–10000 条有效最终结果。');
 const records=snapshot.entries.map(record);if(new Set(records.map(r=>r.entry.id)).size!==records.length)throw Error('详情快照的结果标识重复。');const groupKeys=new Map();for(const item of records){if(groupKeys.has(item.groupId)&&groupKeys.get(item.groupId)!==item.key)throw Error('分析组标识冲突，不能混合统计。');groupKeys.set(item.groupId,item.key);}
 return {records};
}

export function analyzeGeneralization(snapshot,options={}){return analyzePreparedGeneralization(prepareGeneralizationAnalysis(snapshot),options);}

/** Analyze configured final results, never the original sampler pool or an inferred feasible domain. */
export function analyzePreparedGeneralization(prepared,options={}){
 if(!options||typeof options!=='object'||Array.isArray(options))throw Error('详情分析设置无效。');
 const bins=options.bins??5,boundaryRatio=options.boundaryRatio??.05,kind=options.kind??'all',statusFilter=options.status??'all',inclusionFilter=options.inclusion??'all',batch=options.batchId??'all';
 if(!Number.isInteger(bins)||bins<2||bins>12||!finite(boundaryRatio)||boundaryRatio<0||boundaryRatio>.5||kind!=='all'&&!kinds.has(kind)||!['all','adapted','pending','failed','stale'].includes(statusFilter)||inclusionFilter!=='all'&&!inclusions.has(inclusionFilter))throw Error('分析分箱、边界带或筛选设置无效。');
 const records=prepared.records;
 const scope=records.filter(({entry})=>(statusFilter==='all'||status(entry)===statusFilter)&&(inclusionFilter==='all'||inclusion(entry)===inclusionFilter)&&(batch==='all'||String(entry.batchId??'unbatched')===String(batch))),filtered=scope.filter(({entry})=>kind==='all'||entry.kind===kind);
 const groupMap=new Map();for(const item of filtered){if(!groupMap.has(item.key))groupMap.set(item.key,{id:item.groupId,records:[]});groupMap.get(item.key).records.push(item);}
 const groups=[...groupMap.values()].map((group,index)=>({id:group.id,label:groupLabel(group,index),count:group.records.length})),requestedGroup=options.groupId??'all',groupId=options.fallbackGroup===true&&requestedGroup!=='all'&&!groups.some(g=>g.id===requestedGroup)?'all':requestedGroup;
 const cohort=groupId==='all'?filtered:filtered.filter(item=>item.groupId===groupId),currentGroups=new Set(cohort.map(item=>item.groupId)),comparable=currentGroups.size===1,warnings=[],issues=[];
 const warn=(code,message,details={})=>{warnings.push(message);issues.push({code,message,...details});};
 const unitAliases=new Map();for(const {entry}of cohort)for(const d of entry.dimensions){const original=string(d.unit),canonical=canonicalAnalysisUnit(original);if(original!==canonical)unitAliases.set(original,canonical);}if(unitAliases.size)warn('unit-aliases','明确等价的单位写法已自动统一用于本页统计；原场景文件和参数数值保持不变。',{aliases:[...unitAliases].map(([from,to])=>({from,to}))});
 if(currentGroups.size>1)warn('cross-group','跨组统计使用同源、同单位参数的原设定范围并集作为统一分析区间；分布是最终结果的观测频数，不代表原采样分布或生成目标达标率。不同制动模型的结论仍保留在原记录中。');
 if(!cohort.length)warn('empty-filter','当前筛选没有可分析的结果。');
 if(cohort.some(item=>item.constraints===null))warn('missing-constraints','部分批次未保存完整组合约束；网格仅表示设定范围，不代表已验证的可行参数空间。');
 if(cohort.some(({entry})=>entry.provenance?.search))warn('feedback-frequency','反馈搜索及准入筛选改变了抽样分布；观测频数不代表真实交通或事故发生概率。');
 const definitionScope=groupId==='all'?scope:scope.filter(item=>item.groupId===groupId),definitions=groupId==='all'?aggregateDimensions(definitionScope,warn):(definitionScope[0]?.dimensions??[]),ranges=options.ranges??{};if(!ranges||typeof ranges!=='object'||Array.isArray(ranges)||Object.keys(ranges).length>12)throw Error('自定义分析范围最多 12 项。');
 const dimensions=definitions.map(d=>ranged(d,ranges));if(comparable&&!dimensions.length)warn('missing-dimensions','该分析组缺少已保存的采样维度和设定范围，不能从观测最小最大值反推覆盖分母。');
 let axisIds=options.axes??dimensions.slice(0,2).map(d=>d.id);if(options.resolveAxes===true){const requested=Array.isArray(options.axes)?options.axes:[],used=new Set(),count=options.axisCount===3?3:2;axisIds=Array.from({length:Math.min(count,dimensions.length)},(_,i)=>{const chosen=dimensions.find(d=>d.id===requested[i]&&!used.has(d.id))??dimensions.find(d=>!used.has(d.id));used.add(chosen.id);return chosen.id;});}if(!Array.isArray(axisIds)||axisIds.length>3||new Set(axisIds).size!==axisIds.length||axisIds.some(id=>typeof id!=='string'))throw Error('联合分布需要至多三个不同参数。');
 const byId=new Map(dimensions.map(d=>[d.id,d]));if(axisIds.some(id=>!byId.has(id)))throw Error('联合分布包含当前分析组不存在或语义冲突的参数。');
 const marginalReports=dimensions.map(d=>marginal(cohort,d,bins,boundaryRatio)),joint=jointDistribution(cohort,axisIds.map(id=>byId.get(id)),bins),categories=[...kinds].map(kind=>{const rows=cohort.filter(item=>item.entry.kind===kind);return {kind,summary:summary(rows),marginal:dimensions.map(d=>marginal(rows,d,bins,boundaryRatio)),joint:jointDistribution(rows,axisIds.map(id=>byId.get(id)),bins)};});
 if(joint){warn('rectangular-grid','联合指标为预设矩形范围的网格占用率；空网格可能受约束限制，不能直接认定为待补齐的可行场景。');if(joint.sampleCount<joint.total)warn('sparse-grid','参与联合分析的样本数少于网格数，请结合样本量和分箱数量解读稀疏区域。');}
 if(marginalReports.some(item=>item.missing||item.outOfRange)){
  const affected=new Set(),parameters=marginalReports.filter(item=>item.missing||item.outOfRange).map(d=>{for(const {entry}of cohort){const index=binIndex(own(entry.values,d.id)?entry.values[d.id]:undefined,d,bins);if(index===null||index<0)affected.add(entry.id);}return {id:d.id,label:d.label,missing:d.missing,outOfRange:d.outOfRange};});
  warn('invalid-values','缺失、无效或超出分析范围的取值已单独计数，未夹入边界分箱。',{parameters,affectedIds:[...affected],customRanges:Object.keys(ranges).length>0});
 }
 let displayed=cohort.map(item=>item.entry);const selection=options.selection;
 if(selection!==undefined&&selection!==null){
  if(selection.kind!==undefined){if(!kinds.has(selection.kind))throw Error('图表场景类型筛选无效。');displayed=displayed.filter(entry=>entry.kind===selection.kind);}
  let ids;if(typeof selection.cellKey==='string'){if(!joint)throw Error('请先选择有效联合分布再筛选网格。');ids=new Set(joint.cells.find(cell=>cell.key===selection.cellKey)?.ids??[]);}
  else if(typeof selection.dimensionId==='string'&&Number.isInteger(selection.bin)){const report=marginalReports.find(item=>item.id===selection.dimensionId);if(!report||selection.bin<0||selection.bin>=report.bins)throw Error('分箱筛选不属于当前分析参数。');ids=new Set(report.entryIds[selection.bin]);}
  else throw Error('图表筛选无效。');displayed=displayed.filter(entry=>ids.has(entry.id));
 }
 return {groups,groupId,entries:displayed,cohortEntries:cohort.map(item=>item.entry),dimensions,summary:summary(cohort),marginal:marginalReports,joint,categories,...riskStatistics(cohort),warnings,issues};
}


/** One accepted immutable snapshot; exact aggregate results are shared across selection changes. */
export function createGeneralizationAnalysisSession(snapshot,{cacheEntries=6}={}){
 if(!Number.isSafeInteger(cacheEntries)||cacheEntries<1||cacheEntries>12)throw Error('分析缓存数量需要 1–12 的整数。');
 const prepared=prepareGeneralizationAnalysis(snapshot),cache=new Map();let computations=0,hits=0;
 return {analyze(options={}){
  if(!options||typeof options!=='object'||Array.isArray(options))throw Error('详情分析设置无效。');
  const {selection,...aggregateOptions}=options,key=stable(aggregateOptions);let result=cache.get(key);
  if(result){hits++;cache.delete(key);cache.set(key,result);}else{result=analyzePreparedGeneralization(prepared,aggregateOptions);computations++;cache.set(key,result);while(cache.size>cacheEntries)cache.delete(cache.keys().next().value);}
  if(selection===undefined||selection===null)return result;
  if(typeof selection!=='object')throw Error('图表筛选无效。');let displayed=result.cohortEntries;
  if(selection.kind!==undefined){if(!kinds.has(selection.kind))throw Error('图表场景类型筛选无效。');displayed=displayed.filter(e=>e.kind===selection.kind);}
  let ids;if(typeof selection.cellKey==='string'){if(!result.joint)throw Error('请先选择有效联合分布再筛选网格。');ids=new Set(result.joint.cells.find(cell=>cell.key===selection.cellKey)?.ids??[]);}
  else if(typeof selection.dimensionId==='string'&&Number.isInteger(selection.bin)){const report=result.marginal.find(item=>item.id===selection.dimensionId);if(!report||selection.bin<0||selection.bin>=report.bins)throw Error('分箱筛选不属于当前分析参数。');ids=new Set(report.entryIds[selection.bin]);}
  else throw Error('图表筛选无效。');
  return {...result,entries:displayed.filter(e=>ids.has(e.id))};
 },inspect:()=>({records:prepared.records.length,computations,hits,cached:cache.size})};
}
