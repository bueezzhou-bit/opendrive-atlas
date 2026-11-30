import {child,children,descendants,lexXmlTokens,qualifiedNameOf} from './xml-lite.js';

const reference=/^\$([A-Za-z_]\w*)$/;
const definitions={
 'TimeHeadwayCondition.value':['车头时距比较阈值','秒'],
 'TimeToCollisionCondition.value':['预计碰撞时间比较阈值','秒'],
 'SimulationTimeCondition.value':['仿真时间比较阈值','秒'],
 'Condition.delay':['条件满足后延迟','秒'],
 'DistanceCondition.value':['距离比较阈值','米'],
 'RelativeDistanceCondition.value':['相对距离比较阈值','米'],
 'TraveledDistanceCondition.value':['已行驶距离比较阈值','米'],
 'SpeedCondition.value':['速度比较阈值','m/s'],
 'RelativeSpeedCondition.value':['相对速度比较阈值','m/s'],
 'AccelerationCondition.value':['加速度比较阈值','m/s²'],
 'AbsoluteTargetSpeed.value':['绝对目标速度','m/s'],
 'Performance.maxSpeed':['车辆最大速度','m/s'],
 'DynamicConstraints.maxSpeed':['动作最大速度','m/s'],
 'SpeedProfileEntry.speed':['速度曲线目标速度','m/s'],
 'AbsoluteTargetLane.value':['目标车道编号','无量纲（车道编号）'],
 'RelativeTargetLane.value':['相对车道变化量','无量纲（车道数）'],
 'AbsoluteTargetLaneOffset.value':['目标横向偏移','米'],
 'RelativeTargetLaneOffset.value':['相对横向偏移','米'],
 'LaneOffsetActionDynamics.maxLateralAcc':['最大横向加速度','m/s²'],
 'LaneChangeAction.targetLaneOffset':['目标车道内偏移','米'],
 'LanePosition.laneId':['来源车道编号','无量纲（车道编号）'],
 'LanePosition.s':['沿来源道路的纵向坐标','米'],
 'LanePosition.offset':['相对车道中心的横向偏移','米'],
 'Timing.scale':['轨迹时间缩放比例','无量纲'],
 'Timing.offset':['轨迹时间偏移','秒'],
 'Vertex.time':['轨迹点时间（仅 Timing 模式生效）','秒']
};
function semantics(node,attribute){
 if(attribute==='value'&&['SpeedActionDynamics','LaneChangeActionDynamics'].includes(node.name))return {meaning:'动作过渡数值，由 dynamicsDimension 决定',unit:({time:'秒',distance:'米',rate:node.name==='SpeedActionDynamics'?'m/s²':'delta/s（按动作变化量）'})[node.attributes.dynamicsDimension]??'',basis:`${node.name}/@dynamicsDimension=${node.attributes.dynamicsDimension??'缺失'}`};
 if(node.name==='RelativeTargetSpeed'&&attribute==='value')return {meaning:'相对目标速度：delta 为速度差，factor 为速度比例',unit:node.attributes.speedTargetValueType==='factor'?'无量纲（倍数）':node.attributes.speedTargetValueType==='delta'?'m/s':'',basis:`speedTargetValueType=${node.attributes.speedTargetValueType??'缺失'}`};
 if(['WorldPosition','Orientation'].includes(node.name)&&['h','p','r'].includes(attribute))return {meaning:({h:'航向角',p:'俯仰角',r:'侧倾角'})[attribute],unit:'弧度',basis:'XOSC 字段定义'};
 if(node.name==='WorldPosition'&&['x','y','z'].includes(attribute))return {meaning:`世界坐标 ${attribute.toUpperCase()}`,unit:'米',basis:'XOSC 字段定义'};
 const known=definitions[node.name+'.'+attribute];return {meaning:known?.[0]??'该字段的具体语义需结合源场景和规范核对',unit:known?.[1]??'',basis:known?'XOSC 字段定义':'未识别字段，未推断单位'};
}

function referencedUses(node,attribute){
 const value=String(node.attributes[attribute]).trim(),direct=value.match(reference),meaning=semantics(node,attribute);
 if(direct)return [{name:direct[1],...meaning}];
 const scaled=value.match(/^\$\{\s*\$([A-Za-z_]\w*)\s*\/\s*3\.6(?:0*)?\s*\}$/);
 if(scaled&&meaning.unit==='m/s')return [{name:scaled[1],...meaning,unit:'km/h',basis:'m/s 字段中显式除以 3.6，源参数使用 km/h'}];
 if(value.startsWith('${'))return [...new Set([...value.matchAll(/\$([A-Za-z_]\w*)/g)].map(m=>m[1]))].map(name=>({name,meaning:'表达式引用，未推断参数单位',unit:'',basis:'未执行或猜测表达式的单位'}));
 return [];
}

