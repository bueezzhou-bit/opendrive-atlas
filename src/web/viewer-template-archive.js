import {saveScenarioAssets,isScenarioAssetDeleted} from './scenario-asset-storage.js';
import {saveLocalTemplate,getLocalTemplate} from './scenario-library-storage.js';
import {prepareLibraryUpload} from '/domain/scenario-library-upload.js';
import {projectGeneralizationResults} from '/domain/scenario-generalization-snapshot.js';
import {generalizationContextIdentity} from './viewer-generalization-storage.js';

// Worker evidence and configuration objects are replaced on change. Comparing
// their references avoids serializing every retained risk tree on each UI update.
function entrySnapshot(entry){const keys=Object.keys(entry).filter(key=>key!=='selected');return {keys,values:keys.map(key=>entry[key])};}
function unchanged(left,right){return Boolean(left&&right&&left.keys.length===right.keys.length&&left.keys.every((key,index)=>key===right.keys[index]&&Object.is(left.values[index],right.values[index])));}

async function sourcePreview(state){
 const worker=new Worker('/scenario-library-preview-worker.js',{type:'module'});let timer;
 try{return await new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error('来源示意图生成超时')),30000);worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.preview);worker.onerror=()=>reject(Error('来源示意图生成失败'));worker.postMessage({file:state.sourceMap,xml:state.xml});});}
 finally{clearTimeout(timer);worker.terminate();}
}

export function createTemplateArchive({getState,getRows,getPacket,bindTemplate,onStatus}){
 const archiveSession=crypto.randomUUID();
 let context=null,timer=null,tail=Promise.resolve(),disposed=false;const saved=new Map(),pending=new Map();
 const key=s=>JSON.stringify([s.libraryTemplate?.id??'',s.sourceRevision,s.mapRevision,s.routeRevision]);
 async function ensure(state){if(disposed)throw Object.assign(Error('场景归档已关闭'),{name:'AbortError'});if(context?.key===key(state))return context;const initialKey=key(state);let template=state.libraryTemplate;
  if(!template){
   const identity=await generalizationContextIdentity(state),id='local-source-'+identity.source,existing=await getLocalTemplate(id);let entry=existing?.entry;
   if(!entry){entry=await prepareLibraryUpload({xml:state.xml,fileName:state.name??'source.xosc',map:state.sourceMap,catalogs:state.catalogs??[]});Object.assign(entry,{id,title:(state.name??'源场景').replace(/\.xosc$/i,''),group:'我的泛化源场景'});const preview=await sourcePreview(state).catch(()=>({shapes:[],points:[],signals:[]}));await saveLocalTemplate({id,entry,xml:state.xml,map:state.sourceMap,catalogs:state.catalogs??[],preview,created:new Date().toISOString()});}
   if(key(getState())!==initialKey)throw Object.assign(Error('源场景已变化，未改变当前模板归属'),{name:'AbortError'});template={id,title:entry.title};bindTemplate(template);state=getState();
  }
  const identity=await generalizationContextIdentity(state),stamp=new TextEncoder().encode(JSON.stringify([template.id,identity.source,identity.map,identity.route]));
  const digest=await crypto.subtle.digest('SHA-256',stamp),id='context-'+Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join('');
  if(disposed||key(getState())!==key(state))throw Object.assign(Error('源场景已变化或归档已关闭，未更新归档上下文'),{name:'AbortError'});
  context={id,template:{...template},key:key(state),sourceMap:state.sourceMap,targetMap:state.targetMap,sourceXml:state.xml,catalogs:state.catalogs??[],parameters:structuredClone(state.parameters??{}),executionSettings:structuredClone(state.persistenceSettings??{}),route:state.route,created:new Date().toISOString()};return context;
 }
 function bind(entry,state){if(context&&context.key===key(state)){entry.libraryAssetId??=crypto.randomUUID();entry.archiveContextId=context.id;if(entry.libraryTemplate?.id!==context.template.id||entry.libraryTemplate?.title!==context.template.title)entry.libraryTemplate={...context.template};}}
 async function flush(){clearTimeout(timer);timer=null;if(disposed||!context||context.key!==key(getState()))return;const ctx=context,changes=[];
  for(const entry of getRows()){
   if(entry.isSource||entry.archiveContextId!==ctx.id||entry.status==='adapting')continue;
   const id=entry.libraryAssetId??(entry.libraryAssetId=crypto.randomUUID());entry.archiveBatchKey??=ctx.id+':'+archiveSession+':'+(entry.batchId??'batch');const snapshot=entrySnapshot(entry);
   // A queued write supersedes the committed version, including when a user
   // changes a value back before the previous write completes.
   if(!unchanged(snapshot,pending.get(id)??saved.get(id)))changes.push({entry,id,snapshot});
  }
  if(!changes.length){if(pending.size)await tail;return;}
  const deleted=await Promise.all(changes.map(change=>isScenarioAssetDeleted(change.id)));for(let i=changes.length-1;i>=0;i--)if(deleted[i]){saved.set(changes[i].id,changes[i].snapshot);changes.splice(i,1);}if(!changes.length){onStatus('已删除的归档未重新收录；当前编辑器结果仍保留。');return;}
  const projected=projectGeneralizationResults(changes.map(change=>change.entry),{title:ctx.template.title,revision:{source:'archived',map:'archived',route:'archived'}}),records=changes.map(({entry,id},index)=>({id,templateId:ctx.template.id,templateTitle:ctx.template.title,contextId:ctx.id,entryId:entry.id,kind:entry.kind,label:entry.label,status:entry.status,adaptationStatus:entry.adaptationStatus,sourceStale:entry.sourceStale??false,createdAt:entry.createdAt,analysisRow:{...projected.entries[index],id,batchId:entry.archiveBatchKey},entry:structuredClone(entry),packet:getPacket(entry.id)}));
  for(const change of changes)pending.set(change.id,change.snapshot);onStatus('正在自动归档 '+records.length+' 项到模板“'+ctx.template.title+'”…');
  const write=tail.catch(()=>{}).then(()=>saveScenarioAssets(ctx,records));tail=write;
  try{await write;for(const change of changes)saved.set(change.id,change.snapshot);if(!disposed&&context===ctx)onStatus('已自动归档到模板“'+ctx.template.title+'”，可从场景库查看列表与统计。');}
  catch(error){if(!disposed&&context===ctx)onStatus('自动归档失败：'+error.message+'；当前结果仍保留，请点击“归档到场景库”重试。');throw error;}
  finally{for(const change of changes)if(pending.get(change.id)===change.snapshot)pending.delete(change.id);}
 }
 return {ensure,bind,schedule(){if(!disposed){clearTimeout(timer);timer=setTimeout(()=>flush().catch(()=>{}),250);}},flush,async archiveExisting(){const state=getState();await ensure(state);for(const entry of getRows())if(!entry.isSource&&!entry.sourceStale&&entry.revision?.source===state.sourceRevision&&(!entry.libraryTemplate||entry.libraryTemplate.id===context.template.id))bind(entry,getState());await flush();},dispose(){disposed=true;clearTimeout(timer);},get context(){return context;}};
}
