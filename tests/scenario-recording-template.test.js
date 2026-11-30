import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {recordingActorChoices,recordingTemplate} from '../src/domain/scenario-recording-template.js';
import {inspectScenario,prepareScenario} from '../src/domain/scenario-import.js';
import {descendants} from '../src/domain/xml-lite.js';

test('recording subset retains appearance and disappearance without resurrecting absent traffic',()=>{
 const actor=name=>({name,category:'car',model:'car',dimensions:{length:4,width:2,height:1.5}}),state=(name,x)=>({name,position:[x,0,0],heading:0,speed:1});
 const run={duration:3,entities:['Ego','Traffic'].map(actor),frames:[{time:0,states:[state('Ego',0)]},{time:1,states:[state('Ego',1),state('Traffic',4)]},{time:2,states:[state('Ego',2)]},{time:3,states:[state('Ego',3),state('Traffic',10)]}]};
 const result=recordingTemplate(run,{names:['Ego','Traffic'],mapName:'map.xodr'}),states=result.run.frames.map(f=>f.states[1]);
 assert.deepEqual(states.map(s=>s.visible),[false,true,false,true]);assert.equal(states[3].jump,true);
 assert.equal(run.frames[0].states.length,1);assert(!Object.hasOwn(run.frames[1].states[1],'visible'));
 const root=inspectScenario(result.xml).root,initial=descendants(root,'Init')[0],privateInputs=descendants(initial,'Private');
 assert.equal(descendants(privateInputs.find(n=>n.attributes.entityRef==='Ego'),'VisibilityAction')[0].attributes.graphics,'true');
 assert.equal(descendants(privateInputs.find(n=>n.attributes.entityRef==='Traffic'),'VisibilityAction')[0].attributes.graphics,'false');
 const disappearance=descendants(root,'Event').find(n=>descendants(n,'VisibilityAction').some(a=>a.attributes.graphics==='false'));
 assert.equal(Number(descendants(disappearance,'SimulationTimeCondition')[0].attributes.value),2);
 assert.throws(()=>recordingTemplate(run,{names:['Traffic'],mapName:'map.xodr'}),/主车/);
 assert.throws(()=>recordingTemplate(run,{names:['Ego','Ego'],mapName:'map.xodr'}),/不重复/);
});

test('swarm recording produces a bounded editable XOSC with source provenance and no controller',async()=>{
 const bytes=await readFile(new URL('../src/web/assets/scenario-library/controller-recordings/swarm.bin',import.meta.url)),run=JSON.parse(gunzipSync(bytes));
 const choices=recordingActorChoices(run),names=choices.slice(0,32).map(c=>c.name);
 assert.equal(choices[0].name,'Ego');assert.equal(choices.length,204);
 const result=recordingTemplate(run,{names,mapName:'e6mini.xodr',sourceId:'esmini-swarm',recordingFile:'controller-recordings/swarm.bin'}),info=inspectScenario(result.xml);
 assert.equal(info.entities.length,32);assert.equal(descendants(info.root,'TrafficSwarmAction').length,0);assert.equal(descendants(info.root,'FollowTrajectoryAction').length,32);
 assert.equal(result.provenance.totalActors,204);assert.equal(result.provenance.liveController,false);
 assert(prepareScenario(result.xml,'map.xodr',[]));assert(result.xml.length<8*1024*1024);
 assert.throws(()=>recordingTemplate(run,{names:choices.slice(0,65).map(c=>c.name),mapName:'map.xodr'}),/64/);
});
