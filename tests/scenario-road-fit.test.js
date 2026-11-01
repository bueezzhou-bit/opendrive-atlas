import test from 'node:test';
import assert from 'node:assert/strict';
import {parseXml} from '../src/domain/xml-lite.js';
import {parseViewerRoad,surfacePoint} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
import {laneCenter} from '../src/domain/viewer-route.js';
import {adaptScenario} from '../src/domain/scenario-adapt.js';
import {fitScenarioVehicles} from '../src/domain/scenario-road-fit.js';

function road(id,{length=600,curve=0,width=3,same=2,opposite=1,grade=0}={}){
 const lane=(id)=>`<lane id="${id}" type="driving"><width sOffset="0" a="${width}" b="0" c="0" d="0"/></lane>`;
 return parseViewerRoad(parseXml(`<road id="${id}" length="${length}" junction="-1" rule="RHT"><planView><geometry s="0" x="0" y="0" hdg="0" length="${length}">${curve?`<arc curvature="${curve}"/>`:'<line/>'}</geometry></planView><elevationProfile><elevation s="0" a="0" b="${grade}" c="0" d="0"/></elevationProfile><lanes><laneSection s="0"><left>${Array.from({length:opposite},(_,i)=>lane(i+1)).join('')}</left><center><lane id="0" type="none"/></center><right>${Array.from({length:same},(_,i)=>lane(-i-1)).join('')}</right></laneSection></lanes></road>`));
}
function routeFor(target,{from=0,to=target.length}={}){
 const dense=[];let distance=0;
 for(let s=from;s<=to+1e-8;s+=1){const position=laneCenter(target,0,-1,s);if(dense.length)distance+=Math.hypot(...position.map((v,i)=>v-dense.at(-1).position[i]));dense.push({distance,s,position,roadId:target.id,laneId:-1,section:0,bank:0});}
 return {dense,distance,segments:[{roadId:target.id,laneId:-1,from,to}]};
}
function state(source,name,s,laneId,{speed=10,t=null,visible=true,...extra}={}){
 t??=Math.sign(laneId)*(Math.abs(laneId)-.5)*3;
 const heading=pointOnRoad(source,s).heading+(laneId>0?Math.PI:0);
 return {name,sourceRoadId:source.id,sourceS:s,sourceLaneId:laneId,sourceT:t,sourceLaneOffset:0,position:surfacePoint(source,s,t),referenceHeading:heading,heading,speed,visible,steer:0,wheel:0,...extra};
}
function sourceRun(source,npc,{times=[0,1,2,3],category='car'}={}){
 return {duration:times.at(-1),entities:[{name:'Ego',category:'car',model:'car'},{name:'NPC',category,model:category,dimensions:{width:1.8,length:4.5,height:1.5}}],frames:times.map((time,i)=>({time,signals:{one:i%2?'red':'green'},states:[state(source,'Ego',10+time*10,-1),npc(time,i)]}))};
}
const states=(run,name)=>run.frames.map(frame=>frame.states.find(value=>value.name===name));
const gap=(a,b)=>Math.hypot(...a.map((value,index)=>value-b[index]));
const angle=value=>Math.atan2(Math.sin(value),Math.cos(value));

test('source road stations fit far oncoming cars onto curved short target lanes without changing Ego or timing',()=>{
 const source=road('source',{curve:.005,grade:.04}),target=road('target',{length:40,curve:.0125,width:3.6,grade:.02}),route=routeFor(target),raw=sourceRun(source,time=>state(source,'NPC',550-time*80,1,{speed:80})),snapshot=structuredClone(raw),routeSnapshot=structuredClone(route);
 const baseline=adaptScenario(raw,route,{fit:true}),fitted=adaptScenario(raw,route,{fit:true,sourceRoads:[source],targetRoads:[target]});
 assert.deepEqual(raw,snapshot);assert.deepEqual(route,routeSnapshot);assert.deepEqual(states(fitted,'Ego'),states(baseline,'Ego'));assert.deepEqual(fitted.frames.map(frame=>[frame.time,frame.signals]),raw.frames.map(frame=>[frame.time,frame.signals]));
 assert.equal(fitted.adaptation.roadFit.fitted[0].actor,'NPC');assert.equal(fitted.adaptation.roadFit.unresolved.length,0);
 const npc=states(fitted,'NPC');assert(npc[0].distance>npc.at(-1).distance);assert(Math.abs(npc[0].distance-route.distance)<1e-7);assert(Math.abs(npc.at(-1).distance)<1e-7);
 for(const sample of npc){assert.equal(sample.roadId,'target');assert.equal(sample.laneId,1);assert.equal(sample.airborne,false);assert(sample.position.every(Number.isFinite));const expected=surfacePoint(target,sample.distance/route.distance*target.length,1.8);assert(Math.hypot(...sample.position.map((v,i)=>v-expected[i]))<.01);}
 assert(fitted.diagnostics.some(value=>value.includes('相对主车的间距及速度已改变')));assert(!fitted.diagnostics.some(value=>value.includes('端点附近沿切线延伸')&&value.includes('NPC')));
});

