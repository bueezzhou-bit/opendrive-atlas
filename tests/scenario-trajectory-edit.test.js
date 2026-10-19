import test from 'node:test';
import assert from 'node:assert/strict';
import {controlsForScenarioActor,applyScenarioActorControls,editableScenarioActors,translateScenarioControls,smoothScenarioActorControls,redrawScenarioActorSegment} from '../src/domain/scenario-trajectory-edit.js';
import {exportAdaptedScenario} from '../src/domain/scenario-export.js';

const entity=name=>({name,category:'car',model:name,dimensions:{length:4.5,width:1.8,height:1.5}});
const state=(name,position,extra={})=>({name,position,heading:0,speed:2,visible:true,pitch:0,roll:0,...extra});
function scenario(times=[0,.25,1,2]){
 return {ego:'Ego',duration:times.at(-1),entities:[entity('Ego'),entity('Target'),{...entity('Ref'),referenceOnly:true},{...entity('Landmark'),category:'landmark'}],adaptation:{mode:'route'},bindings:[{key:'light',id:'light',source:'green'}],signalProgram:{signals:[],controllers:[]},egoLocalRoute:{globalRouteUnchanged:true,waypoints:[{position:[0,0,0]}]},frames:times.map(time=>({time,signals:{light:'green'},states:[state('Ego',[time,0,0]),state('Target',[time*2,1,0],{distance:time*2}),state('Ref',[0,0,0]),state('Landmark',[0,0,0])]}))};
}
const near=(a,b,tolerance=1e-9)=>assert(Math.abs(a-b)<tolerance,`${a} != ${b}`);
const target=run=>run.frames.map(f=>f.states.find(s=>s.name==='Target'));

test('editable actor eligibility, complete boundary coverage and explicit excess-boundary rejection',()=>{
 const run=scenario();assert.deepEqual(editableScenarioActors(run).map(e=>e.name),['Target']);
 for(const name of ['Ego','Ref','Landmark','Missing'])assert.throws(()=>controlsForScenarioActor(run,name),/只能编辑/);
 const many=scenario(Array.from({length:100},(_,i)=>i/10));
 for(const [i,s]of target(many).entries())s.visible=i%2===0;
 assert.throws(()=>controlsForScenarioActor(many,'Target'),/100 个必要边界点/);
 const ordinary=scenario(Array.from({length:4000},(_,i)=>i/20)),controls=controlsForScenarioActor(ordinary,'Target');
 assert(controls.length<=65);assert.equal(controls[0].frameIndex,0);assert.equal(controls.at(-1).frameIndex,3999);
});

test('timed displacement uses actual uneven intervals and preserves Ego, signals, input and export timing',()=>{
 const run=scenario(),before=structuredClone(run),controls=controlsForScenarioActor(run,'Target',{maxControls:2});
 controls.at(-1).position[2]=4;
 const edited=applyScenarioActorControls(run,'Target',controls),states=target(edited);
 near(states[1].position[2],4*(.125**2)*(3-2*.125));near(states[2].position[2],2);assert.deepEqual(states.at(-1).position,[4,1,4]);
 assert.deepEqual(run,before);assert.deepEqual(edited.frames.map(f=>f.time),before.frames.map(f=>f.time));
 for(const key of ['entities','egoLocalRoute','bindings','signalProgram','adaptation'])assert.strictEqual(edited[key],run[key]);
 for(let i=0;i<run.frames.length;i++){assert.strictEqual(edited.frames[i].signals,run.frames[i].signals);assert.strictEqual(edited.frames[i].states[0],run.frames[i].states[0]);assert.strictEqual(edited.frames[i].states[2],run.frames[i].states[2]);}
 assert(states.every(s=>Number.isFinite(s.speed)&&s.speed>0&&s.heading<0&&s.position[1]===1));
 near(states[0].speed,Math.hypot(2,(states[1].position[2]-states[0].position[2])/.25));
 near(states.at(-1).distance,states.slice(1).reduce((sum,s,i)=>sum+Math.hypot(...s.position.map((v,k)=>v-states[i].position[k])),0));
 const xml=exportAdaptedScenario(edited,'target.xodr');assert(xml.includes('y="-4.000000"'));assert(xml.includes('time="2.000000"'));assert(xml.includes('entityRef="Ego"'));
});

