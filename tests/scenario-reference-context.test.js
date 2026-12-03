import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createAtlasDatabase} from '../src/server/atlas-database.js';
test('concrete replacement contexts cannot become the canonical source for future template generation',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'atlas-reference-context-')),db=createAtlasDatabase(root);t.after(async()=>{db.close();const relative=path.relative(os.tmpdir(),root);assert(!relative.startsWith('..')&&!path.isAbsolute(relative));await rm(root,{recursive:true,force:true});});
 db.commit([{bucket:'contexts',id:'canonical',expectedVersion:null,stamp:'c1',value:{id:'canonical',template:{id:'template'},sourceXml:'original template'}}]);
 db.commit([{bucket:'contexts',id:'replacement',expectedVersion:null,stamp:'r1',value:{id:'replacement',template:{id:'template'},sourceXml:'fixed reference',purpose:'scenario-reference-replacement'}}]);
 assert.equal(db.templateContext('template').id,'canonical');assert.equal(db.getRecord('contexts','replacement').value.template.id,'template');
 await new Promise(resolve=>setTimeout(resolve,5));db.commit([{bucket:'contexts',id:'user-edit',expectedVersion:null,stamp:'u1',value:{id:'user-edit',template:{id:'template'},sourceXml:'updated user template'}}]);assert.equal(db.templateContext('template').id,'user-edit');
});
