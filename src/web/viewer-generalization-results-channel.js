import {MAX_GENERALIZATION_ENTRIES} from '../domain/scenario-generalization-budget.js';
const prefix='atlas-generalization-results:';
const validId=value=>typeof value==='string'&&/^[a-zA-Z0-9-]{8,128}$/.test(value);
const uid=()=>globalThis.crypto.randomUUID();
const signature=snapshot=>JSON.stringify({title:snapshot.title,revision:snapshot.revision,entries:snapshot.entries});

/** One per editor; no localStorage, XML transfer, opener access or shared global result key. */
export function createGeneralizationResultsPublisher({getSnapshot,windowRef=globalThis.window,channelFactory=name=>new BroadcastChannel(name),sourceId=uid()}={}){
 let channel=null,disposed=false,version=0,previous=null;
 function capture(){const snapshot=getSnapshot(),next=signature(snapshot);if(previous!==null&&previous!==next){version++;channel?.postMessage({type:'changed',version});}previous=next;return snapshot;}
 function ensure(){
  if(disposed)throw Error('结果详情会话已关闭');
  if(!validId(sourceId))throw Error('结果详情会话标识无效');
  if(channel)return;channel=channelFactory(prefix+sourceId);
  channel.onmessage=({data})=>{if(data?.type!=='request'||!validId(data.clientId)||!Number.isSafeInteger(data.requestId)||data.requestId<1)return;
   try{const snapshot=capture();channel.postMessage({type:'snapshot',clientId:data.clientId,requestId:data.requestId,version,snapshot});}
   catch(error){channel.postMessage({type:'error',clientId:data.clientId,requestId:data.requestId,message:error.message});}
  };
 }
 const leave=event=>{if(!event.persisted)dispose();};windowRef?.addEventListener?.('pagehide',leave);
 function dispose(){if(disposed)return;disposed=true;channel?.postMessage({type:'closed'});channel?.close();channel=null;windowRef?.removeEventListener?.('pagehide',leave);}
 return {
  open(){ensure();capture();const target=new URL('./generalization-results.html',windowRef.location.href);target.hash=new URLSearchParams({source:sourceId}).toString();const tab=windowRef.open('about:blank','_blank');if(!tab)throw Error('新页面被浏览器拦截，请允许本站打开结果详情。');tab.opener=null;tab.location.replace(target.href);},
  notifyChanged(){if(channel&&!disposed)capture();},dispose,
 };
}

/** Current snapshot stays immutable until the user explicitly requests another. */
export function connectGeneralizationResults({onSnapshot=()=>{},onUpdate=()=>{},onError=()=>{},onClose=()=>{},sourceId=new URLSearchParams(globalThis.location?.hash?.slice(1)??'').get('source'),channelFactory=name=>new BroadcastChannel(name),timeout=8000}={}){
 const clientId=uid();let channel=null,disposed=false,sourceClosed=false,requestId=0,pending=null,version=-1;
 function fail(error){if(pending){clearTimeout(pending.timer);pending.reject(error);pending=null;}onError(error);}
 try{
  if(!validId(sourceId))throw Error('请从编辑器“最终泛化结果”旁的“结果详情”打开此页面。');channel=channelFactory(prefix+sourceId);
  channel.onmessage=({data})=>{
   if(disposed)return;
   if(data?.type==='changed'&&Number.isSafeInteger(data.version)&&data.version>version){onUpdate();return;}
   if(data?.type==='closed'){sourceClosed=true;fail(Error('来源页面已关闭，当前结果快照仍可查看。'));onClose();return;}
   if(data?.clientId!==clientId||!pending||data.requestId!==requestId)return;
   if(data.type==='error'){fail(Error(data.message??'读取结果快照失败'));return;}
   if(data.type!=='snapshot'||data.snapshot?.schemaVersion!==1||!Array.isArray(data.snapshot.entries)||data.snapshot.entries.length>MAX_GENERALIZATION_ENTRIES){fail(Error('结果快照格式无效'));return;}
   clearTimeout(pending.timer);const done=pending;pending=null;version=data.version;try{onSnapshot(data.snapshot);done.resolve(data.snapshot);}catch(error){done.reject(error);onError(error);}
  };
 }catch(error){queueMicrotask(()=>onError(error));}
 function refresh(){
  if(disposed||sourceClosed||!channel)return Promise.reject(Error('来源页面不可用，当前快照不会被覆盖。'));
  if(pending)return pending.promise;
  const current=++requestId;let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});pending={promise,resolve,reject,timer:setTimeout(()=>fail(Error('来源页面未响应，当前快照仍保留；请确认编辑器已打开。')),timeout)};
  channel.postMessage({type:'request',clientId,requestId:current});return promise;
 }
 if(channel)refresh().catch(()=>{});
 return {refresh,dispose(){disposed=true;if(pending){clearTimeout(pending.timer);pending.reject(Error('结果详情已关闭'));pending=null;}channel?.close();channel=null;}};
}
