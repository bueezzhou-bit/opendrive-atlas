import test from 'node:test';
import assert from 'node:assert/strict';
import {controlsForScenarioActor,applyScenarioActorControls,insertScenarioActorControl,removeScenarioActorControls,smoothScenarioActorControls,redrawScenarioActorSegment,translateScenarioControls} from '../src/domain/scenario-trajectory-edit.js';

function fixture(times=Array.from({length:17},(_,index)=>index/4)){
 const state=(name,time,index)=>({name,position:[time*2,2,index],heading:0,speed:2,distance:time*2,visible:true});
 return {ego:'Ego',duration:times.at(-1),entities:['Ego','Target','Other'].map(name=>({name,category:'car'})),trajectoryControlFrames:{Other:[0,times.length-1]},frames:times.map((time,index)=>({time,signals:{light:index%2?'green':'red'},states:[state('Ego',time,-1),state('Target',time,0),state('Other',time,1)]}))};
}
const target=(run,index)=>run.frames[index].states.find(state=>state.name==='Target');
const apply=(run,edit)=>applyScenarioActorControls(run,'Target',edit.controls,{replacements:edit.replacements});

test('insertion uses an unoccupied real uneven-time frame and changes its local trajectory without replacing original keys',()=>{
 const run=fixture([0,.1,.4,.9,1.5,2]),before=structuredClone(run),controls=controlsForScenarioActor(run,'Target',{maxControls:2}),position=[.86,2.1,3],edit=insertScenarioActorControl(run,'Target',controls,0,position),result=apply(run,edit);
 assert.equal(edit.frameIndex,2);assert.equal(edit.selectedIndex,1);assert.deepEqual(edit.previousPosition,[.8,2,0]);assert.deepEqual(edit.controls[1].position,position);assert.equal(edit.controls[1].time,.4);assert.equal(edit.controls[1].mandatory,false);
 for(const original of controls)assert.deepEqual(edit.controls.find(control=>control.frameIndex===original.frameIndex),original);
 assert.deepEqual(target(result,2).position,position);assert(target(result,1).position[2]>0);assert(target(result,3).position[2]>0);assert.deepEqual(target(result,0).position,target(run,0).position);assert.deepEqual(target(result,5).position,target(run,5).position);
 assert.deepEqual(result.frames.map(frame=>frame.time),run.frames.map(frame=>frame.time));assert.equal(result.frames.length,run.frames.length);assert.deepEqual(run,before);assert.deepEqual(controls,controlsForScenarioActor(run,'Target',{maxControls:2}));
 for(let index=0;index<run.frames.length;index++)for(const actorIndex of [0,2])assert.strictEqual(result.frames[index].states[actorIndex],run.frames[index].states[actorIndex]);
 assert(result.frames.every((frame,index)=>frame.signals===run.frames[index].signals));assert.deepEqual(result.trajectoryControlFrames.Other,run.trajectoryControlFrames.Other);
});

test('insertion follows the current pending redraw and successive additions retain all previous keys and positions',()=>{
 const run=fixture(),controls=controlsForScenarioActor(run,'Target'),redrawn=redrawScenarioActorSegment(run,'Target',controls,0,[[100,2,0],[116,2,0]]),snapshot=structuredClone(redrawn),first=insertScenarioActorControl(run,'Target',redrawn.controls,0,[103,2.2,4],{replacements:redrawn.replacements});
 assert.equal(first.frameIndex,3);assert.deepEqual(first.previousPosition,[103,2,0]);assert.deepEqual(redrawn,snapshot);
 const pending=apply(run,first),second=insertScenarioActorControl(run,'Target',first.controls,0,[101,2.1,1],{replacements:first.replacements}),result=apply(run,second);
 assert(!first.controls.some(control=>control.frameIndex===second.frameIndex));assert.equal(second.controls.length,controls.length+2);assert.deepEqual(second.previousPosition,target(pending,second.frameIndex).position);
 for(const original of first.controls)assert.deepEqual(second.controls.find(control=>control.frameIndex===original.frameIndex),original);
 assert.deepEqual(target(result,first.frameIndex).position,[103,2.2,4]);assert.deepEqual(target(result,second.frameIndex).position,[101,2.1,1]);
 // Restoring a session snapshot cancels both additions; no source or earlier pending edit was mutated.
 assert.deepEqual(apply(run,snapshot),apply(run,redrawn));assert.equal(snapshot.controls.length,controls.length);assert.equal(controlsForScenarioActor(run,'Target').length,controls.length);
});

