import test from 'node:test';
import assert from 'node:assert/strict';
import {taskRecoveryGuidance} from '../src/domain/task-recovery-guidance.js';
import * as shared from '../src/domain/scenario-run-cache.js';
import * as legacy from '../src/web/viewer-generalization-run-cache.js';

test('recovery guidance distinguishes interrupted, failed, diagnostic and publication work without changing input',()=>{
 const cases=[
  [{status:'interrupted'},/继续.*复用/],
  [{status:'completed',resultPublishing:true},/等待/],
  [{type:'automatic',error:'Publication failed',checkpoints:{assess:2}},/仅重试结果发布.*重试失败项/],
  [{type:'recovery',counts:{failed:1}},/失败阶段/],
  [{type:'distribution',error:'Failed'},/重试本组/],
  [{type:'replay',error:'Failed'},/不将诊断结果自动收录/]
 ];
 for(const [job,expected]of cases){const before=structuredClone(job);assert.match(taskRecoveryGuidance(job),expected);assert.deepEqual(job,before);}
 assert.equal(taskRecoveryGuidance({status:'completed',counts:{failed:0}}),'');
});
test('browser compatibility exports use the same domain cache implementation as backend workers',()=>{
 for(const name of ['prepareGeneralizationRun','prepareGeneralizationRunPacket','createGeneralizationRunCache'])assert.equal(legacy[name],shared[name]);
});
