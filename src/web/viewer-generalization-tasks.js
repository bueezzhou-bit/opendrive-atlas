const abortError=()=>Object.assign(Error('已取消泛化后台计算'),{name:'AbortError'});

/** CPU-heavy work stays outside the page. Native execution has its own server process. */
export function createGeneralizationTasks({workerFactory=()=>new Worker(new URL('./viewer-generalization-worker.js',import.meta.url),{type:'module'}),onProgress=()=>{}}={}){
 let active=null,sequence=0,disposed=false,created=0,completed=0,cancelled=0;const timings=[];
 function request(action,payload,{signal}={}){
  if(disposed||signal?.aborted)return Promise.reject(abortError());
  if(active)return Promise.reject(Error('另一泛化后台任务正在运行，请稍后重试'));
  return new Promise((resolve,reject)=>{
   const task={id:++sequence,action,worker:null,cancel:null,startedAt:performance.now(),postMs:0};active=task;
   const finish=(error,value)=>{
    if(active!==task)return;
    active=null;signal?.removeEventListener('abort',task.cancel);
    if(task.worker){task.worker.onmessage=task.worker.onerror=task.worker.onmessageerror=null;task.worker.terminate();task.worker=null;}
    if(error){if(error.name==='AbortError')cancelled++;reject(error);}
    else{completed++;resolve(value);}
   };
   task.cancel=()=>finish(abortError());signal?.addEventListener('abort',task.cancel,{once:true});
   try{
    const worker=workerFactory();task.worker=worker;created++;
    worker.onmessage=({data})=>{
     if(active!==task||data?.id!==task.id)return;
     if(data.type==='error'){finish(Object.assign(Error(data.message??'泛化后台计算失败'),{name:data.name??'Error'}));return;}
     if(data.type!=='result'){finish(Error('泛化后台处理器返回了无效结果'));return;}
     try{const totalMs=performance.now()-task.startedAt,computeMs=Number.isFinite(data.computeMs)?data.computeMs:null;const timing={action,totalMs,computeMs,postMs:task.postMs,transportAndStartupMs:computeMs===null?null:Math.max(0,totalMs-computeMs),xmlCharacters:payload?.xml?.length??0,blobBytes:payload?.file instanceof Blob?payload.file.size:0,frames:payload?.run?.frames?.length??0};timings.push(timing);if(timings.length>32)timings.shift();onProgress({phase:'completed',action,id:task.id,...timing});finish(null,data.result);}catch(error){finish(error);}
    };
    worker.onerror=()=>finish(Error('泛化后台处理器执行失败，请重试'));
    worker.onmessageerror=()=>finish(Error('泛化后台结果读取失败，请减少本次数量'));
    onProgress({phase:'started',action,id:task.id});
    if(signal?.aborted){task.cancel();return;}
    const postedAt=performance.now();worker.postMessage({id:task.id,action,payload});task.postMs=performance.now()-postedAt;
   }catch(error){finish(error);}
  });
 }
 return {
  sample:(xml,options,control)=>request('sample',{xml,options},control),
  nominalPlan:(xml,options,control)=>request('nominal-plan',{xml,options},control),
  nominalGenerate:(xml,options,control)=>request('nominal-generate',{xml,options},control),
  searchNext:(xml,options,state,feedback,control)=>request('search-next',{xml,options,state,feedback},control),
  cachePrepare:(run,control)=>request('cache-prepare',{run},control),
  diagnosticRoads:(file,ids,control)=>request('diagnostic-roads',{file,ids},control),
  sourceBaseline:(run,mapName,options,control)=>request('source-baseline',{run,mapName,options},control),
  risk:(run,options,control)=>request('risk',{run,options},control),
  brakingPreview:(run,risk,options,control)=>request('braking-preview',{run,risk,options},control),
  package:(payload,control)=>request('package',payload,control),
  inspect:()=>({busy:Boolean(active),action:active?.action??null,id:active?.id??null,created,completed,cancelled,disposed,timings:timings.map(row=>({...row}))}),
  dispose(){disposed=true;active?.cancel();}
 };
}
