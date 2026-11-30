import {getScenarioAsset,getScenarioContext,planArchiveRecovery,commitRecoveredAsset} from './scenario-asset-storage.js';
import {createScenarioCompiler} from './viewer-scenario-compile.js';
import {queryScenarioCapacity} from './viewer-scenario-capacity.js';
import {archiveNeedsWork,resolveArchiveRisk,recoveredScenarioAsset} from '../domain/scenario-archive-recovery.js';
const abort=()=>new DOMException('补算已取消','AbortError');

/** Page-owned, bounded recovery. Completed rows commit individually; unfinished rows remain resumable. */
export function createArchiveRecovery({repository={getScenarioAsset,getScenarioContext,planArchiveRecovery,commitRecoveredAsset},compiler=createScenarioCompiler(),capacity=queryScenarioCapacity,locks=globalThis.navigator?.locks,onProgress=()=>{}}={}){
 let controller=null;
 async function run({templateId,filter={},fallback={},parallel=2}={}){
  if(controller)throw Error('当前页面已有补算任务');if(!templateId)throw Error('请先进入一个模板的具体场景列表');
  const own=new AbortController();controller=own;const signal=own.signal,progress={total:0,finished:0,completed:0,failed:0,skipped:0,conflicts:0,active:0,cancelled:false,errors:[]};
  const emit=label=>onProgress({...progress,errors:[...progress.errors],label}),ensure=()=>{if(signal.aborted)throw abort();};
  async function execute(){
   ensure();const plan=await repository.planArchiveRecovery(templateId,filter);ensure();progress.total=plan.items.length;emit('正在检测后台并行能力');if(!progress.total)return progress;
   const capability=await capacity({signal});ensure();const concurrency=Math.max(1,Math.min(capability.maxConcurrency,Math.floor(Number(parallel)||2)));progress.parallel=concurrency;
   let next=0;const contexts=new Map();
   const contextFor=async id=>{if(!contexts.has(id)){const task=repository.getScenarioContext(id).catch(error=>{contexts.delete(id);throw error;});contexts.set(id,task);if(contexts.size>8)contexts.delete(contexts.keys().next().value);}return contexts.get(id);};
   async function worker(){while(!signal.aborted&&next<plan.items.length){const item=plan.items[next++];let asset;progress.active++;emit('正在读取归档');
    try{
     asset=await repository.getScenarioAsset(item.id);ensure();if(!asset||asset.templateId!==templateId)throw Error('归档已删除或归属变化');if(!archiveNeedsWork(asset)){progress.skipped++;continue;}
     const context=await contextFor(asset.contextId);ensure();if(!context||context.template?.id!==templateId)throw Error('归档缺少原始地图和路线上下文，请回编辑器补齐后归档');
     const selected=resolveArchiveRisk(asset.entry,plan.models[item.batchKey],fallback.risk),settings=context.executionSettings??fallback.executionSettings??{},legacy=!context.executionSettings;
     const frozen={...context,executionSettings:structuredClone(settings)},configuration={riskOrigin:selected.origin,executionOrigin:legacy?'fallback':'record',riskOptions:selected.risk,executionSettings:structuredClone(settings)};
     emit(asset.label??asset.entry.label);let result;
     const reusable=asset.entry.status==='adapted'&&asset.entry.adaptationStatus!=='stale'&&!asset.entry.sourceStale&&asset.packet&&asset.entry.adaptedXml;
     if(reusable)try{result=await compiler.evaluateRetained(asset.packet,frozen,{signal,riskOptions:selected.risk,sourceXml:asset.entry.configuredXml??asset.entry.xml,parameters:asset.entry.parameters});}catch(error){if(error.name==='AbortError')throw error;}
     if(!result)result=await compiler.compile(asset.entry,frozen,{signal,riskOptions:selected.risk});ensure();
     const record=recoveredScenarioAsset(asset,result,{riskOptions:selected.risk,configuration});await repository.commitRecoveredAsset(asset,record);progress.completed++;
    }catch(error){
     if(error.name==='AbortError'||signal.aborted)break;
     if(error.code==='ARCHIVE_CHANGED')progress.conflicts++;else progress.failed++;
     if(progress.errors.length<20)progress.errors.push({id:item.id,label:asset?.label??item.id,message:error.message});
     if(asset&&error.code!=='ARCHIVE_CHANGED')try{await repository.commitRecoveredAsset(asset,{...asset,recovery:{status:'failed',at:new Date().toISOString(),error:error.message}});}catch{/* Never overwrite a newer record to record an old error. */}
    }finally{progress.active--;progress.finished++;emit(asset?.label??'处理完成');}
   }}
   await Promise.all(Array.from({length:Math.min(concurrency,plan.items.length)},worker));progress.cancelled=signal.aborted;emit(progress.cancelled?'已取消，已完成结果保留':'补算完成');return {...progress};
  }
  try{if(locks)return await locks.request('atlas-archive-recovery',{ifAvailable:true},lock=>{if(!lock)throw Error('其他场景库页面正在补算，请等待完成或在该页面取消');return execute();});return await execute();}
  finally{if(controller===own)controller=null;}
 }
 return {run,cancel(){controller?.abort();},get busy(){return Boolean(controller);}};
}
