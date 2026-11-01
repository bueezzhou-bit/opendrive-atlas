// Technical transport guards, not the user's batch recommendation. Runtime
// recommendations also account for source bytes, measured work and time budget.
export const MAX_GENERALIZATION_ENTRIES=10000;
export const MAX_GENERALIZATION_ATTEMPTS=262144;
export const GENERALIZATION_XML_BYTES=32*1024*1024;

export function generalizationCountIssue(raw,{minimum=1,recommendedMax,resourceLimit=recommendedMax}={}){
 if(recommendedMax<minimum)return resourceLimit<minimum?`当前剩余存储预算最多 ${resourceLimit} 项，低于推荐最小样本量 ${minimum} 项。请先归档或导出后清理当前列表，或降低覆盖要求。`:`当前时间预算建议最多 ${recommendedMax} 项，低于推荐最小样本量 ${minimum} 项。请增加时间预算或降低覆盖要求。`;
 const value=Number(raw);return String(raw).trim()===''||!Number.isInteger(value)||value<minimum||value>recommendedMax?`泛化场景数量需为 ${minimum}–${recommendedMax} 的整数，不得小于推荐的最小样本量`:'';
}

export function estimateGeneralizationBudget({count,concurrency=1,minutes=30,samples=[],sourceBytes=0,remainingXmlBytes=GENERALIZATION_XML_BYTES,remainingRunBytes=64*1024*1024}={}){
 if(!Number.isInteger(concurrency)||concurrency<1||concurrency>4||!Number.isFinite(minutes)||minutes<1||minutes>1440)throw Error('并行数需要 1–4，时间预算需要 1–1440 分钟');
 const valid=samples.filter(s=>Number.isFinite(s.ms)&&s.ms>0),sorted=valid.map(s=>s.ms).sort((a,b)=>a-b);
 // Conservative observed upper quartile, not an invented benchmark.
 const perItemMs=sorted.length?sorted[Math.ceil(sorted.length*.75)-1]*1.25:null;
 const xmlEach=Math.max(sourceBytes*2,...valid.map(s=>s.xmlBytes??0),1),runEach=Math.max(...valid.map(s=>s.runBytes??0),0);
 const resourceLimit=Math.max(0,Math.min(MAX_GENERALIZATION_ENTRIES,Math.floor(Math.max(0,remainingXmlBytes)/xmlEach),runEach?Math.floor(Math.max(0,remainingRunBytes)/runEach):MAX_GENERALIZATION_ENTRIES));
 const timeLimit=perItemMs?Math.floor(minutes*60000*concurrency/perItemMs):null;
 return {measured:valid.length,perItemMs,resourceLimit,timeLimit,recommendedMax:Math.min(resourceLimit,timeLimit??resourceLimit),estimatedMs:perItemMs&&Number.isInteger(count)?Math.ceil(count/concurrency)*perItemMs:null,concurrency,minutes};
}

/** Bounded FIFO lanes. Abort prevents new starts and waits for running lanes to
 * settle, so a late result cannot outlive the owning batch transaction. */
export async function runGeneralizationPool(items,{concurrency=1,signal,run,beforeStart=()=>true}={}){
 if(!Number.isInteger(concurrency)||concurrency<1||concurrency>4)throw Error('并行数需要 1–4');
 let cursor=0,started=0,completed=0,stopped=false,error;
 async function lane(){while(!stopped&&!signal?.aborted&&cursor<items.length){if(!beforeStart()){stopped=true;break;}const index=cursor++;started++;try{await run(items[index],index);completed++;}catch(e){error??=e;stopped=true;}}}
 await Promise.all(Array.from({length:Math.min(concurrency,items.length)},lane));
 if(signal?.aborted)throw Object.assign(Error('已取消泛化后台计算'),{name:'AbortError'});
 if(error)throw error;
 return {started,completed,pending:items.length-started,paused:stopped};
}
