import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import catalogue from '../src/domain/data/functional-framework.json' with {type:'json'};
import {validateTemplateFunctionalRelations} from '../src/domain/functional-framework.js';
import {parseXml,descendants} from '../src/domain/xml-lite.js';
const base=new URL('../src/web/assets/scenario-library/functional-matrix/',import.meta.url),read=async p=>JSON.parse(await readFile(new URL(p,base),'utf8')),hash=v=>createHash('sha256').update(v).digest('hex');
test('functional engineering matrix includes 43 distinct primary units and substantive environment combinations',async()=>{
 const {entries}=await read('index.json');assert.equal(entries.length,131);assert.equal(new Set(entries.map(e=>e.id)).size,131);assert.deepEqual(new Set(entries.map(e=>e.functional.primaryUnitId)),new Set(catalogue.units.map(u=>u.id)));
 for(const e of entries)validateTemplateFunctionalRelations(catalogue,e.functionalRelations);
 for(const area of ['高速公路通行','城市快速路通行','隧道通行','匝道通行','环岛通行','掉头通行','收费站通行','停车场闸机'])assert(entries.filter(e=>e.group===area).length>=3,area);
 assert.equal(entries.filter(e=>e.group==='隧道通行').length,17);for(const area of ['路侧停车位','露天停车场','地下停车场'])assert(entries.filter(e=>e.functionalRelations.contextFamilies.includes(area)).length>=8,area);
});
test('all admitted matrix packages retain exact native, schema and visual evidence and a stable three-run trajectory',async()=>{
 const {entries}=await read('index.json'),schemas=await read('schema-validation.json');assert(schemas.passed);assert.equal(schemas.documents,393);
 for(const e of entries){const id=e.standardCaseId,n=await read(id+'/native-validation.json'),v=await read(id+'/visual-review.json'),plan=await read(id+'/execution-plan.json');assert(n.passed&&v.passed&&e.importable,id);assert(n.checks.every(c=>c.pass),id);assert.equal(n.repetitions.length,3);assert.equal(new Set(n.repetitions.map(r=>r.trajectorySha256)).size,1);
  for(const [f,k]of [['scene.xosc','sceneSha256'],['map.xodr','mapSha256'],['FunctionalActors.xosc','catalogSha256'],['execution-plan.json','planSha256']]){const sha=hash(await readFile(new URL(id+'/'+f,base)));assert.equal(n.evidenceInputs[k],sha,id+'/'+f);if(f!=='execution-plan.json')assert(schemas.items.some(i=>i.id===id&&i.file===f&&i.sha256===sha&&i.passed));}
  const semantic=await read(id+'/semantic-review.json');assert(semantic.passed&&semantic.checks.every(c=>c.pass),id);assert.equal(semantic.sceneSha256,n.evidenceInputs.sceneSha256);assert.equal(semantic.mapSha256,n.evidenceInputs.mapSha256);assert.equal(semantic.planSha256,n.evidenceInputs.planSha256);assert.equal(semantic.replaySha256,n.replaySha256);
  const run=JSON.parse(gunzipSync(await readFile(new URL(id+'/replay.bin',base))));assert.equal(n.replaySha256,hash(JSON.stringify(run)));assert.equal(v.replaySha256,n.replaySha256);assert.equal(v.moments.length,4);assert(run.ended);assert(plan.limitations.some(s=>s.includes('本地状态')));
 }
});
test('gates, backing, parking rejection and local-interface tracks have observable changes without claiming real system validation',async()=>{
 const {entries}=await read('index.json');for(const e of entries){const id=e.standardCaseId,plan=await read(id+'/execution-plan.json'),c=plan.matrixCase,run=JSON.parse(gunzipSync(await readFile(new URL(id+'/replay.bin',base))));
  if(c.unit>=29){assert.equal(e.libraryStatus,'reference-input-validated');assert.equal(e.functionalRelations.relations[0].evidence,'input-only');for(const [key,events]of Object.entries(plan.localStates)){const changed=events.find(e=>e.time>0);if(changed)assert.equal(run.frames.find(f=>f.time>=changed.time+.2).ruleStates[key],changed.value,id+'/'+key);}assert(Object.keys(plan.localStates).length>0,id);}
  if(c.mode.startsWith('gate-')){const a=run.frames[0].states.find(s=>s.name==='GateArm'),b=run.frames.find(f=>f.time>=13).states.find(s=>s.name==='GateArm');assert(c.mode==='gate-reject'?Math.abs(b.position[2]-a.position[2])<.01:Math.abs(b.position[2]-a.position[2])>10);}
  if(c.mode==='n-turn'){const a=run.frames.find(f=>f.time>=8).states.find(s=>s.name==='Ego'),b=run.frames.find(f=>f.time>=9).states.find(s=>s.name==='Ego');assert((b.position[0]-a.position[0])*Math.cos(a.heading)-(b.position[2]-a.position[2])*Math.sin(a.heading)<0);}
  if(c.mode==='park-out-wait'){assert(run.frames.filter(f=>f.time>8&&f.time<18).every(f=>Math.abs(f.states.find(s=>s.name==='Ego').speed)<.05));assert(run.frames.find(f=>f.time>=27).states.find(s=>s.name==='Ego').speed>.05);assert.notEqual(run.frames.find(f=>f.time>=8).ruleStates.RuleState_parkingBay,'bay-80-free');}
  if(['follow-stop','ramp-follow'].includes(c.mode)){assert(run.frames[2].states.find(s=>s.name==='Lead').speed>4);assert(Math.abs(run.frames.at(-1).states.find(s=>s.name==='Lead').speed)<.05);}
  if(c.mode==='tunnel-oncoming'){assert.equal(run.frames.find(f=>f.time>=15).states.find(s=>s.name==='Oncoming').sourceLaneId,-1);assert.equal(run.frames.find(f=>f.time>=30).states.find(s=>s.name==='Oncoming').sourceLaneId,1);}
  if(c.mode==='tunnel-queue'){assert(run.entities.some(e=>e.name==='QueueLead'));assert(Math.abs(run.frames.find(f=>f.time>=12).states.find(s=>s.name==='Ego').speed)<.05);assert(run.frames.find(f=>f.time>=20).states.find(s=>s.name==='Ego').speed>4);}
  if(c.mode==='tunnel-dark')assert(run.frames.some(f=>f.states.find(s=>s.name==='Ego').lights?.lowBeam?.emitting));
  if(c.mode==='tunnel-special')assert(run.frames.some(f=>f.states.find(s=>s.name==='WorkTruck').lights?.warningLights?.emitting));
  if(c.mode==='tunnel-pedestrian')assert(run.entities.some(e=>e.name==='PedestrianOccluder'));
  if(c.unit===43)assert(run.entities.some(e=>e.name==='ChargingPedestal'));
  if(c.unit===42&&c.state.changed==='occupied')assert(run.frames.at(-1).states.find(s=>s.name==='Ego').position[2]>10);
  if(c.mode==='u-junction'){const map=parseXml(await readFile(new URL(id+'/map.xodr',base),'utf8'));assert(descendants(map,'road').some(r=>r.attributes.id==='u900'));assert(descendants(map,'connection').some(r=>r.attributes.connectingRoad==='u900'));}
 }
});
