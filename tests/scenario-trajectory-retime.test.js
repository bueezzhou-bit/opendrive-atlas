import test from 'node:test';
import assert from 'node:assert/strict';
import {controlsForScenarioActor,applyScenarioActorControls,insertScenarioActorControl,removeScenarioActorControls,smoothScenarioActorControls,redrawScenarioActorSegment,groundScenarioActorTrajectory,retimeScenarioActorTrajectory} from '../src/domain/scenario-trajectory-edit.js';
import {exportAdaptedScenario} from '../src/domain/scenario-export.js';
import {parseXml,descendants} from '../src/domain/xml-lite.js';

const near=(a,b,tolerance=1e-8)=>assert(Math.abs(a-b)<=tolerance,`${a} != ${b}`);
const actor=(run,index,name='Target')=>run.frames[index].states.find(state=>state.name===name);
function fixture(xs=Array.from({length:101},(_,index)=>index),times=xs.map((_,index)=>index/10)){
 const entity=name=>({name,category:'car',model:name,dimensions:{length:4.5,width:1.8,height:1.5}}),state=(name,x,z)=>({name,position:[x,0,z],heading:0,speed:10,distance:x,visible:true});
 return {ego:'Ego',duration:times.at(-1),entities:['Ego','Target','Other'].map(entity),adaptation:{mode:'route'},bindings:[],signalProgram:{signals:[],controllers:[]},trajectoryControlFrames:{Other:[0,xs.length-1]},trajectoryRetiming:{Other:{existing:true}},frames:times.map((time,index)=>({time,signals:{light:index%2?'red':'green'},states:[state('Ego',time*10,-1),state('Target',xs[index],0),state('Other',time*10,1)]}))};
}
function uneven(){const previous=fixture(),run=fixture(Array.from({length:101},(_,index)=>index<50?index*.1:5+(index-50)*1.9));run.trajectoryControlFrames.Target=controlsForScenarioActor(run,'Target',{maxControls:6}).map(control=>control.frameIndex);return {run,previous};}
const apply=(run,edit)=>applyScenarioActorControls(run,'Target',edit.controls,{replacements:edit.replacements});

test('retiming reduces real replay speed discontinuity and acceleration while retaining clock, knots and every other actor',()=>{
 const {run,previous}=uneven(),before=structuredClone(run),controls=controlsForScenarioActor(run,'Target'),result=retimeScenarioActorTrajectory(run,'Target',{previous}),summary=result.trajectoryRetiming.Target,reloaded=controlsForScenarioActor(result,'Target');
 assert.equal(summary.applied,true);assert(summary.before.velocityJump>17);assert(summary.after.velocityJump<summary.before.velocityJump*.5);assert(summary.after.peakAcceleration<summary.before.peakAcceleration*.5);
 assert(summary.movedControls>=3);assert(summary.maxTimeShift>4);assert(summary.changedSamples>90);assert.equal(reloaded.length,controls.length);
 for(const point of summary.controlTimes){assert.deepEqual(actor(result,point.frameIndex).position,actor(run,point.previousFrameIndex).position);assert.equal(reloaded.find(control=>control.frameIndex===point.frameIndex).time,point.time);}
 for(let index=1;index<reloaded.length;index++){assert(reloaded[index].frameIndex>reloaded[index-1].frameIndex);assert(reloaded[index].time>reloaded[index-1].time);}
 assert.deepEqual(result.frames.map(frame=>frame.time),run.frames.map(frame=>frame.time));assert.equal(result.duration,run.duration);
 for(const key of ['entities','bindings','signalProgram','adaptation'])assert.strictEqual(result[key],run[key]);assert.strictEqual(result.trajectoryRetiming.Other,run.trajectoryRetiming.Other);assert.strictEqual(result.trajectoryControlFrames.Other,run.trajectoryControlFrames.Other);
 for(const [index,frame]of result.frames.entries()){assert.strictEqual(frame.signals,run.frames[index].signals);assert.strictEqual(frame.states[0],run.frames[index].states[0]);assert.strictEqual(frame.states[2],run.frames[index].states[2]);}
 assert.deepEqual(run,before);assert.notDeepEqual(result.frames[25].states[1].position,run.frames[25].states[1].position);
});

