import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync,inflateRawSync} from 'node:zlib';
import {readFile,mkdtemp,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createProjectStore} from '../src/server/atlas-project-store.js';
import {createDeliveryService,deliveryDiff} from '../src/server/atlas-delivery-service.js';
import {test} from 'node:test';
const resources=new URL('../src/web/assets/scenario-library/resources/',import.meta.url);
const fixture=async file=>readFile(new URL(file,resources),'utf8');
async function waitFor(service,id,state){
 for(let i=0;i<300;i++){
  const job=await service.status(id);if(job.state===state)return job;
  if(job.state==='failed')throw Error(job.error);await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw Error('Delivery did not settle');
}

test('delivery detects explicit replacements and keeps same-version cases separate',()=>{
 const former=[{id:'old',version:'1'},{id:'same',version:'1',contextVersion:'1'},{id:'edited',version:'1',contextVersion:'1'}];
 const next=[{id:'new',replaces:['old'],version:'1'},{...former[1]},{...former[2],contextVersion:'2'}];
 assert.deepEqual(deliveryDiff(next,former).items.map(x=>x.change),['replaced','retained','replaced']);
});

test('delivery pins records, reuses a verified checkpoint on resume, and leaves prior versions intact',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'atlas-delivery-test-'));const store=createProjectStore(root);await store.ready();
 const xml=await fixture('xosc/cut-in_simple.xosc'),map=new File([await fixture('xodr/straight_500m.xodr')],'straight_500m.xodr');
 const context=await store.encode({sourceMap:map,targetMap:map,catalogs:[{xml:await fixture('xosc/Catalogs/Vehicles/VehicleCatalog.xosc')}]});
 const templateId='fixture-template';
 store.database.commit([{bucket:'contexts',id:'context',expectedVersion:null,stamp:'context',value:context},...['first','second'].map(id=>({bucket:'assets',id,expectedVersion:null,stamp:id,value:{id,templateId,templateTitle:'Fixture',contextId:'context',kind:'nominal',status:'adapted',label:id,entry:{xml,adaptedXml:xml}}}))]);
 const decode=store.decode;let fail=false;
 store.decode=async value=>{if(value.id==='second'&&fail){fail=false;throw Error('Injected interruption');}return decode(value);};
 let service=createDeliveryService(store);
 try{
  const range={templateIds:[templateId]},preview=await service.plan(range);assert.deepEqual(preview.counts,{added:2,replaced:0,retained:0,removed:0});
  fail=true;const job=await service.create({...range,token:preview.token});const failed=await waitFor(service,job.id,'failed');assert.equal(failed.completed,1);
  assert.equal(failed.phase,'package');assert.equal(failed.inputToken,preview.token);
  assert.deepEqual(failed.templateIds,[templateId]);
  const firstFile=path.join(root,'deliveries',job.id,'0.zip'),firstMtime=(await stat(firstFile)).mtimeMs;
  await service.close();
  // Simulate an older process ending before it could persist the interruption.
  const {inputToken,templateIds,...legacy}=failed;
  await writeFile(path.join(path.dirname(firstFile),'status.json'),JSON.stringify({...legacy,state:'running'}));
  service=createDeliveryService(store);
  const detail=await service.details(job.id);
  assert.equal(detail.state,'interrupted');assert.equal(detail.canResume,true);
  assert.equal(detail.inputToken,preview.token);assert.deepEqual(detail.templateIds,[templateId]);
  await service.resume(job.id);
  const done=await waitFor(service,job.id,'completed');assert.equal(done.completed,2);assert.equal(done.phase,'completed');assert.equal((await stat(firstFile)).mtimeMs,firstMtime);
  const base=await service.plan({...range,baselineId:job.id});assert.equal(base.counts.retained,2);
  await assert.rejects(service.resume(job.id),/不可覆盖/);
  assert.equal((await readFile(service.download(job.id))).readUInt32LE(0),0x04034b50);
  console.log(JSON.stringify({directory:path.dirname(service.download(job.id)),job}));
 }finally{await service.close();store.database.close();}
});


