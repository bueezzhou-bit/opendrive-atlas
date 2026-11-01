import test from 'node:test';
import assert from 'node:assert/strict';
import {createGeneralizationAnalysisClient} from '../src/web/generalization-analysis-client.js';
class FakeWorker{sent=[];terminated=false;postMessage(value){this.sent.push(value);}terminate(){this.terminated=true;}reply(value){this.onmessage?.({data:value});}}
const snapshot=id=>({schemaVersion:1,entries:[{id,label:id}]});
const result=(id,entry)=>({id,type:'result',report:{entryIds:[entry],cohortIds:[entry],summary:{count:1}},stats:{computations:1}});
const factory=()=>{const workers=[];return {workers,client:createGeneralizationAnalysisClient({workerFactory:()=>{const worker=new FakeWorker();workers.push(worker);return worker;}})};};
async function load(client,workers,id){const pending=client.load(snapshot(id)),worker=workers.at(-1);worker.reply({id:worker.sent[0].id,type:'loaded',stats:{records:1}});await pending;return worker;}
test('one active plus latest queued query never commits stale responses or clones owned entries',async()=>{
 const {client,workers}=factory(),worker=await load(client,workers,'a');const first=client.analyze({bins:2});const stale=assert.rejects(first,{name:'AbortError'}),second=client.analyze({bins:3}),superseded=assert.rejects(second,{name:'AbortError'}),latest=client.analyze({bins:4});assert.equal(worker.sent.length,2);worker.reply(result(worker.sent[1].id,'a'));await stale;await superseded;assert.equal(worker.sent.length,3);worker.reply(result(worker.sent[2].id,'a'));assert.equal((await latest).entries[0].id,'a');client.dispose();
});
test('invalid candidate retains accepted worker and load races terminate rejected candidates',async()=>{
 const {client,workers}=factory(),original=await load(client,workers,'old'),bad=client.load(snapshot('bad')),badRejected=assert.rejects(bad,/invalid/),candidate=workers.at(-1);candidate.reply({id:candidate.sent[0].id,type:'error',message:'invalid'});await badRejected;assert.equal(original.terminated,false);const query=client.analyze({});original.reply(result(original.sent.at(-1).id,'old'));assert.equal((await query).entries[0].id,'old');const older=client.load(snapshot('older')),cancelled=assert.rejects(older,{name:'AbortError'});await load(client,workers,'new');await cancelled;assert.equal(original.terminated,true);client.dispose();
});
test('worker crashes reject active and queued work without restarting a query on the broken worker',async()=>{
 const {client,workers}=factory(),worker=await load(client,workers,'a'),first=client.analyze({}),a=assert.rejects(first,/执行失败/),second=client.analyze({bins:2}),b=assert.rejects(second,/执行失败/);worker.onerror();await Promise.all([a,b]);assert.equal(worker.terminated,true);assert.equal(worker.sent.length,2);await assert.rejects(client.analyze({}),{name:'AbortError'});await load(client,workers,'recovered');client.dispose();
});
