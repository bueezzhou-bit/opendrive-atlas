import {createGeneralizationRunCache} from './scenario-run-cache.js';
import {MAX_GENERALIZATION_ENTRIES} from './scenario-generalization-budget.js';
import {inspectScenario,writeScenarioXml} from './scenario-import.js';
import {exportAdaptedScenario} from './scenario-export.js';
import {scenarioZip} from './scenario-package.js';
import {formatXml} from './xml-format.js';
import {hasCurrentGeneralizationReview} from './scenario-generalization-review.js';
import {brakingReferenceOutcome} from './scenario-braking-comparison.js';
import {parseXml,child,children,descendants,xmlEscape,lexXmlTokens,qualifiedNameOf} from './xml-lite.js';
import {sceneTagExport,sceneTagSupportFiles} from './scenario-tag-export.js';

function tagIndex(xml,root){
 const nodes=[];function visit(node){nodes.push(node);node.children.forEach(visit);}visit(root);const records=new Map(),stack=[];let index=0;
 for(const token of lexXmlTokens(xml)){if(token.kind!=='tag')continue;if(token.closing){const item=stack.pop();if(!item)throw Error('无法安全定位场景包 XML');item.end=token.end;continue;}const node=nodes[index++];if(!node||qualifiedNameOf(node)!==token.qualifiedName)throw Error('无法安全定位场景包 XML');const item={start:token.start,openEnd:token.end,end:token.end,text:token.raw};records.set(node,item);if(!token.empty)stack.push(item);}
 if(index!==nodes.length||stack.length)throw Error('无法安全定位场景包 XML');return records;
}
function attribute(tag,name,value){
 const attributes=[...tag.matchAll(/([^\s=<>/]+)\s*=\s*("[^"]*"|'[^']*')/g)].filter(match=>match[1]===name);if(attributes.length>1)throw Error('场景包属性重复');
 if(!attributes.length)return tag.replace(/\/?\s*>$/,end=>` ${name}="${xmlEscape(value)}"${end}`);const match=attributes[0],start=match.index+match[0].indexOf(match[2][0])+1,end=match.index+match[0].length-1;return tag.slice(0,start)+xmlEscape(value)+tag.slice(end);
}
function rewrittenScenario(xml,mapPath,catalogPath,parameters={}){
 const root=inspectScenario(xml).root,index=tagIndex(xml,root),changes=new Map(),removals=[],insertions=[];
 const set=(node,name,value)=>{const record=index.get(node);if(!record)throw Error('场景包 XML 属性索引失效');changes.set(node,attribute(changes.get(node)??record.text,name,value));};
 const declarations=new Map(children(child(root,'ParameterDeclarations'),'ParameterDeclaration').map(node=>[node.attributes.name,node]));
 for(const [name,value]of Object.entries(parameters)){const node=declarations.get(name);if(!node)throw Error('场景包包含未声明参数 '+name);if(!['number','string','boolean'].includes(typeof value)||String(value).length>256)throw Error('场景包参数值无效');set(node,'value',String(value));}
 let network=child(root,'RoadNetwork'),logic=child(network,'LogicFile');if(logic)set(logic,'filepath',mapPath);
 else if(network){const record=index.get(network),logicXml=writeScenarioXml({name:'LogicFile',attributes:{filepath:mapPath},children:[]},{namespaceURI:network.namespaceURI,prefix:qualifiedNameOf(network).includes(':')?qualifiedNameOf(network).split(':')[0]:''});if(/\/\s*>$/.test(record.text)){const name=record.text.match(/^<([^\s/>]+)/)[1];changes.set(network,record.text.replace(/\/\s*>$/,'>')+logicXml+`</${name}>`);}else insertions.push({start:record.openEnd,end:record.openEnd,value:logicXml});}
 else{const before=child(root,'Entities'),record=index.get(before);insertions.push({start:record.start,end:record.start,value:writeScenarioXml({name:'RoadNetwork',attributes:{},children:[{name:'LogicFile',attributes:{filepath:mapPath},children:[]}]},{namespaceURI:root.namespaceURI,prefix:qualifiedNameOf(root).includes(':')?qualifiedNameOf(root).split(':')[0]:''})});}
 for(const node of children(network,'SceneGraphFile')){const record=index.get(node);removals.push({start:record.start,end:record.end,value:''});}
 for(const node of descendants(child(root,'CatalogLocations'),'Directory'))set(node,'path',catalogPath);
 const patches=[...insertions,...removals,...[...changes].map(([node,value])=>{const record=index.get(node);return {start:record.start,end:record.openEnd,value};})];let output=xml;for(const patch of patches.sort((a,b)=>b.start-a.start))output=output.slice(0,patch.start)+patch.value+output.slice(patch.end);inspectScenario(output);return formatXml(output);
}
function catalogRecord(source){
 const xml=typeof source==='string'?source:source?.xml;if(typeof xml!=='string'||xml.length>8*1024*1024||/<!DOCTYPE|<!ENTITY|<include\b/i.test(xml))throw Error('目录不允许外部实体、DTD 或 include');const root=parseXml(xml),catalog=child(root,'Catalog'),name=catalog?.attributes.name;
 if(root.name!=='OpenSCENARIO'||!/^[-\w .]{1,100}$/.test(name??''))throw Error('目录名称不安全或无效');const records=tagIndex(xml,root),patches=[];
 for(const node of descendants(root,'Directory')){const record=records.get(node);patches.push({...record,value:attribute(record.text,'path','.')});}let output=xml;for(const patch of patches.sort((a,b)=>b.start-a.start))output=output.slice(0,patch.start)+patch.value+output.slice(patch.openEnd);return {name,xml:formatXml(output)};
}
function requiredCatalogs(xml,parameters){const info=inspectScenario(xml),values=new Map(info.parameters.map(p=>[p.name,Object.hasOwn(parameters,p.name)?parameters[p.name]:p.value]));return info.catalogs.map(name=>{const seen=new Set();while(/^\$[A-Za-z_]\w*$/.test(name)){if(seen.has(name))throw Error('目录参数存在循环引用');seen.add(name);const value=values.get(name.slice(1));if(value===undefined)throw Error('目录参数缺失 '+name);name=String(value);}return name;});}
function csvCell(value){let text=value==null?'':typeof value==='string'?value:JSON.stringify(value);if(typeof value==='string'&&/^\s*[=+@-]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';}
function listCsv(rows){const keys=['id','label','kind','status','error','sourceFile','adaptedFile','parameters','values','goal','reached','coverage','target','sourceRevision','mapRevision','routeRevision','risk','provenance','inclusion','manualReview','admission','targetMatched'];return '\uFEFF'+keys.join(',')+'\r\n'+rows.map(row=>keys.map(key=>csvCell(row[key])).join(',')).join('\r\n')+'\r\n';}
async function mapXml(value){const xml=value instanceof Blob?await value.text():String(value);if(/<!DOCTYPE|<!ENTITY/i.test(xml)||parseXml(xml).name!=='OpenDRIVE')throw Error('场景包地图需要不含 DTD 的 OpenDRIVE XML');return formatXml(xml);}

function requireQualifiedEntry(entry){
 // Nominal source configurations keep the legacy mixed-outcome export policy.
 if(entry?.kind==='nominal')return;
 if(!['danger','edge'].includes(entry?.kind))throw Error('最终场景包只接受标称、危险或边缘场景。');
 if(hasCurrentGeneralizationReview(entry))return;
 const invalid=new Set(['failed','stale','inconclusive','cancelled','invalid','rejected']),status=entry.adaptationStatus??entry.status,run=entry.adaptedRun??entry.run,hasAdapted=typeof entry.adaptedXml==='string'&&Boolean(entry.adaptedXml.trim())||run&&typeof run==='object'&&Array.isArray(run.frames)&&run.frames.length>=2;
 if(entry.admission?.accepted!==true||entry.targetMatched!==true||status!=='adapted'||[entry.status,entry.adaptationStatus,entry.generationStatus].some(value=>invalid.has(value))||!hasAdapted)throw Error('危险或边缘场景未达目标、评估失效或尚未适配，不能加入最终场景包：'+String(entry.label??entry.id??'未命名场景'));
 if(entry.target?.riskOptions?.baselineModel==='low-speed-signed-motion-v1'&&(entry.risk?.baseline?.model!=='low-speed-signed-motion-v1'||entry.risk.baseline.status!=='recorded'))throw Error('缺少独立低速带方向运动基准，请重新评估后导出。');
 if(entry.kind==='danger'&&entry.target?.riskOptions?.baselineModel==='unbraked-route-v1'&&(entry.risk?.baseline?.model!=='unbraked-route-v1'||!['prepared','unchanged'].includes(entry.risk.baseline.status)))throw Error('危险场景缺少主车不减速基准，请重新评估后导出。');
 if(entry.kind==='danger'&&entry.target?.brakingClass!==undefined){const state=brakingReferenceOutcome(entry.risk,2).state,requested=entry.target.brakingClass;if(!['any','red','orange','green'].includes(requested)||!['red','orange','green'].includes(state)||requested!=='any'&&requested!==state)throw Error('危险场景缺少匹配目标的双制动评估，请重新评估后导出。');}
}

/** One selected result list, shared resources, and explicit source/target map separation. */
export async function buildGeneralizationPackage({entries,sourceMap,targetMap,catalogs=[],name='generalization',summary={}}={}){
 if(!Array.isArray(entries)||!entries.length)throw Error(`请选择 1–${MAX_GENERALIZATION_ENTRIES} 项泛化结果`);entries=entries.filter(entry=>entry?.selected!==false);if(!entries.length)throw Error('请至少勾选一项泛化结果');if(entries.length>MAX_GENERALIZATION_ENTRIES)throw Error(`请选择 1–${MAX_GENERALIZATION_ENTRIES} 项泛化结果`);if(!Array.isArray(catalogs)||catalogs.length>16)throw Error('目录文件最多 16 个');if(summary?.qualifiedOnly===true)for(const entry of entries)requireQualifiedEntry(entry);
 const files=[],rows=[],catalogMap=new Map(),allCatalogs=[...catalogs,...entries.flatMap(entry=>entry.catalogs??[])];if(allCatalogs.length>32768)throw Error('目录列表过大');for(const source of allCatalogs){const record=catalogRecord(source),existing=catalogMap.get(record.name);if(existing&&existing!==record.xml)throw Error('目录条目冲突 '+record.name);catalogMap.set(record.name,record.xml);if(catalogMap.size>16)throw Error('不同目录文件最多 16 个');}
 const ids=new Set(),tagJobs=[];let needsSource=false,needsTarget=false;
 for(const [index,entry]of entries.entries()){
  if(!entry||typeof entry!=='object')throw Error('泛化结果无效');if(entry.sourceStale||entry.stale||entry.status==='stale')throw Error('源场景已变化，请移除过期结果或恢复匹配依赖后导出');const id=String(entry.id??'result-'+(index+1));if(ids.has(id))throw Error('泛化结果 ID 重复');ids.add(id);const prefix='scenarios/'+String(index+1).padStart(4,'0')+'/',xml=entry.configuredXml??entry.xml,run=entry.adaptedRun??entry.run,manual=hasCurrentGeneralizationReview(entry),parameters=entry.parameters??{},adaptedXml=entry.adaptationStatus==='stale'?null:!manual&&run?exportAdaptedScenario(run,'../../maps/edited.xodr',{preserveSamples:true,sourceXml:xml,parameters}):entry.adaptedXml??null;
  const row={id,label:String(entry.label??id),isSource:entry.isSource===true,kind:entry.kind??'unknown',status:entry.adaptationStatus??entry.status??(adaptedXml?'adapted':'generated'),error:entry.error??'',sourceFile:null,adaptedFile:null,parameters,values:entry.values??{},risk:entry.risk??null,provenance:entry.provenance??null};
  for(const key of ['goal','reached','coverage','target','sourceRevision','mapRevision','routeRevision','batchId','generationStatus','adaptationStatus','admission','targetMatched','manualReview','analysisConfig'])if(entry[key]!==undefined)row[key]=entry[key];
  row.inclusion=hasCurrentGeneralizationReview(entry)?'manual-unqualified':entry.admission?.accepted===true?'automatic-qualified':['danger','edge'].includes(entry.kind)?'unqualified':'nominal';
  if(xml){if(!sourceMap)throw Error('缺少原场景 XODR，不能将目标地图配给未适配源场景');for(const name of requiredCatalogs(xml,parameters))if(!catalogMap.has(name))throw Error('场景包缺少目录 '+name);row.sourceFile=prefix+'source.xosc';files.push({path:row.sourceFile,content:rewrittenScenario(xml,'../../maps/source.xodr','../../catalogs',parameters)});needsSource=true;}
  if(adaptedXml){if(!targetMap)throw Error('缺少适配目标 XODR');for(const name of requiredCatalogs(adaptedXml,{}))if(!catalogMap.has(name))throw Error('适配场景包缺少目录 '+name);row.adaptedFile=prefix+'adapted.xosc';files.push({path:row.adaptedFile,content:rewrittenScenario(adaptedXml,'../../maps/edited.xodr','../../catalogs')});needsTarget=true;}
  if(!xml&&!adaptedXml&&!(entry.error||['failed','rejected','invalid'].includes(row.status)))throw Error('泛化结果缺少场景文件和失败说明');row.tagFile=prefix+'scenario-tags.json';tagJobs.push({entry,row,xml:xml??adaptedXml??'',run,parameters,packet:entry.tagPacket});rows.push(row);
 }
 if(needsSource)files.push({path:'maps/source.xodr',content:await mapXml(sourceMap)});
 if(needsTarget)files.push({path:'maps/edited.xodr',content:await mapXml(targetMap)});
 for(const [catalog,xml]of catalogMap)files.push({path:'catalogs/'+catalog+'.xosc',content:xml});
 for(const job of tagJobs){const {entry,row,xml,run,parameters}=job;let tagRun=run;if(!tagRun&&job.packet){const cache=createGeneralizationRunCache({maxEntries:1,hotEntries:0}),stored=cache.putPrepared('tags',job.packet);if(!stored.ok)throw Error('场景标签轨迹缓存无效：'+stored.reason);try{tagRun=await cache.getAsync('tags');}finally{cache.clear();}}const labels=await sceneTagExport({xml,mapXml:row.adaptedFile?targetMap:sourceMap,run:tagRun,parameters,sceneTags:entry.sceneTags,tagContext:{id:row.id,title:row.label,kind:row.kind,functional:entry.functional,assessmentEntry:entry},dictionaryPath:'../../tag-dictionary.json',files:files.filter(f=>[row.sourceFile,row.adaptedFile,'maps/source.xodr','maps/edited.xodr'].includes(f.path)||f.path.startsWith('catalogs/'))});row.assessmentFile=row.tagFile.replace(/scenario-tags\.json$/,'scenario-assessment.json');files.push({path:row.tagFile,content:JSON.stringify(labels,null,2)},{path:row.assessmentFile,content:JSON.stringify(labels.assessment,null,2)});}
 files.push(...sceneTagSupportFiles());
 files.push({path:'results.json',content:JSON.stringify({version:1,name:String(name),count:rows.length,summary,entries:rows},null,2)+'\n'},{path:'results.csv',content:listCsv(rows)},{path:'README.txt',content:'OpenDRIVE Atlas 参数泛化结果\n\nresults.json / results.csv 保留所选条目的类别、状态、参数、风险模型与失败说明。人工收录条目标记 inclusion=manual-unqualified，并保留 manualReview 的理由、时间及审核证据；人工收录不代表自动目标达标。\nscenarios/编号/source.xosc 保留配置后的源 Action，关联共同 maps/source.xodr。\nscenarios/编号/adapted.xosc（存在时）是适配后场景，关联共同 maps/edited.xodr。未适配或失败的条目不冒用目标地图。\nCatalog 位于共同 catalogs/，XOSC 均使用包内相对路径；外部 SceneGraphFile 和视觉模型未打包，也未读取源文件指向的本机文件。\n边际参数分箱覆盖不代表组合、行为或事故覆盖。危险等级仅在列明的制动运动学模型中成立；参数合理性检查不等于仿真器或真实系统验收。\n'});
 return scenarioZip(files);
}
