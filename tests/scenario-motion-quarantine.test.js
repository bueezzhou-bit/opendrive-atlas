import test from 'node:test';
import assert from 'node:assert/strict';
import {quarantineScenarioMotion} from '../src/domain/scenario-motion-quarantine.js';
import {summarizeScenarioAssets} from '../src/domain/scenario-asset-summary.js';
import {matchingRuntimeReview} from '../src/domain/scenario-runtime-review.js';
import {buildSceneAssessment} from '../src/domain/scenario-assessment.js';
import {sceneTagExport} from '../src/domain/scenario-tag-export.js';
const asset={id:'case',kind:'danger',archiveVersion:'v1',templateId:'template',entry:{kind:'danger',xml:'original source',adaptedXml:'original replay',parameters:{speed:10},risk:{status:'evaluated'},admission:{accepted:true}},packet:{format:'gzip',blob:'immutable replay'},recovery:{qualified:true}},review={archiveVersion:'v1',recordVersion:'r1',passed:false,policy:'vehicle-reference-motion-v1',violations:[{actor:'NPC',code:'sustained-vehicle-sideslip'}],actors:[]};
test('quarantine preserves all source motion and risk, removes formal counts and retains an exact-version repair link',()=>{
 const before=structuredClone(asset),result=quarantineScenarioMotion(asset,review,{replacementIds:['fixed'],at:'2026-11-30T00:00:00Z'});assert.deepEqual(asset,before);assert.equal(result.entry.xml,asset.entry.xml);assert.equal(result.entry.adaptedXml,asset.entry.adaptedXml);assert.deepEqual(result.packet,asset.packet);assert.deepEqual(result.entry.parameters,asset.entry.parameters);assert.deepEqual(result.entry.risk,asset.entry.risk);assert.equal(result.entry.admission.accepted,false);assert.equal(summarizeScenarioAssets([],[result]).danger,0);assert.equal(summarizeScenarioAssets([],[result]).total,0);assert.equal(matchingRuntimeReview(null,result).replacementId,'fixed');assert.equal(matchingRuntimeReview(null,{...result,archiveVersion:'new'}),null);
 const assessment=buildSceneAssessment({entry:result.entry});assert.equal(assessment.allocation.recommendation,'pending_evidence');for(const trait of Object.values(assessment.evaluation.traits))assert.equal(trait.score,null);
});
test('deletion markers and archive version changes prevent quarantine of a different record',()=>{
 assert.throws(()=>quarantineScenarioMotion({...asset,deletedAt:'now'},review),/Deleted/);assert.throws(()=>quarantineScenarioMotion({...asset,archiveVersion:'v2'},review),/does not match/);
});
test('quarantined export tags retain an explicit unknown assessment rather than historic danger scores',async()=>{
 const raw={...structuredClone(asset),entry:{...asset.entry,xml:'<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><Entities/><Storyboard/></OpenSCENARIO>',admission:{$atlas:'undefined'}},recovery:{$atlas:'undefined'}},value=quarantineScenarioMotion(raw,review),tags=await sceneTagExport({xml:raw.entry.xml,mapXml:'<OpenDRIVE><header/></OpenDRIVE>',tagContext:{id:value.id,kind:value.kind,assessmentEntry:value.entry}});assert.equal(tags.scenario.kind,'quarantined');assert.equal(tags.assessment.allocation.recommendation,'pending_evidence');assert(Object.values(tags.assessment.evaluation.traits).every(t=>t.score===null));assert.deepEqual(value.entry.historicalAdmission,raw.entry.admission);
});
