import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {parseXml,serializeXml,child,children} from '../src/domain/xml-lite.js';

const [sourceStage,referenceStage,stage]=process.argv.slice(2),index=JSON.parse(await readFile(sourceStage+'/index.json','utf8')),entries=[],hash=v=>createHash('sha256').update(v).digest('hex');
for(const entry of index.entries){const from=path.join(sourceStage,entry.standardCaseId),dir=path.join(stage,entry.standardCaseId),plan=JSON.parse(await readFile(from+'/execution-plan.json','utf8')),reference=JSON.parse(await readFile(path.join(referenceStage,entry.standardCaseId,'execution-plan.json'),'utf8')),root=parseXml(await readFile(from+'/scene.xosc','utf8')),model=children(child(root,'ParameterDeclarations'),'ParameterDeclaration').find(p=>p.attributes.name==='FunctionalRiskModel');
 if(!model)throw Error('Missing declared risk model: '+entry.id);model.attributes.value=reference.riskOptions.baselineModel;
 const dimensions=plan.generalization.dimensions.map(d=>d.id==='parameter:AtlasSpeedFactor'?{...reference.generalization.dimensions.find(p=>p.id===d.id),min:Math.ceil((Math.max(reference.generalization.dimensions.find(p=>p.id===d.id).min,plan.duration/175)-1e-8)*20)/20}:d),xml=serializeXml(root);
 if(dimensions.some(d=>d.min>d.max))throw Error('No complete execution window within the declared model: '+entry.id);
 Object.assign(plan,{sceneSha256:hash(xml),riskOptions:reference.riskOptions,generalization:{...plan.generalization,dimensions},minimums:{nominalCount:0,danger:10,edge:0},cohort:'traffic-interference-danger',assumptions:[...reference.assumptions,'危险输入另加实际改变运动的交通参与者；与参考条件组分别固定输入和评价配置','泛化只按已有红／橙双制动证据收录危险，未达标和证据不足候选保留在任务中']});
 await mkdir(dir,{recursive:true});for(const name of ['map.xodr','FunctionalActors.xosc','route.json','original-reference.xosc','original-map.xodr'])await writeFile(path.join(dir,name),await readFile(path.join(from,name)));await writeFile(dir+'/scene.xosc',xml);await writeFile(dir+'/execution-plan.json',JSON.stringify(plan,null,2));
 entries.push({...entry,preparedDirectory:dir,generationRequirements:plan.minimums,automaticPreset:{...plan.generalization,riskOptions:plan.riskOptions}});
}
await writeFile(stage+'/index.json',JSON.stringify({version:1,entries},null,2));console.log(JSON.stringify({prepared:entries.length,cohort:'traffic-interference-danger'}));
