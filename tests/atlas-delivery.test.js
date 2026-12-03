import assert from 'node:assert/strict';
import {readFile,mkdtemp,stat} from 'node:fs/promises';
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
 const decode=store.decode;let fail=true;
 store.decode=async value=>{if(value.id==='second'&&fail){fail=false;throw Error('Injected interruption');}return decode(value);};
 let service=createDeliveryService(store);
 try{
  const range={templateIds:[templateId]},preview=await service.plan(range);assert.deepEqual(preview.counts,{added:2,replaced:0,retained:0,removed:0});
  const job=await service.create({...range,token:preview.token});assert.equal((await waitFor(service,job.id,'failed')).completed,1);
  const firstFile=path.join(root,'deliveries',job.id,'0.zip'),firstMtime=(await stat(firstFile)).mtimeMs;
  await service.close();service=createDeliveryService(store);await service.resume(job.id);
  const done=await waitFor(service,job.id,'completed');assert.equal(done.completed,2);assert.equal((await stat(firstFile)).mtimeMs,firstMtime);
  const base=await service.plan({...range,baselineId:job.id});assert.equal(base.counts.retained,2);
  await assert.rejects(service.resume(job.id),/不可覆盖/);
  assert.equal((await readFile(service.download(job.id))).readUInt32LE(0),0x04034b50);
  console.log(JSON.stringify({directory:path.dirname(service.download(job.id)),job}));
 }finally{await service.close();store.database.close();}
});
