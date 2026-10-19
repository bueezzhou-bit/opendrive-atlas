import test from 'node:test';
import assert from 'node:assert/strict';
import {controlsForScenarioActor,redrawScenarioActorSegment,applyScenarioActorControls,groundScenarioActorTrajectory} from '../src/domain/scenario-trajectory-edit.js';

function fixture(){return {ego:'Ego',entities:[{name:'Ego',category:'car'},{name:'Target',category:'car'},{name:'Other',category:'car'}],frames:Array.from({length:9},(_,index)=>({time:index*.4,signals:{light:index%2?'red':'green'},states:[{name:'Ego',position:[index,8,0],heading:0,speed:2.5,visible:true},{name:'Target',position:[index,8,1],heading:0,speed:2.5,visible:true,roadId:'source'},{name:'Other',position:[index,8,2],heading:0,speed:2.5,visible:true}]}))};}
const state=(run,index)=>run.frames[index].states[1];

test('drawn road heights ground the full edited target segment and retain time, signals, Ego and other actors',()=>{
 const run=fixture(),before=structuredClone(run),controls=controlsForScenarioActor(run,'Target'),edit=redrawScenarioActorSegment(run,'Target',controls,0,[[1,8.2,1.5],[10,10,1.5]],{followSurface:true}),candidate=applyScenarioActorControls(run,'Target',edit.controls,{replacements:edit.replacements});
 const result=groundScenarioActorTrajectory(candidate,'Target',position=>({status:'inside',height:8+position[0]*.2,roadId:'slope'}),{previous:run});
 assert(result.trajectorySurface.verified);assert.equal(result.trajectorySurface.checks.length,run.frames.length);
 for(const [index,frame]of result.frames.entries()){assert.equal(frame.time,run.frames[index].time);assert.equal(frame.signals,run.frames[index].signals);assert.equal(frame.states[0],run.frames[index].states[0]);assert.equal(frame.states[2],run.frames[index].states[2]);const target=state(result,index);assert(Math.abs(target.position[1]-(8+target.position[0]*.2))<1e-9);assert.equal(target.airborne,false);assert.equal(target.surfaceGrounded,true);assert.deepEqual(target.surfaceRoads,['slope']);assert(target.pitch>0);}
 assert.deepEqual(run,before);assert.notEqual(state(result,4),state(candidate,4));
});

test('invalid edited target points retain the candidate for display and cannot apply or jump decks',()=>{
 const run=fixture(),controls=controlsForScenarioActor(run,'Target');controls[2].position[2]=2;const candidate=applyScenarioActorControls(run,'Target',controls),before=structuredClone(candidate);
 const surface=position=>position[0]<3?{status:'outside'}:{status:'inside',height:0,roadId:'lower'};
 const preview=groundScenarioActorTrajectory(candidate,'Target',surface,{previous:run,strict:false});assert.equal(preview.trajectorySurface.verified,false);assert(preview.trajectorySurface.checks.some(item=>item.status==='outside'));assert(preview.trajectorySurface.checks.some(item=>item.status==='different-level'));assert(preview.frames.every(frame=>frame.states[1].position[1]===8));
 assert.throws(()=>groundScenarioActorTrajectory(candidate,'Target',surface,{previous:run}),error=>Boolean(error.candidateRun)&&/超出当前层路面/.test(error.message));assert.deepEqual(candidate,before);
});

test('grounding does not rewrite untouched target runs or connect hidden and jump boundaries',()=>{
 const run=fixture(),noChange=groundScenarioActorTrajectory(run,'Target',()=>{throw Error('must not sample');});assert(noChange.frames.every((frame,index)=>frame===run.frames[index]));
 run.frames[4].states[1].jump=true;const controls=controlsForScenarioActor(run,'Target');controls[0].position[2]+=1;const candidate=applyScenarioActorControls(run,'Target',controls),result=groundScenarioActorTrajectory(candidate,'Target',()=>({status:'inside',height:8.2,roadId:'upper'}),{previous:run});assert(result.trajectorySurface.checks.every(check=>check.frameIndex<4));for(let index=4;index<run.frames.length;index++)assert.equal(result.frames[index],candidate.frames[index]);assert.equal(state(result,4).jump,true);
});
