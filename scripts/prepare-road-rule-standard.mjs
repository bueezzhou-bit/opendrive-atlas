import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseXml,serializeXml,child,descendants} from '../src/domain/xml-lite.js';
const root='D:/Atlas-runtime/road-rules-20261123',base='src/web/assets/scenario-library',folder='road-rule-standard-20261123',out=base+'/'+folder;
const audit=JSON.parse(await readFile(root+'/coverage-audit.json','utf8')),old=JSON.parse(await readFile(base+'/road-rules/index.json','utf8')).entries,entries=[],annotations={},definitions=[],manifest=[];
const hash=b=>createHash('sha256').update(b).digest('hex'),save=async(p,v)=>writeFile(p,JSON.stringify(v,null,2)+'\n');await mkdir(out,{recursive:true});
for(const row of audit.rows){
 const matched=old.find(e=>row.titleMatches.includes(e.id)),id=matched?.id??'rule-standard-'+row.id,dir=out+'/'+row.id;await mkdir(dir+'/cases',{recursive:true});
 let plan,scene,map,catalog,ready=false;if(matched){const source=base+'/road-rules/'+matched.ruleItemId;plan=JSON.parse(await readFile(source+'/execution-plan.json','utf8'));const review=JSON.parse(await readFile(source+'/repair-review.json','utf8'));scene=await readFile(source+'/scene.xosc','utf8');map=await readFile(source+'/map.xodr');catalog=await readFile(source+'/RuleActors.xosc','utf8');ready=!plan.interfaceUnverified&&!review.interfaceUnverified&&!plan.semanticPending&&hash(scene)===plan.sceneSha256&&hash(map)===plan.mapSha256;}
 const reason=ready?'已有同名参考子情况；仍不代表新附件的全部要求通过':matched?'新附件所需真实功能接口待接入，按用户选择暂不执行':'尚无该细分条目的经核对专属运行条件，需绑定道路设施、参与者、模型和判据；不复用相似标题冒充覆盖';
 const definition={schema:'atlas-rule-definition-v1',id:row.id,templateId:id,title:row.title,category:row.category,source:{status:audit.sourceStatus,sha256:audit.sourceSha256,pdfPage:row.pdfPage,printedPage:row.printedPage,table:row.table,row:row.tableRow,law:row.law,article:row.article,legalTextFragment:row.legalTextFragment},existingReference:matched?{id:matched.id,scene:matched.scenario,map:matched.map,selectedCase:plan.selectedCase}:null,executionStatus:ready?'reference-validation-pending':'model-binding-pending',bindingReason:reason,sutEvaluated:false,requiredRepeats:3,caseCount:10,cases:[]};
 for(let i=0;i<10;i++){
  const serial=String(i+1).padStart(2,'0'),sf=Number((.91+i*.01).toFixed(2)),caseId=row.id+'-'+serial;
  const parameters=ready?{RuleSpeedFactor:sf}:{initialSpeedKmh:10+i*2,observationSeconds:20+i,triggerDelaySeconds:Number((1+i*.2).toFixed(1))};
  if(!ready&&/载质|载重|载物|载货|装载|行李架|超限/.test(row.title))Object.assign(parameters,{engineeringRatedLoadKg:1000,actualLoadKg:500+i*100});
  if(!ready&&/载人|载客|乘员|作业人员|安全带/.test(row.title))Object.assign(parameters,{engineeringRatedOccupants:5,actualOccupants:1+i,seatbeltFastened:i%2===0});
  const data={schema:'atlas-rule-case-definition-v1',id:caseId,requirementId:row.id,templateId:id,source:definition.source,parameters,parameterBasis:'工程示例采样，不是车型核定值或新增法规阈值；实际测试需确认车型、ODC与接口绑定',expectedBehavior:row.title,modelBinding:ready?'existing-selected-reference':'pending',executionStatus:ready?'queued':'not-executed-model-pending',sutEvaluated:false,repeatsRequired:3,referenceOnly:true};
  if(ready){const tree=parseXml(scene),declarations=child(tree,'ParameterDeclarations');if(!declarations)throw Error('Missing declarations');declarations.children.push({name:'ParameterDeclaration',attributes:{name:'RuleSpeedFactor',parameterType:'double',value:String(sf)},children:[],text:''});const expr=v=>'${('+v+') / $RuleSpeedFactor}';
   for(const n of descendants(tree,'Vertex'))n.attributes.time=expr(n.attributes.time);
   for(const n of descendants(tree,'Timing'))n.attributes.offset=expr(n.attributes.offset??0);
   for(const n of descendants(tree,'SimulationTimeCondition'))n.attributes.value=expr(n.attributes.value);
   for(const n of descendants(tree,'Condition'))if(Number(n.attributes.delay))n.attributes.delay=expr(n.attributes.delay);
   for(const n of descendants(tree,'Phase'))if(n.attributes.duration)n.attributes.duration=expr(n.attributes.duration);
   for(const n of [...descendants(tree,'SpeedActionDynamics'),...descendants(tree,'LaneChangeActionDynamics'),...descendants(tree,'LaneOffsetActionDynamics')])if(n.attributes.dynamicsDimension==='time')n.attributes.value=expr(n.attributes.value);
   for(const n of descendants(tree,'AbsoluteTargetSpeed'))n.attributes.value='${('+n.attributes.value+') * $RuleSpeedFactor}';
   for(const n of descendants(tree,'LogicFile'))n.attributes.filepath='../../../road-rules/'+matched.ruleItemId+'/map.xodr';
   for(const n of descendants(tree,'Directory'))n.attributes.path='../../../road-rules/'+matched.ruleItemId;
   const xml='<?xml version="1.0" encoding="UTF-8"?>\n'+serializeXml(tree);await writeFile(dir+'/cases/'+serial+'.xosc',xml);data.scenario=folder+'/'+row.id+'/cases/'+serial+'.xosc';data.map=matched.map;data.catalogs=matched.catalogs;data.sceneSha256=hash(xml);data.mapSha256=hash(map);data.duration=Math.ceil(plan.duration/sf+1);manifest.push({...data,ruleItemId:matched.ruleItemId});
  }
  const file=folder+'/'+row.id+'/cases/'+serial+'.json';definition.cases.push({id:caseId,file,parameters,executionStatus:data.executionStatus,scenario:data.scenario??null});await save(base+'/'+file,data);
 }
 await save(dir+'/definition.json',definition);definitions.push(definition);
 const definitionFile=folder+'/'+row.id+'/definition.json',reference={standardDefinitionFile:definitionFile,standardCaseDefinitions:10,standardDraftVersion:'2025007785',ruleCategory:row.category,ruleSubcategory:row.law+' '+row.article};
 if(matched)annotations[matched.id]=reference;else entries.push({id,title:row.title,librarySection:'rules',group:row.category,ruleCategory:row.category,ruleSubcategory:row.law+' '+row.article,ruleSubject:'motor',ruleItemId:row.id,templateType:'definition',libraryStatus:'model-binding-pending',importable:false,description:'定义模板与10例参数化用例；待条款专属模型、设施和真实接口绑定后执行。',standardDescription:'附件表 C.1：'+row.title+'。定义和参数用例不代表已执行或符合性通过。',file:'definition.json',scenario:definitionFile,catalogs:[],actors:[],actions:[],parameters:3,issues:[reason,'用户选择：先建定义模板及参数化用例，待接入真实模型后执行。'],tags:[row.category,'征求意见稿','待模型绑定'],source:'用户附件 2025007785 · PDF第'+row.pdfPage+'页',sourceDescription:row.law+row.article,facets:{other:['10例参数用例','未执行']},...reference});
}
const files=[];for(const d of definitions){for(const file of [folder+'/'+d.id+'/definition.json',...d.cases.flatMap(c=>[c.file,...(c.scenario?[c.scenario]:[])])]){const bytes=await readFile(base+'/'+file);files.push({file,bytes:bytes.length,sha256:hash(bytes)});}}
await save(out+'/index.json',{version:1,sourceSha256:audit.sourceSha256,entries,annotations,files});await save(root+'/execution-manifest.json',manifest);await save(root+'/preparation.json',{requirements:definitions.length,newTemplates:entries.length,reusedTemplates:Object.keys(annotations).length,parameterizedCases:definitions.length*10,referenceCasesQueued:manifest.length,definitionOnlyCases:definitions.length*10-manifest.length,userDecision:'Define missing-model cases now; execute only after real models/interfaces are connected',nativeResults:0});console.log(JSON.stringify({requirements:definitions.length,newTemplates:entries.length,reusedTemplates:Object.keys(annotations).length,cases:definitions.length*10,referenceCasesQueued:manifest.length}));