test('compatible oncoming targets share one affine fit and keep their ordering and longitudinal gap ratio',()=>{
 const source=road('source'),target=road('target',{length:40}),route=routeFor(target),raw=sourceRun(source,time=>state(source,'NPC',500-time*20,1,{speed:20}));
 raw.entities.push({name:'Second',category:'car',model:'car',dimensions:{width:1.8,length:4.5,height:1.5}});
 for(const frame of raw.frames)frame.states.push(state(source,'Second',400-frame.time*20,1,{speed:20}));
 const baseline=adaptScenario(raw,route,{fit:true}),fitted=adaptScenario(raw,route,{fit:true,sourceRoads:[source],targetRoads:[target]}),ratio=route.distance/(500-(400-3*20));
 assert.deepEqual(states(fitted,'Ego'),states(baseline,'Ego'));assert.equal(fitted.adaptation.roadFit.fitted.length,2);
 for(const frame of fitted.frames){
  const first=frame.states.find(value=>value.name==='NPC'),second=frame.states.find(value=>value.name==='Second');
  assert(first.distance>second.distance);assert(Math.abs((first.distance-second.distance)-100*ratio)<1e-8);
  assert(Math.hypot(...first.position.map((value,index)=>value-second.position[index]))>10);
 }
 assert(fitted.diagnostics.some(value=>value.includes('NPC、Second')&&value.includes('共用')));
});

test('lane count and width changes constrain vehicles to one contiguous target carriageway',()=>{
 const source=road('source'),target=road('target',{length:100,width:3.2,same:1}),route=routeFor(target),raw=sourceRun(source,time=>state(source,'NPC',20+time*10,time<1.5?-1:-2,{t:-1.5-time}));
 const fitted=adaptScenario(raw,route,{sourceRoads:[source],targetRoads:[target]});
 assert.equal(fitted.adaptation.roadFit.unresolved.length,0);assert.equal(fitted.adaptation.roadFit.fitted[0].laneConstrained,true);
 for(const sample of states(fitted,'NPC')){assert.equal(sample.laneId,-1);assert(sample.position[2]>=.9-1e-7&&sample.position[2]<=2.3+1e-7);}
});

test('short-route fitting is opt-in and uses one affine transform per continuous track',()=>{
 const source=road('source'),target=road('target',{length:40}),route=routeFor(target),raw=sourceRun(source,time=>state(source,'NPC',100-time*20,1,{speed:20}));
 const baseline=adaptScenario(raw,route),unfitted=adaptScenario(raw,route,{sourceRoads:[source],targetRoads:[target]});
 assert.deepEqual(states(unfitted,'NPC'),states(baseline,'NPC'));assert.match(unfitted.adaptation.roadFit.unresolved[0].reasons[0],/超出/);
 const fitted=adaptScenario(raw,route,{fit:true,sourceRoads:[source],targetRoads:[target]}),npc=states(fitted,'NPC'),steps=npc.slice(1).map((sample,i)=>sample.distance-npc[i].distance);
 assert(steps.every(value=>Math.abs(value-steps[0])<1e-8));assert(steps[0]<0);assert(npc.every(sample=>sample.speed>0));
});

test('jumps, reverse motion, visibility boundaries and missing samples remain separate',()=>{
 const source=road('source'),target=road('target',{length:40}),route=routeFor(target),raw=sourceRun(source,(time,index)=>state(source,'NPC',index<2?100-time*5:400-(time-2)*5,-1,{speed:-5,visible:index!==3,jump:index===2}));
 raw.frames[1].states=raw.frames[1].states.filter(value=>value.name!=='NPC');
 const fitted=adaptScenario(raw,route,{fit:true,sourceRoads:[source],targetRoads:[target]});
 assert.equal(fitted.frames[1].states.length,1);assert.equal(fitted.frames[2].states.find(value=>value.name==='NPC').jump,true);assert.equal(fitted.frames[3].states.find(value=>value.name==='NPC').visible,false);assert(fitted.frames[2].states.find(value=>value.name==='NPC').speed<0);
});

