import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createAtlasServer} from '../src/server.js';

test('native jobs use independent processes within the reported server capacity', {skip:process.platform!=='win32',timeout:120000},async()=>{
 const server=createAtlasServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const asset=name=>readFile(new URL('../src/web/assets/scenarios/cut-in/'+name,import.meta.url),'utf8');
 try{
  const capacity=await (await fetch(base+'/api/scenario/capacity')).json();assert(capacity.maxConcurrency>=1&&capacity.maxConcurrency<=4);assert.equal(capacity.active,0);
  const response=await fetch(base+'/api/scenario/map',{method:'POST',body:await asset('map.xodr')}),map=await response.json();assert.equal(response.status,200);
  const body=JSON.stringify({mapToken:map.token,xml:await asset('scene.xosc'),catalogs:[await asset('VehicleCatalog.xosc')],duration:1});
  const jobs=Array.from({length:Math.min(2,capacity.maxConcurrency)},()=>fetch(base+'/api/scenario/compile',{method:'POST',body}));
  let peak=0;for(let i=0;i<30;i++){const state=await (await fetch(base+'/api/scenario/capacity')).json();peak=Math.max(peak,state.active);if(peak===jobs.length)break;await new Promise(r=>setTimeout(r,20));}
  const results=await Promise.all(jobs);for(const r of results){const run=await r.json();assert.equal(r.status,200,JSON.stringify(run));assert.equal(run.entities.length,2);assert(run.frames.length>10);}
  assert.equal(peak,jobs.length);assert.equal((await (await fetch(base+'/api/scenario/capacity')).json()).active,0);
 }finally{await new Promise(r=>server.close(r));}
});
