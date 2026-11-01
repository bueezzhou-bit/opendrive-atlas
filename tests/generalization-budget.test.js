import test from 'node:test';
import assert from 'node:assert/strict';
import {generalizationCountIssue,estimateGeneralizationBudget,runGeneralizationPool} from '../src/domain/scenario-generalization-budget.js';

test('time recommendations use observed timings and resource limits, never an invented default benchmark',()=>{
 const cold=estimateGeneralizationBudget({count:216,concurrency:2,minutes:30,sourceBytes:1000});assert.equal(cold.estimatedMs,null);assert.equal(cold.timeLimit,null);assert(cold.recommendedMax>128);
 const options={count:216,minutes:30,sourceBytes:1000,samples:[{ms:10000,xmlBytes:8000,runBytes:1000},{ms:12000,xmlBytes:9000,runBytes:1200}]};
 const serial=estimateGeneralizationBudget({...options,concurrency:1}),parallel=estimateGeneralizationBudget({...options,concurrency:2});assert.equal(serial.timeLimit,120);assert.equal(parallel.timeLimit,240);assert(parallel.estimatedMs<serial.estimatedMs);assert.equal(estimateGeneralizationBudget({...options,remainingRunBytes:12000}).recommendedMax,10);
 assert.throws(()=>estimateGeneralizationBudget({concurrency:5}));
});

test('parallel lanes are bounded, fill released slots and preserve unstarted work on time-budget pause',async()=>{
 let active=0,peak=0,completed=0;const starts=[];
 const result=await runGeneralizationPool([0,1,2,3,4],{concurrency:2,beforeStart:()=>completed<2,run:async value=>{starts.push(value);active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,5));active--;completed++;}});
 assert.equal(peak,2);assert.equal(active,0);assert(result.pending>=1);assert(result.paused);assert.equal(starts.length,result.completed);
});

test('cancel stops new dispatch and waits for in-flight cleanup before rejecting',async()=>{
 const controller=new AbortController(),started=[];let cleaned=0;
 await assert.rejects(runGeneralizationPool([0,1,2,3],{concurrency:2,signal:controller.signal,run:async value=>{started.push(value);await new Promise(r=>setTimeout(r,5));controller.abort();cleaned++;}}),{name:'AbortError'});
 assert.deepEqual(started,[0,1]);assert.equal(cleaned,2);
});


test('sample count validation explains budget shortfalls without an inverted range',()=>{
 const storage=generalizationCountIssue('486',{minimum:486,recommendedMax:6,resourceLimit:6});assert.match(storage,/剩余存储预算最多 6/);assert.match(storage,/归档或导出/);assert(!storage.includes('486–6'));
 assert.match(generalizationCountIssue('100',{minimum:100,recommendedMax:50,resourceLimit:200}),/增加时间预算/);
 assert.equal(generalizationCountIssue('100',{minimum:100,recommendedMax:120}), '');
 for(const value of ['', '1.5','99','121'])assert.match(generalizationCountIssue(value,{minimum:100,recommendedMax:120}),/100–120/);
});
