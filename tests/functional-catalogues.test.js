import test from 'node:test';
import assert from 'node:assert/strict';
import {currentFunctionalCatalogue,compatibleFunctionalCatalogue,legacyFunctionalCatalogue} from '../src/domain/functional-catalogues.js';
test('current 43-unit catalogue preserves all legacy identities for checkpoint validation',()=>{
 assert.equal(currentFunctionalCatalogue.units.length,43);assert.equal(legacyFunctionalCatalogue.units.length,41);assert.equal(compatibleFunctionalCatalogue.units.length,84);assert.equal(new Set(compatibleFunctionalCatalogue.units.map(u=>u.id)).size,84);
 for(const legacy of legacyFunctionalCatalogue.units)assert.equal(compatibleFunctionalCatalogue.units.find(u=>u.id===legacy.id).name,legacy.name);
 assert(currentFunctionalCatalogue.units.some(u=>u.name==='系统禁用功能'));assert(currentFunctionalCatalogue.units.some(u=>u.name==='作业区通行功能'));
});
