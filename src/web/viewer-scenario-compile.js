import {inspectScenario,inferScenarioDuration} from '../domain/scenario-import.js';
const aborted=()=>new DOMException('适配与评估已取消','AbortError');
const sleep=(ms,signal)=>new Promise((resolve,reject)=>{const cancel=()=>{clearTimeout(timer);reject(aborted());},timer=setTimeout(()=>{signal?.removeEventListener('abort',cancel);resolve();},ms);signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();});

/** Shared editor/archive execution: native source execution then the same adaptation/risk Worker. */
export function createScenarioCompiler({fetchImpl=globalThis.fetch,workerFactory=()=>new Worker('/viewer-scenario-worker.js',{type:'module'}),uploadMap,invalidateMap}={}){
 const maps=new WeakMap(),pending=new WeakMap();
 async function token(file,signal){
  if(uploadMap){for(let attempt=0;;attempt++)try{return await uploadMap(file,signal);}catch(error){if(error.status!==409||attempt>=359)throw error;await sleep(500,signal);}}
  if(maps.has(file))return maps.get(file);if(pending.has(file))return pending.get(file);
  const task=(async()=>{let response;for(let attempt=0;attempt<360;attempt++){if(signal?.aborted)throw aborted();response=await fetchImpl('/api/scenario/map',{method:'POST',body:file,signal});if(response.status!==409||attempt===359)break;await response.body?.cancel();await sleep(500,signal);}const data=await response.json();if(!response.ok)throw Error(data.error??'来源地图上传失败');maps.set(file,data.token);return data.token;})();pending.set(file,task);try{return await task;}finally{pending.delete(file);}
 }
 function adapt(data,{signal,check=()=>{}}={}){return new Promise((resolve,reject)=>{
  let worker,settled=false;const finish=(error,value)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',cancel);worker?.terminate();error?reject(error):resolve(value);},cancel=()=>finish(aborted());
  try{if(signal?.aborted)throw aborted();check();worker=workerFactory();signal?.addEventListener('abort',cancel,{once:true});worker.onmessage=({data})=>{try{check();if(signal?.aborted)throw aborted();data.error?finish(Error(data.error)):finish(null,data);}catch(error){finish(error);}};worker.onerror=()=>finish(Error('场景适配或双制动评估处理器失败'));worker.onmessageerror=()=>finish(Error('场景评估结果读取失败'));worker.postMessage(data);}catch(error){finish(error);}
 });}
 function requestData(context,riskOptions){const settings=context.executionSettings??{};return {route:context.route,sourceFile:context.sourceMap,targetFile:context.targetMap,options:{ego:settings.ego,mode:settings.mode??'route',fit:settings.fit===true,models:settings.models??{},riskBaseline:true,preserveSourceGeometry:settings.sourceFormat==='replay'},riskOptions,finalize:{timings:settings.timings,links:settings.bindings,targetName:context.targetMap?.name??'adapted-map.xodr'}};}
 return {
  async compile(variant,context,{signal,riskOptions,check=()=>{}}={}){
   if(!context?.sourceMap||!context.targetMap||!context.route?.dense?.length)throw Error('归档缺少来源地图、目标地图或路线，请回编辑器补齐后归档');
   const info=inspectScenario(variant.xml),settings=context.executionSettings??{},ego=settings.ego??info.entities.find(e=>/^ego|^host|^hero/i.test(e.name))?.name??info.entities.find(e=>e.category!=='landmark')?.name;
   if(!ego||!info.entities.some(e=>e.name===ego))throw Error('归档主车不存在，请检查补算主车配置');
   const limit=inferScenarioDuration(info.root,variant.parameters??{}),manual=settings.manualDuration===true,seconds=manual?Number(settings.duration):limit===null?30:Math.max(.1,Math.min(180,limit));if(!Number.isFinite(seconds)||seconds<.1||seconds>180)throw Error('计算时长需在0.1–180秒内');
   const ensure=()=>{if(signal?.aborted)throw aborted();check();};let run;
   for(let attempt=0;attempt<2;attempt++){
    ensure();const mapToken=await token(context.sourceMap,signal);let response;
    for(let wait=0;wait<360;wait++){ensure();response=await fetchImpl('/api/scenario/compile',{method:'POST',headers:{'content-type':'application/json'},signal,body:JSON.stringify({xml:variant.xml,mapToken,catalogs:(context.catalogs??[]).map(c=>c.xml),parameters:variant.parameters??context.parameters??{},signalColors:settings.colors??{},duration:!manual&&limit!==null?Math.min(180,seconds+.02):seconds})});if(response.status!==409||wait===359)break;await response.body?.cancel();await sleep(500,signal);}
    run=await response.json();ensure();if(response.ok)break;if(attempt===0&&/副本已失效/.test(run.error??'')){maps.delete(context.sourceMap);invalidateMap?.(context.sourceMap);continue;}throw Error(run.error??'场景本地执行失败');
   }
   const data=requestData(context,riskOptions);data.options.ego=ego;return adapt({...data,run},{signal,check:ensure});
  },
  evaluateRetained(packet,context,{signal,riskOptions}={}){return adapt({...requestData(context,riskOptions),packet,reuseAdaptation:true},{signal});}
 };
}
