import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {libraryAvailability} from '../src/web/scenario-library-availability.js';
import {parseXml,descendants} from '../src/domain/xml-lite.js';
const base='src/web/assets/scenario-library',root=base+'/road-rule-standard-20261123',json=async p=>JSON.parse(await readFile(p,'utf8'));
test('new attachment retains old templates and separates ten definition cases from execution evidence',async()=>{
 const index=await json(root+'/index.json'),old=await json(base+'/road-rules/index.json');assert.equal(old.entries.length,111);assert.equal(index.entries.length,206);assert.equal(Object.keys(index.annotations).length,65);const active=Boolean(index.runtimeAnnotations),ids=new Set(old.entries.map(e=>e.id));for(const e of index.entries){assert(!ids.has(e.id));ids.add(e.id);assert.equal(e.importable,active);assert.equal(libraryAvailability(e).label,active?'本地输入 · 回放校核通过':'定义模板 · 10例待模型绑定');}
 let cases=0,runnable=0;for(const annotation of [...index.entries,...Object.entries(index.annotations).map(([id,a])=>({...a,...index.runtimeAnnotations?.[id]}))]){const d=await json(base+'/'+annotation.standardDefinitionFile);assert.equal(d.cases.length,10);assert.equal(new Set(d.cases.map(c=>JSON.stringify(c.parameters))).size,10);assert.equal(d.sutEvaluated,false);assert.equal(d.source.sha256,index.sourceSha256);for(const c of d.cases){cases++;const item=await json(base+'/'+c.file);assert.equal(item.sutEvaluated,false);if(c.scenario){runnable++;const xml=parseXml(await readFile(base+'/'+c.scenario,'utf8'));for(const n of descendants(xml,'LogicFile'))await access(path.resolve(path.dirname(base+'/'+c.scenario),n.attributes.filepath));for(const n of descendants(xml,'Directory'))await access(path.resolve(path.dirname(base+'/'+c.scenario),n.attributes.path,'RuleActors.xosc'));}else assert.equal(item.executionStatus,'not-executed-model-pending');}}
 assert.equal(cases,2710);assert.equal(runnable,active?2710:580);
});
test('all new definition and case resources retain their declared content fingerprints',async()=>{const index=await json(root+'/index.json');for(const ref of index.files){const bytes=await readFile(base+'/'+ref.file);assert.equal(bytes.length,ref.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),ref.sha256);}});
