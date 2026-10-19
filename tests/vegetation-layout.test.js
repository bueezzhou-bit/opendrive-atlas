import test from 'node:test';
import assert from 'node:assert/strict';
import {vegetationLayout} from '../src/domain/vegetation-layout.js';
test('green environments use deterministic mixed-height verge planting',()=>{
 for(const kind of ['park','traditional','rural']){
  const rows=vegetationLayout(kind,.4,7);
  assert.ok(rows.length>1);assert.deepEqual(rows,vegetationLayout(kind,.4,7));
  assert.ok(rows.some(p=>p.variant===0&&p.height>5));assert.ok(rows.some(p=>p.variant===1&&p.height<3));
  assert.ok(rows.every(p=>p.outward>=5&&p.height>0));
 }
 assert.equal(vegetationLayout('highway',.4).length,1);
});