test('added frame identities survive Apply, reload, smooth, delete and immutable run snapshots',()=>{
 const run=fixture(),controls=controlsForScenarioActor(run,'Target'),edit=insertScenarioActorControl(run,'Target',controls,0,[1.5,2,3]),applied=apply(run,edit),saved=structuredClone(applied),reloaded=controlsForScenarioActor(applied,'Target');
 assert.deepEqual(reloaded.map(control=>control.frameIndex),edit.controls.map(control=>control.frameIndex));assert(reloaded.some(control=>control.frameIndex===edit.frameIndex));
 const smoothed=smoothScenarioActorControls(applied,'Target',reloaded,reloaded.map((control,index)=>index),{iterations:1}),smoothRun=apply(applied,smoothed),again=controlsForScenarioActor(smoothRun,'Target');
 assert(again.some(control=>control.frameIndex===edit.frameIndex));assert.deepEqual(smoothRun.trajectoryControlFrames.Target,applied.trajectoryControlFrames.Target);
 const removeIndex=again.findIndex(control=>control.frameIndex===edit.frameIndex),removed=removeScenarioActorControls(smoothRun,'Target',again,[removeIndex]),final=apply(smoothRun,removed);
 assert(!controlsForScenarioActor(final,'Target').some(control=>control.frameIndex===edit.frameIndex));assert.deepEqual(applied,saved);assert(controlsForScenarioActor(saved,'Target').some(control=>control.frameIndex===edit.frameIndex));
 assert.deepEqual(final.frames.map(frame=>frame.time),run.frames.map(frame=>frame.time));assert.deepEqual(final.trajectoryControlFrames.Other,run.trajectoryControlFrames.Other);
});

test('adding after a pending removal or translation preserves the pending geometry and excludes removed frame identities',()=>{
 const run=fixture(),controls=controlsForScenarioActor(run,'Target'),moved=translateScenarioControls(controls,[1],{z:2}),removed=removeScenarioActorControls(run,'Target',moved,[2]),pending=apply(run,removed),edit=insertScenarioActorControl(run,'Target',removed.controls,0,[.5,2,1],{replacements:removed.replacements}),result=apply(run,edit);
 assert(edit.frameIndex>0&&edit.frameIndex<4);assert(!removed.controls.some(control=>control.frameIndex===edit.frameIndex));assert(!edit.controls.some(control=>control.frameIndex===8));assert.deepEqual(edit.previousPosition,target(pending,edit.frameIndex).position);
 for(const original of removed.controls)assert.deepEqual(edit.controls.find(control=>control.frameIndex===original.frameIndex),original);
 assert(!controlsForScenarioActor(result,'Target').some(control=>control.frameIndex===8));assert.deepEqual(target(result,4).position,target(pending,4).position);
});

