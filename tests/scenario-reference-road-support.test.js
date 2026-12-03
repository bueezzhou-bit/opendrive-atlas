import test from 'node:test';
import assert from 'node:assert/strict';
import {referenceRoadSupport,compareReferenceRoadSupport} from '../src/domain/scenario-reference-road-support.js';
const roads=new Map([['1',{length:100,offsets:[],sections:[{s:0,lanes:[{id:-1,type:'driving',widths:[{sOffset:0,a:3.5,b:0,c:0,d:0}]}]}]}]]),run=t=>({entities:[{name:'Ego',category:'car'}],frames:[{time:1,states:[{name:'Ego',visible:true,speed:5,sourceRoadId:'1',sourceS:30,sourceT:t}]}]});
test('new unsupported moving references are rejected without confusing intentional historical road departures',()=>{const road=referenceRoadSupport(run(-1.75),roads),outside=referenceRoadSupport(run(5),roads);assert.equal(road.unsupported,0);assert.equal(outside.unsupported,1);assert(!compareReferenceRoadSupport(road,outside).passed);assert(compareReferenceRoadSupport(outside,outside).passed);});