test('default OpenSCENARIO export retains every retimed target knot and timestamp without expanding ordinary actors',()=>{
 const {run}=uneven(),result=retimeScenarioActorTrajectory(run,'Target'),xml=exportAdaptedScenario(result,'current.xodr'),root=parseXml(xml),group=descendants(root,'ManeuverGroup').find(node=>descendants(node,'EntityRef').some(ref=>ref.attributes.entityRef==='Target')),vertices=descendants(group,'Vertex'),moved=result.trajectoryRetiming.Target.controlTimes.find(point=>point.previousFrameIndex===50);
 assert(moved.time<1);assert.equal(vertices.length,run.frames.length);
 const vertex=vertices.find(vertex=>Number(vertex.attributes.time)===moved.time),position=descendants(vertex,'WorldPosition')[0];near(Number(position.attributes.x),5);near(Number(position.attributes.y),0);
 const oldTime=vertices.find(vertex=>Number(vertex.attributes.time)===5);assert(Number(descendants(oldTime,'WorldPosition')[0].attributes.x)>40);
 for(const [index,vertex]of vertices.entries()){near(Number(vertex.attributes.time),result.frames[index].time,1e-6);const position=descendants(vertex,'WorldPosition')[0].attributes,target=actor(result,index);near(Number(position.x),target.position[0],1e-6);near(Number(position.z),target.position[1],1e-6);near(Number(position.y),-target.position[2],1e-6);}
 const ego=descendants(root,'ManeuverGroup').find(node=>descendants(node,'EntityRef').some(ref=>ref.attributes.entityRef==='Ego'));assert.equal(descendants(ego,'Vertex').length,2);
 assert.equal(Number(descendants(root,'SimulationTimeCondition').at(-1).attributes.value),run.duration);
});

test('edited dwell intervals retain their exact window and coordinates while adjacent motion eases into a stop',()=>{
 const xs=Array.from({length:101},(_,index)=>index<15?index*.2:index<30?3+(index-15)*1.8:index<=50?30:30+(index-50)*1.4),run=fixture(xs),previous=fixture();run.trajectoryControlFrames.Target=[0,10,20,30,40,50,70,100];
 const result=retimeScenarioActorTrajectory(run,'Target',{previous}),summary=result.trajectoryRetiming.Target;
 assert.deepEqual(summary.stopWindows,[{segment:0,startFrameIndex:30,endFrameIndex:50,startTime:3,endTime:5}]);
 for(let index=30;index<=50;index++){assert.deepEqual(actor(result,index).position,actor(run,index).position);assert.equal(result.frames[index].time,run.frames[index].time);}
 assert(summary.controlTimes.filter(point=>point.previousFrameIndex>=30&&point.previousFrameIndex<=50).every(point=>point.frameIndex===point.previousFrameIndex));
 const speed=index=>Math.abs(actor(result,index).position[0]-actor(result,index-1).position[0])/.1;assert(speed(30)<speed(25));assert(speed(51)<speed(55));
 assert(summary.after.velocityJump<summary.before.velocityJump);
});

test('moving a formerly stationary source span creates motion instead of restoring the old stop',()=>{
 const previous=fixture(Array.from({length:101},(_,index)=>index<=30?index:index<=50?30:index-20)),run=fixture();
 const result=retimeScenarioActorTrajectory(run,'Target',{previous});assert.equal(result.trajectoryRetiming.Target.stopWindows.length,0);
 assert(actor(result,50).position[0]>actor(result,30).position[0]+15);assert.notDeepEqual(actor(result,40).position,actor(previous,40).position);
});

test('a small insertion into an already smooth deceleration keeps edited geometry and original timestamps when retiming would worsen motion',()=>{
 const run=fixture(Array.from({length:101},(_,index)=>{const time=index/10;return 10*time-.25*time*time;}));run.trajectoryControlFrames.Target=Array.from({length:11},(_,index)=>index*10);for(const [index,frame]of run.frames.entries())frame.states[1].speed=10-.5*frame.time;
 const source=structuredClone(run),keys=controlsForScenarioActor(run,'Target'),edit=insertScenarioActorControl(run,'Target',keys,0,[23.4375,0,.01]),edited=apply(run,edit),before=structuredClone(edited),result=retimeScenarioActorTrajectory(edited,'Target',{previous:run}),summary=result.trajectoryRetiming.Target;
 assert.equal(summary.applied,false);assert.equal(summary.reason,'non-improving');assert(summary.proposed.velocityJump>summary.before.velocityJump);assert(summary.proposed.peakAcceleration>summary.before.peakAcceleration);assert.deepEqual(summary.after,summary.before);
 assert.equal(summary.movedControls,0);assert.equal(summary.changedSamples,0);assert.equal(summary.maxTimeShift,0);assert(summary.controlTimes.every(point=>point.frameIndex===point.previousFrameIndex&&point.time===point.previousTime));
 assert.strictEqual(result.frames,edited.frames);assert.strictEqual(result.trajectoryControlFrames,edited.trajectoryControlFrames);assert.deepEqual(actor(result,edit.frameIndex).position,[23.4375,0,.01]);assert.deepEqual(controlsForScenarioActor(result,'Target').map(point=>[point.frameIndex,point.time,point.position]),edit.controls.map(point=>[point.frameIndex,point.time,point.position]));
 assert.deepEqual(run,source);assert.deepEqual(edited,before);assert.strictEqual(result.trajectoryRetiming.Other,edited.trajectoryRetiming.Other);
 const xml=exportAdaptedScenario(result,'current.xodr'),root=parseXml(xml),group=descendants(root,'ManeuverGroup').find(node=>descendants(node,'EntityRef').some(ref=>ref.attributes.entityRef==='Target'));assert.equal(descendants(group,'Vertex').length,result.frames.length);
});

