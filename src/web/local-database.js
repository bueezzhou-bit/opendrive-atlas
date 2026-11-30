let worker,serial=0;const pending=new Map();
function request(action,data={}){if(!globalThis.location||!/^https?:$/.test(location.protocol))return Promise.resolve({enabled:false});if(!worker){worker=new Worker(new URL('./local-database-worker.js',import.meta.url),{type:'module'});worker.onmessage=({data})=>{const job=pending.get(data.id);if(!job)return;pending.delete(data.id);if(data.error)job.reject(Error(data.error));else{if(data.result?.enabled&&typeof data.result.saved==='number'&&typeof document!=='undefined')document.dispatchEvent(new CustomEvent('atlas-database-synced'));job.resolve(data.result);}};worker.onerror=()=>{for(const job of pending.values())job.reject(Error('本地数据库同步失败，浏览器副本仍保留'));pending.clear();worker.terminate();worker=null;};}return new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});worker.postMessage({id,action,...data});});}
let initialized;
export const ensureLocalDatabase=()=>initialized??=request('hydrate').then(result=>{if(result.enabled)request('flush').catch(error=>{if(typeof document!=='undefined')document.dispatchEvent(new CustomEvent('atlas-database-error',{detail:error.message}));});return result;}).catch(error=>{initialized=null;throw error;});
export async function flushLocalDatabase(){await ensureLocalDatabase();return request('flush');}
export async function refreshLocalDatabase(){return request('refresh');}

let libraryInitialized;
export const ensureLibraryDatabase=()=>libraryInitialized??=request('hydrate-library').catch(error=>{libraryInitialized=null;throw error;});
export async function flushLibraryDatabase(){await ensureLibraryDatabase();return request('flush-library');}

export async function deleteLocalDatabaseAsset(data){const state=await ensureLocalDatabase();if(!state.enabled)throw Error('当前后台未启用持久化删除接口，请先保存工作并更新后台服务');return request('delete-asset',data);}

export const readDatabaseOverview=options=>request('overview',options);
export const ensureLocalRecord=(bucket,recordId)=>request('hydrate-record',{bucket,recordId});
export const flushLocalSetting=recordId=>request('flush-setting',{recordId});