test('unmatched source branches, airborne actors, crossers and pedestrians are not silently snapped',()=>{
 const source=road('source'),other=road('branch'),target=road('target',{length:100}),route=routeFor(target);
 for(const [kind,category,make]of [
  ['branch','car',time=>state(other,'NPC',20+time*10,-1)],
  ['airborne','car',time=>{const sample=state(source,'NPC',20+time*10,-1);sample.position[1]+=4;return sample;}],
  ['off-road','car',time=>state(source,'NPC',20+time*10,-1,{t:-20})],
  ['crosser','car',time=>state(source,'NPC',20+time*10,-1,{heading:Math.PI/2})],
  ['pedestrian','pedestrian',time=>state(source,'NPC',20+time*10,-1)]
 ]){
  const raw=sourceRun(source,make,{category}),baseline=adaptScenario(raw,route),fitted=adaptScenario(raw,route,{sourceRoads:[source,other],targetRoads:[target]});
  assert.deepEqual(states(fitted,'NPC'),states(baseline,'NPC'),kind);assert.equal(fitted.adaptation.roadFit.fitted.length,0);assert.equal(fitted.adaptation.roadFit.unresolved.length,category==='pedestrian'?0:1);
 }
});

test('missing source maps and missing opposing target lanes retain existing geometry with explicit limits',()=>{
 const source=road('source'),target=road('target',{length:100,opposite:0}),route=routeFor(target),raw=sourceRun(source,time=>state(source,'NPC',50-time*10,1));
 const baseline=adaptScenario(raw,route),noMap=adaptScenario(raw,route,{targetRoads:[target]}),oneWay=adaptScenario(raw,route,{sourceRoads:[source],targetRoads:[target]});
 assert.deepEqual(states(noMap,'NPC'),states(baseline,'NPC'));assert.deepEqual(states(oneWay,'NPC'),states(baseline,'NPC'));assert.match(oneWay.adaptation.roadFit.unresolved[0].reasons[0],/反向/);
});

test('road metadata does not affect rigid mode and repeated calls are deterministic',()=>{
 const source=road('source'),target=road('target',{length:100}),route=routeFor(target),raw=sourceRun(source,time=>state(source,'NPC',20+time*10,-1));
 assert.deepEqual(adaptScenario(raw,route,{mode:'rigid',sourceRoads:[source],targetRoads:[target]}),adaptScenario(raw,route,{mode:'rigid'}));
 assert.deepEqual(adaptScenario(raw,route,{sourceRoads:[source],targetRoads:[target]}),adaptScenario(raw,route,{sourceRoads:[source],targetRoads:[target]}));
});

function roadPair(prefix,{linked=true,grade=0}={}){
 const first=road(prefix+'-a',{length:100,grade}),second=road(prefix+'-b',{length:100,grade});second.geometrySegments[0].x=100;second.elevation[0].a=100*grade;
 if(linked){first.links=[{type:'successor',elementType:'road',elementId:second.id,contactPoint:'start'}];second.links=[{type:'predecessor',elementType:'road',elementId:first.id,contactPoint:'end'}];for(const lane of first.sections[0].lanes)if(lane.id)lane.links=[{type:'successor',id:String(lane.id)}];for(const lane of second.sections[0].lanes)if(lane.id)lane.links=[{type:'predecessor',id:String(lane.id)}];}
 return [first,second];
}
function pairedRoute(pair){
 const parts=pair.map(value=>routeFor(value)),dense=parts[0].dense.concat(parts[1].dense.slice(1).map(value=>({...value,distance:value.distance+parts[0].distance})));
 return {dense,distance:parts.reduce((sum,part)=>sum+part.distance,0),segments:parts.flatMap(part=>part.segments)};
}

test('a source continuation absent from Ego visits is fitted through connected target roads without changing the map or clock',()=>{
 const source=roadPair('source'),target=roadPair('target'),route=pairedRoute(target),raw=sourceRun(source[0],time=>state(source[1],'NPC',time*10,-1)),baseline=adaptScenario(raw,route),before=structuredClone({raw,source,target,route}),fitted=adaptScenario(raw,route,{sourceRoads:source,targetRoads:target});
 assert.deepEqual({raw,source,target,route},before);assert.deepEqual(states(fitted,'Ego'),states(baseline,'Ego'));assert.deepEqual(fitted.frames.map(frame=>[frame.time,frame.signals]),raw.frames.map(frame=>[frame.time,frame.signals]));
 assert.equal(fitted.adaptation.roadFit.unresolved.length,0);assert.equal(fitted.adaptation.roadFit.fitted[0].method,'topology-map-match');assert.equal(fitted.adaptation.roadFit.repair.fittedSamples,4);
 const npc=states(fitted,'NPC');assert.equal(npc[0].roadId,target[0].id);assert.equal(npc.at(-1).roadId,target[1].id);assert(npc.every(sample=>Math.abs(sample.heading)<.01&&sample.speed>9.9&&sample.speed<10.1));assert(npc.every((sample,index)=>!index||Math.abs(gap(sample.position,npc[index-1].position)-10)<.02));
});

