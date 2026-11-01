import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceSignalTimeline,signalTimelineSpans} from '../src/web/viewer-scenario-signal-timeline.js';

test('source timeline compresses actual per-head records and preserves unknown intervals',()=>{
 const run={duration:8,frames:[{time:0,signals:{}},{time:1,signals:{a:'red'}},{time:2,signals:{a:'red',b:'green'}},{time:3,signals:{a:'flashing'}},{time:5,signals:{a:'unmapped'}},{time:6,signals:{a:'off'}},{time:8,signals:{a:'red'}}],signalProgram:{colors:{red:{red:true},green:{green:true},flashing:{yellow:true,flashing:['yellow']},off:{red:false,yellow:false,green:false}}}};
 const snapshot=structuredClone(run),phases=sourceSignalTimeline(run,'a');
 assert.deepEqual(phases.map(p=>[p.start,p.duration,p.label]),[[0,1,'未记录'],[1,2,'红灯'],[3,2,'黄灯闪烁'],[5,1,'未识别：unmapped'],[6,2,'全灭']]);
 assert.equal(phases[0].unknown,true);assert.equal(phases[3].unknown,true);assert.equal(phases[4].unknown,false);assert.deepEqual(phases[2].flashing,['yellow']);assert.equal(phases[2].period,1);assert.deepEqual(run,snapshot);
});

test('source timeline handles simultaneous states, duplicate sample times and absent frames',()=>{
 const run={duration:4,frames:[{time:1,signals:{a:'red'}},{time:1,signals:{a:'mix'}},{time:3,signals:{a:'off'}}],signalProgram:{colors:{red:{red:true},mix:{red:true,yellow:true},off:{}}}};
 assert.deepEqual(sourceSignalTimeline(run,'a').map(p=>[p.start,p.duration,p.label]),[[0,1,'未记录'],[1,2,'红灯 + 黄灯'],[3,1,'全灭']]);
 assert.deepEqual(sourceSignalTimeline({duration:4,frames:[]},'a').map(p=>[p.start,p.duration,p.unknown]),[[0,4,true]]);assert.deepEqual(sourceSignalTimeline({duration:0},'a'),[]);
});

test('timeline spans are proportional to duration and remain finite for unfinished form values',()=>{
 assert.deepEqual(signalTimelineSpans([{duration:2},{duration:5},{duration:3}]),[{start:0,duration:2,fraction:.2},{start:2,duration:5,fraction:.5},{start:7,duration:3,fraction:.3}]);
 const draft=signalTimelineSpans([{duration:''},{duration:'bad'},{duration:-1}]);assert(draft.every(p=>p.duration===0&&Number.isFinite(p.fraction)));assert.equal(draft.reduce((sum,p)=>sum+p.fraction,0),1);
});
