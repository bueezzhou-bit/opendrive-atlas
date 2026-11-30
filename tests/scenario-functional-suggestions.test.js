import test from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../src/domain/data/functional-units.json' with {type: 'json'};
import templates from '../src/web/assets/scenario-library/index.json' with {type: 'json'};
import {suggestScenarioFunctions} from '../src/domain/scenario-functional-suggestions.js';

test('the bundled cut-in suggests the catalog capability for responding to another vehicle', () => {
 const entry = Object.values(templates).find(Array.isArray).find(template => template.id === 'esmini-cut-in');
 const suggestion = suggestScenarioFunctions(entry, [], catalog);
 assert.equal(suggestion.primaryUnitId, 'fu-20260413-002');
 assert.equal(suggestion.capability, '应对车辆切入能力');
 assert.deepEqual(suggestion.associatedUnitIds, []);
 assert.match(suggestion.reasons[0], /基础切入/);
});

test('generic lane changes and road shape do not supply a trigger or a function', () => {
 assert.equal(suggestScenarioFunctions({title: '车辆换道', tags: ['目标轿车变换车道', '曲线路网']}, [{label: '左变道'}], catalog), null);
});

test('selected behavior tags can add a supported association without inferring an automation level', () => {
 const suggestion = suggestScenarioFunctions({title: '复合场景'}, [{label: '车辆切入'}, {label: '主车车道保持'}], catalog);
 assert.deepEqual(suggestion.associatedUnitIds, ['fu-20260413-001']);
 assert.equal(suggestion.automationLevel, undefined);
});
