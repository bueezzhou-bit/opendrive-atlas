import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

let instance=0;
async function sandbox(saved,run){
 const previousStorage=globalThis.localStorage,previousDocument=globalThis.document,store=new Map(Object.entries(saved));
 const hooks=registerHooks({resolve(specifier,context,next){return next(specifier.startsWith('/domain/')?new URL('../src'+specifier,import.meta.url).href:specifier,context);}});
 try{
  globalThis.localStorage={getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,String(value))};globalThis.document=new EventTarget();
  const state=await import(`../src/web/viewer-traffic-light-state.js?state-test=${++instance}`);await run(state,store);
 }finally{
  hooks.deregister();if(previousStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previousStorage;if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;
 }
}

test('preview signal phases cannot contaminate edited manual colors and stopping restores map-scoped settings',async()=>{
 await sandbox({'atlas-traffic-lights':JSON.stringify({red:true,yellow:false,green:false,shape:'auto'})},async state=>{
  const head={roadId:'approach',id:'light-1',atlasTrafficFace:'right'};state.setTrafficLightMap('map-A');
  state.setPreviewTrafficLights([{...head,red:false,yellow:false,green:true}]);
  assert.equal(state.trafficLightState(head).green,true);assert.equal(state.manualTrafficLightState(head).red,true);
  const manual=state.manualTrafficLightState(head);manual.yellow=true;state.setTrafficLightOverride(head,manual);
  assert.equal(state.trafficLightState(head).green,true);assert.equal(state.trafficLightState(head).red,false);
  state.setPreviewTrafficLights([]);
  assert.deepEqual(state.trafficLightState(head),{red:true,yellow:true,green:false,shape:'right'});
  state.setTrafficLightMap('map-B');assert.deepEqual(state.trafficLightState(head),{red:true,yellow:false,green:false,shape:'right'});
  state.setTrafficLightMap('map-A');assert.deepEqual(state.trafficLightState(head),{red:true,yellow:true,green:false,shape:'right'});
 });
});

test('automatic lamp faces re-read current source metadata instead of persisting a stale resolved face',async()=>{
 await sandbox({},async state=>{
  const right={roadId:'approach',id:'light-1',country:'CN',type:'1000011',subtype:'10',atlasTrafficFace:'right'};state.setTrafficLightMap('map');
  state.setTrafficLightOverride(right,{red:false,yellow:false,green:true,shape:'auto'});
  assert.equal(state.trafficLightState(right).shape,'right');assert.equal(state.manualTrafficLightState(right).shape,'auto');
  const edited={...right,atlasTrafficFace:'straight'};assert.equal(state.trafficLightState(edited).shape,'straight');
  state.setTrafficLightMap('map');assert.equal(state.trafficLightState(edited).shape,'straight');
  assert.equal(state.trafficLightState({...right,atlasTrafficFace:undefined}).shape,'left');
 });
});
