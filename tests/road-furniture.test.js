import test from 'node:test';
import assert from 'node:assert/strict';
import {furnitureKind,furnitureOmission,repeatFurniture,outlineFurniture} from '../src/domain/road-furniture.js';

test('unknown and unresolved facilities never produce obstructing placeholder solids',()=>{
  for(const o of [{type:'text',length:200},{kind:'signal',dynamic:'yes',type:'999'},{type:'barrier',length:200},{type:'guardrail',length:200},{type:'pole',renderRepeat:{unsupported:true,placements:[]}}])assert.ok(furnitureOmission(o));
  for(const o of [{name:'TrafficLight'},{name:'TrafficSign'},{name:'Pole'},{type:'barrier',end:{}},{type:'guardrail',length:3}])assert.equal(furnitureOmission(o),'');
});

test('source semantic labels resolve without guessing numeric signal codes or dynamic state',()=>{
  assert.equal(furnitureKind({kind:'signal',type:'010',dynamic:'yes'}),'unknown');
  assert.equal(furnitureKind({kind:'signal',name:'TrafficLight',type:'010'}),'light');
  assert.equal(furnitureKind({kind:'signal',name:'TrafficSign',type:'200'}),'sign');
  assert.equal(furnitureKind({kind:'object',type:'obstacle',name:'Pole'}),'pole');
  assert.equal(furnitureKind({type:'barrier',subtype:'guardRail'}),'guardrail');
});
const place=o=>({...o,p:[o.s,0,-o.t],heading:0});
test('discrete repetitions preserve spacing, interpolate offsets and obey budget',()=>{
  const o={type:'pole',height:2,repeats:[{s:2,length:10,distance:3,tStart:1,tEnd:11,zOffsetStart:0,zOffsetEnd:2}]};
  const result=repeatFurniture(o,20,place);
  assert.deepEqual(result.placements.map(p=>p.s),[2,5,8,11]);
  assert.equal(result.placements[1].t,4);assert.equal(result.placements[1].zOffset,.6);
  assert.equal(result.placements[1].height,2);
  assert.equal(repeatFurniture(o,20,place,2).truncated,true);
  assert.equal(repeatFurniture(o,20,place,0).placements.length,0);
});
test('continuous barriers retain the final endpoint and do not extrapolate past road end',()=>{
  const o={type:'barrier',repeats:[{s:2,length:10,distance:0,tStart:1,tEnd:3}]};
  const result=repeatFurniture(o,9,place);
  assert.equal(result.placements.length,3);assert.equal(result.placements.at(-1).end.s,9);
  assert.equal(result.placements.at(-1).end.t,2.4);
  assert.equal(repeatFurniture({...o,type:'tree'},9,place).unsupported,true);
});
test('local barrier centerline uses object heading and relative elevation',()=>{
  const o={p:[10,20,30],heading:Math.PI/2,localOutlines:[[{u:0,v:0,z:0,height:0},{u:5,v:2,z:3,height:0}]]};
  const result=outlineFurniture(o);assert.equal(result.placements.length,1);
  assert.deepEqual(result.placements[0].end.p,[8,23,25]);
  assert.equal(outlineFurniture(o,0).truncated,true);
});
