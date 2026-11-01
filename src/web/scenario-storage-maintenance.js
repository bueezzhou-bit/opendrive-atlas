const ASSET_DB='atlas-scenario-assets';
const stores=['contexts','summaries','assets'];
function openExisting(factory){return new Promise((resolve,reject)=>{
 let abandoned=false;const request=factory.open(ASSET_DB);
 request.onupgradeneeded=()=>{abandoned=true;request.transaction.abort();};
 request.onblocked=()=>{abandoned=true;reject(Error('资产库被旧页面阻塞，请关闭旧看板后重试'));};
 request.onerror=()=>abandoned&&request.error?.name==='AbortError'?resolve(null):reject(request.error??Error('资产库无法打开'));
 request.onsuccess=()=>{if(abandoned){request.result.close();return;}resolve(request.result);};
});}
function blobBytes(value,seen=new Set()){
 if(!value||typeof value!=='object'||seen.has(value))return 0;seen.add(value);
 if(value instanceof Blob)return value.size;
 return Object.values(value).reduce((sum,item)=>sum+blobBytes(item,seen),0);
}
/** Both record stores are scanned in the same transaction. No archive is deleted. */
export async function inspectScenarioStorage({factory=globalThis.indexedDB,reclaimIds=null,onProgress=()=>{}}={}){
 if(!factory)throw Error('当前浏览器不支持本机资产存储');
 if(reclaimIds!==null&&(!Array.isArray(reclaimIds)||reclaimIds.length>100000||reclaimIds.some(id=>typeof id!=='string')))throw Error('回收范围无效，请重新检查空间');
 const db=await openExisting(factory);if(!db)return {contexts:0,assets:0,blobBytes:0,orphans:[],reclaimed:0,reclaimedBytes:0};
 try{return await new Promise((resolve,reject)=>{
  if(stores.some(name=>!db.objectStoreNames.contains(name)))return reject(Error('资产库结构不完整，未执行回收'));
  const tx=db.transaction(stores,reclaimIds===null?'readonly':'readwrite'),contexts=[],references=new Set(),requested=reclaimIds===null?null:new Set(reclaimIds);
  let pending=stores.length,assets=0,scanned=0,failure;
  const fail=error=>{failure=error;try{tx.abort();}catch{reject(error);}};
  let result;
  function finishScan(){if(--pending)return;
   const orphans=contexts.filter(row=>!references.has(row.id));let reclaimed=0,reclaimedBytes=0;
   if(requested)for(const row of orphans)if(requested.has(row.id)){tx.objectStore('contexts').delete(row.id);reclaimed++;reclaimedBytes+=row.bytes;}
   result={contexts:contexts.length,assets,blobBytes:contexts.reduce((sum,row)=>sum+row.bytes,0),orphans,reclaimed,reclaimedBytes};
  }
  for(const name of stores){const request=tx.objectStore(name).openCursor();request.onsuccess=()=>{try{
   const cursor=request.result;if(!cursor){finishScan();return;}const row=cursor.value;
   if(name==='contexts')contexts.push({id:row.id,bytes:blobBytes([row.sourceMap,row.targetMap,row.catalogs])+(row.catalogs??[]).reduce((sum,item)=>sum+(typeof item.xml==='string'?new TextEncoder().encode(item.xml).byteLength:0),0)});
   else {if(name==='assets')assets++;if(typeof row.contextId!=='string')throw Error('存在缺少上下文引用的归档，未执行回收');references.add(row.contextId);}
   if(++scanned%500===0)onProgress({scanned});cursor.continue();
  }catch(error){fail(error);}};}
  tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(failure??tx.error??Error('空间检查或回收失败，事务已撤销'));
 });}finally{db.close();}
}
