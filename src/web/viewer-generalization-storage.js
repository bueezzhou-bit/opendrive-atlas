import {MAX_GENERALIZATION_ENTRIES} from '../domain/scenario-generalization-budget.js';
export const GENERALIZATION_STORAGE_VERSION=1;
export const GENERALIZATION_EVIDENCE_VERSION='unbraked-route-v1/dual-braking-v1/diagnostic-v1/sequential-source-v1/trajectory-native-v3/declared-targets-v1/relative-motion-bound-v1';
const MAX_BYTES=100*1024*1024,MAX_ENTRIES=MAX_GENERALIZATION_ENTRIES;
const fileHashes=new WeakMap();
const hash=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof text==='string'?new TextEncoder().encode(text):text)),v=>v.toString(16).padStart(2,'0')).join('');
async function canonical(value,seen=new Set()){
 if(value===undefined)return null;
 if(value===null||typeof value==='string'||typeof value==='boolean')return value;
 if(typeof value==='number'){if(!Number.isFinite(value))throw Error('上下文包含无效数值');return value;}
 if(typeof Blob!=='undefined'&&value instanceof Blob){if(!fileHashes.has(value))fileHashes.set(value,value.arrayBuffer().then(hash));return {bytes:value.size,sha256:await fileHashes.get(value)};}
 if(typeof value!=='object'||seen.has(value))throw Error('上下文无法计算指纹');seen.add(value);let result;
 if(Array.isArray(value)){result=[];for(const item of value)result.push(await canonical(item,seen));}
 else{result={};for(const key of Object.keys(value).sort())if(value[key]!==undefined)result[key]=await canonical(value[key],seen);}
 seen.delete(value);return result;
}
/** Content fingerprints survive page/process revisions. No local filesystem paths are stored. */
export async function generalizationContextIdentity(state){
 const stamp=async value=>hash(JSON.stringify(await canonical(value)));
 return {source:await stamp({xml:state.xml,parameters:state.parameters??{},catalogs:state.catalogs??[],sourceMap:state.sourceMap}),map:await stamp(state.targetMap),route:await stamp({route:state.route,settings:state.persistenceSettings??{}})};
}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function validateGeneralizationCheckpoint(value){
 if(!value||value.schemaVersion!==GENERALIZATION_STORAGE_VERSION||!Array.isArray(value.entries)||!Array.isArray(value.runs)||value.entries.length>MAX_ENTRIES||value.runs.length>MAX_ENTRIES)throw Error('保存记录的格式或版本不受支持');
 if(!value.identity||!['source','map','route'].every(k=>/^[a-f0-9]{64}$/.test(value.identity[k])))throw Error('保存记录缺少内容指纹');
 const ids=new Set();for(const e of value.entries){if(typeof e?.id!=='string'||ids.has(e.id)||!['nominal','danger','edge'].includes(e.kind)||typeof e.xml!=='string'||!e.revision)throw Error('保存记录的场景结构无效');ids.add(e.id);}
 const runs=new Set();for(const [id,run]of value.runs){if(!ids.has(id)||runs.has(id)||!Array.isArray(run?.frames)||!Array.isArray(run?.entities))throw Error('保存记录的轨迹结构无效');runs.add(id);}
 if(new TextEncoder().encode(JSON.stringify(value)).length>MAX_BYTES)throw Error('本机保存上限为 100 MiB，请先导出并清理部分记录');
 return value;
}
export function prepareGeneralizationRestore(checkpoint,{identity,revision,model}){
 validateGeneralizationCheckpoint(checkpoint);const copy=structuredClone(checkpoint),contextMatches=equal(copy.identity,identity),versionMatches=copy.evidenceVersion===GENERALIZATION_EVIDENCE_VERSION,runIds=new Set(copy.runs.map(([id])=>id)),validRuns=new Set();let reusable=0,stale=0;
 for(const entry of copy.entries){
  const valid=contextMatches&&versionMatches&&equal(entry.riskOptions,model)&&entry.status==='adapted'&&entry.adaptationStatus==='adapted'&&Boolean(entry.adaptedXml)&&runIds.has(entry.id)&&!entry.sourceStale;
  // Manual approval is evidence-bound. Rebinding in-memory revision counters is
  // not a new human approval; retain it as history, requiring explicit review.
  if(entry.manualReview){entry.historicalManualReview=entry.manualReview;delete entry.manualReview;}
  if(valid){entry.revision={...revision};entry.sourceRevision=revision.source;entry.mapRevision=revision.map;entry.routeRevision=revision.route;validRuns.add(entry.id);reusable++;}
  else{stale++;entry.historicalRisk??=entry.risk;entry.historicalAdmission??=entry.admission;delete entry.risk;delete entry.adaptedXml;entry.sourceStale=copy.identity.source!==identity.source;entry.status='generated';entry.adaptationStatus='stale';entry.revision={...revision};if(entry.sourceStale)entry.revision.source='restored-source-mismatch';entry.sourceRevision=entry.revision.source;entry.targetMatched=false;entry.selected=false;entry.reached=false;entry.error='';entry.warning='恢复记录需重新评估：源、地图、路线、制动模型或证据版本不匹配，历史结论已保留。';entry.admission={accepted:false,reasons:[{code:'restored-evidence-stale',message:entry.warning}]};}
 }
 return {entries:copy.entries,runs:copy.runs.filter(([id])=>validRuns.has(id)),reusable,stale,form:copy.form??{},sampling:contextMatches?copy.sampling:null};
}

/** Explicit atomic checkpoint, origin-local IndexedDB. Failed writes keep the prior checkpoint. */
export function createGeneralizationStorage({indexedDBRef=globalThis.indexedDB}={}){
 let opening=null,generation=0;
 function db(){
  if(opening)return opening;
  const token=++generation;let abandoned=false;
  const promise=new Promise((resolve,reject)=>{
   if(!indexedDBRef)return reject(Error('当前浏览器不支持本机结果保存'));
   const request=indexedDBRef.open('atlas-generalization',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('checkpoints');
   request.onsuccess=()=>{
    const connection=request.result;
    // A blocked request may succeed after its caller has already retried.
    if(abandoned||token!==generation){connection.close();reject(Error('本机保存连接已重新建立，请重试'));return;}
    connection.onversionchange=()=>{connection.close();if(opening===promise)opening=null;};resolve(connection);
   };
   request.onerror=()=>{abandoned=true;reject(request.error);};
   request.onblocked=()=>{abandoned=true;reject(Error('本机保存被其他页面阻塞，请关闭旧页面后重试'));};
  });
  opening=promise;promise.catch(()=>{if(opening===promise)opening=null;});return promise;
 }
 async function transaction(mode,action){const database=await db();return new Promise((resolve,reject)=>{const tx=database.transaction('checkpoints',mode),request=action(tx.objectStore('checkpoints'));let value;request.onsuccess=()=>{value=request.result;};tx.oncomplete=()=>resolve(value);tx.onabort=tx.onerror=()=>reject(tx.error??Error('本机结果保存失败'));});}
 return {async save(value){validateGeneralizationCheckpoint(value);return transaction('readwrite',store=>store.put(value,'latest'));},load:()=>transaction('readonly',store=>store.get('latest')),clear:()=>transaction('readwrite',store=>store.delete('latest')),async close(){const pending=opening;opening=null;generation++;if(pending)try{(await pending).close();}catch{/* Rejected opens must not prevent release or a later retry. */}}};
}
