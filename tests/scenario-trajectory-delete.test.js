import test from 'node:test';
import assert from 'node:assert/strict';
import {controlsForScenarioActor,applyScenarioActorControls,removeScenarioActorControls,smoothScenarioActorControls,redrawScenarioActorSegment,translateScenarioControls,groundScenarioActorTrajectory} from '../src/domain/scenario-trajectory-edit.js';

const actorState=(name,time,position)=>({name,position,heading:0,speed:2,distance:time*2,visible:true});
function fixture(times=Array.from({length:17},(_,index)=>index/4)){
 return {ego:'Ego',duration:times.at(-1),entities:[{name:'Ego',category:'car'},{name:'Target',category:'car'},{name:'Other',category:'car'}],trajectoryControlFrames:{Other:[0,times.length-1]},frames:times.map((time,index)=>({time,signals:{light:index<8?'green':'red'},states:[actorState('Ego',time,[time,2,0]),actorState('Target',time,[time*2,2+time/10,Math.sin(Math.PI*time)]),actorState('Other',time,[time*3,2,-4])]}))};
}
const state=(run,index)=>run.frames[index].states.find(item=>item.name==='Target');
const near=(a,b)=>assert(Math.abs(a-b)<1e-9,`${a} != ${b}`);

test('removing an optional sparse point rebuilds its dense interval and persists the reduced list without deleting times',()=>{
 const run=fixture(),before=structuredClone(run),controls=controlsForScenarioActor(run,'Target'),middle=controls.findIndex(control=>control.frameIndex===8);
 assert(middle>0);assert.equal(controls[middle].mandatory,false);assert.equal(controls[0].mandatory,true);assert.equal(controls.at(-1).mandatory,true);
 const edit=removeScenarioActorControls(run,'Target',controls,[middle]),result=applyScenarioActorControls(run,'Target',edit.controls,{replacements:edit.replacements}),next=controlsForScenarioActor(result,'Target');
 assert.equal(edit.controls.length,controls.length-1);assert(!next.some(control=>control.frameIndex===8));assert.deepEqual(next.map(control=>control.frameIndex),edit.controls.map(control=>control.frameIndex));assert.deepEqual(result.trajectoryControlFrames.Other,run.trajectoryControlFrames.Other);
 assert.deepEqual(result.frames.map(frame=>frame.time),run.frames.map(frame=>frame.time));assert.equal(result.frames.length,run.frames.length);assert.deepEqual(run,before);
 // Samples between controls, not just the sparse polygon, are reconstructed.
 assert(Math.abs(state(result,7).position[2]-state(run,7).position[2])>.05);
 for(let index=0;index<run.frames.length;index++){
  near(state(result,index).position[1],state(run,index).position[1]);assert.strictEqual(result.frames[index].states[0],run.frames[index].states[0]);assert.strictEqual(result.frames[index].states[2],run.frames[index].states[2]);assert.strictEqual(result.frames[index].signals,run.frames[index].signals);
 }
 for(const control of edit.controls)assert.deepEqual(state(result,control.frameIndex).position,control.position);
});

test('a validated subset directly applied also reconnects removed keys, with no stale identity bypass',()=>{
 const run=fixture(),controls=controlsForScenarioActor(run,'Target'),removed=controls.findIndex(control=>control.frameIndex===8),subset=controls.filter((control,index)=>index!==removed),result=applyScenarioActorControls(run,'Target',subset);
 assert(Math.abs(state(result,7).position[2]-state(run,7).position[2])>.05);assert(!controlsForScenarioActor(result,'Target').some(control=>control.frameIndex===8));
 const bad=structuredClone(subset);bad[1].time+=.001;assert.throws(()=>applyScenarioActorControls(run,'Target',bad),/过期/);
 const newer=structuredClone(run);state(newer,1).position[0]+=.01;assert.throws(()=>removeScenarioActorControls(newer,'Target',controls,[removed]),/过期/);
 for(const mutate of [value=>value[1].actor='Ego',value=>value[1].segment++,value=>value[1].visible=false,value=>value[1].mandatory=true,value=>value[1].position[0]=NaN]){
  const invalid=structuredClone(controls);mutate(invalid);assert.throws(()=>removeScenarioActorControls(run,'Target',invalid,[removed]));
 }
});

