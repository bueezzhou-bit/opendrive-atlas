import {parseXml,child,children,descendants,serializeXml} from './xml-lite.js';
import {bridgeScenarioSignals} from './scenario-signals.js';
import {scenarioMotionActions} from './scenario-motion.js';
import {validateScenarioTrajectories} from './scenario-trajectory-validation.js';
import {scenarioRuleObservations,scenarioRuleInputProgram} from './scenario-rule-observations.js';
export function writeScenarioXml(node,options){return serializeXml(node,options);}
const activeControllerNodes=['ObjectController','ControllerAction','AssignControllerAction','ActivateControllerAction','OverrideControllerValueAction','ControllerDistribution','ControllerDistributionEntry','Controller'];

export function unusedControllerCatalog(root){
 const declaration=child(child(root,'CatalogLocations'),'ControllerCatalog');
 if(!declaration||descendants(root,'ControllerCatalog').length!==1||activeControllerNodes.some(name=>descendants(root,name).length))return null;
 return declaration;
}

function safeTree(xml){
 if(typeof xml!=='string'||xml.length>8*1024*1024)throw Error('XOSC 文件不能超过 8 MiB');
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('场景不允许 DTD 或外部实体');
 const root=parseXml(xml);if(root.name!=='OpenSCENARIO')throw Error('需要 OpenSCENARIO XML .xosc 文件');
 if(descendants(root,'UserDefinedAction').length||descendants(root,'CustomCommandAction').length)throw Error('场景含外部脚本/自定义动作；本地预览不执行这些扩展');
 for(const controller of descendants(root,'Controller')){
  const properties=descendants(controller,'Property');if(properties.length||descendants(controller,'File').length)throw Error('场景含自定义控制器；无法保证其行为，请使用内置标准动作');
 }
 if(descendants(root,'ControllerCatalog').length&&!unusedControllerCatalog(root))throw Error('场景调用了控制器目录，本机执行不加载外部控制器');
 return root;
}
/** Infer a static time-only upper bound from the scenario StopTrigger, never an Act stop. */
export function inferScenarioDuration(root,overrides={}){
 const declarations=children(child(root,'ParameterDeclarations'),'ParameterDeclaration'),values=Object.fromEntries(declarations.map(p=>[p.attributes.name,Object.hasOwn(overrides,p.attributes.name)?overrides[p.attributes.name]:p.attributes.value]));
 const changed=new Set(descendants(root,'ParameterAction').map(n=>n.attributes.parameterRef)),catalogActions=descendants(child(root,'Storyboard'),'ManeuverGroup').some(n=>children(n,'CatalogReference').length),times=[];
 for(const group of children(child(child(root,'Storyboard'),'StopTrigger'),'ConditionGroup')){
  const conditions=children(group,'Condition');if(!conditions.length)continue;const limits=[];let valid=true;
  for(const condition of conditions){
   const value=child(condition,'ByValueCondition'),time=child(value,'SimulationTimeCondition'),edge=condition.attributes.conditionEdge??'none';
   const number=raw=>{const used=new Set();let text=String(raw??'').trim();while(/^\$\w+$/.test(text)){const name=text.slice(1);if(catalogActions||used.has(name)||!Object.hasOwn(values,name)||changed.has(name))return NaN;used.add(name);text=String(values[name]).trim();}return text!==''?Number(text):NaN;};
   const seconds=number(time?.attributes.value),delay=number(condition.attributes.delay??0);
   // Multiple edge pulses need not coincide; only persistent, monotonic AND conditions are static.
   if(!time||value.children.length!==1||!['greaterThan','greaterOrEqual'].includes(time.attributes.rule)||!['none','rising','risingOrFalling'].includes(edge)||(conditions.length>1&&edge!=='none')||(edge!=='none'&&seconds===0&&time.attributes.rule==='greaterOrEqual')||!Number.isFinite(seconds)||seconds<0||!Number.isFinite(delay)||delay<0){valid=false;break;}
   limits.push(seconds+delay);
  }
  if(valid&&limits.every(Number.isFinite))times.push(Math.max(...limits));
 }
 return times.length?Math.min(...times):null;
}
export function inspectScenario(xml){
 const root=safeTree(xml),header=child(root,'FileHeader');if(Number(header?.attributes.revMajor)!==1)throw Error('仅支持 OpenSCENARIO XML 1.x；DSL .osc 不是 .xosc');
 const objects=children(child(root,'Entities'),'ScenarioObject');if(!objects.length||objects.length>64)throw Error('动态场景需要 1–64 个参与者');
 const names=new Set();const entities=objects.map(o=>{const name=o.attributes.name;if(!name||names.has(name))throw Error('参与者名称为空或重复');names.add(name);const type=child(o,'Vehicle')??child(o,'Pedestrian')??child(o,'MiscObject'),catalog=child(o,'CatalogReference'),external=child(o,'ExternalObjectReference');if(!type&&!catalog&&!external)throw Error(`参与者 ${name} 没有实体或目录定义`);return {name,category:external?'landmark':type?.attributes.vehicleCategory??type?.attributes.pedestrianCategory??(type?.name==='MiscObject'?'obstacle':'catalog'),model:type?.attributes.name??catalog?.attributes.entryName??'',dimensions:child(child(type,'BoundingBox'),'Dimensions')?.attributes??{}};});
 const parameters=children(child(root,'ParameterDeclarations'),'ParameterDeclaration').map(p=>({...p.attributes}));
 const catalogs=[...new Set(descendants(root,'CatalogReference').map(r=>r.attributes.catalogName))];
 return {root,version:`1.${header.attributes.revMinor}`,entities,parameters,catalogs,sourceMap:child(child(root,'RoadNetwork'),'LogicFile')?.attributes.filepath??'',positionTypes:[...new Set(descendants(root,'Position').flatMap(p=>p.children.map(n=>n.name)))],actionTypes:[...new Set(descendants(root,'PrivateAction').flatMap(p=>p.children.map(n=>n.name)))],description:header.attributes.description??'',...(scenarioRuleInputProgram(root)?{ruleInputs:scenarioRuleInputProgram(root)}:{})};
}
export function prepareScenario(xml,mapPath,catalogs=[],parameters={},mapMetadata={},colorOverrides={},signalOptions={}){
 const info=inspectScenario(xml),root=info.root;
 for(const parameter of children(child(root,'ParameterDeclarations'),'ParameterDeclaration'))if(Object.hasOwn(parameters,parameter.attributes.name)){
  const value=String(parameters[parameter.attributes.name]);if(value.length>256)throw Error('参数值过长');if(!['string','boolean'].includes(parameter.attributes.parameterType)&&!Number.isFinite(Number(value)))throw Error(`参数 ${parameter.attributes.name} 需要数值`);parameter.attributes.value=value;
 }
 let network=child(root,'RoadNetwork');if(!network){network={name:'RoadNetwork',attributes:{},children:[],text:''};root.children.push(network);}let logic=child(network,'LogicFile');if(!logic){logic={name:'LogicFile',attributes:{},children:[],text:''};network.children.unshift(logic);}logic.attributes.filepath=mapPath;
 network.children=network.children.filter(n=>n.name!=='SceneGraphFile');
 const locations=child(root,'CatalogLocations'),unused=unusedControllerCatalog(root);if(unused)locations.children=locations.children.filter(node=>node!==unused);if(locations)for(const directory of descendants(locations,'Directory'))directory.attributes.path='catalogs';
 const catalogFiles=catalogs.map(xml=>{const node=safeTree(xml),catalog=child(node,'Catalog');if(descendants(node,'Controller').length)throw Error('不加载外部控制器目录');if(!catalog||!/^[-\w .]{1,100}$/.test(catalog.attributes.name??''))throw Error('目录文件需要安全、有效的 Catalog 名称');return {name:catalog.attributes.name,xml:writeScenarioXml(node)};});
 for(const name of info.catalogs)if(!catalogFiles.some(c=>c.name===name))throw Error(`缺少目录 ${name}，请导入相应 .xosc 目录文件`);
 const referenceNames=[];
 for(const object of children(child(root,'Entities'),'ScenarioObject')){
  const external=child(object,'ExternalObjectReference');if(!external)continue;const matches=(mapMetadata.objects??[]).filter(o=>o.id===external.attributes.name);if(matches.length!==1)throw Error(`外部地物 ${external.attributes.name} 在来源 XODR 中缺失或重复`);const data=matches[0],make=(name,attributes={},children=[])=>({name,attributes,children,text:''}),dimensions={length:Math.max(.01,Number(data.length)||.01),width:Math.max(.01,Number(data.width)||.01),height:Math.max(.01,Number(data.height)||.01)};
  object.children=object.children.filter(n=>n!==external);object.children.unshift(make('MiscObject',{name:object.attributes.name,miscObjectCategory:'obstacle',mass:'1'},[make('ParameterDeclarations'),make('BoundingBox',{},[make('Center',{x:'0',y:'0',z:String(dimensions.height/2)}),make('Dimensions',dimensions)]),make('Properties')]));
  const actions=child(child(child(root,'Storyboard'),'Init'),'Actions');if(!actions)throw Error('缺少场景 Init Actions');actions.children.push(make('Private',{entityRef:object.attributes.name},[make('PrivateAction',{},[make('TeleportAction',{},[make('Position',{},[make('WorldPosition',{x:data.position[0],y:-data.position[2],z:data.position[1],h:data.heading,p:'0',r:'0'})])])])]));referenceNames.push(object.attributes.name);
 }
 const signals=bridgeScenarioSignals(root,mapMetadata.controllers??[],colorOverrides,mapMetadata.signals??[],signalOptions);
 const ruleInputs=scenarioRuleInputProgram(root);if(ruleInputs)info.ruleInputs=ruleInputs;else delete info.ruleInputs;
 validateScenarioTrajectories(root,{parameters});
 return {xml:'<?xml version="1.0" encoding="UTF-8"?>\n'+writeScenarioXml(root),catalogFiles,signals,referenceNames,motionActions:scenarioMotionActions(root,catalogFiles.map(c=>parseXml(c.xml))),ruleObservations:scenarioRuleObservations(root),info:{...info,root:undefined}};
}
