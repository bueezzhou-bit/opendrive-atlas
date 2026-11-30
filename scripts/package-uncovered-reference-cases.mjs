import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {buildScenarioPackage} from '../src/domain/scenario-package.js';
import {createSceneTags} from '../src/domain/scenario-labels.js';
const root='output/scenario-deep-audit-20261128',hash=s=>createHash('sha256').update(s).digest('hex'),coverage=JSON.parse(await readFile(root+'/coverage.json','utf8')),proof=JSON.parse(await readFile(root+'/native-validation.json','utf8')),entries=new Map(JSON.parse(await readFile(root+'/templates.json','utf8')).map(e=>[e.id,e])),cases=[];
await mkdir(root+'/reference-cases',{recursive:true});
const resource=async p=>readFile(p.startsWith('/assets/')?'src/web'+p:'src/web/assets/scenario-library/'+p);
for(const gap of coverage.zeroCaseTemplates){const native=proof.rows.find(p=>p.id===gap.id);if(!native?.passed)continue;const e=entries.get(gap.id),xml=(await resource(e.executionScenario??e.scenario)).toString('utf8'),map=await resource(e.map),catalogs=await Promise.all(e.catalogs.map(async p=>({name:p.split('/').at(-1),xml:(await resource(p)).toString('utf8')}))),run=JSON.parse(gunzipSync(await readFile(root+'/native/'+hash(e.id)+'.json.gz')));
 if(hash(xml)!==native.sceneSha256||hash(map)!==native.mapSha256)throw Error('Native proof source changed');
 const id='reference-check-20261128-'+e.id,labels=await createSceneTags({id,templateId:e.id,title:e.title,xml,mapXml:await new Blob([map]).text(),catalogs,run,functional:e.functional??{}}),zip=await buildScenarioPackage({xml,name:e.title,sourceMap:new Blob([map]),catalogs,sceneTags:labels,tagContext:{id,templateId:e.id,title:e.title,functional:e.functional??{}}}),file=e.id+'.zip';await writeFile(root+'/reference-cases/'+file,new Uint8Array(await zip.arrayBuffer()));cases.push({id,templateId:e.id,file,classificationStatus:'unclassified_reference_execution',originalActionsPreserved:true,nativeSourceProof:native.sceneSha256,sutEvaluated:false});}
await writeFile(root+'/reference-cases/index.json',JSON.stringify({cases,scope:'Runnable original-action baseline cases; not invented nominal/danger/edge classes and not automatically admitted as qualified library assets'},null,2));console.log(JSON.stringify({generated:cases.length,originalActionsPreserved:true}));
