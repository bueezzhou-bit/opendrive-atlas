import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeAutomaticProjectSnapshot} from '../src/domain/automatic-project-snapshot.js';
test('early automatic input snapshots gain the editor versions without mutating immutable input data',()=>{
 const map=new File(['map'],'source.xodr'),scenario={xml:'<OpenSCENARIO/>',generationSource:{xml:'<OpenSCENARIO/>',persistenceSettings:{ego:'Ego',mode:'route',fit:true}},generalization:{confirmed:true,entries:[],packets:[]}},original={schemaVersion:1,editor:{map:{workingFile:map},scenario}};
 const restored=normalizeAutomaticProjectSnapshot(original,{label:'导入：自动泛化输入快照'});
 assert.equal(restored.editor.scenario.version,1);assert.equal(restored.editor.scenario.generalization.version,1);assert.equal(restored.editor.scenario.mode,'route');assert.equal(restored.editor.scenario.fit,true);assert.equal(restored.editor.map.workingFile,map);assert.equal(original.editor.scenario.version,undefined);
});
test('unknown project types and conflicting versions are not silently converted',()=>{
 const state={schemaVersion:1,editor:{scenario:{xml:'x',generationSource:{xml:'x'},generalization:{entries:[],packets:[]}}}};
 assert.equal(normalizeAutomaticProjectSnapshot(state,{label:'其他项目'}),state);
 const unknown=structuredClone(state);unknown.editor.scenario.version=2;assert.equal(normalizeAutomaticProjectSnapshot(unknown,{label:'自动泛化输入快照'}),unknown);
 const mismatch=structuredClone(state);mismatch.editor.scenario.generationSource.xml='different';assert.equal(normalizeAutomaticProjectSnapshot(mismatch,{label:'自动泛化输入快照'}),mismatch);
});