function zipRead(bytes){
 const file=Buffer.from(bytes),entries=new Map(),end=file.length-22;
 let offset=file.readUInt32LE(end+16);
 for(let n=0;n<file.readUInt16LE(end+10);n++){
  assert.equal(file.readUInt32LE(offset),0x02014b50);
  const size=file.readUInt32LE(offset+20),nameLength=file.readUInt16LE(offset+28),local=file.readUInt32LE(offset+42);
  const name=file.toString('utf8',offset+46,offset+46+nameLength);
  const data=local+30+file.readUInt16LE(local+26)+file.readUInt16LE(local+28);
  const content=file.subarray(data,data+size);
  entries.set(name,file.readUInt16LE(offset+10)===8?inflateRawSync(content):content);
  offset+=46+nameLength+file.readUInt16LE(offset+30)+file.readUInt16LE(offset+32);
 }
 return entries;
}

test('delivery binds preview evidence to the policy, manifest, engineer list and each package',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'atlas-delivery-evidence-')),store=createProjectStore(root);
 await store.ready();const service=createDeliveryService(store);
 try{
  const xml=await fixture('xosc/cut-in_simple.xosc'),map=new File([await fixture('xodr/straight_500m.xodr')],'straight_500m.xodr');
  const catalogs=[{xml:await fixture('xosc/Catalogs/Vehicles/VehicleCatalog.xosc')}];
  const context=await store.encode({sourceMap:map,targetMap:map,catalogs});
  const records=[{bucket:'contexts',id:'context',expectedVersion:null,stamp:'context',value:context}];
  const motion={ended:true,entities:[{name:'Ego',category:'car'}],frames:[0,.25,.5].map(time=>({time,states:[{name:'Ego',position:[time*4,0,0],heading:0,visible:true}]}))};
  const broken={ended:true,frames:[{time:2,states:[]},{time:1,states:[]}]};
  for(const [id,run] of [['positive',motion],['missing',null],['invalid',broken],['damaged','broken-gzip']]){
   const packet=run?{blob:new Blob([run==='broken-gzip'?Buffer.from([31,139,0]):gzipSync(JSON.stringify(run))])}:undefined;
   const value=await store.encode({id,templateId:'template',contextId:'context',kind:'nominal',status:'adapted',label:id,packet,entry:{xml,adaptedXml:xml}});
   records.push({bucket:'assets',id,expectedVersion:null,stamp:id,value});
  }
  store.database.commit(records);
  const range={templateIds:['template']},preview=await service.plan(range),strict=await service.plan({...range,blockFailed:true});
  assert.equal(preview.acceptance.passed,1);
  assert.equal(preview.acceptance.failed,2);
  assert.equal(preview.acceptance.insufficient,1);
  await assert.rejects(service.create({...range,blockFailed:true,token:preview.token}),/重新预览/);
  await assert.rejects(service.create({...range,blockFailed:true,token:strict.token}),/禁止交付/);
  assert.equal((await service.list()).length,0);
  const job=await service.create({...range,token:preview.token});await waitFor(service,job.id,'completed');
  const delivery=zipRead(await readFile(service.download(job.id)));
  const manifest=JSON.parse(delivery.get('manifest.json')),list=JSON.parse(delivery.get('acceptance-evidence.json'));
  const csv=delivery.get('engineer-list.csv').toString();
  assert.deepEqual(manifest.acceptance,preview.acceptance);
  for(const item of manifest.items){
   const pack=zipRead(delivery.get(item.packagePath)),bytes=pack.get('scenario-acceptance.json');
   const evidence=JSON.parse(bytes),hash=createHash('sha256').update(bytes).digest('hex');
   assert.equal(item.evidenceSha256,hash);
   assert.deepEqual(evidence,item.evidence);
   assert.deepEqual(evidence,preview.items.find(row=>row.id===item.id).evidence);
   assert.deepEqual(list.find(row=>row.id===item.id),{id:item.id,packagePath:item.packagePath,sha256:hash,...evidence});
   const status=({passed:'通过',failed:'失败',insufficient:'证据不足'})[evidence.status];
   assert(csv.split('\r\n').some(row=>row.includes(`"${item.id}"`)&&row.includes(`"${status}"`)&&row.includes(hash)));
  }
 }finally{await service.close();store.database.close();}
});
