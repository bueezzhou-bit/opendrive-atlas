import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {parseXml,serializeXml,child} from '../src/domain/xml-lite.js';
const [sourceStage,stage]=process.argv.slice(2),index=JSON.parse(await readFile(sourceStage+'/index.json','utf8')),counts=new Map((await(await fetch('http://127.0.0.1:3100/api/storage/template-counts',{signal:AbortSignal.timeout(20000)})).json()).groups.map(g=>[g.id,g])),entries=[],hash=v=>createHash('sha256').update(v).digest('hex');
for(const entry of index.entries){
 const source=path.join(sourceStage,entry.standardCaseId),old=JSON.parse(await readFile(source+'/execution-plan.json','utf8')),interior=d=>d.min===d.max?1:Math.max(0,Math.round((d.max-d.min)/d.step)-1),capacity=old.generalization.dimensions.reduce((n,d)=>n*interior(d),1);
 if(capacity>=30)continue;const current=counts.get(entry.id)??{},nominal=Math.max(0,30-(current.nominal??0)),edge=Math.max(0,10-(current.edge??0));if(!nominal&&!edge)continue;
 const speed=old.generalization.dimensions[0];if(speed.id!=='parameter:AtlasSpeedFactor')throw Error('Review source speed dimension');
 const sourceXml=await readFile(source+'/scene.xosc','utf8'),root=parseXml(sourceXml),declarations=child(root,'ParameterDeclarations');declarations.children=declarations.children.filter(n=>n.attributes?.name!=='AtlasSpeedFactor');
 declarations.children.push({name:'ParameterDeclaration',attributes:{name:'AtlasSpeedPercent',parameterType:'int',value:String(Math.round(speed.max*100))},children:[],text:''});
 const xml=serializeXml(root).replace(/\$AtlasSpeedFactor\b/g,'($AtlasSpeedPercent / 100)'),id='parameter:AtlasSpeedPercent',excluded=[];
 for(let i=0;i<=Math.round((speed.max-speed.min)/speed.step);i++)excluded.push(Math.round((speed.min+i*speed.step)*100));
 const percent={id,min:Math.round(speed.min*100),max:Math.round(speed.max*100),step:1,integer:true,distribution:'uniform'},dimensions=[percent,...old.generalization.dimensions.slice(1)],constraints=excluded.map(value=>({left:id,op:'!=',value})),allowed=[];
 for(let value=percent.min;value<=percent.max;value++)if(!excluded.includes(value))allowed.push(value);
 const refinedCapacity=allowed.length*dimensions.slice(1).reduce((n,d)=>n*interior(d),1);if(refinedCapacity<nominal)throw Error('Refined grid cannot meet the quantity target: '+entry.id);
 const labels={...old.generalization.labels};delete labels[speed.id];labels[id]='原参考动作速度百分比（%）；1% 网格';
 const validationParameters={AtlasSpeedPercent:allowed.at(-1)};for(const d of dimensions.slice(1))validationParameters[d.id.slice(10)]=Number((d.min+d.step*Math.floor(Math.round((d.max-d.min)/d.step)/2)).toFixed(6));
 const plan={...old,sceneSha256:hash(xml),speedScale:.01,speedDimension:id,additionalTarget:true,cohort:'refined-reference-condition',minimums:{nominalCount:nominal,danger:0,edge},templateMinimums:{nominalCount:30,danger:10,edge:10},generalization:{...old.generalization,dimensions,constraints,labels},validationParameters,refinement:{previousSceneSha256:old.sceneSha256,previousNominalInteriorCapacity:capacity,refinedNominalInteriorCapacity:refinedCapacity,excludedSpeedPercentValues:excluded},assumptions:[...old.assumptions,'速度范围保持原上下限，以百分比细化为1%步长；排除旧5%速度网格，避免重复输入及改写旧分类','新增目标只补当前缺口；原有边缘结果及历史方案原样保留']};
 const dir=path.join(stage,entry.standardCaseId);await mkdir(dir,{recursive:true});for(const name of ['map.xodr','FunctionalActors.xosc','route.json','original-reference.xosc','original-map.xodr'])await writeFile(path.join(dir,name),await readFile(path.join(source,name)));await writeFile(dir+'/scene.xosc',xml);await writeFile(dir+'/execution-plan.json',JSON.stringify(plan,null,2));
 entries.push({...entry,preparedDirectory:dir,generationRequirements:plan.minimums,automaticPreset:{...plan.generalization,riskOptions:plan.riskOptions}});
}
await mkdir(stage,{recursive:true});await writeFile(stage+'/index.json',JSON.stringify({version:1,entries},null,2));console.log(JSON.stringify(entries.map(e=>({caseId:e.standardCaseId,minimums:e.generationRequirements})),null,2));