test('retiming never crosses jumps, hidden intervals, missing states or rewrites an untouched continuous segment',()=>{
 const previous=fixture(),run=structuredClone(previous);actor(previous,50).jump=true;actor(run,50).jump=true;
 for(const index of [70,71,72,73,74,75,76,77,78,79]){actor(previous,index).visible=false;actor(run,index).visible=false;}
 previous.frames[90].states=previous.frames[90].states.filter(state=>state.name!=='Target');run.frames[90].states=run.frames[90].states.filter(state=>state.name!=='Target');
 for(let index=0;index<50;index++)actor(run,index).position[0]=index<25?index*.1:2.5+(index-25)*2;
 const result=retimeScenarioActorTrajectory(run,'Target',{previous}),controls=controlsForScenarioActor(result,'Target');
 for(let index=50;index<run.frames.length;index++)assert.strictEqual(result.frames[index],run.frames[index]);
 for(const index of [0,49,50,69,70,79,80,89,91,100])assert(controls.some(control=>control.frameIndex===index&&control.mandatory));
 assert.equal(actor(result,50).jump,true);assert.equal(result.frames[90].states.some(state=>state.name==='Target'),false);assert(result.trajectoryRetiming.Target.movedControls>0);
});

test('retimed saved controls support repeated insert, smooth, delete, redraw and immutable undo snapshots',()=>{
 const {run}=uneven(),retimed=retimeScenarioActorTrajectory(run,'Target'),snapshot=structuredClone(retimed),keys=controlsForScenarioActor(retimed,'Target'),insert=insertScenarioActorControl(retimed,'Target',keys,0,[30,0,.1]),withInsert=apply(retimed,insert),again=retimeScenarioActorTrajectory(withInsert,'Target',{previous:retimed});
 assert.equal(controlsForScenarioActor(again,'Target').length,keys.length+1);
 const againKeys=controlsForScenarioActor(again,'Target'),smooth=smoothScenarioActorControls(again,'Target',againKeys,againKeys.map((_,index)=>index),{iterations:1}),smoothRun=apply(again,smooth),smoothTime=retimeScenarioActorTrajectory(smoothRun,'Target',{previous:again}),smoothKeys=controlsForScenarioActor(smoothTime,'Target'),removed=removeScenarioActorControls(smoothTime,'Target',smoothKeys,[2]),without=apply(smoothTime,removed),withoutTime=retimeScenarioActorTrajectory(without,'Target',{previous:smoothTime});
 assert.equal(controlsForScenarioActor(withoutTime,'Target').length,keys.length);
 const latest=controlsForScenarioActor(withoutTime,'Target'),drawn=redrawScenarioActorSegment(withoutTime,'Target',latest,0,[[0,0,0],[50,0,.2],[100,0,0]]),drawRun=apply(withoutTime,drawn),drawTime=retimeScenarioActorTrajectory(drawRun,'Target',{previous:withoutTime});
 assert.equal(controlsForScenarioActor(drawTime,'Target').length,keys.length);assert.deepEqual(retimed,snapshot);assert.deepEqual(controlsForScenarioActor(snapshot,'Target'),keys);assert.throws(()=>applyScenarioActorControls(drawTime,'Target',keys),/过期/);
});

test('retiming samples stay on the edited spatial polyline and are grounded again against the current road layer',()=>{
 const {run,previous}=uneven();for(const frame of run.frames){const state=frame.states[1];state.position[1]=state.position[0]*.05;state.surfaceGrounded=true;}
 const retimed=retimeScenarioActorTrajectory(run,'Target',{previous}),grounded=groundScenarioActorTrajectory(retimed,'Target',position=>({status:'inside',height:position[0]*.05,roadId:'slope'}),{previous:run});
 assert(grounded.trajectorySurface.verified);for(const frame of grounded.frames){const state=frame.states[1];near(state.position[1],state.position[0]*.05);near(state.position[2],0);assert(state.pitch>0);assert.equal(state.surfaceGrounded,true);}
 assert.throws(()=>groundScenarioActorTrajectory(retimed,'Target',position=>position[0]>40&&position[0]<60?{status:'outside'}:{status:'inside',height:position[0]*.05}, {previous:run}),error=>/超出当前层路面/.test(error.message)&&error.candidateRun.trajectorySurface.verified===false);
});

