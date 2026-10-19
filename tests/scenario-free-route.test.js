import test from 'node:test';
import assert from 'node:assert/strict';
import {parseXml} from '../src/domain/xml-lite.js';
import {parseViewerRoad,surfacePoint} from '../src/domain/viewer-map.js';
import {adaptScenario} from '../src/domain/scenario-adapt.js';

function road(id){
 return parseViewerRoad(parseXml(`<road id="${id}" length="100" junction="-1" rule="RHT"><planView><geometry s="0" x="0" y="0" hdg="0" length="100"><line/></geometry></planView><elevationProfile><elevation s="0" a="8" b="0" c="0" d="0"/></elevationProfile><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes></road>`));
}
function fixture(){
 const source=road('source'),target=road('target'),dense=[];let distance=0;
 for(let s=0;s<=100;s++){const position=surfacePoint(target,s,-1.75);position[2]+=4*Math.sin(s*Math.PI/100);if(dense.length)distance+=Math.hypot(...position.map((value,index)=>value-dense.at(-1).position[index]));dense.push({position,distance,s,roadId:target.id,laneId:-1,section:0,bank:0});}
 const state=(name,s)=>({name,position:surfacePoint(source,s,-1.75),heading:0,referenceHeading:0,speed:10,visible:true,steer:0,wheel:0,sourceRoadId:source.id,sourceS:s,sourceT:-1.75,sourceLaneId:-1});
 const raw={duration:2,entities:[{name:'Ego',category:'car',model:'car'},{name:'NPC',category:'car',model:'car',dimensions:{width:1.8,length:4.5,height:1.5}}],frames:[0,1,2].map(time=>({time,signals:{one:time?'red':'green'},states:[state('Ego',10+10*time),state('NPC',15+10*time)]}))};
 return {source,target,route:{distance,dense,segments:[{roadId:target.id,laneId:-1,from:0,to:100}],geometryEdited:true,provenanceMode:'reference-only'},raw};
}

test('free route mapping never feeds reference-only stations back into exact lane fitting',()=>{
 const {source,target,route,raw}=fixture(),sourceBefore=structuredClone(raw),routeBefore=structuredClone(route);
 const relative=adaptScenario(raw,route),result=adaptScenario(raw,route,{sourceRoads:[source],targetRoads:[target]});
 assert.deepEqual(result.frames,relative.frames);assert.deepEqual(raw,sourceBefore);assert.deepEqual(route,routeBefore);
 assert.deepEqual(result.frames.map(frame=>[frame.time,frame.signals]),raw.frames.map(frame=>[frame.time,frame.signals]));
 assert.equal(result.adaptation.roadFit.skipped,'reference-only-route');assert.equal(result.adaptation.roadFit.fitted.length,0);assert.equal(result.adaptation.roadFit.unresolved[0].actor,'NPC');
 assert(result.diagnostics.some(message=>message.includes('保留沿新路线的相对映射')&&message.includes('未进行精确车道适配')));
 assert(result.frames.at(-1).states.find(state=>state.name==='NPC').position[2]>3.5);
});

test('the free-route guard requires both markers and does not change rigid mapping',()=>{
 const {source,target,route,raw}=fixture(),options={sourceRoads:[source],targetRoads:[target]};
 for(const markers of [{geometryEdited:false,provenanceMode:'reference-only'},{geometryEdited:true,provenanceMode:'lane-center'}]){
  const exact=adaptScenario(raw,{...route,...markers},options);assert.equal(exact.adaptation.roadFit.skipped,undefined);assert.equal(exact.adaptation.roadFit.fitted[0].actor,'NPC');
 }
 assert.deepEqual(adaptScenario(raw,route,{...options,mode:'rigid'}),adaptScenario(raw,route,{mode:'rigid'}));
});

test('relative adaptation retains verified adjacent-road surface identities independently of provenance',()=>{
 const {route,raw}=fixture();for(const point of route.dense)point.surfaceRoads=['verified-deck'];
 const result=adaptScenario(raw,route);
 for(const frame of result.frames)for(const state of frame.states){assert.equal(state.roadId,'target');assert.deepEqual(state.surfaceRoads,['verified-deck']);assert.equal(state.position[1],8);}
});