test('stationary no-op and constant translation preserve motion instead of fabricating speed or yaw',()=>{
 const run=scenario([0,.1,.8,2]);for(const s of target(run)){s.position=[3,1,-2];s.speed=0;s.heading=.7;s.distance=12;}
 const controls=controlsForScenarioActor(run,'Target'),unchanged=applyScenarioActorControls(run,'Target',controls);
 assert.deepEqual(unchanged,run);assert(unchanged.frames.every((f,i)=>f===run.frames[i]));
 for(const c of controls){c.position[0]+=5;c.position[2]-=3;}
 const translated=applyScenarioActorControls(run,'Target',controls);
 for(const s of target(translated)){assert.deepEqual(s.position,[8,1,-5]);assert.equal(s.speed,0);assert.equal(s.heading,.7);assert.equal(s.distance,12);}
});

test('reverse motion retains negative speed, forward-facing heading and signed travelled distance',()=>{
 const run=scenario([0,.2,.9,2]);for(const [i,s]of target(run).entries()){s.position=[-run.frames[i].time*2,1,0];s.speed=-2;s.distance=-run.frames[i].time*2;}
 const controls=controlsForScenarioActor(run,'Target',{maxControls:2});controls.at(-1).position[0]=-8;
 const edited=target(applyScenarioActorControls(run,'Target',controls));
 assert(edited.every(s=>s.speed<0));assert(edited.every(s=>Math.abs(s.heading)<1e-9));assert.equal(edited.at(-1).distance,-8);near(edited[0].distance,0);
});

test('teleports, missing states and visibility boundaries cannot spread displacement or derivative motion',()=>{
 const run=scenario([0,1,2,3,4,5,6,7,8]);
 target(run)[2].jump=true;target(run)[2].position=[100,1,0];target(run)[3].position=[102,1,0];
 run.frames[4].states=run.frames[4].states.filter(s=>s.name!=='Target');
 for(const i of [5,6])run.frames[i].states.find(s=>s.name==='Target').visible=false;
 const controls=controlsForScenarioActor(run,'Target'),boundaryFrames=controls.map(c=>c.frameIndex);
 for(const i of [0,1,2,3,5,6,7,8])assert(boundaryFrames.includes(i));
 controls.find(c=>c.frameIndex===1).position[2]=3;
 const edited=applyScenarioActorControls(run,'Target',controls);
 assert.equal(edited.frames[1].states.find(s=>s.name==='Target').position[2],3);
 for(const i of [2,3,4,5,6,7,8])assert.strictEqual(edited.frames[i],run.frames[i]);
 assert.equal(edited.frames[2].states.find(s=>s.name==='Target').jump,true);
 assert.equal(edited.frames[1].states.find(s=>s.name==='Target').speed,Math.hypot(2,3));
});

test('control validation rejects duplicates, stale runs, wrong actors, bad coordinates and altered timestamps',()=>{
 const run=scenario(),controls=controlsForScenarioActor(run,'Target'),bad=mutate=>{const c=structuredClone(controls);mutate(c);assert.throws(()=>applyScenarioActorControls(run,'Target',c));};
 bad(c=>c[0].position[0]=NaN);bad(c=>c[0].position[1]=Infinity);bad(c=>c[0].time+=.001);bad(c=>c[0].actor='Ego');bad(c=>c[1]=c[0]);bad(c=>c.pop());bad(c=>c[0].frameIndex=100);
 const newer=structuredClone(run);target(newer)[1].position[0]+=.01;assert.throws(()=>applyScenarioActorControls(newer,'Target',controls),/过期/);
 const invalid=structuredClone(run);invalid.frames[1].time=0;assert.throws(()=>controlsForScenarioActor(invalid,'Target'),/严格递增/);
 const overflow=scenario([0,1e-300,2]);const extreme=controlsForScenarioActor(overflow,'Target',{maxControls:3});extreme[0].position[0]=1e100;assert.throws(()=>applyScenarioActorControls(overflow,'Target',extreme),/有限范围/);
 assert.deepEqual(run,scenario());
});

