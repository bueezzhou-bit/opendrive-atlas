const failure=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const cancelled=()=>failure('场景计算已取消',499);

/** Do not release a native-job slot until the child and its stdio have closed. */
export function runScenarioChild({spawnChild,request,response,timeoutMs=150000}){
 const disconnected=()=>request?.aborted||response?.destroyed&&!response.writableEnded;
 if(disconnected())return Promise.reject(cancelled());
 return new Promise((resolve,reject)=>{
  let child,timer,settled=false,stopping=false,pendingError=null,stderr='';
  const cleanup=()=>{
   clearTimeout(timer);request?.off('aborted',onAbort);response?.off('close',onResponseClose);
   child?.off('error',onError);child?.off('close',onClose);child?.stderr?.off('data',onStderr);
  };
  const finish=error=>{if(settled)return;settled=true;cleanup();error?reject(error):resolve();};
  const stop=error=>{
   if(settled||stopping)return;stopping=true;pendingError??=error;clearTimeout(timer);
   // kill() requests termination. The close event owns final settlement and cleanup.
   try{child.kill();}catch{/* A concurrently exiting child still settles through close. */}
  };
  const onAbort=()=>stop(cancelled());
  const onResponseClose=()=>{if(!response.writableEnded)onAbort();};
  const onStderr=chunk=>{stderr=(stderr+chunk.toString()).slice(-4000);};
  const onError=error=>{
   pendingError??=failure('无法启动场景内核：'+error.message,503);
   // Spawn failures never create a process. Other errors must await its close.
   if(!child.pid)finish(pendingError);
  };
  const onClose=code=>finish(pendingError??(code===0?null:failure(stderr.trim()||'场景内核执行失败')));
  try{child=spawnChild();}catch(error){finish(failure('无法启动场景内核：'+error.message,503));return;}
  child.on('error',onError);child.on('close',onClose);child.stderr?.on('data',onStderr);child.stdout?.resume();
  request?.on('aborted',onAbort);response?.on('close',onResponseClose);
  timer=setTimeout(()=>stop(failure('场景计算超过 150 秒，请缩短时长或使用来源地图分区',408)),timeoutMs);
  // A disconnect during asynchronous job preparation may precede listener setup.
  if(disconnected())onAbort();
 });
}