test('uneven replay clocks retain exact knot coordinates and resample along a bent spatial path without straightening it',()=>{
 const times=Array.from({length:121},(_,index)=>index*.075+(index%3)*.006),previous=fixture(times.map(time=>time*10),times),run=fixture(times.map((time,index)=>index<60?time*2:times[60]*2+(time-times[60])*16),times);
 for(const frame of run.frames){const target=frame.states[1],x=target.position[0];target.position=[x,x*.03,x<30?0:(x-30)*.3];}
 run.trajectoryControlFrames.Target=[0,20,40,60,80,100,120];const result=retimeScenarioActorTrajectory(run,'Target',{previous}),summary=result.trajectoryRetiming.Target;
 assert(summary.movedControls>0);assert.deepEqual(result.frames.map(frame=>frame.time),times);
 for(const point of summary.controlTimes)assert.deepEqual(actor(result,point.frameIndex).position,actor(run,point.previousFrameIndex).position);
 const paths=run.frames.slice(1).map((frame,index)=>[actor(run,index).position,frame.states[1].position]);
 for(const frame of result.frames){
  const point=frame.states[1].position,onSegment=paths.some(([a,b])=>{const delta=b.map((value,axis)=>value-a[axis]),length=delta.reduce((sum,value)=>sum+value*value,0),u=point.reduce((sum,value,axis)=>sum+(value-a[axis])*delta[axis],0)/length;return u>=-1e-9&&u<=1+1e-9&&Math.hypot(...point.map((value,axis)=>value-a[axis]-u*delta[axis]))<1e-8;});
  assert(onSegment,'a time-resampled point must remain on the edited spatial polyline');
 }
 assert(summary.after.velocityJump<summary.before.velocityJump);
});

test('stationary, singleton and short paths do not fabricate motion and an unchanged Apply preserves replay states',()=>{
 for(const xs of [[2],[2,2],[2,2,2,2],[0,2]]){
  const run=fixture(xs),before=structuredClone(run);for(const frame of run.frames)frame.states[1].speed=xs.every(value=>value===xs[0])?0:10;
  const result=retimeScenarioActorTrajectory(run,'Target');assert.deepEqual(result.frames,run.frames);assert.equal(result.trajectoryRetiming.Target.changedSamples,0);assert.equal(result.trajectoryRetiming.Target.movedControls,0);assert.deepEqual(run.frames.map(frame=>frame.time),before.frames.map(frame=>frame.time));
 }
 const run=fixture(),result=retimeScenarioActorTrajectory(run,'Target',{previous:run});assert(result.frames.every((frame,index)=>frame===run.frames[index]));assert.equal(result.trajectoryRetiming.Target.changedSamples,0);
});

test('dense incompatible keys and invalid clocks fail explicitly instead of losing knots or faking new seconds',()=>{
 const run=fixture([0,1,9,10],[0,1,2,3]);run.trajectoryControlFrames.Target=[0,1,2,3];for(const frame of run.frames)frame.states[1].speed=10/3;const before=structuredClone(run);
 assert.throws(()=>retimeScenarioActorTrajectory(run,'Target'),/每帧均为控制点|控制点过密/);assert.deepEqual(run,before);
 const badClock=structuredClone(run);badClock.frames[1].time=.5;assert.throws(()=>retimeScenarioActorTrajectory(run,'Target',{previous:badClock}),/同一采样时钟/);
 for(const stopDistance of [-1,NaN,.02])assert.throws(()=>retimeScenarioActorTrajectory(run,'Target',{stopDistance}),/停留识别距离/);
 assert.throws(()=>retimeScenarioActorTrajectory(run,'Ego'),/只能编辑/);
});

test('reverse motion retains its sign, forward-facing heading and finite distances after retiming',()=>{
 const {run,previous}=uneven();for(const source of [run,previous])for(const frame of source.frames){const state=frame.states[1];state.position[0]*=-1;state.speed=-10;state.distance*=-1;}
 const result=retimeScenarioActorTrajectory(run,'Target',{previous});assert(result.trajectoryRetiming.Target.after.velocityJump<result.trajectoryRetiming.Target.before.velocityJump);
 for(const frame of result.frames){const state=frame.states[1];assert(state.speed<0);near(state.heading,0);assert(Number.isFinite(state.distance));}
 assert(actor(result,100).distance<0);
});
