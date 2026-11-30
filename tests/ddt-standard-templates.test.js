import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {parseXml,child,children,descendants} from '../src/domain/xml-lite.js';
import {inspectScenario} from '../src/domain/scenario-import.js';
import {generalizationDimensions} from '../src/domain/scenario-generalization.js';
const base=new URL('../src/web/assets/scenario-library/functional-standards/',import.meta.url),read=async file=>JSON.parse(await readFile(new URL(file,base),'utf8')),hash=v=>createHash('sha256').update(v).digest('hex');

test('draft-standard extraction covers all 44 source categories, all parameter rows and appendix rows',async()=>{
 const source=await read('source-catalogue.json'),{entries}=await read('index.json'),cases=source.sources.flatMap(s=>s.cases);
 assert.deepEqual(source.sources.map(s=>[s.id,s.cases.length]),[['IX',23],['WZ',21]]);assert.equal(entries.length,44);assert.equal(new Set(entries.map(e=>e.id)).size,44);
 assert.equal(cases.reduce((n,c)=>n+c.parameters.length,0),267);assert.equal(cases.reduce((n,c)=>n+c.appendixTables.reduce((s,t)=>s+t.rows.length-1,0),0),243);
 for(const c of cases){const entry=entries.find(e=>e.standardCaseId===c.id);assert(entry);assert.equal(entry.librarySection,'functional');assert.equal(entry.group,c.id.startsWith('IX')?'路口通行':'作业区通行');assert.equal(entry.description,c.description);assert(c.description.length>20);assert(c.termination.length&&c.requirements.length||c.id==='WZ-001');assert(c.sourceImages.length);for(const image of c.sourceImages)assert((await readFile(new URL(image,base))).length>0);const spec=await read(c.id+'/specification.json');assert.deepEqual(spec.parameters,c.parameters);assert.deepEqual(spec.appendixTables,c.appendixTables);assert.deepEqual(spec.pending,c.pending);assert(!spec.requirements.some(s=>s.startsWith('附录')));}
});

test('published functional templates bind native, XSD and visual evidence to the exact files',async()=>{
 const {entries}=await read('index.json'),schemas=await read('schema-validation.json');assert(schemas.passed);assert.equal(schemas.documents,132);
 for(const e of entries){const id=e.standardCaseId,xml=await readFile(new URL(id+'/scene.xosc',base),'utf8'),map=await readFile(new URL(id+'/map.xodr',base),'utf8'),catalog=await readFile(new URL(id+'/FunctionalActors.xosc',base),'utf8'),native=await read(id+'/native-validation.json'),visual=await read(id+'/visual-review.json'),run=JSON.parse(gunzipSync(await readFile(new URL(id+'/replay.bin',base))));
  assert(e.importable&&e.executionValidated);assert(native.passed&&visual.passed);assert(native.checks.every(c=>c.pass),id);assert.equal(native.repetitions.length,3);assert(native.repetitions.every(r=>r.ended));assert.equal(new Set(native.repetitions.map(r=>r.trajectorySha256)).size,1);assert.equal(native.evidenceInputs.sceneSha256,hash(xml));assert.equal(native.evidenceInputs.mapSha256,hash(map));assert.equal(native.evidenceInputs.catalogSha256,hash(catalog));assert.equal(visual.sceneSha256,hash(xml));assert.equal(visual.mapSha256,hash(map));assert.equal(visual.replaySha256,hash(JSON.stringify(run)));assert.equal(native.replaySha256,visual.replaySha256);assert.equal(visual.moments.length,3);assert(run.ended&&run.frames.length>700);assert.equal(inspectScenario(xml).sourceMap,'map.xodr');assert.equal(child(parseXml(catalog),'Catalog').attributes.name,'FunctionalActors');assert.equal(parseXml(map).name,'OpenDRIVE');
  for(const [file,sha]of [['scene.xosc',hash(xml)],['map.xodr',hash(map)],['FunctionalActors.xosc',hash(catalog)]])assert(schemas.items.some(s=>s.id===id&&s.file===file&&s.sha256===sha&&s.passed));
  const spec=await read(id+'/specification.json');for(const p of spec.execution.parameters)if(p.type==='number')assert(Number(p.selected)>=p.min&&Number(p.selected)<=p.max,id+': '+p.name+' baseline outside source range');
  if(['IX-011','IX-013','IX-014'].includes(id)){const expected={'IX-011':['2','左侧直行'],'IX-013':['0','右侧来车合流'],'IX-014':['1','对向来车合流']}[id];assert.equal(run.frames[0].states.find(s=>s.name==='Target').sourceRoadId,expected[0]);assert.equal(spec.execution.parameters.find(p=>p.name.includes('行驶方向')).selected,expected[1]);}
  if(id==='IX-016')assert(run.sourceSignals.some(s=>s.id==='S-Ego'));
 }
});

test('source conflicts remain pending, source labels are not automatic risk admission, and inert inputs cannot become numeric coverage dimensions',async()=>{
 const source=await read('source-catalogue.json'),cases=source.sources.flatMap(s=>s.cases),{entries}=await read('index.json');assert.equal(source.decisions.parameterPriority,'main-text');
 const mobile=cases.find(c=>c.id==='WZ-009');assert(mobile.pending.some(p=>p.code==='appendix-outside-main-range'&&p.value===100));assert.equal(source.sources.find(s=>s.id==='WZ').comments.length,21);
 for(const e of entries){assert(!e.functional.levelConfigurations.L1);assert(e.functional.levelConfigurations.L3);if(e.standardCaseId==='IX-023')assert(!e.functional.levelConfigurations.L2);const xml=await readFile(new URL(e.standardCaseId+'/scene.xosc',base),'utf8'),root=parseXml(xml),plan=await read(e.standardCaseId+'/execution-plan.json');for(const p of children(child(root,'ParameterDeclarations'),'ParameterDeclaration').filter(p=>p.attributes.name.startsWith('Source_')))assert.equal(p.attributes.parameterType,'string');assert(generalizationDimensions(xml).dimensions.every(d=>!d.parameterName?.startsWith('Source_')));assert(plan.limitations.some(s=>s.includes('未接入被测系统')));assert(!('kind' in e));}
});