/** Lightweight semantic units also travel with persisted results when lexical evidence is omitted. */
export function attachDimensionUnits(root,dimensions,resolve){
 const declarations=children(child(root,'ParameterDeclarations'),'ParameterDeclaration'),names=new Set(declarations.map(n=>n.attributes.name)),uses=new Map();
 function visit(node,shadowed=new Set()){
  const local=new Set(shadowed);if(node!==root)for(const declaration of children(child(node,'ParameterDeclarations'),'ParameterDeclaration'))local.add(declaration.attributes.name);
  if(node.name!=='ParameterDeclaration')for(const attribute of Object.keys(node.attributes))for(const use of referencedUses(node,attribute)){if(!names.has(use.name)||local.has(use.name))continue;const name=resolve(use.name)?.name;if(!uses.has(name))uses.set(name,[]);uses.get(name).push(use);}
  for(const child of node.children)visit(child,local);
 }visit(root);
 for(const dimension of dimensions.filter(d=>d.source==='parameter')){const list=uses.get(dimension.parameterName)??[],units=[...new Set(list.map(u=>u.unit).filter(Boolean))];dimension.unit=units.join(' / ');dimension.unitStatus=units.length>1?'mixed':units.length===1&&list.every(u=>u.unit)?'known':units.length?'partial':'unknown';}
 return dimensions;
}

/** Read-only lexical evidence, tied to the validated tree. Never serialize XML
 * back from the tree: quotes, references and namespace spelling stay original.
 */
export function attachDimensionEvidence(xml,root,dimensions,resolve){
 const entries=[],byPath=new Map(),byNode=new WeakMap();
 function visit(node,path=[],ancestors=[],display=''){
  const siblings=ancestors.at(-1)?.children??[node],ordinal=siblings.filter(n=>n.name===node.name).indexOf(node)+1;
  const item={node,path,ancestors,display:display+'/'+node.name+'['+ordinal+']'};entries.push(item);byPath.set(path.join('.'),item);byNode.set(node,item);
  node.children.forEach((n,i)=>visit(n,[...path,i],[...ancestors,node],item.display));
 }
 visit(root);let index=0,line=1,offset=0;const stack=[];
 for(const token of lexXmlTokens(xml)){
  if(token.kind!=='tag')continue;
  if(token.closing){const item=stack.pop();if(item)item.end=token.end;continue;}
  const item=entries[index++];if(!item||qualifiedNameOf(item.node)!==token.qualifiedName)throw Error('源字段索引与 XML 不一致');
  for(let i=offset;i<token.start;i++)if(xml.charCodeAt(i)===10)line++;offset=token.start;
  Object.assign(item,{start:token.start,end:token.end,line,opening:token.raw});if(!token.empty)stack.push(item);
 }
 if(index!==entries.length||stack.length)throw Error('源字段定位不完整');
 const declarations=children(child(root,'ParameterDeclarations'),'ParameterDeclaration'),rootNames=new Set(declarations.map(n=>n.attributes.name));
 const binding=(item,name)=>!item.ancestors.concat(item.node).slice(1).some(n=>children(child(n,'ParameterDeclarations'),'ParameterDeclaration').some(d=>d.attributes.name===name))&&rootNames.has(name)?resolve(name):null;
 const context=item=>{const all=item.ancestors.concat(item.node),nearest=name=>[...all].reverse().find(n=>n.name===name),owner=nearest('Private'),group=nearest('ManeuverGroup'),condition=nearest('Condition'),triggered=child(child(condition,'ByEntityCondition'),'TriggeringEntities');return {actor:descendants(triggered,'EntityRef').map(n=>n.attributes.entityRef).join('、')||(owner?.attributes.entityRef??children(child(group,'Actors'),'EntityRef').map(n=>n.attributes.entityRef).join('、'))||'未指定',action:nearest('Action')?.attributes.name??'',event:nearest('Event')?.attributes.name??'',condition:condition?.attributes.name??''};};
 const evidence=item=>({path:item.display,line:item.line,xml:item.opening});
 for(const dimension of dimensions){
  const declarationsFor=dimension.source==='parameter'?declarations.filter(n=>resolve(n.attributes.name)?.name===dimension.parameterName).map(node=>{const item=byNode.get(node),raw=xml.slice(item.start,item.end),limit=12000;return {...evidence(item),xml:raw.slice(0,limit),truncated:raw.length>limit,name:node.attributes.name,rawValue:node.attributes.value};}):[];
  const uses=[];if(dimension.source==='parameter')for(const item of entries){if(item.node.name==='ParameterDeclaration')continue;for(const [attribute,value]of Object.entries(item.node.attributes))for(const use of referencedUses(item.node,attribute)){if(binding(item,use.name)?.name===dimension.parameterName)uses.push({...evidence(item),...context(item),attribute,rawValue:value,reference:use.name,meaning:use.meaning,unit:use.unit,basis:use.basis});}}
  else{const usage=dimension.usage?.[0],key=usage?.fieldKey??dimension.fieldKey,[path,attribute]=key.split('@'),item=byPath.get(path);if(item)uses.push({...evidence(item),...context(item),attribute,rawValue:item.node.attributes[attribute],...semantics(item.node,attribute)});}
  const units=[...new Set(uses.map(u=>u.unit).filter(Boolean))];dimension.sourceEvidence={declarations:declarationsFor,uses,unitStatus:units.length>1?'mixed':units.length===1&&uses.every(u=>u.unit)?'known':units.length?'partial':'unknown'};
  // Units come from actual usage, never the spelling of a root parameter name.
  dimension.unit=units.join(' / ');
 }
 return dimensions;
}
