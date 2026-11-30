import {readFile,writeFile,copyFile,mkdir,rename,stat} from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
const [stage,audit]=process.argv.slice(2);if(!stage||!audit)throw Error('Pass staging and audit directories');
const hash=b=>createHash('sha256').update(b).digest('hex'),read=async f=>JSON.parse(await readFile(f,'utf8'));
const catalogue=await read(path.join(stage,'source-catalogue.json')),index=await read(path.join(stage,'index.json')),schemas=await read(path.join(audit,'schemas-confirmed.json')),browser=await read(path.join(audit,'browser-report.json')),human=await read(path.join(audit,'visual-contact-review.json'));
if(index.entries.length!==44||!schemas.passed||schemas.documents!==132||!browser.passed||browser.cases.length!==44||!human.passed||human.ids.length!==44)throw Error('Missing complete source/schema/native/browser/visual evidence');
const cases=catalogue.sources.flatMap(s=>s.cases),files=['scene.xosc','map.xodr','FunctionalActors.xosc','specification.json','execution-plan.json','native-validation.json','visual-review.json','map-preview.json','preview.json','replay.bin'];
for(const entry of index.entries){
 const id=entry.standardCaseId,folder=path.join(stage,id),native=await read(path.join(folder,'native-validation.json')),visual=await read(path.join(folder,'visual-review.json'));
 if(!cases.some(c=>c.id===id)||!human.ids.includes(id)||!native.passed||!visual.passed)throw Error('Unverified '+id);
 if(native.repetitions?.length!==3||native.repetitions.some(r=>!r.ended||r.trajectorySha256!==native.repetitions[0].trajectorySha256))throw Error('Incomplete repeatability evidence '+id);
 for(const [file,key]of [['scene.xosc','sceneSha256'],['map.xodr','mapSha256'],['FunctionalActors.xosc','catalogSha256'],['execution-plan.json','planSha256']]){
  const value=hash(await readFile(path.join(folder,file)));if(value!==native.evidenceInputs[key])throw Error('Stale native evidence '+id+'/'+file);
  if(file!=='execution-plan.json'&&!schemas.items.some(e=>e.id===id&&e.file===file&&e.passed&&e.sha256===value))throw Error('Stale schema evidence '+id+'/'+file);
 }
 if(visual.sceneSha256!==native.evidenceInputs.sceneSha256||visual.mapSha256!==native.evidenceInputs.mapSha256||visual.replaySha256!==native.replaySha256)throw Error('Stale visual evidence '+id);
 if(!browser.cases.some(c=>c.id===id&&c.replaySha256===visual.replaySha256))throw Error('Browser evidence mismatch '+id);
 Object.assign(entry,{importable:true,libraryStatus:'reference-validated',nativeExecutionValidated:true,executionValidated:true,validation:'送审稿所选参考组合通过结构、执行和可视化核对；不是被测系统功能验收',standardValidation:{scope:'selected-reference-subcase',sceneSha256:visual.sceneSha256,mapSha256:visual.mapSha256,replaySha256:visual.replaySha256,pending:cases.find(c=>c.id===id).pending.length}});
}
const base=path.resolve(new URL('../src/web/assets/scenario-library/',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')),destination=path.join(base,'functional-standards'),temporary=path.join(base,'.functional-standards-'+randomUUID());
if(path.dirname(destination)!==base||path.dirname(temporary)!==base)throw Error('Output escapes library');
if(await stat(destination).catch(()=>null))throw Error('Published packages already exist; preserve them and publish an explicit new version');
await mkdir(temporary);
for(const entry of index.entries){const id=entry.standardCaseId;await mkdir(path.join(temporary,id));for(const name of files)await copyFile(path.join(stage,id,name),path.join(temporary,id,name));for(const name of cases.find(c=>c.id===id).sourceImages)await copyFile(path.join(stage,name),path.join(temporary,name));}
await copyFile(path.join(stage,'source-catalogue.json'),path.join(temporary,'source-catalogue.json'));await copyFile(path.join(audit,'schemas-confirmed.json'),path.join(temporary,'schema-validation.json'));await copyFile(path.join(audit,'visual-contact-review.json'),path.join(temporary,'visual-contact-review.json'));
await writeFile(path.join(temporary,'index.json'),JSON.stringify(index,null,2)+'\n');await rename(temporary,destination);console.log(JSON.stringify({published:index.entries.length,destination}));
