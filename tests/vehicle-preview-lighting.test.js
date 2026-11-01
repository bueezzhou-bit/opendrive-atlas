import test from 'node:test';
import assert from 'node:assert/strict';
import {previewVehicleLighting,futureScenarioHeading,futureRouteHeading,isPreviewCar} from '../src/domain/vehicle-preview-lighting.js';
const state={visible:true,speed:8,heading:0};
test('vehicle headlight display follows night and explicit state without changing source data',()=>{
 const source=structuredClone(state);assert.equal(previewVehicleLighting({state,mode:'day'}).headlights,false);assert.equal(previewVehicleLighting({state,mode:'night'}).headlights,true);
 assert.equal(previewVehicleLighting({state:{...state,vehicleLights:{headlights:false}},mode:'night'}).headlights,false);assert.equal(previewVehicleLighting({state:{...state,visible:false},mode:'night'}).headlights,false);assert.deepEqual(state,source);
 for(const kind of ['sedan','suv','bus','truck'])assert(isPreviewCar(kind));for(const kind of ['pedestrian','bicycle','obstacle'])assert(!isPreviewCar(kind));
});
test('turn inference uses left/right heading, hysteresis, slow/end guards and deterministic scene time',()=>{
 assert.equal(previewVehicleLighting({state,futureHeading:.3}).indicator,'left');assert.equal(previewVehicleLighting({state,futureHeading:-.3}).indicator,'right');
 assert.equal(previewVehicleLighting({state,futureHeading:.08,previousIndicator:'left'}).indicator,'left');assert.equal(previewVehicleLighting({state,futureHeading:.02,previousIndicator:'left'}).indicator,'off');
 for(const input of [{state:{...state,speed:.2}},{state:{...state,speed:-8}},{state,ended:true}])assert.equal(previewVehicleLighting({...input,futureHeading:.4}).indicator,'off');
 const input={state,futureHeading:.4};assert(previewVehicleLighting({...input,time:.1}).blinkOn);assert(!previewVehicleLighting({...input,time:.5}).blinkOn);assert.deepEqual(previewVehicleLighting({...input,time:.1}),previewVehicleLighting({...input,time:.9}));
 assert.equal(previewVehicleLighting({state:{...state,vehicleLights:{indicator:'right'}},futureHeading:.4}).indicator,'right');
});
test('future actor direction rejects hidden, jump and teleport boundaries and does not mutate frames',()=>{
 const frames=[0,.5,1,1.5].map(time=>({time,states:[{name:'Ego',visible:true,speed:4,heading:time*.2,position:[time*4,0,0]}]})),saved=structuredClone(frames);
 assert(Math.abs(futureScenarioHeading(frames,'Ego',.1)-.26)<1e-8);assert.equal(futureScenarioHeading(frames,'Ego',1.4),null);assert.deepEqual(frames,saved);
 for(const change of [{visible:false},{jump:true},{position:[100,0,0]}]){const broken=structuredClone(frames);Object.assign(broken[1].states[0],change);assert.equal(futureScenarioHeading(broken,'Ego',.1),null);}
});
test('route look-ahead predicts world X/-Z turns and stops at the route boundary',()=>{
 const left=[{distance:0,position:[0,0,0]},{distance:5,position:[5,0,0]},{distance:10,position:[5,0,-5]}],right=left.map(point=>({...point,position:[point.position[0],0,-point.position[2]]}));
 assert(futureRouteHeading(left,2,5)>0);assert(futureRouteHeading(right,2,5)<0);assert.equal(futureRouteHeading(left,9.8,5),null);assert.equal(futureRouteHeading(left,2,.2),null);
});
