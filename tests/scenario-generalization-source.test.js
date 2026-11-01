import test from 'node:test';
import assert from 'node:assert/strict';
import {captureGeneralizationSource} from '../src/domain/scenario-generalization-source.js';
import {generalizationDimensions} from '../src/domain/scenario-generalization.js';
import {readFile} from 'node:fs/promises';

test('edited source capture preserves Action XML and applies root parameter values without mutating inputs',async()=>{
 const xml=await readFile(new URL('../src/web/assets/scenarios/cut-in/scene.xosc',import.meta.url),'utf8'),dimensions=generalizationDimensions(xml).dimensions,root=dimensions.find(d=>d.source==='parameter'),parameters=root?{[root.parameterName]:root.value+1}:{},sourceMap=new Blob(['source map']),input={xml,name:'source.xosc',parameters,catalogs:[],sourceMap},saved=structuredClone(parameters),result=captureGeneralizationSource(input);
 assert.equal(result.format,'actions');assert.equal(result.sourceMap,sourceMap);assert(result.xml.includes('SpeedAction'));if(root)assert.equal(generalizationDimensions(result.xml).dimensions.find(d=>d.id===root.id).value,root.value+1);assert.deepEqual(parameters,saved);assert.equal(input.xml,xml);
});

test('applied trajectory capture uses exact edited timed states and the target map, with real replay dimensions',()=>{
 const run={ego:'Ego',duration:1,adaptation:{mode:'route'},entities:[{name:'Ego',model:'car',category:'car',center:[0,0,1],dimensions:{length:4,width:2,height:2}}],bindings:[{key:'head',id:'signal-1',roadId:'r',source:'timing'}],signalTimings:{head:{delay:0,phases:[{state:'red',duration:.5,period:1},{state:'green',duration:.5,period:1}]}},frames:[{time:0,states:[{name:'Ego',position:[12,3,-5],speed:5,heading:.2,visible:true}]},{time:1,states:[{name:'Ego',position:[16,3,-7],speed:5,heading:.4,visible:true}]}]},targetMap={name:'edited.xodr'},before=structuredClone(run),result=captureGeneralizationSource({xml:'source',name:'original.xosc',run,targetMap,replayEdited:true});
 assert.equal(result.sourceMap,targetMap);assert.equal(result.format,'replay');assert(result.xml.includes('x="16.000000" y="7.000000" z="3.000000"'));assert(result.xml.includes('FollowTrajectoryAction'));assert(result.xml.includes('TrafficSignalStateAction name="signal-1" state="on;off;off"'));assert(result.xml.includes('state="off;off;on"'));assert(generalizationDimensions(result.xml).dimensions.some(d=>d.label.includes('时间缩放比例')));assert.deepEqual(run,before);assert.deepEqual(result.parameters,{});assert.deepEqual(result.catalogs,[]);assert.throws(()=>captureGeneralizationSource({xml:'source',name:'original.xosc',replayEdited:true,targetMap}));
});
