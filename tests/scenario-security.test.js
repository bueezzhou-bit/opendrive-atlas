import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createAtlasServer} from '../src/server.js';

test('scenario endpoints reject foreign origins, stale tokens, unsafe XML and invalid execution bounds',async()=>{
 const server=createAtlasServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const post=(url,data,headers={})=>fetch(base+url,{method:'POST',headers,body:typeof data==='string'?data:JSON.stringify(data)});
 try{
  for(const url of ['/api/scenario/map','/api/scenario/compile','/api/scenario/dependencies'])assert.equal((await post(url,{}, {Origin:'https://untrusted.example'})).status,403);
  assert.equal((await post('/api/scenario/compile',{mapToken:'expired'})).status,400);
  assert.equal((await post('/api/scenario/compile','{')).status,400);
  const mapResponse=await post('/api/scenario/map','<OpenDRIVE><header revMajor="1" revMinor="6"/></OpenDRIVE>');assert.equal(mapResponse.status,200);
  const {token}=await mapResponse.json(),xml=await readFile(new URL('../src/web/assets/scenarios/cut-in/scene.xosc',import.meta.url),'utf8');
  for(const duration of [0,181,'NaN'])assert.equal((await post('/api/scenario/compile',{mapToken:token,xml,duration})).status,400);
  assert.equal((await post('/api/scenario/compile',{mapToken:token,xml,catalogs:Array(17).fill('')})).status,400);
  for(const unsafe of ['<!DOCTYPE OpenSCENARIO>'+xml,xml.replace('<Storyboard>','<Storyboard><UserDefinedAction/>')]){
   const response=await post('/api/scenario/compile',{mapToken:token,xml:unsafe});assert.equal(response.status,400);assert.match((await response.json()).error,/DTD|外部脚本/);
  }
 }finally{await new Promise(resolve=>server.close(resolve));await server.cleanup;}
});