test('single-frame edits preserve isolated state and explicit height edits remain airborne',()=>{
 const run=scenario([0]),controls=controlsForScenarioActor(run,'Target');controls[0].position=[5,2,3];
 const edited=applyScenarioActorControls(run,'Target',controls),s=target(edited)[0];assert.deepEqual(s.position,[5,2,3]);assert.equal(s.airborne,true);assert.equal(s.speed,2);assert.equal(s.heading,0);assert.equal(target(run)[0].airborne,undefined);
});

test('bulk translation moves only selected visible controls and preserves compact timing metadata',()=>{
 const run=scenario([0,1,2,3,4]);target(run)[2].visible=false;const controls=controlsForScenarioActor(run,'Target'),before=structuredClone(controls);
 const moved=translateScenarioControls(controls,[0,0,1,2],{x:3,z:-4});
 for(const [index,point]of moved.entries()){
  const selected=[0,1,2].includes(index)&&controls[index].visible;assert.deepEqual(point.position,selected?[before[index].position[0]+3,before[index].position[1],before[index].position[2]-4]:before[index].position);
  for(const key of ['frameIndex','time','actor','revision','segment','visible','maxControls'])assert.equal(point[key],before[index][key]);
 }
 assert.deepEqual(controls,before);assert.throws(()=>translateScenarioControls(controls,[-1],{x:1}),/选择无效/);assert.throws(()=>translateScenarioControls(controls,[0],{x:Infinity}),/无效/);
});

test('smoothing changes dense samples between sparse controls while preserving selection endpoints and uneven times',()=>{
 const run=scenario([0,.1,.5,.75,1]),source=structuredClone(run),zigzag=[0,5,-4,5,0];for(const [index,state]of target(run).entries()){state.position[2]=zigzag[index];state.position[1]=1+index/10;}
 const original=structuredClone(run),controls=controlsForScenarioActor(run,'Target',{maxControls:2}),edit=smoothScenarioActorControls(run,'Target',controls,[0,1],{iterations:1,strength:.5}),edited=applyScenarioActorControls(run,'Target',edit.controls,{replacements:edit.replacements});
 assert.deepEqual(edit.controls,controls);assert.deepEqual(target(edited)[0].position,target(run)[0].position);assert.deepEqual(target(edited).at(-1).position,target(run).at(-1).position);
 near(target(edited)[1].position[2],2.1);near(target(edited)[2].position[2],.5);assert.deepEqual(edited.frames.map(frame=>frame.time),run.frames.map(frame=>frame.time));
 for(let index=0;index<run.frames.length;index++){assert.equal(target(edited)[index].position[1],target(run)[index].position[1]);assert.strictEqual(edited.frames[index].states[0],run.frames[index].states[0]);}
 assert.deepEqual(run,original);assert.strictEqual(edited.egoLocalRoute,run.egoLocalRoute);assert.deepEqual(source.frames.map(frame=>frame.time),edited.frames.map(frame=>frame.time));
 const restricted=scenario([0,1,2,3,4]);for(const [index,state]of target(restricted).entries())state.position[2]=[9,0,8,0,7][index];const keys=controlsForScenarioActor(restricted,'Target'),range=smoothScenarioActorControls(restricted,'Target',keys,[1,2,3],{iterations:1,strength:1}),result=target(applyScenarioActorControls(restricted,'Target',range.controls,{replacements:range.replacements}));
 assert.deepEqual(result.map(state=>state.position[2]),[9,0,0,0,7]);
});

