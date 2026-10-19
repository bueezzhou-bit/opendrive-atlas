import test from 'node:test';
import assert from 'node:assert/strict';
import {furnitureAssetKind,furnitureAssetPlacements} from '../src/domain/furniture-assets.js';
test('traffic assets preserve source dimensions, installation offset and explicit sign meaning',()=>{
 const light={name:'TrafficLight',kind:'signal',p:[10,100,20],groundY:103,zOffset:3,height:1.2,width:.4,hOffset:0,heading:1};
 assert.deepEqual(furnitureAssetPlacements(light)[0],{p:[10,106.6,20],s:[.4,1.2,.4],height:1.2,r:1});
 assert.equal(furnitureAssetPlacements(light,false)[0].p[1],103.6);
 assert.equal(furnitureAssetKind({kind:'signal',dynamic:'no',name:'Stop',country:'US'}),'stopSigns');
 assert.equal(furnitureAssetKind({kind:'signal',dynamic:'no',name:'Stop',country:'CN'}),'signs');
 assert.equal(furnitureAssetKind({kind:'signal',dynamic:'yes',type:'999'}),null);
 assert.deepEqual(furnitureAssetPlacements({type:'unknown',p:[0,0,0],length:400}),[]);
});
test('guardrail segments follow both ground endpoints with vertical supports',()=>{
 const source={name:'guardrail',p:[0,20,0],groundY:30,zOffset:.1,height:1,width:.3,end:{p:[6,24,0],groundY:32,zOffset:.1}};
 const segments=furnitureAssetPlacements(source);assert.equal(segments.length,2);
 const transform=(m,x,y,z)=>[0,1,2].map(i=>m[i]*x+m[4+i]*y+m[8+i]*z+m[12+i]);
 assert.deepEqual(transform(segments[0].matrix,-.5,-.5,0),[0,30.1,0]);
 const end=transform(segments[1].matrix,.5,-.5,0);assert.ok(Math.abs(end[1]-32.1)<1e-10);assert.equal(end[0],6);
 assert.deepEqual(segments[0].matrix.slice(4,7),[0,1,0]);
 assert.deepEqual(furnitureAssetPlacements({...source,end:undefined,length:100}),[]);
 assert.deepEqual(furnitureAssetPlacements(source,true,1),[]);
});

test('supports and cones preserve source size and placement without guessing signal codes',()=>{
 const pole={name:'TrafficLightPole',p:[1,2,3],height:8,radius:.15,zOffset:1,heading:.4};
 assert.equal(furnitureAssetKind(pole),'poles');
 assert.deepEqual(furnitureAssetPlacements(pole)[0],{p:[1,7,3],s:[.3,8,.3],height:8,r:.4});
 assert.equal(furnitureAssetKind({type:'traffic_cone'}),'cones');
 assert.equal(furnitureAssetKind({type:'999',kind:'signal',dynamic:'yes'}),null);
 const cone={type:'traffic_cone',p:[0,0,0],height:.8,width:.5,length:.5};
 assert.deepEqual(furnitureAssetPlacements(cone)[0].s,[.5,.8,.5]);
});


test('sign face dimensions follow XODR independently of the stock panel aspect ratio',()=>{
 for(const name of ['TrafficSign','Stop']){
  const source={kind:'signal',dynamic:'no',name,country:'US',p:[10,20,30],groundY:22,zOffset:5,width:'2.4',height:'1.5',heading:.7};
  const item=furnitureAssetPlacements(source)[0];
  assert.deepEqual(item,{p:[10,27.75,30],s:[.06,1.5,2.4],r:.7});
  assert.equal(item.p[1]-item.s[1]/2,27);
  assert.equal(furnitureAssetPlacements(source,false)[0].p[1],25.75);
  assert.deepEqual(furnitureAssetPlacements({...source,name:'TrafficSign',kind:'object',length:'.12'})[0].s,[.12,1.5,2.4]);
 }
 const fallback=furnitureAssetPlacements({name:'TrafficSign',p:[0,0,0],width:0,height:'invalid',length:-2})[0];
 assert.deepEqual(fallback.s,[.06,1,.8]);
});

