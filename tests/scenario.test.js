import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {inspectScenario,prepareScenario} from '../src/domain/scenario-import.js';
import {adaptScenario,sampleScenario} from '../src/domain/scenario-adapt.js';
import {exportAdaptedScenario,simplifyTimedStates} from '../src/domain/scenario-export.js';
import {routeSignalBindings,boundSignalStates} from '../src/domain/scenario-signal-binding.js';
import {parseXml,descendants} from '../src/domain/xml-lite.js';
import {createAtlasServer} from '../src/server.js';
const asset=name=>readFile(new URL('../src/web/assets/scenarios/'+name,import.meta.url),'utf8');
const route={distance:100,dense:[{distance:0,position:[50,2,0],bank:0,roadId:'new'},{distance:100,position:[50,12,-100],bank:.1,roadId:'new'}]};
const source={duration:2,entities:[{name:'Ego',category:'car',model:'car',dimensions:{length:4.5,width:1.8,height:1.5}},{name:'NPC',category:'bus',model:'bus',dimensions:{length:12,width:2.4,height:3.4}}],frames:[0,1,2].map(time=>({time,states:[{name:'Ego',position:[time*10,0,0],heading:0,speed:10,visible:true},{name:'NPC',position:[time*10+5,0,-3],heading:0,speed:10,visible:true}]}))};
test('route adaptation preserves relative metres, offsets, times and typed actors on a graded new route',()=>{
 const run=adaptScenario(source,route);assert.equal(run.ego,'Ego');assert.deepEqual(run.frames[0].states[0].position,[50,2,0]);assert(Math.abs(run.frames[1].states[1].position[0]-47)<1e-6);assert.equal(run.frames[1].states[1].distance,15);assert.equal(run.entities[1].displayModel,'bus');const state=sampleScenario(run,.5)[0];assert.equal(state.distance,5);assert.equal(state.position[2],-5);assert.equal(run.duration,2);
 const fitted=adaptScenario(source,route,{fit:true});assert.equal(fitted.adaptation.scale,5);assert.equal(fitted.frames.at(-1).states[0].distance,100);assert.equal(fitted.frames[0].states[0].speed,50);
 assert.throws(()=>adaptScenario(source,{...route,distance:10}),/延长路线/);assert.throws(()=>adaptScenario(source,null),/主车路线/);
 const rigid=adaptScenario(source,route,{mode:'rigid'});assert.equal(rigid.frames[1].states[0].position[2],-10);
});
test('signal actions are preserved through the native parameter bridge, absent definitions mean green',async()=>{
 const x=await asset('asam-t/scene.xosc'),info=inspectScenario(x);assert.equal(info.version,'1.4');const groups=[{id:'straight',signals:['7','8']},{id:'turn',signals:['3']}],metadata={controllers:groups,objects:[{id:'9',position:[1,0,2],heading:0}]};const p=prepareScenario(x,'map.xodr',[],{},metadata);assert(p.signals.defined);assert(p.signals.controllers.length>=2);assert(p.referenceNames.length);assert(!p.xml.includes('<TrafficSignalControllerAction'));assert(!p.xml.includes('<TrafficSignalCondition'));assert(p.xml.includes('ParameterCondition'));assert(p.signals.signals.every(s=>s.controlled));
 const run={signalProgram:p.signals},head={id:'7',roadId:'new',position:[55,2,-40],heading:Math.PI*1.5},r={...route,signalHeads:[head]};const bindings=routeSignalBindings(r,run);assert.equal(bindings[0].source,'signal:7');assert(boundSignalStates(run,{signals:{7:'off;off;on'}},bindings)[0].green);assert(boundSignalStates(null,null,routeSignalBindings(r))[0].green);
 assert.throws(()=>prepareScenario(x,'map.xodr'),/地物|缺少/);
 assert.throws(()=>inspectScenario('<!DOCTYPE OpenSCENARIO><OpenSCENARIO/>'),/DTD/);assert.throws(()=>inspectScenario(x.replace('<Storyboard>','<Storyboard><UserDefinedAction/>')),/外部脚本/);
});
test('adapted replay binds current map, preserves timing and compacts trajectories without skipping teleports',()=>{
 const run=adaptScenario(source,route),xml=exportAdaptedScenario(run,'edited.xodr'),root=parseXml(xml);assert.equal(descendants(root,'LogicFile')[0].attributes.filepath,'edited.xodr');assert.equal(descendants(root,'ScenarioObject').length,2);assert.equal(descendants(root,'FollowTrajectoryAction').length,2);assert.equal(inspectScenario(xml).version,'1.2');assert(descendants(root,'VisibilityAction').length>=4);
 const states=Array.from({length:101},(_,i)=>({time:i*.05,position:[i*.1,0,0],heading:0,visible:true}));assert.equal(simplifyTimedStates(states).length,2);states[40].jump=true;assert(simplifyTimedStates(states).includes(states[39]));assert(simplifyTimedStates(states).includes(states[40]));
});
test('pinned native engine executes cut-in, ASAM signal actions and exported replay through local API', {skip:process.platform!=='win32',timeout:120000},async()=>{
 const server=createAtlasServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 const post=async(path,body)=>{const res=await fetch(base+path,{method:'POST',body:typeof body==='string'?body:JSON.stringify(body)}),data=await res.json();assert.equal(res.status,200,JSON.stringify(data));return data;};
 try{
  assert.equal((await fetch(base+'/api/scenario/map',{method:'POST',headers:{Origin:'https://other.example'},body:'bad'})).status,403);
  const cutMap=await post('/api/scenario/map',await asset('cut-in/map.xodr'));
  const cut=await post('/api/scenario/compile',{mapToken:cutMap.token,xml:await asset('cut-in/scene.xosc'),catalogs:[await asset('cut-in/VehicleCatalog.xosc')],duration:20});assert.equal(cut.entities.length,2);assert(cut.frames.some(f=>f.states.find(s=>s.name==='OverTaker').speed<1));
  const original=cut.frames[0].states.find(s=>s.name==='OverTaker'),end=cut.frames.at(-1).states.find(s=>s.name==='OverTaker');assert(Math.abs(end.position[2]-original.position[2])>2);
  const phases='<TrafficSignals><TrafficSignalController name="repeat"><Phase name="go" duration="0.5"><TrafficSignalState trafficSignalId="7" state="green"/></Phase><Phase name="stop" duration="0.5"><TrafficSignalState trafficSignalId="7" state="red"/></Phase></TrafficSignalController></TrafficSignals>';
  const events=[.4,.7].map((t,i)=>`<Event name="Reset${i}" priority="parallel"><Action name="ResetAction${i}"><GlobalAction><InfrastructureAction><TrafficSignalAction><TrafficSignalControllerAction trafficSignalControllerRef="repeat" phase="go"/></TrafficSignalAction></InfrastructureAction></GlobalAction></Action><StartTrigger><ConditionGroup><Condition name="ResetTime${i}" delay="0" conditionEdge="rising"><ByValueCondition><SimulationTimeCondition value="${t}" rule="greaterThan"/></ByValueCondition></Condition></ConditionGroup></StartTrigger></Event>`).join('');
  const repeatXml=(await asset('cut-in/scene.xosc')).replace('</RoadNetwork>',phases+'</RoadNetwork>').replace('<Act name="CutInAndBrakeAct">','<Act name="CutInAndBrakeAct"><ManeuverGroup name="RepeatedPhases" maximumExecutionCount="1"><Actors selectTriggeringEntities="false"/><Maneuver name="Phases">'+events+'</Maneuver></ManeuverGroup>');const repeated=await post('/api/scenario/compile',{mapToken:cutMap.token,xml:repeatXml,catalogs:[await asset('cut-in/VehicleCatalog.xosc')],duration:1.1});assert.equal(repeated.frames.find(f=>f.time===1.05).signals['7'],'green','identical phase commands must restart phase timing');
  const tMap=await post('/api/scenario/map',await asset('asam-t/map.xodr'));const official=await post('/api/scenario/compile',{mapToken:tMap.token,xml:await asset('asam-t/scene.xosc'),duration:30});assert(official.ended);assert(official.frames.some(f=>Object.values(f.signals).includes('on;off;on')));assert(official.frames.some(f=>f.states.find(s=>s.name==='Vehicle 2')?.speed>1));
  const curved={distance:500,dense:Array.from({length:251},(_,i)=>({distance:i*2,position:[Math.sin(i*.004)*500,i*.008,-(1-Math.cos(i*.004))*500],bank:.03,roadId:'0'}))};const adapted=adaptScenario(cut,curved);const replay=await post('/api/scenario/compile',{mapToken:cutMap.token,xml:exportAdaptedScenario(adapted,'map.xodr'),duration:20});
  for(const time of [1,5,10]){const expected=sampleScenario(adapted,time),actual=sampleScenario(replay,time);for(const a of actual){const e=expected.find(s=>s.name===a.name);assert(Math.hypot(...a.position.map((v,i)=>v-e.position[i]))<.35,`${time} ${a.name}`);}}
 }finally{await new Promise(resolve=>server.close(resolve));}
});
