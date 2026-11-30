import {parseXml,child,children,descendants} from './xml-lite.js';
import {inspectScenario,writeScenarioXml} from './scenario-import.js';
import {resolveScenarioDependencies} from './scenario-dependencies.js';
import {describeLibraryScenario} from './scenario-library-metadata.js';

export function inspectLibraryUpload(xml,fileName){
 if(typeof xml!=='string'||new TextEncoder().encode(xml).length>8*1024*1024)throw Error('XOSC 文件不能超过 8 MiB');
 if(/<!DOCTYPE|<!ENTITY|<include\b/i.test(xml))throw Error('场景不允许 DTD、外部实体或 include');
 const root=parseXml(xml);if(root.name!=='OpenSCENARIO'||!child(root,'Storyboard')||!children(child(root,'Entities'),'ScenarioObject').length)throw Error('请选择包含参与者和 Storyboard 的 OpenSCENARIO 场景文件，不能使用 Catalog 文件');
 const header=child(root,'FileHeader')?.attributes??{},values=Object.fromEntries(descendants(root,'ParameterDeclaration').map(n=>[n.attributes.name,n.attributes.value]));
 const actors=children(child(root,'Entities'),'ScenarioObject').map(n=>{const reference=child(n,'CatalogReference')?.attributes;return {name:n.attributes.name,type:child(n,'Pedestrian')?'行人':child(n,'MiscObject')||child(n,'ExternalObjectReference')?'地物':child(n,'Vehicle')?'车辆':'目录实体',category:child(n,'Vehicle')?.attributes.vehicleCategory,catalog:reference?.catalogName,reference:String(reference?.entryName??'').replace(/^\$(\w+)$/,(_,k)=>values[k]??'$'+k)};});
 const entry={id:'upload',title:fileName.replace(/\.(?:xosc|xsoc)$/i,''),file:fileName,local:true,templateType:'source',source:'本机导入场景',version:(header.revMajor??'?')+'.'+(header.revMinor??'?'),sourceDescription:header.description??'',actors,actions:[],catalogs:[],parameters:children(child(root,'ParameterDeclarations'),'ParameterDeclaration').length,road:descendants(root,'LogicFile')[0]?.attributes.filepath??'未声明来源地图',environment:'来源道路',issues:[],validation:'待运行验证'};
 Object.assign(entry,describeLibraryScenario(xml,entry));return {root,entry};
}
export async function prepareLibraryUpload({xml,fileName,map=null,catalogs=[]},{detailed=false}={}){
 const {root,entry}=inspectLibraryUpload(xml,fileName),issues=[];let normalizedCatalogs=catalogs,restrictedActions=[];
 if(catalogs.length>16)throw Error('Catalog 文件不能超过 16 个');
 for(const catalog of catalogs){if(typeof catalog.xml!=='string'||new TextEncoder().encode(catalog.xml).length>8*1024*1024||/<!DOCTYPE|<!ENTITY|<include\b/i.test(catalog.xml))throw Error('Catalog 内容无效或包含外部实体');const document=parseXml(catalog.xml),body=child(document,'Catalog');if(document.name!=='OpenSCENARIO'||!body)throw Error('补选文件必须是 OpenSCENARIO Catalog');for(const actor of entry.actors)if(body.attributes.name===actor.catalog){const definition=body.children.find(n=>n.attributes.name===actor.reference);if(definition){actor.type=({Vehicle:'车辆',Pedestrian:'行人',MiscObject:'地物'})[definition.name]??actor.type;actor.category=definition.attributes.vehicleCategory;}}}
 try{inspectScenario(xml);}catch(error){issues.push(error.message);if(detailed&&/控制器|外部脚本|自定义动作/.test(error.message)){const nodes=new Set(['ControllerCatalog','ObjectController','AssignControllerAction','ActivateControllerAction','OverrideControllerValueAction','UserDefinedAction','CustomCommandAction']);const scan=(node,owner)=>{if(restrictedActions.length>=24)return;if(['Action','Event','ScenarioObject'].includes(node.name))owner=node.attributes.name??owner;if(nodes.has(node.name))restrictedActions.push({type:node.name,owner});for(const next of node.children)scan(next,owner);};scan(root,'');}}
 if(!map)issues.push('尚缺来源 XODR，请在添加窗口补选地图');
 if(!issues.some(i=>!i.startsWith('尚缺'))){
  // Validate selected catalogs using existing scoped/transitive resolution, on a copy.
  const copy=structuredClone(root);for(const directory of descendants(child(copy,'CatalogLocations'),'Directory'))directory.attributes.path='catalogs';
  const network=child(copy,'RoadNetwork');for(const logic of children(network,'LogicFile'))logic.attributes.filepath='map.xodr';
  const check=writeScenarioXml(copy),entries=[{path:'upload/'+fileName,getFile:async()=>({size:check.length,text:async()=>check})},...catalogs.map((c,i)=>({path:'upload/catalogs/'+i+'/'+String(c.name??'catalog.xosc').split(/[\\/]/).at(-1).replace(/[^\p{L}\p{N}._ -]/gu,'_')+'.xosc',getFile:async()=>({size:c.xml.length,text:async()=>c.xml})}))];
  if(map)entries.push({path:'upload/map.xodr',getFile:async()=>map});
  try{const resolved=await resolveScenarioDependencies(check,fileName,entries,{collectConflicts:detailed});normalizedCatalogs=resolved.catalogs;for(const missing of resolved.missing)issues.push('缺少目录条目：'+missing);issues.push(...resolved.conflicts);}catch(error){issues.push(error.message);}
 }
 entry.catalogs=catalogs.map(c=>c.name);entry.issues=issues;entry.importable=!issues.length;entry.road=map?.name??entry.road;Object.assign(entry,describeLibraryScenario(xml,entry));
 return detailed?{entry,catalogs:normalizedCatalogs,restrictedActions}:entry;
}
