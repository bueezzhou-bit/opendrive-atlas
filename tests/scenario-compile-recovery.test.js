import test from 'node:test';
import assert from 'node:assert/strict';
import {createScenarioCompiler} from '../src/web/viewer-scenario-compile.js';
const xml='<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><ParameterDeclarations/><CatalogLocations/><RoadNetwork/><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject></Entities><Storyboard><Init><Actions/></Init><StopTrigger/></Storyboard></OpenSCENARIO>';
const context=()=>({sourceMap:new Blob(['source']),targetMap:new Blob(['target']),route:{dense:[{},{}]},executionSettings:{mode:'route'}});
const response=(status,value)=>({status,ok:status===200,json:async()=>value,body:{cancel:async()=>{}}});
function worker(){return {postMessage(data){queueMicrotask(()=>this.onmessage({data:{run:data.run,risk:{},adaptedXml:'result',preparedRun:{}}}));},terminate(){this.terminated=true;}};}
test('busy map uploads wait and retry, then same immutable map reuses its token',async()=>{
 let uploads=0,compiles=0;const compiler=createScenarioCompiler({workerFactory:worker,fetchImpl:async(url,options)=>{
  if(url.endsWith('/map'))return ++uploads===1?response(409,{error:'busy'}):response(200,{token:'ready'});
  compiles++;assert.equal(JSON.parse(options.body).mapToken,'ready');return response(200,{engine:'test'});
 }}),ctx=context();await compiler.compile({xml},ctx);await compiler.compile({xml},ctx);assert.equal(uploads,2);assert.equal(compiles,2);
});
test('service restart expired token is rebound once instead of failing or using an old token',async()=>{
 let uploads=0,compiles=0;const compiler=createScenarioCompiler({workerFactory:worker,fetchImpl:async url=>url.endsWith('/map')?response(200,{token:'token-'+(++uploads)}):++compiles===1?response(400,{error:'地图副本已失效'}):response(200,{engine:'test'})});await compiler.compile({xml},context());assert.equal(uploads,2);assert.equal(compiles,2);
});
test('cancellation while map capacity is busy stops polling before native execution',async()=>{
 const controller=new AbortController();let calls=0;const compiler=createScenarioCompiler({workerFactory:()=>assert.fail('no worker after cancellation'),fetchImpl:async()=>{calls++;controller.abort();return response(409,{error:'busy'});}});await assert.rejects(compiler.compile({xml},context(),{signal:controller.signal}),{name:'AbortError'});assert.equal(calls,1);
});

test('direct source preparation reuploads stale map and preserves the original execution payload',async()=>{
 const file=new Blob(['source']),payload={xml,duration:12,parameters:{Speed:'10'}};
 let cached='expired',uploads=0,calls=0;
 const compiler=createScenarioCompiler({uploadMap:async()=>cached??=(++uploads,'fresh'),invalidateMap:(map,token)=>{assert.equal(map,file);assert.equal(token,'expired');cached=null;},fetchImpl:async(url,{body})=>{
  assert.equal(url,'/api/scenario/compile');
  const {mapToken,...data}=JSON.parse(body);assert.deepEqual(data,payload);
  return ++calls===1?response(400,{error:'来源地图副本已失效'}):response(200,{ended:true,mapToken});
 }});
 assert.deepEqual(await compiler.executeSource(file,payload),{ended:true,mapToken:'fresh'});
 assert.equal(uploads,1);assert.equal(calls,2);
});
