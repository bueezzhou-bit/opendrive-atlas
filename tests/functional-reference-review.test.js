import test from 'node:test';
import assert from 'node:assert/strict';
import {referencePose,referenceHeadingErrors} from '../src/domain/functional-reference-motion.js';
import {reviewFunctionalReference} from '../src/domain/functional-template-review.js';
const p=(x,y,h=0)=>({x,y,z:0,h});
test('reference parking curves follow body tangents while reverse retains body orientation',()=>{
 for(const backwards of [false,true]){
  const knots=backwards?[[0,p(0,0,Math.PI/2)],[10,p(0,-6,Math.PI/2)]]:[[0,p(0,0)],[10,p(8,5,Math.PI/2)]];
  for(let t=.5;t<9.5;t+=.5){const a=referencePose(knots,t,{reverse:()=>backwards}),b=referencePose(knots,t+.001,{reverse:()=>backwards});const angle=Math.atan2(b.y-a.y,b.x-a.x)-a.h;assert(Math.abs(Math.atan2(Math.sin(angle-(backwards?Math.PI:0)),Math.cos(angle-(backwards?Math.PI:0))))<.01);}
 }
});
test('reference holds do not rotate or drift and endpoint positions remain authored',()=>{
 const a=p(8,-6,1.2),knots=[[0,p(0,0)],[5,a],[12,a],[20,p(15,-12)]];
 assert.deepEqual(referencePose(knots,7),a);assert.deepEqual(referencePose(knots,30),p(15,-12));
});
test('heading audit detects sideways sliding without confusing reverse travel',()=>{
 const frame=(time,x,y,heading,gear)=>({time,states:[{name:'Ego',position:[x,0,-y],heading}],ruleStates:{RuleState_gear:gear}});
 assert.equal(referenceHeadingErrors({frames:[frame(0,0,0,0),frame(1,0,1,0)]}).length,1);
 assert.equal(referenceHeadingErrors({frames:[frame(0,0,0,0,'reverse'),frame(1,-1,0,0,'reverse')]}).length,0);
});
test('local light input is not accepted when the native lamp was already on before the event',()=>{
 const frames=[0,2,7,8].map(time=>({time,ruleStates:{},states:[{name:'Ego',speed:0,heading:0,position:[0,0,0],lights:{lowBeam:{mode:1,emitting:true}}}]}));
 const result=reviewFunctionalReference({plan:{matrixCase:{mode:'state-stop',state:{key:'light',changed:'lowBeam'}}},run:{frames}});
 assert.equal(result.find(c=>c.name==='light-input-and-native-change-agree').pass,false);
});
