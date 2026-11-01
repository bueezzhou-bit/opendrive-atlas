import test from 'node:test';
import assert from 'node:assert/strict';
import {createGeneralizationStorage} from '../src/web/viewer-generalization-storage.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function connection(value){let closed=0;return {get closed(){return closed;},close(){closed++;},transaction(){const tx={objectStore(){return {get(){const request={};setImmediate(()=>{request.result=value;request.onsuccess?.();tx.oncomplete?.();});return request;}};}};return tx;}};}
test('blocked open can be retried without reload and a late old handle is closed',async()=>{
 const requests=[],storage=createGeneralizationStorage({indexedDBRef:{open(){const r={};requests.push(r);return r;}}});
 const first=storage.load();requests[0].onblocked();await assert.rejects(first,/阻塞/);
 const second=storage.load();assert.equal(requests.length,2);const old=connection('old');requests[0].result=old;requests[0].onsuccess();assert.equal(old.closed,1);
 const current=connection({entries:['saved']});requests[1].result=current;requests[1].onsuccess();assert.deepEqual(await second,{entries:['saved']});assert.equal(current.closed,0);
 assert.deepEqual(await storage.load(),{entries:['saved']});assert.equal(requests.length,2);await storage.close();assert.equal(current.closed,1);
});
test('close after a rejected open releases cache and does not throw',async()=>{
 const requests=[],storage=createGeneralizationStorage({indexedDBRef:{open(){const r={};requests.push(r);return r;}}});
 const pending=storage.load();requests[0].onblocked();await assert.rejects(pending);await storage.close();const retry=storage.load();assert.equal(requests.length,2);requests[1].result=connection(null);requests[1].onsuccess();assert.equal(await retry,null);await storage.close();
});
test('synchronous open failures do not poison following requests',async()=>{
 let calls=0;const storage=createGeneralizationStorage({indexedDBRef:{open(){calls++;throw Error('temporary');}}});
 await assert.rejects(storage.load(),/temporary/);await tick();await assert.rejects(storage.load(),/temporary/);assert.equal(calls,2);await storage.close();
});
