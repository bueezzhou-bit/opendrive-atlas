/** Confirm replacement by service identity, never by elapsed time alone. */
export async function restartAtlasRuntime({runtime,fetchImpl=globalThis.fetch,signal,onStatus=()=>{},timeoutMs=90000,intervalMs=750}={}){
 const timeout=AbortSignal.timeout(timeoutMs),combined=signal?AbortSignal.any([signal,timeout]):timeout;
 onStatus('正在请求后台保存检查点并重启…');
 try{
  const response=await fetchImpl('/api/runtime/restart',{method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({saved:true,processId:runtime.processId,buildId:runtime.buildId}),signal:AbortSignal.any([combined,AbortSignal.timeout(5000)])});
  if(!response.ok){const result=await response.json().catch(()=>({}));throw Object.assign(Error(result.error??'后台拒绝重启请求'),{rejected:true});}
 }catch(error){
  if(error.rejected||combined.aborted)throw error;
  // The response can disconnect after the server accepted the restart.
  onStatus('连接已断开，正在确认后台重启结果…');
 }
 onStatus('正在等待后台重新就绪…');
 for(;;){
  combined.throwIfAborted();
  try{
   const response=await fetchImpl('/api/health',{cache:'no-store',signal:AbortSignal.any([combined,AbortSignal.timeout(3000)])});
   if(response.ok){
    const health=await response.json(),next=health.runtime;
    if(health.status==='ok'&&next?.protocolVersion===1&&Number.isInteger(next.processId)&&next.processId>0&&
      Number.isFinite(Date.parse(next.startedAt))&&/^[a-f0-9]{20}$/.test(next.buildId)&&!next.restarting&&next.buildId===next.sourceBuildId&&
      (next.processId!==runtime.processId||next.startedAt!==runtime.startedAt))return health;
   }
  }catch(error){if(combined.aborted)throw error;}
  await new Promise((resolve,reject)=>{
   const finish=()=>{combined.removeEventListener('abort',abort);resolve();};
   const timer=setTimeout(finish,intervalMs);
   const abort=()=>{clearTimeout(timer);reject(combined.reason);};
   combined.addEventListener('abort',abort,{once:true});
   if(combined.aborted)abort();
  });
 }
}
