import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {parseXml,serializeXml,child,descendants} from '../src/domain/xml-lite.js';

const [sourceStage,stage]=process.argv.slice(2),index=JSON.parse(await readFile(sourceStage+'/index.json','utf8')),entries=[],hash=v=>createHash('sha256').update(v).digest('hex'),expr=v=>'${'+v+'}',inner=v=>String(v).startsWith('${')?String(v).slice(2,-1):String(v),ceil=v=>Math.ceil((v-1e-8)*20)/20,floor=v=>Math.floor((v+1e-8)*20)/20;
for(const entry of index.entries){
 const from=path.join(sourceStage,entry.standardCaseId),dir=path.join(stage,entry.standardCaseId),old=JSON.parse(await readFile(from+'/execution-plan.json','utf8')),raw=await readFile(from+'/original-reference.xosc'),root=parseXml(raw.toString()),story=child(root,'Storyboard'),declarations=child(root,'ParameterDeclarations'),maximum=old.maximumObservedSpeedMps,duration=entry.standardCaseId==='FM-057'?40:old.duration;
 const lowMax=Math.min(1.2,floor(4/maximum)),lowMin=ceil(Math.max(.3,duration/170)),low=lowMax>=lowMin;
 const factorMin=low?Math.max(lowMin,ceil(lowMax-.35)):.8,factorMax=low?lowMax:1.2;
 for(const vertex of descendants(story,'Vertex'))vertex.attributes.time=expr('('+inner(vertex.attributes.time)+') / $AtlasSpeedFactor');
 for(const timing of descendants(story,'Timing'))timing.attributes.offset=expr('('+inner(timing.attributes.offset??0)+') / $AtlasSpeedFactor');
 for(const condition of descendants(story,'SimulationTimeCondition'))condition.attributes.value=expr('('+inner(condition.attributes.value)+') / $AtlasSpeedFactor');
 for(const dynamics of [...descendants(story,'SpeedActionDynamics'),...descendants(story,'LaneChangeActionDynamics'),...descendants(story,'LaneOffsetActionDynamics')])if(dynamics.attributes.dynamicsDimension==='time')dynamics.attributes.value=expr('('+inner(dynamics.attributes.value)+') / $AtlasSpeedFactor');
 for(const speed of descendants(story,'AbsoluteTargetSpeed'))speed.attributes.value=expr('('+inner(speed.attributes.value)+') * $AtlasSpeedFactor');
 const fog=descendants(story,'Fog'),surface=descendants(story,'RoadCondition');if(fog.length!==1||surface.length!==1)throw Error('Review scoped environment actions for '+entry.id);
 const visibility=Number(fog[0].attributes.visualRange),friction=Number(surface[0].attributes.frictionScaleFactor);if(!Number.isFinite(visibility)||visibility<50||!Number.isFinite(friction)||friction<.5)throw Error('Unsupported source environment '+entry.id);
 fog[0].attributes.visualRange='$AtlasVisibilityM';surface[0].attributes.frictionScaleFactor='$AtlasFriction';
 const values=[['AtlasSpeedFactor','double',1],['AtlasVisibilityM','double',visibility],['AtlasFriction','double',friction],['FunctionalRiskModel','string',low?'low-speed-signed-motion-v1':'unbraked-route-v1']];
 for(const [name,parameterType,value]of values)declarations.children.push({name:'ParameterDeclaration',attributes:{name,parameterType,value:String(value)},children:[],text:''});
 const map=await readFile(from+'/map.xodr'),catalog=await readFile(from+'/FunctionalActors.xosc'),xml=serializeXml(root),dimensions=[{id:'parameter:AtlasSpeedFactor',min:factorMin,max:factorMax,step:.05,distribution:'uniform'},{id:'parameter:AtlasVisibilityM',min:Math.max(30,Math.ceil(visibility*.2/10)*10),max:visibility,step:10,distribution:'uniform'},{id:'parameter:AtlasFriction',min:ceil(friction*.7),max:floor(friction),step:.05,distribution:'uniform'}];
 const plan={...old,sceneSha256:hash(xml),mapSha256:hash(map),catalogSha256:hash(catalog),duration,riskOptions:{...old.riskOptions,baselineModel:low?'low-speed-signed-motion-v1':'unbraked-route-v1'},generalization:{dimensions,parameters:{},labels:{'parameter:AtlasSpeedFactor':'参考动作的同步时序倍率；低速组最大4m/s','parameter:AtlasVisibilityM':'原天气条件下的可见距离（m）','parameter:AtlasFriction':'原路面条件的摩擦比例'}},minimums:{nominalCount:30,danger:0,edge:10},assumptions:['独立参考条件组：保留所有原参与者、空间轨迹及本地状态；不增加交通干扰','可见距离和摩擦输入绑定实际环境字段，并随回放／导出保留；开放环轨迹不证明感知与轮胎动力学响应','低速组明确限制在4m/s以内，保留原减速和挡位；不能代表原功能单元的完整运行域','参数域为工程设定；标称仅指本配置中完成执行且通过现有非危险、非边缘规则的样本','危险交通干扰在另一个明确记录的方案中评估，不混用风险模型或覆盖分母']};delete plan.anchor;delete plan.roadExtensions;
 await mkdir(dir,{recursive:true});for(const [name,value]of [['scene.xosc',xml],['map.xodr',map],['FunctionalActors.xosc',catalog],['execution-plan.json',JSON.stringify(plan,null,2)],['route.json',await readFile(from+'/route.json')],['original-reference.xosc',raw],['original-map.xodr',await readFile(from+'/original-map.xodr')]])await writeFile(path.join(dir,name),value);
 entries.push({...entry,preparedDirectory:dir,automaticPreset:{...plan.generalization,riskOptions:plan.riskOptions},generationRequirements:plan.minimums});
}
await writeFile(stage+'/index.json',JSON.stringify({version:1,entries},null,2));console.log(JSON.stringify({prepared:entries.length,scope:'reference-environment-cohort'}));
