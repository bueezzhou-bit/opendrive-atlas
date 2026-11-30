/** Only the running service can confirm capabilities; frontend files are not that evidence. */
export async function queryAtlasRuntime({fetchImpl=globalThis.fetch,signal,timeoutMs=5000}={}){
 const timeout=AbortSignal.timeout(timeoutMs),combined=signal?AbortSignal.any([signal,timeout]):timeout;
 const responses=await Promise.all(['/api/health','/api/scenario/capacity'].map(url=>fetchImpl(url,{cache:'no-store',signal:combined})));
 if(!responses[0].ok)throw Error(`后台健康检查失败（HTTP ${responses[0].status}）`);
 const health=await responses[0].json();if(health?.status!=='ok')throw Error('后台健康检查结果无效');
 const runtime=health.runtime,capacity=responses[1].ok?await responses[1].json():null;
 const validRuntime=runtime?.protocolVersion===1&&/^[a-f0-9]{20}$/.test(runtime.buildId)&&/^[a-f0-9]{20}$/.test(runtime.sourceBuildId)&&Number.isFinite(Date.parse(runtime.startedAt));
 const validCapacity=Number.isInteger(capacity?.maxConcurrency)&&capacity.maxConcurrency>=1&&capacity.maxConcurrency<=4&&Number.isInteger(capacity.active)&&capacity.active>=0&&capacity.active<=capacity.maxConcurrency;
 const reasons=[];if(!validRuntime)reasons.push('当前后台未提供构建信息');if(!validCapacity)reasons.push(responses[1].status===404?'当前后台未加载并行接口':'当前后台并行能力不可用');if(validRuntime&&runtime.buildId!==runtime.sourceBuildId)reasons.push('磁盘源码已更新，运行进程尚未加载');
 return {restartSupported:health.capabilities?.restartSupported===true,state:reasons.length?'outdated':'ready',version:health.version??'未提供',runtime:validRuntime?runtime:null,capacity:validCapacity?capacity:null,reasons};
}
