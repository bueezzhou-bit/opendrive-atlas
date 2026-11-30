import test from 'node:test';
import assert from 'node:assert/strict';
import {exportAdaptedScenario,simplifyTimedStates} from '../src/domain/scenario-export.js';
import {parseXml,descendants} from '../src/domain/xml-lite.js';

const radians=degrees=>degrees*Math.PI/180;
const straight=()=>[0,1,2].map(time=>({name:'Ego',time,position:[10*time,0,0],heading:0,pitch:0,roll:0,speed:10,visible:true}));
function runFor(states){return {duration:2,adaptation:{mode:'route'},entities:[{name:'Ego',model:'car',category:'car',dimensions:{length:4,width:2,height:1.5},center:[0,0,.75]}],frames:states.map(({time,...state})=>({time,states:[state]}))};}
const vertices=(run,options)=>descendants(parseXml(exportAdaptedScenario(run,'map.xodr',options)),'Vertex');

test('default replay export retains transient pitch and roll along a straight path',()=>{
 const states=straight();states[1].pitch=.3;states[1].roll=.2;const before=structuredClone(states),exported=vertices(runFor(states));
 assert.deepEqual(simplifyTimedStates(states),states);assert.equal(exported.length,3);
 const middle=exported.find(v=>Number(v.attributes.time)===1),pose=descendants(middle,'WorldPosition')[0];
 assert.equal(Number(pose.attributes.p),.3);assert.equal(Number(pose.attributes.r),.2);assert.deepEqual(states,before);
});

test('pitch and roll each independently retain required orientation knots',()=>{
 for(const key of ['pitch','roll']){const states=straight();states[1][key]=.2;assert.equal(simplifyTimedStates(states).length,3,key);}
});

test('orientation simplification uses shortest arcs across plus and minus pi',()=>{
 for(const key of ['pitch','roll']){
  const linear=straight();[linear[0][key],linear[1][key],linear[2][key]]=[radians(179),Math.PI,radians(-179)];
  assert.equal(simplifyTimedStates(linear).length,2,key+' linear wrapped rotation');
  const transient=structuredClone(linear);transient[1][key]=radians(170);
  assert.equal(simplifyTimedStates(transient).length,3,key+' wrapped transient');
 }
});

test('existing angle and position error thresholds retain their original values',()=>{
 for(const key of ['heading','pitch','roll']){
  const below=straight();below[1][key]=.009;assert.equal(simplifyTimedStates(below).length,2,key+' below angle threshold');
  const above=straight();above[1][key]=.011;assert.equal(simplifyTimedStates(above).length,3,key+' above angle threshold');
 }
 const below=straight();below[1].position[1]=.019;assert.equal(simplifyTimedStates(below).length,2);
 const above=straight();above[1].position[1]=.021;assert.equal(simplifyTimedStates(above).length,3);
});

test('flat straight motion stays sparse and dense export still preserves every input sample',()=>{
 const states=Array.from({length:101},(_,i)=>({name:'Ego',time:i*.02,position:[i*.2,0,0],heading:0,speed:10,visible:true})),run=runFor(states);
 assert.equal(simplifyTimedStates(states).length,2);assert.equal(vertices(run).length,2);
 assert.equal(vertices(run,{preserveSamples:true}).length,states.length);
});

test('precision archives can tighten position simplification without changing the default',()=>{
 const states=straight();states[1].position[1]=.001;const run=runFor(states),before=structuredClone(run);
 assert.equal(vertices(run).length,2);
 assert.equal(vertices(run,{positionToleranceM:.0001}).length,3);
 assert.deepEqual(run,before);
 for(const tolerance of [0,-1,NaN,Infinity])assert.throws(()=>vertices(run,{positionToleranceM:tolerance}),RangeError);
});
