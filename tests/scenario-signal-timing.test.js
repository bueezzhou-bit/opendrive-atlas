import test from 'node:test';
import assert from 'node:assert/strict';
import {signalColors,bridgeScenarioSignals} from '../src/domain/scenario-signals.js';
import {routeSignalBindings,boundSignalStates} from '../src/domain/scenario-signal-binding.js';
import {normalizeSignalTiming,sampleSignalTiming,signalReplayTimes} from '../src/domain/scenario-signal-timing.js';
import {exportAdaptedScenario} from '../src/domain/scenario-export.js';
import {parseXml,descendants} from '../src/domain/xml-lite.js';
const head=(id,roadId='target')=>({id,roadId,position:[5,0,1],heading:Math.PI});
const route={dense:[{position:[0,0,0],distance:0},{position:[100,0,0],distance:100}],signalHeads:[head('A'),head('B'),head('atlas_A')]};
const off={red:false,yellow:false,green:false};
const timing=normalizeSignalTiming({delay:.2,phases:[{state:'red',duration:.3},{state:'yellow-flash',duration:.5,period:.2},{state:'green',duration:.2},{state:'off',duration:.1}]});
test('signal colors recognize per-lamp flashing without guessing an unspecified color',()=>{
 assert.deepEqual(signalColors('off;flashing;off'),{red:false,yellow:true,green:false,flashing:['yellow']});assert.deepEqual(signalColors('red-flashing'),{red:true,yellow:false,green:false,flashing:['red']});assert.equal(signalColors('flashing'),null);assert.deepEqual(signalColors('off','stop'),off);
 const root=parseXml('<OpenSCENARIO><RoadNetwork><TrafficSignals><TrafficSignalController name="c"><Phase name="p" duration="1"><TrafficSignalState trafficSignalId="A" state="off;flashing;off"/></Phase></TrafficSignalController></TrafficSignals></RoadNetwork></OpenSCENARIO>');const program=bridgeScenarioSignals(root);assert.deepEqual(program.colors['off;flashing;off'].flashing,['yellow']);
});
test('automatic signal binding only accepts exact ID and never borrows a controller first lamp',()=>{
 const run={signalProgram:{signals:[{id:'A',controlled:true},{id:'B',controlled:true}],controllers:[{name:'all',phases:[{name:'p',states:{A:'red',B:'green'}}]}],colors:{red:{...off,red:true},green:{...off,green:true}}}};
 const bindings=routeSignalBindings(route,run);assert.deepEqual(bindings.map(h=>h.source),['signal:A','signal:B','manual']);const colors=boundSignalStates(run,{time:0,signals:{A:'red',B:'green'}},bindings);assert.equal(colors.length,2);assert(colors[0].red);assert(colors[1].green);assert(!boundSignalStates(run,{controllers:{all:'p'}},[{...head('C'),source:'controller:all'}])[0].red);
 const duplicateRoad=[head('A','one'),head('A','two')];assert.notEqual(routeSignalBindings({...route,signalHeads:duplicateRoad},run)[0].key,routeSignalBindings({...route,signalHeads:duplicateRoad},run)[1].key);
});
test('manual periodic timing respects delay, exact phase/flash edges, repeats, and validates bounds',()=>{
 assert.deepEqual(sampleSignalTiming(timing,.1),off);assert(sampleSignalTiming(timing,.2).red);assert(sampleSignalTiming(timing,.5).yellow);assert.deepEqual(sampleSignalTiming(timing,.6),off);assert(sampleSignalTiming(timing,.7).yellow);assert(sampleSignalTiming(timing,1).green);assert.deepEqual(sampleSignalTiming(timing,1.2),off);assert(sampleSignalTiming(timing,1.3).red);
 for(const value of [{phases:[]},{phases:[{state:'blue',duration:1}]},{phases:[{state:'red',duration:NaN}]},{phases:[{state:'green-flash',duration:1,period:0}]}])assert.throws(()=>normalizeSignalTiming(value));
});
test('scene elapsed controls imported flashing and separate targets independently of native sample rate',()=>{
 const a={...head('A'),key:'a',source:'signal:A'},b={...head('B'),key:'b',source:'timing'},run={duration:2,frames:[{time:0,states:[],signals:{A:'off;flashing;off'}},{time:2,states:[],signals:{A:'off;flashing;off'}}],signalProgram:{colors:{'off;flashing;off':{...off,yellow:true,flashing:['yellow']}}},signalTimings:{b:timing}};
 assert(boundSignalStates(run,run.frames[0],[a,b],.25)[0].yellow);assert(!boundSignalStates(run,run.frames[0],[a,b],.75)[0].yellow);assert(boundSignalStates(run,run.frames[0],[a,b],1.25)[0].yellow);assert(boundSignalStates(run,run.frames[0],[a,b],.2)[1].red);
 const times=signalReplayTimes(run,[a,b]);for(const t of [.2,.5,.6,.7,.8,.9,1,1.2,1.3,1.5])assert(times.some(value=>Math.abs(t-value)<1e-8),String(t));
});
test('imported flashing restarts bright on each recorded state entry and exports offset edges',()=>{
 const color={...off,yellow:true,flashing:['yellow']},binding={...head('A'),key:'a',source:'signal:A'},run={duration:2,frames:[{time:0,signals:{A:'red'}},{time:.2,signals:{A:'flash'}},{time:.6,signals:{A:'flash'}},{time:1.3,signals:{A:'red'}},{time:1.4,signals:{A:'flash'}}],signalProgram:{colors:{red:{...off,red:true},flash:color}}};
 assert(boundSignalStates(run,run.frames[1],[binding],.2)[0].yellow);assert(boundSignalStates(run,run.frames[2],[binding],.65)[0].yellow);assert(!boundSignalStates(run,run.frames[2],[binding],.75)[0].yellow);assert(boundSignalStates(run,run.frames[4],[binding],1.45)[0].yellow);const times=signalReplayTimes(run,[binding]);for(const value of [.7,1.2,1.9])assert(times.some(t=>Math.abs(t-value)<1e-8),String(value));assert(!times.includes(.5));
});
test('adapted XOSC expands custom flashing to exact finite timed on/off events between native samples',()=>{
 const target={...head('A'),key:'a',source:'timing'},run={entities:[],duration:1.1,adaptation:{mode:'route'},frames:[{time:0,states:[]},{time:1.1,states:[]}],bindings:[target],signalTimings:{a:normalizeSignalTiming({phases:[{state:'green-flash',duration:1,period:.2},{state:'red',duration:.1}]})}};
 const root=parseXml(exportAdaptedScenario(run,'target.xodr')),events=descendants(root,'Event');assert(events.length>=11);const at=events.map(event=>({time:Number(descendants(event,'SimulationTimeCondition')[0].attributes.value),state:descendants(event,'TrafficSignalStateAction')[0].attributes.state}));assert(at.some(e=>Math.abs(e.time-.1)<1e-8&&e.state==='off;off;off'));assert(at.some(e=>Math.abs(e.time-.2)<1e-8&&e.state==='off;off;on'));assert(at.some(e=>e.time===1&&e.state==='on;off;off'));assert(at.every(e=>e.time<=run.duration));
 assert.throws(()=>exportAdaptedScenario({...run,bindings:[target,{...target,roadId:'another',key:'another'}]},'target.xodr'),/多条道路重复/);
});

test('preview permits unmapped signal colors without altering raw action or condition state',()=>{
 const xml='<OpenSCENARIO><Storyboard><Init><Actions><GlobalAction><InfrastructureAction><TrafficSignalAction><TrafficSignalStateAction name="S1" state="unknown"/></TrafficSignalAction></InfrastructureAction></GlobalAction></Actions></Init><StopTrigger><ConditionGroup><Condition><ByValueCondition><TrafficSignalCondition name="S1" state="unknown"/></ByValueCondition></Condition></ConditionGroup></StopTrigger></Storyboard></OpenSCENARIO>';
 assert.throws(()=>bridgeScenarioSignals(parseXml(xml)),/无法识别灯态/);
 const root=parseXml(xml),program=bridgeScenarioSignals(root,[],{},[],{previewOnly:true});
 assert.deepEqual(program.headColors.S1.unknown,{red:false,yellow:false,green:false});
 assert.match(program.warnings[0],/unknown.*S1/);
 assert.equal(root.children.find(n=>n.name==='Storyboard').children[1].children[0].children[0].children[0].children[0].attributes.value,'unknown');
});
