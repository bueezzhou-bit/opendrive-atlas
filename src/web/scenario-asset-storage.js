import {ensureLocalRecord} from './local-database.js';
import {buildSceneAssessment} from '../domain/scenario-assessment.js';
import {archiveRecordStamp} from '../domain/archive-record-stamp.js';
import {ensureLocalDatabase,flushLocalDatabase,deleteLocalDatabaseAsset} from './local-database.js';
import {MAX_GENERALIZATION_ENTRIES} from '../domain/scenario-generalization-budget.js';
import {archiveNeedsWork,archiveRisk,archiveBatchKey} from '../domain/scenario-archive-recovery.js';
let opening;
export async function writeProjectAssets(contexts,assets,prefix,{remove=false}={}){if(!/^project-[a-f0-9-]+-$/.test(prefix)||[...contexts,...assets].some(row=>typeof row.id!=='string'||!row.id.startsWith(prefix)))throw Error('项目归档命名空间无效');const known=new Set(contexts.map(c=>c.id));if(!remove&&assets.some(r=>!known.has(r.contextId)||!r.entry?.xml||r.isSource))throw Error('项目归档引用无效');const db=await database();await new Promise((resolve,reject)=>{const tx=db.transaction(['contexts','summaries','assets'],'readwrite');for(const context of contexts)remove?tx.objectStore('contexts').delete(context.id):tx.objectStore('contexts').put(context);for(const input of assets){if(remove){tx.objectStore('assets').delete(input.id);tx.objectStore('summaries').delete(input.id);}else{const row={...input,archiveVersion:crypto.randomUUID()},{entry,packet,...summary}=row;tx.objectStore('assets').put(row);tx.objectStore('summaries').put(summary);}}tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error??Error('项目归档恢复失败'));});}
function database(){return typeof location==='undefined'?openDatabase():ensureLocalDatabase().then(openDatabase);}
function openDatabase(){
 if(opening)return opening;
 let request,settled=false;const pending=new Promise((resolve,reject)=>{
  request=indexedDB.open('atlas-scenario-assets',1);
  const fail=error=>{if(settled)return;settled=true;if(opening===pending)opening=null;reject(error);};
  request.onupgradeneeded=()=>{request.result.createObjectStore('contexts',{keyPath:'id'});for(const name of ['summaries','assets'])request.result.createObjectStore(name,{keyPath:'id'}).createIndex('templateId','templateId');};
  request.onsuccess=()=>{const db=request.result;if(settled){db.close();return;}settled=true;db.onversionchange=()=>{db.close();if(opening===pending)opening=null;};resolve(db);};
  request.onerror=()=>fail(request.error);request.onblocked=()=>fail(Error('场景资产库被旧页面阻塞，请关闭旧看板重试'));
 });opening=pending;pending.catch(()=>{if(opening===pending)opening=null;});return pending;
}
async function read(store,action){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction(store),r=action(tx.objectStore(store));tx.oncomplete=()=>resolve(r.result);tx.onerror=tx.onabort=()=>reject(tx.error??Error('场景资产读取失败'));});}
export async function listScenarioAssets(templateId,{compact=false}={}){
 if(!compact)return (await read('summaries',s=>templateId?s.index('templateId').getAll(templateId):s.getAll())).filter(row=>!row.deletedAt);
 const rows=[];await scanSummaries(templateId,row=>{if(row.deletedAt)return;const {id,label,templateId,templateTitle,kind,status,adaptationStatus,sourceStale,isSource,createdAt,archiveVersion}=row;const item={id,label,templateId,templateTitle,kind,status,adaptationStatus,sourceStale,isSource,createdAt,archiveVersion,functional:row.functional};if(compact!=='counts'){const analysis=row.analysisRow??{};item.analysisRow={batchId:analysis.batchId,values:analysis.values??{},dimensions:(analysis.dimensions??[]).map(({id,label})=>({id,label}))};item.needsRecovery=archiveNeedsWork(row);item.recovery=row.recovery;}rows.push(item);});return rows;
}
async function readOnDemand(bucket,id){if(typeof location!=='undefined')await ensureLocalRecord(bucket,id);const db=await openDatabase();return new Promise((resolve,reject)=>{const request=db.transaction(bucket).objectStore(bucket).get(id);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
export const getScenarioAsset=async id=>{const row=await readOnDemand('assets',id);return row?.deletedAt?null:row;};
export const getScenarioContext=id=>readOnDemand('contexts',id);
export async function saveScenarioAssets(context,records){
 if(typeof context?.id!=='string'||!context.template?.id||!(context.sourceMap instanceof Blob)||!(context.targetMap instanceof Blob))throw Error('场景归档缺少模板或地图上下文');
 for(const r of records)if(r.templateId!==context.template.id||r.contextId!==context.id||r.isSource||!['nominal','danger','edge'].includes(r.kind)||!r.entry?.xml)throw Error('场景归档记录或归属无效');
 const db=await database();await new Promise((resolve,reject)=>{const tx=db.transaction(['contexts','summaries','assets'],'readwrite');let reason;tx.objectStore('contexts').put(context);for(const input of records){const request=tx.objectStore('assets').get(input.id);request.onsuccess=()=>{if(request.result?.deletedAt){reason=Object.assign(Error('归档已删除，未重新收录：'+input.id),{code:'ARCHIVE_DELETED'});tx.abort();return;}try{const record={...input,testAssessment:buildSceneAssessment({entry:input.entry,id:input.id,templateId:input.templateId}),archiveVersion:crypto.randomUUID()},{entry,packet,...summary}=record;tx.objectStore('summaries').put(summary);tx.objectStore('assets').put(record);}catch(error){reason=error;tx.abort();}};}tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(reason??tx.error??Error('场景归档写入失败，已有存档保留'));});
 await flushLocalDatabase();const channel=new BroadcastChannel('atlas-scenario-assets');channel.postMessage({type:'changed',templateId:context.template.id});channel.close();
}
export async function commitRecoveredAsset(expected,record){
 if(record.id!==expected.id||record.contextId!==expected.contextId||record.templateId!==expected.templateId)throw Error('补算结果归属不一致');
 const db=await database();await new Promise((resolve,reject)=>{
  const tx=db.transaction(['contexts','summaries','assets'],'readwrite');let reason;const request=tx.objectStore('assets').get(expected.id);
  const fail=message=>{reason=Object.assign(Error(message),{code:'ARCHIVE_CHANGED'});tx.abort();};
  request.onsuccess=()=>{const current=request.result;const legacyStamp=value=>{const {xml,adaptedXml,...metadata}=value.entry;return JSON.stringify({metadata,label:value.label,recovery:value.recovery});};if(current?.deletedAt)return fail('归档已删除，本次补算未重新收录');if(!current||current.archiveVersion!==expected.archiveVersion||current.contextId!==expected.contextId||current.entry.xml!==expected.entry.xml||!expected.archiveVersion&&(current.entry.adaptedXml!==expected.entry.adaptedXml||legacyStamp(current)!==legacyStamp(expected)))return fail('归档已被其他页面修改，本次补算未覆盖新记录');
   const context=tx.objectStore('contexts').get(expected.contextId);context.onsuccess=()=>{if(!context.result)return fail('归档上下文已不存在，未写入补算结果');const updated={...record,archiveVersion:crypto.randomUUID()},{entry,packet,...summary}=updated;tx.objectStore('assets').put(updated);tx.objectStore('summaries').put(summary);};
  };tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(reason??tx.error??Error('补算保存失败，原归档保留'));
 });await flushLocalDatabase();const channel=new BroadcastChannel('atlas-scenario-assets');channel.postMessage({type:'changed',templateId:record.templateId});channel.close();
}
export async function planArchiveRecovery(templateId,{kind='',query=''}={}){
 const items=[],models=new Map(),ambiguous=new Set(),term=query.trim().toLowerCase();
 await scanSummaries(templateId,row=>{if(!validRow(row))return;const key=archiveBatchKey(row),model=archiveRisk(row.analysisRow);if(model){const stamp=JSON.stringify(Object.fromEntries(Object.entries(model).sort(([a],[b])=>a.localeCompare(b))));const previous=models.get(key);if(previous&&previous.stamp!==stamp)ambiguous.add(key);else models.set(key,{stamp,model});}
  if((!kind||row.kind===kind)&&(!term||[row.label,row.analysisRow?.batchId].join(' ').toLowerCase().includes(term))&&archiveNeedsWork(row))items.push({id:row.id,batchKey:key});
 });return {items,models:Object.fromEntries([...models].filter(([key])=>!ambiguous.has(key)).map(([key,value])=>[key,value.model]))};
}
const knownKinds=new Set(['nominal','danger','edge']);
const aborted=()=>Object.assign(Error('归档查询已取消'),{name:'AbortError'});
const validRow=row=>!row.deletedAt&&!row.isSource&&knownKinds.has(row.kind);
function dateLimit(value,end=false){
 if(value===undefined||value===null||value==='')return null;
 if(typeof value!=='string')throw Error('归档日期范围无效');
 let text=value;if(/^\d{4}-\d{2}-\d{2}$/.test(value)){const check=Date.parse(value+'T00:00:00Z');if(!Number.isFinite(check)||new Date(check).toISOString().slice(0,10)!==value)throw Error('归档日期范围无效');text=value+(end?'T23:59:59.999+08:00':'T00:00:00+08:00');}
 const time=Date.parse(text);if(!Number.isFinite(time))throw Error('归档日期范围无效');return time;
}
export function normalizeArchiveQuery(query={}){
 if(!query||typeof query!=='object'||Array.isArray(query))throw Error('归档载入范围无效');
 const kind=query.kind??'all',batchId=query.batchId===null?null:query.batchId??'';if(kind!=='all'&&!knownKinds.has(kind)||batchId!==null&&(typeof batchId!=='string'||batchId.length>8192))throw Error('归档批次或场景类型无效');
 const from=dateLimit(query.from),to=dateLimit(query.to,true);if(from!==null&&to!==null&&from>to)throw Error('起始日期不能晚于结束日期');return {kind,batchId,from:from===null?null:new Date(from).toISOString(),to:to===null?null:new Date(to).toISOString()};
}
function matches(row,query){if(!validRow(row)||query.kind!=='all'&&row.kind!==query.kind)return false;const batch=row.analysisRow?.batchId;if(query.batchId===null){if(batch!==null&&batch!==undefined&&batch!=='')return false;}else if(query.batchId!==''&&String(batch??'')!==query.batchId)return false;const time=Date.parse(row.createdAt);return !(query.from!==null&&(!Number.isFinite(time)||time<Date.parse(query.from))||query.to!==null&&(!Number.isFinite(time)||time>Date.parse(query.to)));}
async function scanSummaries(templateId,visit,{signal,before,progress}={}){
 if(signal?.aborted)throw aborted();const db=await database();return new Promise((resolve,reject)=>{
  const tx=db.transaction('summaries'),store=tx.objectStore('summaries'),source=templateId?store.index('templateId'):store,count=source.count(templateId||undefined);let total=0,scanned=0,reason;
  const cancel=()=>{reason=aborted();try{tx.abort();}catch{reject(reason);}};signal?.addEventListener('abort',cancel,{once:true});
  count.onsuccess=()=>{total=count.result;try{before?.(total);const cursor=source.openCursor(templateId||undefined);cursor.onsuccess=()=>{try{if(signal?.aborted)throw aborted();const current=cursor.result;if(!current)return;scanned++;visit(current.value);if(scanned%500===0)progress?.({scanned,total});if(!signal?.aborted)current.continue();}catch(error){reason??=error;try{tx.abort();}catch{reject(reason);}}};}catch(error){reason??=error;try{tx.abort();}catch{reject(reason);}}};
  tx.oncomplete=()=>{signal?.removeEventListener('abort',cancel);resolve({total,scanned});};tx.onerror=tx.onabort=()=>{signal?.removeEventListener('abort',cancel);reject(reason??tx.error??Error('归档范围读取失败'));};
 });
}
export const countScenarioAssets=templateId=>read('summaries',s=>templateId?s.index('templateId').count(templateId):s.count());
function requireTemplateId(templateId){if(typeof templateId!=='string'||!templateId.trim()||templateId.length>8192)throw Error('需要有效的模板标识');}
export async function describeTemplateArchive(templateId,{signal}={}){
 requireTemplateId(templateId);
 const batches=new Map(),kinds={nominal:0,danger:0,edge:0};let total=0,undated=0,first=null,last=null;
 const scan=await scanSummaries(templateId,row=>{if(!validRow(row))return;total++;kinds[row.kind]++;const id=row.analysisRow?.batchId??null,record=batches.get(id)??{id,count:0};record.count++;batches.set(id,record);const time=Date.parse(row.createdAt);if(!Number.isFinite(time)){undated++;return;}first=first===null?time:Math.min(first,time);last=last===null?time:Math.max(last,time);},{signal});
 return {total,rawCount:scan.total,batches:[...batches.values()],kinds,undated,from:first===null?null:new Date(first).toISOString(),to:last===null?null:new Date(last).toISOString()};
}
export async function readTemplateAnalysis(templateId,scope={},control={}){
 requireTemplateId(templateId);
 const query=normalizeArchiveQuery(scope),limit=control.limit??MAX_GENERALIZATION_ENTRIES;if(!Number.isSafeInteger(limit)||limit<1||limit>MAX_GENERALIZATION_ENTRIES)throw Error('单次分析载入上限需要 1–10000 项');
 const filtered=query.kind!=='all'||query.batchId!==''||query.from!==null||query.to!==null,rows=[];let totalCount=0,undatedExcluded=0;
 const capacity=matching=>Object.assign(Error(`当前归档范围${matching?'匹配至少':'包含'} ${matching??totalCount} 项，超过单次 ${limit} 项分析边界。请先限定载入批次、生成日期或类型后重试；未截断结果。`),{code:'ARCHIVE_SCOPE_REQUIRED',totalCount,matchingAtLeast:matching??totalCount});
 const scan=await scanSummaries(templateId,row=>{if(!validRow(row))return;if((query.from!==null||query.to!==null)&&!Number.isFinite(Date.parse(row.createdAt)))undatedExcluded++;if(!matches(row,query))return;rows.push(row);if(rows.length>limit)throw capacity(rows.length);},{signal:control.signal,progress:control.progress,before:count=>{totalCount=count;if(!filtered&&count>limit)throw capacity();}});
 return {schemaVersion:1,id:'archive-'+templateId+'-'+new Date().getTime(),title:rows[0]?.templateTitle??'模板泛化场景',createdAt:new Date().toISOString(),revision:{source:'archived',map:'archived',route:'archived'},archiveScope:{query,totalCount,matchedCount:rows.length,scannedCount:scan.scanned,undatedExcluded,limit},entries:rows.map(r=>r.analysisRow)};
}

/** Constant-size compatibility probe: never hydrate or enumerate archive payloads. */
export async function countCachedScenarioAssets(){const db=await openDatabase();return new Promise((resolve,reject)=>{const tx=db.transaction('summaries'),request=tx.objectStore('summaries').count();tx.oncomplete=()=>resolve(request.result);tx.onerror=tx.onabort=()=>reject(tx.error);});}

export async function deleteScenarioAsset(id){const asset=await getScenarioAsset(id);if(!asset)throw Error('归档已删除或缓存已变化，请刷新列表后确认');await deleteLocalDatabaseAsset({assetId:id,expectedStamp:await archiveRecordStamp(asset)});const channel=new BroadcastChannel('atlas-scenario-assets');channel.postMessage({type:'changed',templateId:asset.templateId});channel.close();}

export const isScenarioAssetDeleted=id=>read('summaries',store=>store.get(id)).then(row=>Boolean(row?.deletedAt));

export async function deleteScenarioAssets(ids){
 const items=[],failed=[],templates=new Map();
 for(const id of ids){
  try{
   const asset=await getScenarioAsset(id);
   if(!asset)throw Error('归档缓存已变化，请刷新列表后确认');
   items.push({assetId:id,expectedStamp:await archiveRecordStamp(asset)});
   templates.set(id,asset.templateId);
  }catch(error){failed.push({id,message:error.message});}
 }
 if(!items.length)return {deleted:[],failed};
 const result=await deleteLocalDatabaseAsset({items});
 if(result.deleted.length){
  const channel=new BroadcastChannel('atlas-scenario-assets');
  try{for(const templateId of new Set(result.deleted.map(id=>templates.get(id))))channel.postMessage({type:'changed',templateId});}
  finally{channel.close();}
 }
 return {deleted:result.deleted,failed:[...failed,...result.failed]};
}
