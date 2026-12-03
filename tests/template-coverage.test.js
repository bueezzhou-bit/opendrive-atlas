import assert from 'node:assert/strict';
import {test} from 'node:test';
import {coverageGroups} from '../src/web/template-coverage.js';
test('coverage deduplicates admitted records and separates failures, stale records, exclusions and empty templates',()=>{
 const base={id:'a',templateId:'t',kind:'nominal',status:'adapted'};
 const rows=[base,base,...['quarantined','danger','edge'].map((kind,i)=>({...base,kind,id:'b'+i})),{...base,id:'stale',sourceStale:true},{...base,id:'failed',status:'failed'},{...base,id:'deleted',deletedAt:'yesterday'},{...base,id:'source',isSource:true}];
 const [g,empty]=coverageGroups([{id:'t',librarySection:'functional'},{id:'r',librarySection:'rules'}],rows,r=>r.id==='b1'?{status:'classification-inconclusive'}:null);
 assert.deepEqual([g.nominal.length,g.danger.length,g.edge.length,g.excluded.length],[1,0,1,4]);assert.deepEqual(g.targets,[30,10,10]);assert.equal(empty.targets,null);
});
