import test from 'node:test';
import assert from 'node:assert/strict';
import {topVisibleLOD,sameLODValues} from '../src/domain/viewer-lod-cache.js';
test('bounded LOD top-k matches a full stable sort including ties and offscreen candidates',()=>{
 const items=Array.from({length:10000},(_,i)=>({i,score:i%13===0?-Infinity:(i*1777%10007)/10}));for(const count of [0,1,24,96,768,20000]){const stats={},result=topVisibleLOD(items,count,i=>i.score,stats).map(e=>e.item.i),expected=items.filter(i=>i.score>=2).sort((a,b)=>b.score-a.score).slice(0,count).map(e=>e.i);assert.deepEqual(result,expected);assert.equal(stats.tested,items.length);assert(stats.sorted<=count);}
 const tied=Array.from({length:200},(_,i)=>({i}));assert.deepEqual(topVisibleLOD(tied,10,()=>10).map(e=>e.item.i),Array.from({length:10},(_,i)=>i));
});
test('LOD dirty checks include exact camera/projection/group/version values',()=>{assert(sameLODValues([1,2,3],[1,2,3]));for(const value of [null,[1,2],[1,2,4],[1,2,3,4]])assert(!sameLODValues(value,[1,2,3]));assert(!sameLODValues([NaN],[NaN]));});
