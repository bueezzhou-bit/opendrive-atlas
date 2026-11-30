import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {parseXml,child,children,descendants} from '../src/domain/xml-lite.js';
const base=new URL('../src/web/assets/scenario-library/functional-expansion/',import.meta.url),read=async p=>JSON.parse(await readFile(new URL(p,base),'utf8')),hash=v=>createHash('sha256').update(v).digest('hex');
test('six road reference families bind exact native and visual evidence without claiming 43-unit coverage',async()=>{
 const {entries}=await read('index.json');assert.equal(entries.length,6);assert.deepEqual(entries.map(e=>e.group),['高速公路通行','城市快速路通行','隧道通行','匝道通行','环岛通行','掉头通行']);
 for(const e of entries){const id=e.standardCaseId,n=await read(id+'/native-validation.json'),v=await read(id+'/visual-review.json'),run=JSON.parse(gunzipSync(await readFile(new URL(id+'/replay.bin',base))));assert(n.passed&&v.passed&&e.importable);assert.equal(n.repetitions.length,3);assert.equal(new Set(n.repetitions.map(r=>r.trajectorySha256)).size,1);for(const [name,key]of [['scene.xosc','sceneSha256'],['map.xodr','mapSha256'],['FunctionalActors.xosc','catalogSha256'],['execution-plan.json','planSha256']])assert.equal(hash(await readFile(new URL(id+'/'+name,base))),n.evidenceInputs[key]);assert.equal(n.replaySha256,hash(JSON.stringify(run)));assert.equal(v.replaySha256,n.replaySha256);assert.match(e.description,/工程示例/);assert(e.referenceSources.length);
  const xml=parseXml(await readFile(new URL(id+'/scene.xosc',base),'utf8'));assert(descendants(xml,'AbsoluteTargetSpeed').some(a=>a.attributes.value==='$EgoSpeed'));
  if(id==='FR-003'){const map=parseXml(await readFile(new URL(id+'/map.xodr',base),'utf8'));assert(descendants(map,'tunnel').length);assert(run.rulePresentation.facilities.some(f=>f.kind==='tunnel'));}
  if(id==='FR-006'){const states=run.frames.map(f=>f.states.find(s=>s.name==='Ego'));assert(Math.abs(Math.atan2(Math.sin(states.at(-1).heading-states[0].heading),Math.cos(states.at(-1).heading-states[0].heading)))>2.8);}
 }
});
test('material ledger preserves workbook classifications and tunnel definitions as unexecuted source records',async()=>{
 const material=await read('material-catalogue.json');assert.equal(material.workbookRecords.length,384);assert.equal(material.tunnelCases.length,17);assert.equal(material.tunnelTables.length,19);assert(material.workbookRecords.every(r=>r.status==='source-only-not-executed'&&r.cells.length>=15));assert(material.tunnelCases.every(c=>c.status==='definition-only-not-executed'&&c.description&&c.parameterSourceText));assert.equal(material.sources.length,2);
});
