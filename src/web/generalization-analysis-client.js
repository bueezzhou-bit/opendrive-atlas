const abort=()=>Object.assign(Error('分析请求已被较新的设置替代'),{name:'AbortError'});

/** Persistent worker per accepted snapshot, with one active and one latest queued query. */
export function createGeneralizationAnalysisClient({workerFactory=()=>new Worker(new URL('./generalization-analysis-worker.js',import.meta.url),{type:'module'})}={}){
 let current=null,candidate=null,version=0,queryVersion=0,sequence=0,disposed=false;
 function release(runtime,error=abort()){
  if(!runtime)return;runtime.worker.onmessage=runtime.worker.onerror=runtime.worker.onmessageerror=null;runtime.worker.terminate();runtime.load?.reject(error);runtime.active?.reject(error);runtime.queued?.reject(error);runtime.load=runtime.active=runtime.queued=null;
 }
 function start(runtime,task){runtime.active=task;runtime.worker.postMessage({id:task.id,type:'analyze',options:task.options});}
 function finishQuery(runtime,error,data){
  const task=runtime.active;if(!task)return;runtime.active=null;
  if(runtime!==current||task.version!==queryVersion)task.reject(abort());
  else if(error)task.reject(error);
  else{const {entryIds,cohortIds,...report}=data.report;task.resolve({...report,entries:entryIds.map(id=>runtime.entries.get(id)),cohortEntries:cohortIds.map(id=>runtime.entries.get(id)),workerStats:data.stats});}
  if(runtime===current&&runtime.queued){const next=runtime.queued;runtime.queued=null;try{start(runtime,next);}catch(error){finishQuery(runtime,error);}}
 }
 return {
  load(snapshot){
   if(disposed)return Promise.reject(abort());const own=++version;++queryVersion;release(candidate);candidate=null;
   if(current?.queued){current.queued.reject(abort());current.queued=null;}
   return new Promise((resolve,reject)=>{
    let runtime;
    try{
     const entries=new Map(snapshot.entries.map(e=>[e.id,e]));runtime={worker:workerFactory(),entries,load:{resolve,reject,id:++sequence},active:null,queued:null};candidate=runtime;
     const fail=error=>{if(runtime===candidate){candidate=null;release(runtime,error);}else if(runtime===current){current=null;release(runtime,error);}};
     runtime.worker.onerror=()=>fail(Error('分析后台处理器执行失败，请刷新快照重试。'));
     runtime.worker.onmessageerror=()=>fail(Error('分析后台结果读取失败。'));
     runtime.worker.onmessage=({data})=>{
      if(runtime.load){if(data?.id!==runtime.load.id)return;if(data.type==='error'){fail(Error(data.message));return;}if(data.type!=='loaded')return;
       if(disposed||own!==version){release(runtime);return;}const load=runtime.load;runtime.load=null;release(current);current=runtime;candidate=null;load.resolve(data.stats);return;
      }
      if(data?.id!==runtime.active?.id)return;if(data.type==='error')finishQuery(runtime,Error(data.message));else if(data.type==='result')finishQuery(runtime,null,data);
     };
     runtime.worker.postMessage({id:runtime.load.id,type:'load',snapshot});
    }catch(error){if(candidate===runtime)candidate=null;release(runtime,error);reject(error);}
   });
  },
  analyze(options){
   if(disposed||!current||candidate)return Promise.reject(abort());const runtime=current,own=++queryVersion;
   return new Promise((resolve,reject)=>{const task={id:++sequence,version:own,options,resolve,reject};if(runtime.active){runtime.queued?.reject(abort());runtime.queued=task;}else try{start(runtime,task);}catch(error){finishQuery(runtime,error);}});
  },
  dispose(){disposed=true;++version;++queryVersion;release(candidate);release(current);candidate=current=null;}
 };
}