test('topology matching rejects an otherwise nearby target break, overpass and ambiguous parallel road',()=>{
 const source=roadPair('source'),raw=sourceRun(source[0],time=>state(source[1],'NPC',time*10,-1));
 for(const kind of ['break','layer','ambiguous']){
  const pair=roadPair('target',{linked:kind!=='break'}),route=pairedRoute(pair);let targets=pair;
  if(kind==='layer')for(const value of targets)value.elevation[0].a=8;
  const baseline=adaptScenario(raw,route);
  if(kind==='layer')for(const frame of baseline.frames)frame.states.find(state=>state.name==='NPC').position[1]=0;
  if(kind==='ambiguous'){const duplicate=structuredClone(pair);for(const value of duplicate){value.id='duplicate-'+value.id;for(const link of value.links)link.elementId='duplicate-'+link.elementId;}targets=targets.concat(duplicate);}
  const result=fitScenarioVehicles(raw,baseline.frames,route,{ego:'Ego',sourceRoads:source,targetRoads:targets});
  assert.equal(result.roadFit.fitted.length,0,kind);assert.equal(result.roadFit.unresolved.length,1,kind);assert.deepEqual(states({frames:result.frames},'NPC'),states(baseline,'NPC'),kind);
 }
});

test('longitudinal wrong-way driving is preserved only with continuous motion and station evidence',()=>{
 const source=road('source'),target=road('target',{length:150}),route=routeFor(target),raw=sourceRun(source,time=>state(source,'NPC',20+time*10,1,{heading:0})),baseline=adaptScenario(raw,route),fitted=adaptScenario(raw,route,{sourceRoads:[source],targetRoads:[target]});
 assert.equal(fitted.adaptation.roadFit.unresolved.length,0);assert.equal(fitted.adaptation.roadFit.fitted[0].wrongWayPreserved,true);assert(fitted.diagnostics.some(value=>value.includes('保留逆向危险行为')));assert.deepEqual(states(fitted,'Ego'),states(baseline,'Ego'));
 for(const sample of states(fitted,'NPC')){assert.equal(sample.laneId,1);assert(Math.abs(sample.heading)<1e-6);assert(sample.speed>0);}
 const stopped=adaptScenario(sourceRun(source,time=>state(source,'NPC',20+Math.max(0,time-1)*10,1,{heading:0,speed:time<=1?0:10})),route,{sourceRoads:[source],targetRoads:[target]});assert.equal(stopped.adaptation.roadFit.unresolved.length,0);assert(Math.abs(angle(states(stopped,'NPC')[0].heading))<1e-6);
 for(const make of [()=>state(source,'NPC',20,1,{heading:0,speed:0}),time=>state(source,'NPC',20-time*10,1,{heading:0}),time=>state(source,'NPC',20+time*10,1,{heading:Math.PI/2})]){
  const invalid=adaptScenario(sourceRun(source,make),route,{sourceRoads:[source],targetRoads:[target]});assert.equal(invalid.adaptation.roadFit.fitted.length,0);assert.equal(invalid.adaptation.roadFit.unresolved.length,1);
 }
});

test('exact fitting interpolates stations through a dropped duplicate road seam and refuses undeclared target links',()=>{
 const source=road('source'),pair=roadPair('target'),route=pairedRoute(pair),raw=sourceRun(source,time=>state(source,'NPC',109.8+time*4,-1,{speed:4}),{times:[0,.05,.1,.15,.2,.25,.3]}),fitted=adaptScenario(raw,route,{sourceRoads:[source],targetRoads:pair});
 assert.equal(fitted.adaptation.roadFit.unresolved.length,0);const npc=states(fitted,'NPC');
 for(const [index,sample]of npc.entries()){assert(Math.abs(sample.position[0]-(99.8+index*.2))<1e-7);assert(Math.abs(sample.speed-4)<1e-6);}
 const broken=roadPair('target',{linked:false}),bad=adaptScenario(raw,route,{sourceRoads:[source],targetRoads:broken});assert.equal(bad.adaptation.roadFit.fitted.length,0);assert.match(bad.adaptation.roadFit.unresolved[0].reasons[0],/未连接/);
});