test('deletion protects isolated, jump, visibility and missing-state boundaries and all hidden samples',()=>{
 const run=fixture(Array.from({length:24},(_,index)=>index));state(run,6).jump=true;for(const index of [11,12,13,14])state(run,index).visible=false;run.frames[18].states=run.frames[18].states.filter(item=>item.name!=='Target');
 const controls=controlsForScenarioActor(run,'Target'),boundaries=controls.flatMap((control,index)=>control.mandatory?[index]:[]),hidden=controls.findIndex(control=>!control.visible&&!control.mandatory);
 for(const index of boundaries)assert.throws(()=>removeScenarioActorControls(run,'Target',controls,[index]),/必须保留/);
 assert(hidden>=0);assert.throws(()=>removeScenarioActorControls(run,'Target',controls,[hidden]),/可见中间/);
 const selected=controls.findIndex(control=>control.segment===0&&!control.mandatory),edit=removeScenarioActorControls(run,'Target',controls,[selected]),result=applyScenarioActorControls(run,'Target',edit.controls,{replacements:edit.replacements});
 for(let index=6;index<run.frames.length;index++)assert.strictEqual(result.frames[index],run.frames[index]);assert.equal(state(result,6).jump,true);assert.equal(result.frames[18].states.some(item=>item.name==='Target'),false);
 assert.throws(()=>removeScenarioActorControls(run,'Target',controls,[-1]),/选择无效/);assert.throws(()=>removeScenarioActorControls(run,'Target',controls,[]),/请选择/);
 assert.throws(()=>applyScenarioActorControls(run,'Target',controls.filter(control=>!control.mandatory)),/必须保留/);
 const single=fixture([0]);assert.throws(()=>removeScenarioActorControls(single,'Target',controlsForScenarioActor(single,'Target'),[0]),/必须保留/);
});

test('multiple deletes compose with prior moves, dense smoothing, redraw, grounding and a new edit revision',()=>{
 const run=fixture(),before=structuredClone(run),controls=controlsForScenarioActor(run,'Target'),moved=translateScenarioControls(controls,[1],{x:.3,z:.2});
 let edit=removeScenarioActorControls(run,'Target',moved,[2]);
 edit=smoothScenarioActorControls(run,'Target',edit.controls,edit.controls.map((control,index)=>index),{replacements:edit.replacements,iterations:1});
 edit=removeScenarioActorControls(run,'Target',edit.controls,[1],{replacements:edit.replacements});
 edit=redrawScenarioActorSegment(run,'Target',edit.controls,0,[[10,2,1],[14,2.4,1],[18,2.4,2]],{replacements:edit.replacements,followSurface:true});
 const candidate=applyScenarioActorControls(run,'Target',edit.controls,{replacements:edit.replacements}),grounded=groundScenarioActorTrajectory(candidate,'Target',position=>({status:'inside',height:2+(position[0]-10)/20,roadId:'slope'}),{previous:run}),reloaded=controlsForScenarioActor(grounded,'Target');
 assert.equal(reloaded.length,controls.length-2);assert(!reloaded.some(control=>[4,8].includes(control.frameIndex)));assert.deepEqual(grounded.trajectoryControlFrames.Target,reloaded.map(control=>control.frameIndex));
 assert(reloaded.every(control=>control.revision!==controls[0].revision));assert(state(grounded,8).surfaceGrounded);assert.deepEqual(run,before);assert.deepEqual(grounded.frames.map(frame=>frame.time),run.frames.map(frame=>frame.time));
 for(let index=0;index<run.frames.length;index++)assert.strictEqual(grounded.frames[index].states[2],run.frames[index].states[2]);
 const again=translateScenarioControls(reloaded,[1],{z:.1}),final=applyScenarioActorControls(grounded,'Target',again);assert.equal(controlsForScenarioActor(final,'Target').length,reloaded.length);assert.deepEqual(final.trajectoryControlFrames.Other,run.trajectoryControlFrames.Other);
 assert.throws(()=>applyScenarioActorControls(grounded,'Target',edit.controls,{replacements:edit.replacements}),/过期/);
});

test('stored control frames reject malformed or boundary-omitting sparse sets',()=>{
 for(const indices of [[0,0,16],[1,16],[0,17],[],[0,1.5,16],null]){
  const run=fixture();run.trajectoryControlFrames.Target=indices;
  assert.throws(()=>controlsForScenarioActor(run,'Target'),/已保存/);
 }
});
