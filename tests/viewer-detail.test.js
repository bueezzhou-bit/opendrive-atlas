import test from 'node:test';
import assert from 'node:assert/strict';
import {projectedDiameter,detailLevel,renderPixelRatio} from '../src/domain/viewer-detail.js';
test('large map rendering never reduces the framebuffer below CSS resolution',()=>{assert.equal(renderPixelRatio(1),1);assert.equal(renderPixelRatio(.8),1);assert.equal(renderPixelRatio(2),2);assert.equal(renderPixelRatio(3),2);});
test('LOD follows projected size and has hysteresis near transitions',()=>{assert.equal(detailLevel(projectedDiameter(10,40,48,900)),'near');assert.equal(detailLevel(projectedDiameter(10,1000,48,900)),'far');assert.equal(detailLevel(120,'near'),'near');assert.equal(detailLevel(120,'mid'),'mid');assert.equal(detailLevel(28,'mid'),'mid');assert.equal(detailLevel(28,'far'),'far');assert(projectedDiameter(10,100,30,900)>projectedDiameter(10,100,60,900));});
import {renderSchedule} from '../src/domain/viewer-detail.js';
test('fractional render budgets retain 45 FPS on a 60 Hz display without bursts after stalls',()=>{
 for(const fps of [30,45,60]){let previous=-Infinity,count=0;for(let frame=0;frame<60;frame++){const next=renderSchedule(frame*1000/60,previous,fps);if(next!==null){previous=next;count++;}}assert.equal(count,fps);}
 assert.equal(renderSchedule(500,0,45),1000/45*22);assert.equal(renderSchedule(NaN,0,45),null);assert.equal(renderSchedule(5,10,45),5);
});
