import test from 'node:test';
import assert from 'node:assert/strict';
test('blocked or synchronously failed asset database opens are retryable and late handles close',async()=>{
 const original=globalThis.indexedDB,requests=[];globalThis.indexedDB={open(){const r={};requests.push(r);return r;}};
 try{
  const api=await import('../src/web/scenario-asset-storage.js?blocked-retry='+Date.now());
  const blocked=api.countScenarioAssets(),rejected=assert.rejects(blocked,/旧页面阻塞/);requests[0].onblocked();await rejected;
  let lateClosed=false;requests[0].result={close(){lateClosed=true;}};requests[0].onsuccess();assert.equal(lateClosed,true);
  const retried=api.countScenarioAssets('template-a');assert.equal(requests.length,2);requests[1].result={close(){},transaction(){const tx={objectStore(){return {index(){return {count(){const result={result:17};queueMicrotask(()=>tx.oncomplete());return result;}};}};}};return tx;}};requests[1].onsuccess();assert.equal(await retried,17);
  const sync=await import('../src/web/scenario-asset-storage.js?sync-retry='+Date.now());let calls=0;globalThis.indexedDB={open(){calls++;throw Error('temporarily unavailable');}};await assert.rejects(sync.countScenarioAssets(),/temporarily unavailable/);await assert.rejects(sync.countScenarioAssets(),/temporarily unavailable/);assert.equal(calls,2);
 }finally{globalThis.indexedDB=original;}
});
