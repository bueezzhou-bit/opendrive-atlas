import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker as ThreadWorker} from 'node:worker_threads';
import {createGeneralizationTasks} from '../src/web/viewer-generalization-tasks.js';

const xml='<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><ParameterDeclarations><ParameterDeclaration name="Speed" parameterType="double" value="10"/></ParameterDeclarations><CatalogLocations/><RoadNetwork><LogicFile filepath="source.xodr"/></RoadNetwork><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject></Entities><Storyboard><Init><Actions><Private entityRef="Ego"><PrivateAction><LongitudinalAction><SpeedAction><SpeedActionDynamics dynamicsShape="step" value="0" dynamicsDimension="time"/><SpeedActionTarget><AbsoluteTargetSpeed value="$Speed"/></SpeedActionTarget></SpeedAction></LongitudinalAction></PrivateAction></Private></Actions></Init><StopTrigger/></Storyboard></OpenSCENARIO>';
const options={seed:'worker-test',count:4,dimensions:[{id:'parameter:Speed',min:6,max:12,distribution:'uniform'}]};
function actualWorker(){
 const entry=new URL('../src/web/viewer-generalization-worker.js',import.meta.url).href;
 const source=`import {parentPort} from 'node:worker_threads';globalThis.self={postMessage:value=>parentPort.postMessage(value)};await import(${JSON.stringify(entry)});parentPort.on('message',data=>self.onmessage({data}));`;
 const thread=new ThreadWorker(new URL('data:text/javascript,'+encodeURIComponent(source))),adapter={onmessage:null,onerror:null,onmessageerror:null,postMessage:value=>thread.postMessage(value),terminate:()=>thread.terminate()};
 thread.on('message',data=>adapter.onmessage?.({data}));thread.on('error',error=>adapter.onerror?.(error));thread.on('messageerror',error=>adapter.onmessageerror?.(error));return adapter;
}
class ControlledWorker{
 constructor(){this.onmessage=this.onerror=this.onmessageerror=null;this.terminated=0;this.messages=[];}
 postMessage(value){this.messages.push(value);}
 terminate(){this.terminated++;}
 reply(result){this.onmessage?.({data:{id:this.messages.at(-1).id,type:'result',result}});}
}

test('real module workers sample XOSC, evaluate collision evidence and return a readable ZIP Blob',async()=>{
 const progress=[],tasks=createGeneralizationTasks({workerFactory:actualWorker,onProgress:value=>progress.push(value)}),saved=structuredClone(options);
 try{
  const generated=await tasks.sample(xml,options);assert.equal(generated.variants.length,4);assert(generated.variants.every(variant=>variant.values['parameter:Speed']>=6&&variant.values['parameter:Speed']<=12));assert.deepEqual(options,saved);
  const entity=name=>({name,category:'car',center:[0,0,1],dimensions:{length:4,width:2,height:2}}),run={ego:'Ego',ended:true,duration:6,entities:[entity('Ego'),entity('NPC')],frames:Array.from({length:121},(_,index)=>({time:index*.05,states:[{name:'Ego',position:[index*.5,0,0],heading:0,speed:10,visible:true},{name:'NPC',position:[30,0,0],heading:0,speed:0,visible:true}]}))},before=structuredClone(run);
  const risk=await tasks.risk(run,{deceleration:8,reactionTime:0});assert.equal(risk.status,'evaluated');assert.equal(risk.baselineCollision,true);assert.equal(risk.level,'low');assert.equal(risk.trials.length,15);assert.deepEqual(run,before);
  const preview=await tasks.brakingPreview(run,risk,{lead:2});assert.equal(preview.status,'ready');assert.equal(preview.run.brakingPreview.lead,2);assert.equal(preview.run.frames.at(-1).states.find(state=>state.name==='Ego').speed,0);assert.deepEqual(run,before);
  const archive=await tasks.package({entries:[{id:'one',kind:'nominal',xml:generated.variants[0].xml}],sourceMap:new Blob(['<OpenDRIVE><header revMajor="1" revMinor="6"/></OpenDRIVE>'])});
  assert(archive instanceof Blob);assert.equal(archive.type,'application/zip');assert(archive.size>200);const bytes=new DataView(await archive.arrayBuffer());assert.equal(bytes.getUint32(0,true),0x04034b50);assert.equal(bytes.getUint32(bytes.byteLength-22,true),0x06054b50);
  assert.deepEqual(progress.map(item=>[item.action,item.phase]),[['sample','started'],['sample','completed'],['risk','started'],['risk','completed'],['braking-preview','started'],['braking-preview','completed'],['package','started'],['package','completed']]);assert.equal(tasks.inspect().created,4);assert.equal(tasks.inspect().completed,4);assert.equal(tasks.inspect().busy,false);
 }finally{tasks.dispose();}
});

