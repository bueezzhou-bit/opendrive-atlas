import {ensureLocalRecord,flushLocalSetting} from './local-database.js';
import {observeScenarioTimeline} from '/domain/scenario-asset-timeline.js';
let opening;
function database(){return typeof location==='undefined'?openDatabase():ensureLocalRecord('settings','timeline-observations-v1').then(openDatabase);}
function openDatabase(){return opening??=new Promise((resolve,reject)=>{const request=indexedDB.open('atlas-scenario-library',1);request.onupgradeneeded=()=>{request.result.createObjectStore('templates',{keyPath:'id'});request.result.createObjectStore('settings');};request.onsuccess=()=>{request.result.onversionchange=()=>{request.result.close();opening=null;};resolve(request.result);};request.onerror=()=>{opening=null;reject(request.error);};request.onblocked=()=>{opening=null;reject(Error('统计时间记录被旧页面阻塞，请关闭旧场景库页面重试'));};});}
/** The read/write transaction serializes first observations across open dashboard tabs. */
export async function readObservedInventory(templates,rows){
 try{const db=await database();const observed=await new Promise((resolve,reject)=>{const tx=db.transaction('settings','readwrite'),store=tx.objectStore('settings'),get=store.get('timeline-observations-v1');let result;
  get.onsuccess=()=>{try{result=observeScenarioTimeline(templates,rows,get.result);if(result.changed)store.put(result.state,'timeline-observations-v1');}catch(error){reject(error);tx.abort();}};
  tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(tx.error??Error('场景统计时间保存失败，请重试'));
 });if(observed.changed)await flushLocalSetting('timeline-observations-v1');return observed;}catch(error){return {templates,rows,timelineError:error.message};}
}
