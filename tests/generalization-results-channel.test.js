import test from 'node:test';
import assert from 'node:assert/strict';
import {createGeneralizationResultsPublisher,connectGeneralizationResults} from '../src/web/viewer-generalization-results-channel.js';
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
const windowStub=()=>({location:{href:'http://localhost:3100/'},addEventListener(){},removeEventListener(){},open(){return {opener:{},location:{replace(url){this.href=url;}}};}});
test('real cross-page channel sends frozen snapshots, not automatic updates, and keeps the last copy when the editor closes',async t=>{
 const sourceId=crypto.randomUUID(),source={schemaVersion:1,id:'snapshot-1',createdAt:'2026-10-26T00:00:00Z',title:'Actual final rows',entries:[{id:'one'}]},updates=deferred(),closed=deferred(),received=[];let errors=[];
 const publisher=createGeneralizationResultsPublisher({sourceId,getSnapshot:()=>structuredClone(source),windowRef:windowStub()});publisher.open();const connection=connectGeneralizationResults({sourceId,onSnapshot:value=>received.push(value),onUpdate:updates.resolve,onClose:closed.resolve,onError:error=>errors.push(error.message)});t.after(()=>{connection.dispose();publisher.dispose();});
 const initial=await connection.refresh();assert.equal(initial.entries.length,1);source.entries.push({id:'two'});publisher.notifyChanged();await updates.promise;assert.equal(received.length,1);assert.equal(initial.entries.length,1);
 const next=await connection.refresh();assert.equal(next.entries.length,2);assert.equal(initial.entries.length,1);publisher.dispose();await closed.promise;assert.equal(next.entries.length,2);await assert.rejects(connection.refresh(),/来源页面不可用/);assert(errors.some(message=>message.includes('来源页面已关闭')));
});
test('unrelated editor channels cannot overwrite a snapshot, and source timeout reports a recoverable error',async t=>{
 const sourceId=crypto.randomUUID(),errors=[],connection=connectGeneralizationResults({sourceId,onError:error=>errors.push(error.message),timeout:25});t.after(()=>connection.dispose());await assert.rejects(connection.refresh(),/未响应/);assert.equal(errors.length,1);
 const invalid=connectGeneralizationResults({sourceId:'invalid/#',onError:error=>errors.push(error.message)});t.after(()=>invalid.dispose());await assert.rejects(invalid.refresh(),/来源页面不可用/);await new Promise(resolve=>queueMicrotask(resolve));assert(errors.some(message=>message.includes('结果详情')));
});
test('opening details is a direct local tab action with a detached opener and explicit popup-block error',()=>{
 const ref=windowStub();let opened;ref.open=()=>opened={opener:ref,location:{replace(url){this.href=url;}}};const publisher=createGeneralizationResultsPublisher({getSnapshot:()=>({title:'Final',entries:[]}),windowRef:ref});try{publisher.open();assert.equal(opened.opener,null);assert.match(opened.location.href,/^http:\/\/localhost:3100\/generalization-results\.html#source=/);}finally{publisher.dispose();}
 ref.open=()=>null;const blocked=createGeneralizationResultsPublisher({getSnapshot:()=>({entries:[]}),windowRef:ref});try{assert.throws(()=>blocked.open(),/拦截/);}finally{blocked.dispose();}
});
