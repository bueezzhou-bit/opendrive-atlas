import assert from 'node:assert/strict';
import {readFile,writeFile,copyFile,mkdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
import {buildFunctionalReferences,functionalMatrixCases} from './build-functional-scenario-matrix.mjs';
import {reviewScenarioQuality} from '../src/domain/scenario-quality-review.js';
import {children,parseXml} from '../src/domain/xml-lite.js';
import {parseViewerRoad,sampleViewerRoad} from '../src/domain/viewer-map.js';

const stage=process.argv[2];
if(!stage)throw Error('Pass an isolated staging directory');
const collection='motion-quality-v1',selected=[4,12,18,20,22,51,60];
const originals=functionalMatrixCases();
const cases=selected.map(number=>{
  const id='FM-'+String(number).padStart(3,'0'),original=originals[number-1];
  return {...original,id,title:original.title+'（运动复核版）'};
});
const {entries}=await buildFunctionalReferences(cases,stage,{collection});
const library=path.resolve('vendor/scenario/esmini-3.9.0/esmini/bin',process.platform==='win32'?'esminiLib.dll':'libesminiLib.so');
const proof=[];
for(const entry of entries){
  const dir=path.join(stage,entry.standardCaseId),job=path.join(dir,'native');
  await mkdir(job);
  for(const name of ['map.xodr','FunctionalActors.xosc'])await copyFile(path.join(dir,name),path.join(job,name));
  await copyFile(path.join(dir,'scene.xosc'),path.join(job,'scenario.xosc'));
  const plan=JSON.parse(await readFile(path.join(dir,'execution-plan.json'),'utf8'));
  await writeFile(path.join(job,'config.json'),JSON.stringify({library,duration:plan.duration+1,preserveTrajectoryVertices:true}));
  const engine=spawnSync(process.env.ATLAS_PYTHON??'python',['scripts/scenario-runtime/run-scenario.py',job],{encoding:'utf8',timeout:120000});
  assert.equal(engine.status,0,engine.stderr||engine.error?.message);
  const run=JSON.parse(await readFile(path.join(job,'result.json'),'utf8'));
  Object.assign(run,{ego:'Ego',rulePresentation:plan});
  const [mapXml,xml,catalog]=await Promise.all(['map.xodr','scene.xosc','FunctionalActors.xosc'].map(name=>readFile(path.join(dir,name),'utf8')));
  const originalMap=await readFile(path.resolve('src/web/assets/scenario-library/functional-matrix',entry.standardCaseId,'map.xodr'),'utf8');
  assert.equal(mapXml,originalMap,entry.id+' map changed');
  const quality=reviewScenarioQuality({xml,mapXml,mapName:'map.xodr',catalogs:[catalog],run});
  assert.equal(quality.status,'passed',entry.id+' '+JSON.stringify(quality.checks));
  const shapes=children(parseXml(mapXml),'road').map(node=>{
    const {positions,white,yellow}=sampleViewerRoad(parseViewerRoad(node));
    return {positions:[...positions],white:[...white],yellow:[...yellow]};
  });
  await writeFile(path.join(dir,'map-preview.json'),JSON.stringify({shapes,signals:[]}));
  await writeFile(path.join(dir,'preview.json'),JSON.stringify({points:run.frames[0].states.map(state=>({name:state.name,point:state.position,heading:state.heading})),rulePresentation:plan}));
  await writeFile(path.join(dir,'replay.bin'),gzipSync(JSON.stringify(run)));
  Object.assign(entry,{importable:true,executionValidated:true,libraryStatus:'reference-validated',validationScope:'reference-motion-quality',
    qualityReview:{originalTemplateId:'functional-matrix-'+entry.standardCaseId.toLowerCase()},source:'参考运动复核 v1',
    validation:'保留原道路，以 esmini 复测交通参与者的连续运动及终止。'});
  delete entry.semanticRevision;
  proof.push({id:entry.id,frames:run.frames.length,checks:quality.checks});
  console.log(entry.id);
}
await writeFile(path.join(stage,'index.json'),JSON.stringify({version:1,entries},null,2)+'\n');
await writeFile(path.join(stage,'verification.json'),JSON.stringify({passed:true,entries:proof},null,2)+'\n');
