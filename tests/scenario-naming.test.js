import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {scenarioBatchCode,scenarioName,scenarioFileName} from '../src/domain/scenario-naming.js';
import {createAtlasDatabase} from '../src/server/atlas-database.js';

test('scenario names retain functional title, class, Beijing date, batch and expanding ordinal',()=>{
 const batch=scenarioBatchCode('a7k2b8c9-0000-4000-8000-000000000001','2026-10-31T16:00:00Z');
 assert.equal(batch,'20261101-A7K2B8C9');
 assert.equal(scenarioName('基础切入','nominal',batch,1),'基础切入_标称_20261101-A7K2B8C9_001');
 assert.equal(scenarioName('基础切入','danger',batch,1000),'基础切入_危险_20261101-A7K2B8C9_1000');
 assert.equal(scenarioName('基础切入','edge',batch,12),'基础切入_边缘_20261101-A7K2B8C9_012');
 assert.throws(()=>scenarioName('x','other',batch,1));assert.throws(()=>scenarioName('x','nominal',batch,0));
 assert.throws(()=>scenarioName('x','nominal','../invalid',1));assert.throws(()=>scenarioBatchCode(undefined));
 assert.equal(scenarioFileName('道路/切入:*?'),'道路-切入---');
});

test('batch registry survives restart, is idempotent and extends colliding short tokens',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'atlas-names-'));
 try{let db=createAtlasDatabase(root);const at='2026-11-01T00:00:00Z',first=db.reserveBatch('12345678-1111-4000-8000-000000000001',at),second=db.reserveBatch('12345678-2222-4000-8000-000000000002',at);
 assert.equal(first,'20261101-12345678');assert.equal(second,'20261101-123456782222');db.close();db=createAtlasDatabase(root);
 assert.equal(db.reserveBatch('12345678-1111-4000-8000-000000000001','2026-11-02T00:00:00Z'),first);db.close();
 }finally{await rm(root,{recursive:true,force:true});}
});
