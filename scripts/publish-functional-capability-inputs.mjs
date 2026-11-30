import {readFile,writeFile,mkdir,copyFile,rename,stat,cp} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {CAPABILITY_CAMPAIGN_ID} from '../src/domain/functional-capability-campaign.js';
const [stage,audit]=process.argv.slice(2);if(!stage||!audit)throw Error('Pass verified stage and audit directories');
const json=async p=>JSON.parse(await readFile(p,'utf8')),hash=buffer=>createHash('sha256').update(buffer).digest('hex');
const index=await json(path.join(stage,'index.json')),schema=await json(path.join(audit,'local-schemas.json')),browser=await json(path.join(audit,'local-browser-report.json')),visual=await json(path.join(audit,'contact-review.json'));
if(!schema.passed||schema.documents!==index.entries.length*3||!browser.passed||browser.cases.length!==index.entries.length||!visual.passed||visual.ids.length!==index.entries.length)throw Error('Incomplete capability input acceptance');
for(const entry of index.entries){
 if(!/^FC-\d{3}-\d{3}$/.test(entry.standardCaseId))throw Error('Invalid capability package identifier');
 const id=entry.standardCaseId,dir=path.join(stage,id),proof=await json(path.join(dir,'native-validation.json')),replay=await json(path.join(dir,'visual-review.json')),plan=await json(path.join(dir,'execution-plan.json'));
 if(entry.capabilityCampaign?.id!==CAPABILITY_CAMPAIGN_ID||plan.capabilityContract?.id!==id||!proof.passed||!proof.checks.every(c=>c.pass)||proof.repetitions?.length!==3||new Set(proof.repetitions.map(r=>r.trajectorySha256)).size!==1||!replay.passed||replay.moments.length!==4||replay.replaySha256!==proof.replaySha256||!visual.ids.includes(id))throw Error('Missing input evidence: '+id);
 for(const [name,key]of [['scene.xosc','sceneSha256'],['map.xodr','mapSha256'],['FunctionalActors.xosc','catalogSha256'],['execution-plan.json','planSha256']]){
  const digest=hash(await readFile(path.join(dir,name)));if(digest!==proof.evidenceInputs[key]||name!=='execution-plan.json'&&!schema.items.some(row=>row.id===id&&row.file===name&&row.passed&&row.sha256===digest))throw Error('Stale input evidence: '+id+'/'+name);
 }
 if(replay.sceneSha256!==proof.evidenceInputs.sceneSha256||replay.mapSha256!==proof.evidenceInputs.mapSha256||!browser.cases.some(row=>row.id===id&&row.replaySha256===proof.replaySha256))throw Error('Stale replay evidence: '+id);
 Object.assign(entry,{importable:true,executionValidated:true,capabilityInputStatus:'engineering-input-validated',coverageStatus:'partial-capability-coverage',libraryStatus:'reference-input-validated',validationScope:'engineering-input-and-reference-motion',validation:'工程输入与参考轨迹已校验；具体场景30/10/10单独统计，真实接口和被测系统能力未验证'});
}
const library=fileURLToPath(new URL('../src/web/assets/scenario-library/',import.meta.url)),destination=path.join(library,'functional-capabilities');
const replacing=Boolean(await stat(destination).catch(()=>null));let oldEntries=[];
if(replacing){
 if(!process.argv.includes('--replace-reviewed'))throw Error('Preserve existing capability packages; explicit reviewed replacement required');
 const old=await json(path.join(destination,'index.json'));
 oldEntries=old.entries;
 if(old.entries.some(e=>!index.entries.some(n=>n.id===e.id)))throw Error('Reviewed replacement must retain every existing template');
}
const temporary=path.join(library,'.functional-capabilities-'+randomUUID());await mkdir(temporary);
for(const entry of index.entries){const id=entry.standardCaseId;await mkdir(path.join(temporary,id));for(const name of ['scene.xosc','map.xodr','FunctionalActors.xosc','execution-plan.json','native-validation.json','visual-review.json','preview.json','map-preview.json','replay.bin','route.json']){const file=path.join(stage,id,name);if(name==='route.json'&&!(await stat(file).catch(()=>null)))continue;await copyFile(file,path.join(temporary,id,name));}
 if(replacing&&entry.trafficInterference&&oldEntries.some(e=>e.id===entry.id)){
  const previous=path.join(destination,id),original=path.join(previous,'input-reference');
  await cp(await stat(original).catch(()=>null)?original:previous,path.join(temporary,id,'input-reference'),{recursive:true,errorOnExist:true,force:false});
  entry.originalInputReference={scenario:`functional-capabilities/${id}/input-reference/scene.xosc`,map:`functional-capabilities/${id}/input-reference/map.xodr`,catalogs:[`functional-capabilities/${id}/input-reference/FunctionalActors.xosc`]};
  entry.referenceSources=entry.referenceSources.filter(r=>r.name!=='原始无交通干扰功能输入');
  entry.referenceSources.push({name:'原始无交通干扰功能输入',url:'/assets/scenario-library/'+entry.originalInputReference.scenario,scope:'原始字段、场景文件及执行回放完整保留；新增交通干扰不替代真实接口验收'});
 }
}
await writeFile(path.join(temporary,'index.json'),JSON.stringify(index,null,2));await copyFile(path.join(audit,'contact-review.json'),path.join(temporary,'visual-contact-review.json'));await copyFile(path.join(audit,'local-schemas.json'),path.join(temporary,'schema-validation.json'));
let backup;if(replacing){backup=path.join(library,'.functional-capabilities-before-'+randomUUID());if(path.dirname(path.resolve(backup))!==path.resolve(library)||path.dirname(path.resolve(destination))!==path.resolve(library))throw Error('Unsafe publication move');await rename(destination,backup);}
try{await rename(temporary,destination);}catch(error){if(backup)await rename(backup,destination);throw error;}
console.log(JSON.stringify({published:index.entries.length,destination,backup,scope:'reference inputs only; per-template concrete quotas remain separately audited'}));