test('redraw replaces the absolute planar path and endpoints at original times without retaining source wiggles',()=>{
 const run=scenario([0,.1,.4,1]);for(const [index,state]of target(run).entries()){state.position[2]=[8,-5,11,4][index];state.position[1]=1+index/5;}
 const before=structuredClone(run),controls=controlsForScenarioActor(run,'Target',{maxControls:2}),edit=redrawScenarioActorSegment(run,'Target',controls,0,[[100,99,20],[110,-20,20]]),edited=applyScenarioActorControls(run,'Target',edit.controls,{replacements:edit.replacements}),states=target(edited);
 assert.deepEqual(states.map(state=>state.position),[[100,1,20],[101,1.2,20],[104,1.4,20],[110,1.6,20]]);assert.deepEqual(edited.frames.map(frame=>frame.time),[0,.1,.4,1]);assert.deepEqual(run,before);
 for(const key of ['entities','egoLocalRoute','bindings','signalProgram','adaptation'])assert.strictEqual(edited[key],run[key]);for(let index=0;index<run.frames.length;index++)for(const actorIndex of [0,2,3])assert.strictEqual(edited.frames[index].states[actorIndex],run.frames[index].states[actorIndex]);
 assert(states.every(state=>Number.isFinite(state.speed)&&Math.abs(state.heading)<1e-9));
 const translated=translateScenarioControls(edit.controls,[0,1],{x:5,z:-2}),again=target(applyScenarioActorControls(run,'Target',translated,{replacements:edit.replacements}));assert.deepEqual(again.map(state=>state.position[0]),[105,106,109,115]);assert(again.every(state=>state.position[2]===18));
});

test('smoothing and redraw never cross jump, visibility or missing-state boundaries',()=>{
 const run=scenario([0,1,2,3,4,5,6,7,8,9]);target(run)[1].position[2]=6;target(run)[3].jump=true;for(const index of [5,6])target(run)[index].visible=false;run.frames[7].states=run.frames[7].states.filter(state=>state.name!=='Target');
 const controls=controlsForScenarioActor(run,'Target'),smooth=smoothScenarioActorControls(run,'Target',controls,controls.map((point,index)=>index),{iterations:1,strength:1}),edited=applyScenarioActorControls(run,'Target',smooth.controls,{replacements:smooth.replacements});
 assert.equal(target(edited)[1].position[2],0);for(const index of [3,4,5,6,7,8,9])assert.strictEqual(edited.frames[index],run.frames[index]);
 const redraw=redrawScenarioActorSegment(run,'Target',controls,0,[[10,0,3],[12,0,3]]),replaced=applyScenarioActorControls(run,'Target',redraw.controls,{replacements:redraw.replacements});for(const index of [3,4,5,6,7,8,9])assert.strictEqual(replaced.frames[index],run.frames[index]);
 assert.equal(replaced.frames[3].states.find(state=>state.name==='Target').jump,true);assert.throws(()=>redrawScenarioActorSegment(run,'Target',controls,2,[[0,0,0],[1,0,0]]),/可见连续段/);assert.throws(()=>redrawScenarioActorSegment(run,'Target',controls,3,[[0,0,0],[1,0,0]]),/可见连续段/);
});

test('replacement validation rejects stale actors, altered heights, bad segments and invalid polylines',()=>{
 const run=scenario([0,.2,1,2]),controls=controlsForScenarioActor(run,'Target'),edit=redrawScenarioActorSegment(run,'Target',controls,0,[[5,0,2],[9,0,2]]);
 for(const mutate of [value=>value[0].actor='Ego',value=>value[0].positions[1][1]+=1,value=>value[0].startFrameIndex++,value=>value.push(value[0]),value=>value[0].positions.pop()]){const replacements=structuredClone(edit.replacements);mutate(replacements);assert.throws(()=>applyScenarioActorControls(run,'Target',edit.controls,{replacements}));}
 assert.throws(()=>redrawScenarioActorSegment(run,'Target',controls,0,[[1,0,1]]),/2 至 65/);assert.throws(()=>redrawScenarioActorSegment(run,'Target',controls,0,[[1,0,1],[1,0,1]]),/全部重合/);assert.throws(()=>smoothScenarioActorControls(run,'Target',controls,[0]),/至少两个/);
 const newer=structuredClone(run);target(newer)[1].position[0]+=1;assert.throws(()=>applyScenarioActorControls(newer,'Target',edit.controls,{replacements:edit.replacements}),/过期/);
});
