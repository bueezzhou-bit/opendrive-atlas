import {createFileRoadIndexCache,readIndexedRoads,readIndexedContext} from '/domain/viewer-road-index.js';

const cache=createFileRoadIndexCache(),pending=new WeakMap(),stats={built:0,reused:0,fragmentReads:0,fragmentBytes:0,cancelledBuilds:0};
const abort=()=>new DOMException('地图读取已取消','AbortError');
function indexFor(file,signal){
 const existing=cache.get(file);if(existing){stats.reused++;return Promise.resolve(existing);}
 let request=pending.get(file);
 if(!request){
  const worker=new Worker('/viewer-worker.js',{type:'module'});let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});request={worker,promise,reject,users:0,done:false};pending.set(file,request);stats.built++;
  const finish=(error,index)=>{if(request.done)return;request.done=true;pending.delete(file);worker.terminate();if(error)reject(error);else{try{resolve(cache.accept(file,index));}catch(reason){reject(reason);}}};
  request.cancel=()=>finish(abort());worker.onmessage=({data})=>{if(data.type==='index')finish(null,data.mapIndex);else if(data.type==='error')finish(Error(data.message));};worker.onerror=()=>finish(Error('道路索引建立失败，请重试'));worker.postMessage({type:'index',file,mapToken:cache.token(file)});
 }
 request.users++;
 return new Promise((resolve,reject)=>{let settled=false;const finish=(error,index)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',cancel);request.users--;if(error)reject(error);else resolve(index);if(!request.users&&!request.done){stats.cancelledBuilds++;request.cancel();}};const cancel=()=>finish(abort());signal?.addEventListener('abort',cancel,{once:true});request.promise.then(index=>finish(null,index),finish);if(signal?.aborted)cancel();});
}
function scopeFor(data){
 if(data.roadIds&&!data.action)return {ids:data.roadIds,allowMissing:true};
 if(['designOptions','laneProperties','laneLocations'].includes(data.action))return {ids:[data.roadId]};
 if(['shapeDirections','shapePoints'].includes(data.action)){if(data.action==='shapePoints'&&Array.isArray(data.points)&&data.points.length!==data.pointCount)return null;return {ids:[data.roadId],references:true};}
 if(data.action==='laneOptions')return {ids:[data.fromId,data.toId]};
 if(data.action==='readSurfaceMarks')return data.junctionId?{context:{kind:'junction',id:data.junctionId}}:{ids:[data.roadId]};
 if(['junctionContext','junctionTraffic'].includes(data.action))return {context:{kind:'junction',id:data.junctionId,traffic:data.action==='junctionTraffic'}};
 if(data.action==='groupPoints')return {context:{kind:'group',group:data.group}};
 return null;
}

/** Preserve the native Worker interface while binding local reads to one immutable File. */
export function createIndexedMapWorker(url,options={type:'module'}){
 const worker=new Worker(url,options),post=worker.postMessage.bind(worker),terminate=worker.terminate.bind(worker),controller=new AbortController();let submittedFile=null;
 worker.addEventListener('message',({data})=>{try{if(data.mapIndex){if(data.file)cache.adopt(data.file,data.mapIndex);else if(submittedFile)cache.accept(submittedFile,data.mapIndex);}}catch{/* A mismatching optional index never replaces the file's valid cache. */}});
 worker.postMessage=(data,transfer)=>{
  if(!data.file){post(data,transfer);return;}submittedFile=data.file;const mapToken=cache.token(data.file),scope=scopeFor(data);
  if(!scope){post({...data,mapToken},transfer);return;}
  indexFor(data.file,controller.signal).then(async index=>{if(controller.signal.aborted)return;const xml=scope.context?await readIndexedContext(data.file,index,scope.context):await readIndexedRoads(data.file,index,scope.ids,{references:scope.references,allowMissing:scope.allowMissing,token:mapToken});if(controller.signal.aborted)return;stats.fragmentReads++;stats.fragmentBytes+=new TextEncoder().encode(xml).length;post({...data,mapToken,scopedXml:xml},transfer);}).catch(error=>{if(!controller.signal.aborted)worker.onmessage?.({data:{type:'error',message:error.message}});});
 };
 worker.terminate=()=>{controller.abort();terminate();};return worker;
}
export const inspectIndexedMapCache=()=>({...stats});
