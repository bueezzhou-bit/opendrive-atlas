import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createRoad} from '../src/domain/viewer-design.js';
import {readMapStream} from '../src/domain/viewer-map.js';
import {buildRouteGraph,snapRoutePoint,planRoute} from '../src/domain/viewer-route.js';
import {furnitureKind} from '../src/domain/road-furniture.js';
import {resolveTrafficSign} from '../src/domain/traffic-signs.js';
import {isSpeedCancellation} from '../src/domain/route-speed.js';

async function worker(){
 const source=await readFile(new URL('../src/web/viewer-route-worker.js',import.meta.url),'utf8'),messages=[];
 const context={self:{},postMessage:value=>messages.push(structuredClone(value)),readMapStream,buildRouteGraph,snapRoutePoint,planRoute,furnitureKind,resolveTrafficSign,isSpeedCancellation,TextDecoderStream};
 vm.runInNewContext(source.replace(/^import .*;\r?$/gm,''),context);
 let xml=createRoad('<OpenDRIVE><header revMajor="1" revMinor="6"/></OpenDRIVE>',[{x:0,y:0,z:8},{x:140,y:0,z:8}],{type:'town',shoulder:0,curb:0,median:0,sections:[{s:0,left:1,right:2,width:3.5,endWidth:3.5,mark:'broken'}]}).xml;
 await context.self.onmessage({data:{action:'load',file:new File([xml],'edit.xodr')}});assert.equal(messages.at(-1).type,'ready');
 return async data=>{await context.self.onmessage({data});return messages.at(-1);};
}

test('route control snap and plan replies retain request identity and legal lane provenance',async()=>{
 const send=await worker(),a=await send({action:'snap',requestId:101,roadId:'drawn_1',position:[10,8,1.75]}),b=await send({action:'snap',requestId:102,roadId:'drawn_1',position:[120,8,1.75]});
 assert.equal(a.requestId,101);assert.equal(b.requestId,102);assert.equal(a.point.laneId,-1);assert(Math.abs(a.point.position[1]-8)<1e-8);
 const route=await send({action:'plan',requestId:103,stops:[a.point,b.point]});assert.equal(route.requestId,103);assert.equal(route.type,'route');assert(route.route.distance>109&&route.route.distance<111);assert(route.route.waypoints.every(point=>point.position[1]===8));
 const before=structuredClone(route.route),moved=await send({action:'snap',requestId:104,roadId:'drawn_1',position:[100,8,1.75]}),edited=await send({action:'plan',requestId:105,stops:[a.point,moved.point]});
 assert(edited.route.distance<route.route.distance-19);assert.deepEqual(route.route,before);
});

test('failed edits echo their own request and do not damage the loaded route graph',async()=>{
 const send=await worker(),a=(await send({action:'snap',requestId:1,roadId:'drawn_1',position:[10,8,1.75]})).point,b=(await send({action:'snap',requestId:2,roadId:'drawn_1',position:[120,8,1.75]})).point;
 const invalid=await send({action:'snap',requestId:3,roadId:'missing',position:[0,0,0]});assert.equal(invalid.type,'error');assert.equal(invalid.requestId,3);
 const failed=await send({action:'plan',requestId:4,stops:[b,a]});assert.equal(failed.type,'error');assert.equal(failed.requestId,4);assert.match(failed.message,/无可行路线/);
 const next=await send({action:'plan',requestId:5,stops:[a,b]});assert.equal(next.type,'route');assert.equal(next.requestId,5);
});
