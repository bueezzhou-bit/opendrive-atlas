import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {PassThrough,Readable} from 'node:stream';
import os from 'node:os';
import path from 'node:path';
import {scenarioMapStationPatches,patchScenarioMapCopy,resolveScenarioSignalReferences} from '../src/server/scenario-map-compatibility.js';
import {parseXml,children} from '../src/domain/xml-lite.js';
import {readMapStream} from '../src/domain/viewer-map.js';
import {createAtlasServer} from '../src/server.js';
import {createScenarioService} from '../src/server/scenario-service.js';

const road=(s='28.8747')=>`<road name="测试" id="33" length="28.87468221" junction="-1"><planView><geometry s="0" x="0" y="0" hdg="0" length="28.87468221"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center></laneSection></lanes><signals><!-- s="99" unchanged --><signal id="A" s="${s}" t="0"/><signalReference id="B" s="${s}" t="0"/></signals></road>`;

test('native map copy clamps only microscopic signal station overflow with exact UTF-8 byte spans',async()=>{
 const folder=await mkdtemp(path.join(os.tmpdir(),'atlas-map-compat-'));try{
  const file=path.join(folder,'map.xodr'),xml='<OpenDRIVE><header name="测试"/>'+road()+'</OpenDRIVE>';await writeFile(file,xml);
  const patches=[];await readMapStream(createReadStream(file,{encoding:'utf8',highWaterMark:31}),()=>{},()=>{},()=>{},null,null,{onElement(node,span){patches.push(...scenarioMapStationPatches(node,span));}});
  assert.equal(patches.length,2);assert(patches.every(p=>p.diagnostic.includes('原地图不修改')));await patchScenarioMapCopy(file,patches);
  assert.equal(await readFile(file,'utf8'),xml.replaceAll('s="28.8747"','s="28.87468221"'));assert.equal(xml.includes('s="28.8747"'),true);
 }finally{await rm(folder,{recursive:true,force:true});}
});

test('real invalid station values fail explicitly; exact endpoints and no-op maps stay untouched',()=>{
 for(const value of ['29','-0.1','NaN']){const xml=road(value);assert.throws(()=>scenarioMapStationPatches(parseXml(xml),{xml}),/位置无效/);}
 const xml=road('28.87468221');assert.deepEqual(scenarioMapStationPatches(parseXml(xml),{xml}),[]);
});

test('map upload reports compatibility corrections and refuses genuinely out-of-road signals',async()=>{
 const server=createAtlasServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 try{
  const post=s=>fetch(base+'/api/scenario/map',{method:'POST',body:'<OpenDRIVE><header/>'+road(s)+'</OpenDRIVE>'});
  const ok=await post('28.8747');assert.equal(ok.status,200);const result=await ok.json();assert.equal(result.diagnostics.filter(note=>note.includes('修正')).length,2);assert.equal(result.signalReferences[0].status,'missing');
  const bad=await post('29');assert.equal(bad.status,400);assert.match((await bad.json()).error,/来源道路 33.*位置无效/);
 }finally{await new Promise(resolve=>server.close(resolve));await server.cleanup;}
});

test('invalid map upload leaves the full cache intact and concurrent imports are bounded',async()=>{
 const service=createScenarioService();
 const map='<OpenDRIVE><header/>'+road()+'</OpenDRIVE>';
 const stream=value=>Object.assign(Readable.from([Buffer.from(value)]),{headers:{}});
 const compile=token=>service.compile(stream(JSON.stringify({mapToken:token,duration:0})));
 try{
  const {token}=await service.upload(stream(map));
  for(let i=1;i<8;i++)await service.upload(stream(map));

  const slow=Object.assign(new PassThrough(),{headers:{}});
  const pending=service.upload(slow);
  try{
   await assert.rejects(service.upload(stream(map)),{statusCode:409});
   await assert.rejects(compile(token),{statusCode:409});
  }finally{slow.end('<invalid/>');}
  await assert.rejects(pending,/需要完整/);
  await assert.rejects(compile(token),/预览时长/);

  await service.upload(stream(map));
  await assert.rejects(compile(token),/地图副本已失效/);
 }finally{await service.close();}
});

test('signal references preserve lane applicability and flag ambiguous or missing definitions',()=>{
 const base={roadId:'cross',s:'10',t:'-3',orientation:'+',validity:[{fromLane:-2,toLane:-1}]};
 const references=['unique','duplicate','missing'].map(id=>({...base,id}));
 const definitions=[{id:'unique',roadId:'main'},{id:'duplicate',roadId:'main'},{id:'duplicate',roadId:'side'}];
 const [unique,duplicate,missing]=resolveScenarioSignalReferences(references,definitions);
 assert.deepEqual(unique,{...base,id:'unique',s:10,t:-3,status:'resolved',definitionRoadId:'main',nativeScope:'cross-road-unverified'});
 assert.equal(duplicate.status,'ambiguous');assert.equal(missing.status,'missing');
});
