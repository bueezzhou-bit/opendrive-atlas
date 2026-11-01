/** Query the running backend without guessing capabilities from frontend code. */
export async function queryScenarioCapacity({fetchImpl=globalThis.fetch,signal,timeoutMs=5000}={}){
 const timeout=AbortSignal.timeout(timeoutMs),combined=signal?AbortSignal.any([signal,timeout]):timeout;
 let response;
 try{response=await fetchImpl('/api/scenario/capacity',{cache:'no-store',signal:combined});}
 catch(error){if(signal?.aborted)throw error;throw Error(timeout.aborted?'后台能力检测超时，请确认服务正在运行后重试。':'无法连接后台服务，请确认服务正在运行后重试。');}
 if(!response.ok)throw Error(response.status===404?'当前后台未加载并行接口。请先保存或导出工作，重启新版服务后点击“重新检测后台”；无需刷新页面。':`后台能力检测失败（HTTP ${response.status}），请稍后重试。`);
 let data;try{data=await response.json();}catch{throw Error('后台返回的并行能力不是有效 JSON，请检查服务版本后重试。');}
 if(!Number.isInteger(data?.maxConcurrency)||data.maxConcurrency<1||data.maxConcurrency>4||!Number.isInteger(data.active)||data.active<0||data.active>data.maxConcurrency)throw Error('后台返回的并行能力数据无效，请检查服务版本后重试。');
 return {maxConcurrency:data.maxConcurrency,active:data.active};
}
