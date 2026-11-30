import {assessReferenceBaseline} from '../src/domain/scenario-reference-classification.js';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {evaluateScenarioRisk} from '../src/domain/scenario-risk.js';
import {brakingReferenceOutcome} from '../src/domain/scenario-braking-comparison.js';
const root='output/scenario-remediation-20261128',source='output/scenario-deep-audit-20261128',hash=s=>createHash('sha256').update(s).digest('hex');await mkdir(root,{recursive:true});
const manifest=JSON.parse(await readFile(source+'/reference-cases/index.json','utf8')),results=[];
for(const item of manifest.cases){const run=JSON.parse(gunzipSync(await readFile(source+'/native/'+hash(item.templateId)+'.json.gz')));run.ego??=run.entities.find(e=>/^ego$|^host$|^hero$/i.test(e.name))?.name??run.entities.find(e=>!e.referenceOnly&&['car','truck','bus','van','motorcycle','bicycle'].includes(e.category))?.name??run.entities[0].name;
 const folder=source+'/reference-cases/extracted/'+item.templateId,xml=await readFile(folder+'/scenario.xosc','utf8'),catalogNames=await (await import('node:fs/promises')).readdir(folder+'/catalogs').catch(()=>[]),catalogs=await Promise.all(catalogNames.map(name=>readFile(folder+'/catalogs/'+name,'utf8'))),assessment=assessReferenceBaseline({xml,catalogs,run,ego:run.ego}),{risk,outcome,kind}=assessment;
 const row={id:item.id,templateId:item.templateId,ego:run.ego,kind,risk,outcome,assessment,classificationModel:'fixed-authored-reference-dual-braking-v1',scope:'Fixed original-action baseline; recorded-motion collision proxy, not parameter rarity or DUT compliance'};results.push(row);console.log(JSON.stringify({templateId:item.templateId,kind,status:risk.status,braking:outcome.state,diagnostics:risk.diagnostics}));await writeFile(root+'/baseline-assessments.json',JSON.stringify(results,null,2));}