test('abort terminates active computation, ignores its late completion and allows a fresh task',async()=>{
 const workers=[],tasks=createGeneralizationTasks({workerFactory:()=>{const worker=new ControlledWorker();workers.push(worker);return worker;}}),controller=new AbortController(),first=tasks.sample(xml,options,{signal:controller.signal}),rejected=assert.rejects(first,{name:'AbortError'}),late=workers[0].onmessage,id=workers[0].messages[0].id;
 controller.abort();await rejected;assert.equal(workers[0].terminated,1);assert.equal(tasks.inspect().busy,false);assert.equal(workers[0].onmessage,null);
 const second=tasks.sample(xml,options);late({data:{id,type:'result',result:{wrong:true}}});assert.equal(tasks.inspect().busy,true);workers[1].reply({fresh:true});assert.deepEqual(await second,{fresh:true});assert.equal(workers[1].terminated,1);assert.equal(tasks.inspect().cancelled,1);assert.equal(tasks.inspect().completed,1);
 const preaborted=new AbortController();preaborted.abort();await assert.rejects(tasks.sample(xml,options,{signal:preaborted.signal}),{name:'AbortError'});assert.equal(workers.length,2);tasks.dispose();
});

test('worker failures and unreadable responses clean up and leave the client reusable',async()=>{
 for(const failure of ['error','messageerror','invalid','clone']){
  let worker;const tasks=createGeneralizationTasks({workerFactory:()=>{worker=new ControlledWorker();if(failure==='clone')worker.postMessage=()=>{throw new DOMException('Uncloneable input','DataCloneError');};return worker;}}),pending=tasks.sample(xml,options),rejected=assert.rejects(pending);
  if(failure==='error')worker.onerror({message:'failure'});else if(failure==='messageerror')worker.onmessageerror({});else if(failure==='invalid')worker.onmessage({data:{id:worker.messages[0].id,type:'unexpected'}});
  await rejected;assert.equal(worker.terminated,1,failure);assert.equal(tasks.inspect().busy,false,failure);assert.equal(worker.onerror,null,failure);tasks.dispose();
 }
 const unavailable=createGeneralizationTasks({workerFactory:()=>{throw Error('Worker unavailable');}});await assert.rejects(unavailable.sample(xml,options),/Worker unavailable/);assert.equal(unavailable.inspect().busy,false);unavailable.dispose();
});

test('overlapping requests are bounded and dispose cancels current work permanently',async()=>{
 let worker;const tasks=createGeneralizationTasks({workerFactory:()=>worker=new ControlledWorker()}),pending=tasks.sample(xml,options),rejected=assert.rejects(pending,{name:'AbortError'});
 await assert.rejects(tasks.risk({}),/正在运行/);assert.equal(tasks.inspect().created,1);worker.onmessage({data:{id:999,type:'result',result:{stale:true}}});assert.equal(tasks.inspect().busy,true);tasks.dispose();await rejected;assert.equal(worker.terminated,1);assert.equal(tasks.inspect().disposed,true);await assert.rejects(tasks.sample(xml,options),{name:'AbortError'});assert.equal(tasks.inspect().created,1);
});

test('real domain validation errors propagate from the worker and do not poison later sampling',async()=>{
 const tasks=createGeneralizationTasks({workerFactory:actualWorker});try{await assert.rejects(tasks.sample('<broken/>',options));assert.equal(tasks.inspect().busy,false);const result=await tasks.sample(xml,{...options,count:1});assert.equal(result.variants.length,1);assert.equal(tasks.inspect().completed,1);assert.equal(tasks.inspect().created,2);}finally{tasks.dispose();}
});

test('sequential feedback search crosses disposable workers and rejects stale pending feedback',async()=>{
 const tasks=createGeneralizationTasks({workerFactory:actualWorker}),config={...options,kind:'danger',count:1,budget:2};try{
  const first=await tasks.searchNext(xml,config);assert(first.variant);assert.equal(first.state.evaluated,0);
  await assert.rejects(tasks.searchNext(xml,config,first.state,{id:'wrong',admission:{accepted:false,reasons:[]}}),/反馈/);
  const second=await tasks.searchNext(xml,config,first.state,{id:first.variant.id,admission:{accepted:false,reasons:[{code:'danger-no-collision'}]}});assert(second.variant);assert.equal(second.state.evaluated,1);assert.notDeepEqual(second.variant.values,first.variant.values);
  const end=await tasks.searchNext(xml,config,second.state,{id:second.variant.id,admission:{accepted:true,reasons:[]},risk:{status:'evaluated',baselineCollision:true,level:'low'}});assert.equal(end.done,true);assert.equal(end.variant,null);assert.equal(end.state.accepted,1);assert.equal(tasks.inspect().busy,false);
 }finally{tasks.dispose();}
});


test('nominal plan and validated generation run in real disposable workers',async()=>{
 const tasks=createGeneralizationTasks({workerFactory:actualWorker});
 try{const config={...options,coverageBins:4,coverageTarget:1},plan=await tasks.nominalPlan(xml,config);assert(plan.minimum>=4);await assert.rejects(tasks.nominalGenerate(xml,{...config,count:plan.minimum-1}),/不得小于/);const result=await tasks.nominalGenerate(xml,{...config,count:plan.minimum+2});assert.equal(result.variants.length,plan.minimum+2);assert.equal(result.coverage.reached,true);assert.equal(tasks.inspect().busy,false);}finally{tasks.dispose();}
});
