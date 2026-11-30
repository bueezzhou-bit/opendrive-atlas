import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {AUTOMATION_LEVELS,automationLevelLabel,validateAutomationLevel} from '../src/domain/driving-automation.js';
import {validateAutomaticSettings,automaticSemanticConfiguration,stableAutomaticJSON} from '../src/domain/automatic-generalization.js';
import {initializeCountIndex,updateCountIndex} from '../src/server/atlas-count-index.js';
import {functionalStatistics} from '../src/server/atlas-functional-index.js';
const settings={functional:{primaryUnitId:'primary',associatedUnitIds:['related']},roundLimit:1,candidateLimit:1,minutes:1,targets:{nominal:1,danger:0,edge:0},dimensions:[{id:'speed',min:10,max:20}],coverageBins:2,complexity:1,rarity:0,seed:'levels'};
test('L1-L5 are explicit targets; legacy unknown remains unknown and cannot masquerade as L3',()=>{
 assert.equal(AUTOMATION_LEVELS.length,5);assert.equal(automationLevelLabel('L1'),'L1 · 部分驾驶辅助');assert.equal(automationLevelLabel(undefined),'未指定等级');
 for(const level of AUTOMATION_LEVELS)assert.equal(validateAutomationLevel(level.id,{required:true}),level.id);
 assert.throws(()=>validateAutomationLevel('',{required:true}));assert.throws(()=>validateAutomationLevel('L0'));assert.throws(()=>validateAutomationLevel('L6'));
 assert.doesNotThrow(()=>validateAutomaticSettings(settings));assert.throws(()=>validateAutomaticSettings({...settings,functional:{...settings.functional,automationLevel:'L8'}}));
 const semantic=level=>stableAutomaticJSON(automaticSemanticConfiguration({...settings,functional:{...settings.functional,...(level?{automationLevel:level}:{})}},{}));
 assert.notEqual(semantic('L3'),semantic('L4'));assert.equal(semantic(undefined),semantic(''));
});
test('old SQLite index upgrades once; level filters and associated counts read only the compact index',()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec("CREATE TABLE library_records(bucket TEXT,payload TEXT); CREATE TABLE library_index_meta(key TEXT PRIMARY KEY,value INTEGER NOT NULL); INSERT INTO library_index_meta VALUES('count-index-v4',1); CREATE TABLE functional_asset_index(asset_id TEXT PRIMARY KEY,primary_unit TEXT,associated TEXT,template_id TEXT,kinds TEXT,adapted INTEGER);");
 const asset=(id,level)=>({id,templateId:'template',kind:'nominal',status:'adapted',functional:{primaryUnitId:'primary',associatedUnitIds:['related'],...(level?{automationLevel:level}:{})}});
 const rows=[asset('old'),asset('three','L3'),asset('four','L4')];for(const row of rows)db.prepare('INSERT INTO library_records VALUES(?,?)').run('assets',JSON.stringify(row));
 initializeCountIndex(db);initializeCountIndex(db);assert.equal(db.prepare('SELECT COUNT(*) n FROM functional_asset_index').get().n,3);
 assert.equal(functionalStatistics(db,{level:'L3'}).groups[0].total,1);assert.equal(functionalStatistics(db,{level:'unspecified'}).groups[0].total,1);
 const associated=functionalStatistics(db,{level:'L3',associated:true});assert.equal(associated.groups.length,2);assert.equal(associated.levelCounts.find(c=>c.level==='L3').total,1);
 const moved={...rows[1],functional:{...rows[1].functional,automationLevel:'L5'}};updateCountIndex(db,rows[1],moved);assert.equal(functionalStatistics(db,{level:'L3'}).groups.length,0);assert.equal(functionalStatistics(db,{level:'L5'}).groups[0].total,1);
 updateCountIndex(db,moved,{...moved,deletedAt:'2026-11-04'});assert.equal(functionalStatistics(db,{level:'L5'}).groups.length,0);assert.throws(()=>functionalStatistics(db,{level:'L9'}));
 }finally{db.close();}
});
