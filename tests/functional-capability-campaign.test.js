import test from 'node:test';
import assert from 'node:assert/strict';
import framework from '../src/domain/data/functional-framework.json' with {type:'json'};
import {capabilityCampaignPlan,capabilityGenerationTargets,capabilityQuotaStatus,CAPABILITY_CAMPAIGN_ID} from '../src/domain/functional-capability-campaign.js';

test('the campaign preserves every source row and merges only the repeated same-unit capability',()=>{
 const rows=framework.units.flatMap(u=>u.capabilities.map(c=>({...c,unitId:u.id,inputExamples:[]}))),plan=capabilityCampaignPlan(framework,{catalogueVersion:framework.version,rows});
 assert.equal(plan.sourceRows,231);assert.equal(plan.templates.length,230);assert.equal(plan.templates.flatMap(t=>t.capabilityIds).length,231);assert.equal(new Set(plan.templates.flatMap(t=>t.capabilityIds)).size,231);
 assert.equal(plan.templates.find(t=>t.capabilityIds.length===2).unitNumber,7);assert.equal(plan.templates.reduce((n,t)=>n+t.minimums.nominalCount+t.minimums.danger+t.minimums.edge,0),11500);
 assert.equal(capabilityGenerationTargets({id:'old-template'}),null);assert.deepEqual(capabilityGenerationTargets({capabilityCampaign:{id:CAPABILITY_CAMPAIGN_ID}}),{nominalCount:30,danger:10,edge:10});
});

test('all three per-template minima are required independently',()=>{
 assert.equal(capabilityQuotaStatus({nominal:100,danger:0,edge:10}).reached,false);assert.deepEqual(capabilityQuotaStatus({nominal:29,danger:10,edge:9}).missing,{nominal:1,danger:0,edge:1});assert.equal(capabilityQuotaStatus({nominal:30,danger:10,edge:10}).reached,true);assert.throws(()=>capabilityQuotaStatus({nominal:-1}),/Invalid/);
});
