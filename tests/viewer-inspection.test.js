import test from 'node:test';
import assert from 'node:assert/strict';
import {indexJunctions,canFocusSelection} from '../src/domain/viewer-inspection.js';
test('junction extents contain every connecting road and exclude external roads',()=>{
 const roads=[{id:'a',junction:'J',bounds:[-5,1,-20,2,3,0]},{id:'b',junction:'J',bounds:[0,-2,-8,12,4,6]},{id:'outside',junction:'-1',bounds:[-100,0,-100,100,0,100]},{id:'c',junction:'0',bounds:[1,2,3,4,5,6]}];
 const groups=indexJunctions(roads);assert.equal(groups.size,2);assert.deepEqual(groups.get('J').bounds,[-5,-2,-20,12,4,6]);assert.equal(groups.get('J').roads.length,2);assert.ok(groups.has('0'));
 assert.equal(indexJunctions(roads.slice(2)).has('J'),false);
});
test('focus shortcut ignores text entry, composition and browser shortcuts',()=>{
 assert.equal(canFocusSelection({key:'F'}),true);
 for(const extra of [{ctrlKey:true},{altKey:true},{metaKey:true},{isComposing:true},{repeat:true},{target:{closest:()=>({})}}])assert.equal(canFocusSelection({key:'f',...extra}),false);
 assert.equal(canFocusSelection({key:'x'}),false);
});