test('insertion cannot cross hidden, jump or missing-state boundaries or change required boundary keys',()=>{
 const run=fixture(Array.from({length:25},(_,index)=>index/10));target(run,5).jump=true;for(const index of [10,11,12,13,14])target(run,index).visible=false;run.frames[20].states=run.frames[20].states.filter(state=>state.name!=='Target');
 const controls=controlsForScenarioActor(run,'Target'),edit=insertScenarioActorControl(run,'Target',controls,0,[.4,2,2]),result=apply(run,edit);
 assert(edit.frameIndex>0&&edit.frameIndex<4);for(const original of controls.filter(control=>control.mandatory||!control.visible))assert.deepEqual(edit.controls.find(control=>control.frameIndex===original.frameIndex),original);
 for(let index=5;index<run.frames.length;index++)assert.strictEqual(result.frames[index],run.frames[index]);
 for(const segmentId of [2,-1,99,'0'])assert.throws(()=>insertScenarioActorControl(run,'Target',controls,segmentId,[0,2,0]),/可见连续段/);
 const missing=run.frames.findIndex(frame=>!frame.states.some(state=>state.name==='Target')),invalid=structuredClone(controls);invalid.splice(1,0,{...controls[1],frameIndex:missing,time:run.frames[missing].time});assert.throws(()=>applyScenarioActorControls(run,'Target',invalid),/过期/);
});

test('insertion rejects stale metadata, invalid positions, exhausted real frames and the global 65-key limit',()=>{
 const short=fixture([0,.1,.2]),full=structuredClone(short);full.trajectoryControlFrames.Target=[0,1,2];const all=controlsForScenarioActor(full,'Target');assert.throws(()=>insertScenarioActorControl(full,'Target',all,0,[.2,2,1]),/均已有控制点/);
 const run=fixture(),controls=controlsForScenarioActor(run,'Target'),newer=structuredClone(run);target(newer,1).position[0]+=.01;
 assert.throws(()=>insertScenarioActorControl(newer,'Target',controls,0,[1,2,1]),/过期/);assert.throws(()=>insertScenarioActorControl(run,'Ego',controls,0,[1,2,1]),/只能编辑/);
 for(const position of [[1,2],null,[1,Infinity,0]])assert.throws(()=>insertScenarioActorControl(run,'Target',controls,0,position),/坐标无效/);
 const bad=structuredClone(controls);bad[1].time+=.001;assert.throws(()=>insertScenarioActorControl(run,'Target',bad,0,[1,2,1]),/过期/);
 const long=fixture(Array.from({length:81},(_,index)=>index)),maximum=controlsForScenarioActor(long,'Target');assert.equal(maximum.length,65);assert.throws(()=>insertScenarioActorControl(long,'Target',maximum,0,[1,2,1]),/65 点上限/);
 const sparse=controlsForScenarioActor(short,'Target',{maxControls:2}),one=insertScenarioActorControl(short,'Target',sparse,0,[.2,2,1]);assert.equal(one.controls.length,3);assert.throws(()=>insertScenarioActorControl(short,'Target',one.controls,0,[.3,2,1],{replacements:one.replacements}),/均已有控制点/);
});

test('a full nearest interval refuses distant free frames while an exactly shared boundary can use its free adjacent interval',()=>{
 const run=fixture();run.trajectoryControlFrames.Target=[0,1,4,8,12,16];const controls=controlsForScenarioActor(run,'Target'),pending=redrawScenarioActorSegment(run,'Target',controls,0,[[100,2,0],[116,2,0]]),source=structuredClone(run),snapshot=structuredClone(pending);
 // Frames 0..1 are full; later intervals still contain many unoccupied replay frames.
 assert.throws(()=>insertScenarioActorControl(run,'Target',pending.controls,0,[100.5,2,.2],{replacements:pending.replacements}),/最近轨迹区间/);
 assert.deepEqual(run,source);assert.deepEqual(pending,snapshot);
 // At frame 1 both adjacent intervals have the same closest point: the free right interval is valid.
 const edit=insertScenarioActorControl(run,'Target',pending.controls,0,[101,2,0],{replacements:pending.replacements});
 assert.equal(edit.frameIndex,2);assert.deepEqual(edit.previousPosition,[102,2,0]);assert.deepEqual(edit.controls[edit.selectedIndex].position,[101,2,0]);
 for(const original of pending.controls)assert.deepEqual(edit.controls.find(control=>control.frameIndex===original.frameIndex),original);
});
