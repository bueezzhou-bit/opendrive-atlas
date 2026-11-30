import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {parseXml,child,children,descendants} from '../src/domain/xml-lite.js';
import {evaluateRuleExecution} from '../src/domain/road-rule-execution.js';
import {assertRuleEvidence,nativeRuleDigest,ruleDigest} from '../scripts/rule-native-evidence.mjs';
const base=new URL('../src/web/assets/scenario-library/road-rules/',import.meta.url);
const json=async path=>JSON.parse(await readFile(new URL(path,base),'utf8'));

test('execution publication rejects a changed input, plan, replay or an unsuccessful assertion',()=>{
 const scene=Buffer.from('scene'),map=Buffer.from('map'),planBytes=Buffer.from('plan'),evidenceInputs={sceneSha256:ruleDigest(scene),mapSha256:ruleDigest(map),planSha256:ruleDigest(planBytes)};
 const run={ended:true,frames:[{time:0,states:[]}],entities:[],validatedInputs:evidenceInputs},validation={passed:true,evidenceInputs,nativeEvidenceSha256:nativeRuleDigest(run)};
 assert.doesNotThrow(()=>assertRuleEvidence({scene,map,planBytes,run,validation}));
 for(const patch of [{scene:Buffer.from('other')},{map:Buffer.from('other')},{planBytes:Buffer.from('other')},{run:{...run,frames:[]}},{validation:{...validation,passed:false}}])assert.throws(()=>assertRuleEvidence({scene,map,planBytes,run,validation,...patch}),/Stale/);
 assert.equal(nativeRuleDigest({...run,rulePresentation:{label:'display'}}),nativeRuleDigest(run));
});

test('all remaining reference cases bind actual input bytes and native frames to their execution assertions',async()=>{
 const {entries}=await json('index.json'),remaining=entries.filter(e=>e.repairBatch==='remaining-77');assert.equal(remaining.length,77);
 for(const entry of remaining){
  const id=entry.ruleItemId,scene=await readFile(new URL(id+'/scene.xosc',base)),map=await readFile(new URL(id+'/map.xodr',base)),planBytes=await readFile(new URL(id+'/execution-plan.json',base)),plan=JSON.parse(planBytes),validation=await json(id+'/execution-validation.json'),run=JSON.parse(gunzipSync(await readFile(new URL(id+'/replay.bin',base))));
  assert.doesNotThrow(()=>assertRuleEvidence({scene,map,planBytes,run,validation}),id);
  const result=evaluateRuleExecution({xml:scene.toString(),mapXml:map.toString(),plan,run});assert(result.passed,id+': '+result.failed.join(','));
  if(entry.semanticPending){assert.equal(entry.libraryStatus,'reference-pending');assert.equal(entry.importable,false);}
 }
});

test('absent speed signage, restricted bus access and unmarked roads have distinct actual map inputs',async()=>{
 const map=async id=>parseXml(await readFile(new URL(id+'/map.xodr',base),'utf8'));
 const restricted=descendants(await map('RR-002'),'lane').find(l=>l.attributes.id==='-2');assert.equal(restricted.attributes.type,'restricted');assert(children(restricted,'access').some(a=>a.attributes.rule==='allow'&&a.attributes.restriction==='bus'));
 for(const id of ['RR-008','RR-047','RR-048','RR-049','RR-050'])assert(!descendants(await map(id),'signal').some(s=>/speed|限速/i.test(s.attributes.name??'')),id);
 for(const id of ['RR-047','RR-048','RR-110'])assert(descendants(await map(id),'roadMark').every(m=>m.attributes.type==='none'),id);
 const marked=await map('RR-007');assert(descendants(marked,'userData').some(d=>d.attributes.code==='AtlasSpeedLimitKph'&&d.attributes.value==='30'));
});

test('timed restrictions have parameter-controlled alternatives rather than an unconditional stop',async()=>{
 const root=parseXml(await readFile(new URL('RR-108/scene.xosc',base),'utf8'));
 const params=children(child(root,'ParameterDeclarations'),'ParameterDeclaration');
 for(const name of ['RulePeakExampleStartMinute','RulePeakExampleEndMinute','RulePeakExampleLocalMinute'])assert(params.some(p=>p.attributes.name===name&&p.attributes.parameterType==='int'));
 const events=descendants(root,'Event'),free=events.find(e=>e.attributes.name.includes('OutsideWindow')),restricted=events.find(e=>e.attributes.name==='ReferenceMotion-Ego');
 assert.equal(children(child(free,'StartTrigger'),'ConditionGroup').length,2);
 assert(descendants(restricted,'ParameterCondition').some(c=>c.attributes.value==='$RulePeakExampleStartMinute'));
 assert(descendants(restricted,'ParameterCondition').some(c=>c.attributes.value==='$RulePeakExampleEndMinute'));
});

test('access crossings, queue stops and dual occupation restrictions retain the reviewed physical preconditions',async()=>{
 const map=async id=>parseXml(await readFile(new URL(id+'/map.xodr',base),'utf8'));
 const access=await map('RR-051');assert(children(access,'road').some(r=>r.attributes.id==='8801'));
 const plan=await json('RR-051/execution-plan.json');assert(plan.checks.some(c=>c.kind==='cross-nonmotor-lane'));assert(!plan.checks.some(c=>c.kind==='lane-change'&&c.to===-2));
 const rule=await json('RR-106/execution-plan.json');assert(rule.checks.some(c=>c.kind==='lane-access'&&c.restriction==='bus'));assert(rule.checks.some(c=>c.kind==='no-stopping-zone'));assert(rule.checks.some(c=>c.kind==='actor-moving'&&c.actor==='ThroughVehicle'));
 assert(rule.confirmedInterpretation.includes('两种含义'));assert(!rule.semanticPending);
 const turn=await json('RR-074/execution-plan.json');assert(turn.checks.some(c=>c.kind==='signal'&&c.state==='on;off;off'));
 const box=await map('RR-084');assert(descendants(box,'object').filter(o=>o.attributes.name==='yellow_box_hatch').length>=3);
 const arrow=await map('RR-069'),object=descendants(arrow,'object').find(o=>o.attributes.id==='Atlas-direction-arrow');assert.equal(children(child(object,'outline'),'cornerLocal').length,7);
});
