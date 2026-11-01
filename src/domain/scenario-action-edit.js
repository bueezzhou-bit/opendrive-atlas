import {inspectScenario} from './scenario-import.js';
import {child,children,descendants,parseXml,xmlEscape,lexXmlTokens,qualifiedNameOf} from './xml-lite.js';

const shapes=['step','linear','cubic','sinusoidal'],dimensions=['rate','time','distance'];
const leaves=['SpeedAction','LaneChangeAction','LaneOffsetAction','TeleportAction','FollowTrajectoryAction'];
const labelByType={SpeedAction:'速度',LaneChangeAction:'换道',LaneOffsetAction:'车道偏移',TeleportAction:'初始／瞬移位置',FollowTrajectoryAction:'跟随轨迹'};
const pathKey=path=>path.join('.');
function fingerprint(text){let a=2166136261,b=2246822519;for(let i=0;i<text.length;i++){a=Math.imul(a^text.charCodeAt(i),16777619);b=Math.imul(b^text.charCodeAt(i),3266489917);}return `v1:${text.length}:${(a>>>0).toString(16)}:${(b>>>0).toString(16)}`;}
function sourceRevision(xml,catalogs){return fingerprint(JSON.stringify([xml,catalogs.map(c=>typeof c==='string'?c:[c.name,c.xml])]));}
function catalogTree(xml){if(typeof xml!=='string'||xml.length>8*1024*1024||/<!DOCTYPE|<!ENTITY|<include\b/i.test(xml))throw Error('目录需要不含 DTD、外部实体或 include 的 XOSC XML');const root=parseXml(xml);if(root.name!=='OpenSCENARIO'||!child(root,'Catalog'))throw Error('需要 OpenSCENARIO Catalog 文件');return root;}
function openingTags(xml,root){
 const nodes=[];function visit(node,path){nodes.push({node,path});node.children.forEach((item,index)=>visit(item,[...path,index]));}visit(root,[]);
 const tags=[...lexXmlTokens(xml)].filter(token=>token.kind==='tag'&&!token.closing);
 if(tags.length!==nodes.length)throw Error('无法安全定位 XML 动作属性');const result=new Map();
 nodes.forEach(({node,path},index)=>{const tag=tags[index];if(tag.qualifiedName!==qualifiedNameOf(node))throw Error('XML 动作索引与源文件不一致');result.set(pathKey(path),{start:tag.start,end:tag.end,text:tag.raw});});return result;
}
function scopes(node,inherited){return {...inherited,...Object.fromEntries(children(child(node,'ParameterDeclarations'),'ParameterDeclaration').map(p=>[p.attributes.name,p.attributes.value]))};}
function simpleTrigger(event){
 if(!event)return {summary:'Init：场景开始执行，无 Event 触发',time:null};
 const trigger=child(event,'StartTrigger'),groups=children(trigger,'ConditionGroup'),conditions=groups.length===1?children(groups[0],'Condition'):[],condition=conditions.length===1?conditions[0]:null,byValue=child(condition,'ByValueCondition'),time=child(byValue,'SimulationTimeCondition');
 if(time&&condition.children.length===1&&byValue.children.length===1)return {summary:`仿真时间 ${time.attributes.rule} ${time.attributes.value} 秒；延迟 ${condition.attributes.delay??0} 秒（同 Event 共用）`,time};
 const types=trigger?descendants(trigger,'Condition').flatMap(c=>descendants(c,'ByValueCondition').flatMap(v=>v.children.map(n=>n.name)).concat(descendants(c,'ByEntityCondition').flatMap(v=>v.children.map(n=>n.name)))):[];
 return {summary:trigger?`组合或实体触发，只读${types.length?'：'+[...new Set(types)].join('、'):''}`:'当前 Event 无 StartTrigger，继承其他层级的执行条件（只读）',time:null};
}

/** Enumerate real Init and Story actions; catalog definitions are explicit read-only sources. */
export function inspectScenarioActions(xml,{catalogs=[],parameters={}}={}){
 if(!Array.isArray(catalogs)||catalogs.length>16)throw Error('目录文件最多 16 个');
 const info=inspectScenario(xml),root=info.root,revision=sourceRevision(xml,catalogs),actions=[],paths=new WeakMap(),actors=info.entities.map(e=>e.name);
 function index(node,path=[]){paths.set(node,path);node.children.forEach((c,i)=>index(c,[...path,i]));}index(root);
 function describe(node,path,ancestors,scope,source,forcedReason=''){
  const initial=ancestors.some(n=>n.name==='Init'),privateAction=node.name==='PrivateAction'?node:child(node,'PrivateAction'),known=privateAction?leaves.flatMap(type=>descendants(privateAction,type)):[],definition=known.length===1?known[0]:null;
  const rawTypes=descendants(node,'PrivateAction').concat(node.name==='PrivateAction'?[node]:[]).flatMap(n=>descendants(n,'LongitudinalAction').flatMap(v=>v.children.map(c=>c.name)).concat(descendants(n,'LateralAction').flatMap(v=>v.children.map(c=>c.name)),descendants(n,'RoutingAction').flatMap(v=>v.children.map(c=>c.name)),n.children.filter(c=>!['LongitudinalAction','LateralAction','RoutingAction'].includes(c.name)).map(c=>c.name)));
  const type=definition?.name??rawTypes[0]??node.children[0]?.name??node.name,event=[...ancestors].reverse().find(n=>n.name==='Event'),trigger=simpleTrigger(event),owner=[...ancestors].reverse().find(n=>n.name==='Private'),group=[...ancestors].reverse().find(n=>n.name==='ManeuverGroup'),groupActors=child(group,'Actors');
  const actor=owner?.attributes.entityRef??(groupActors?.attributes.selectTriggeringEntities==='true'?'触发实体（运行时）':children(groupActors,'EntityRef').map(n=>n.attributes.entityRef).join('、'))??'';
  const action={id:source.id+':'+pathKey(path),revision,nodePath:[...path],source:source.name,sourceKind:source.kind,name:node.attributes.name??`${initial?'Init':'目录'} · ${actor||'全局'} · ${type}`,path:ancestors.concat(node).map((n,index)=>n.name+`[${index?path[index-1]:0}]`+(n.attributes.name?`(${n.attributes.name})`:'')).join(' / '),actor:actor||'全局／目录调用绑定',initial,type,typeLabel:labelByType[type]??type,trigger:initial?'Init：场景开始执行，无 Event 触发':trigger.summary,fields:[],readonlyReason:forcedReason,parameterNames:Object.keys(scope)};
  const add=(target,attribute,label,{kind='number',unit='',options,min,max,rateConvention,exclusiveMin=false,integer=false,optional=false}={})=>{if(!target)return;const targetPath=paths.get(target);if(!targetPath)return;action.fields.push({key:pathKey(targetPath)+'@'+attribute,nodePath:[...targetPath],attribute,label,kind,unit,options,min,max,rateConvention,exclusiveMin,integer,optional,value:target.attributes[attribute]??'',present:Object.hasOwn(target.attributes,attribute)});};
  const scoped=value=>{const seen=new Set();for(;;){const ref=String(value??'').trim().match(/^\$([A-Za-z_]\w*)$/);if(!ref)return value;if(seen.has(ref[1]))return undefined;seen.add(ref[1]);value=scope[ref[1]];}};
  const dynamics=(target,name,unit)=>{
   // esmini's bundled cut-in explicitly encodes braking with a negative rate.
   // Preserve that source convention without permitting negative time/distance
   // or silently converting ordinary nonnegative-rate scenarios to this mode.
   const negative=target?.name==='SpeedActionDynamics'&&scoped(target.attributes.dynamicsDimension)==='rate'&&Number(scoped(target.attributes.value))<0;
   add(target,'dynamicsShape','动态形状',{kind:'enum',options:shapes});add(target,'dynamicsDimension','动态维度',{kind:'enum',options:dimensions});add(target,'value',name,{unit,...(negative?{max:0,rateConvention:'source-negative-speed-rate-v1'}:{min:0})});
  };
  const entityRef=target=>add(target,'entityRef','参照参与者',{kind:'enum',options:actors});
  if(!forcedReason&&(!definition||known.length!==1))action.readonlyReason='此动作类型或组合结构尚未提供安全字段编辑；保留源定义。';
  if(!action.readonlyReason){
   if(type==='SpeedAction'){
    const target=child(definition,'SpeedActionTarget'),absolute=child(target,'AbsoluteTargetSpeed'),relative=child(target,'RelativeTargetSpeed'),dynamic=child(definition,'SpeedActionDynamics');
    if((!absolute&&!relative)||!dynamic)action.readonlyReason='速度目标或 SpeedActionDynamics 缺失，暂不编辑结构。';
    else{dynamics(dynamic,'动态数值（time 秒 / distance 米 / rate m/s²）','按动态维度');add(absolute??relative,'value',absolute?'绝对目标速度':'相对速度数值',{unit:absolute?'m/s':'delta：m/s；factor：倍数'});if(relative){entityRef(relative);add(relative,'speedTargetValueType','相对速度方式',{kind:'enum',options:['delta','factor']});add(relative,'continuous','持续跟随',{kind:'enum',options:['true','false']});}}
   }else if(type==='LaneChangeAction'){
    const target=child(definition,'LaneChangeTarget'),absolute=child(target,'AbsoluteTargetLane'),relative=child(target,'RelativeTargetLane'),dynamic=child(definition,'LaneChangeActionDynamics');
    if((!absolute&&!relative)||!dynamic)action.readonlyReason='换道目标或 LaneChangeActionDynamics 缺失，暂不编辑结构。';
    else{dynamics(dynamic,'动态数值（time 秒 / distance 米 / rate 车道/秒）','按动态维度');add(absolute??relative,'value',absolute?'绝对目标车道 ID':'相对车道变化量',{integer:true});if(relative)entityRef(relative);add(definition,'targetLaneOffset','目标车道内偏移',{unit:'米',optional:true});}
   }else if(type==='LaneOffsetAction'){
    const target=child(definition,'LaneOffsetTarget'),absolute=child(target,'AbsoluteTargetLaneOffset'),relative=child(target,'RelativeTargetLaneOffset'),dynamic=child(definition,'LaneOffsetActionDynamics');
    if((!absolute&&!relative)||!dynamic)action.readonlyReason='偏移目标或 LaneOffsetActionDynamics 缺失，暂不编辑结构。';
    else{add(dynamic,'dynamicsShape','动态形状',{kind:'enum',options:shapes});add(dynamic,'maxLateralAcc','最大横向加速度',{unit:'m/s²',min:0});add(absolute??relative,'value',absolute?'绝对目标车道偏移':'相对目标偏移',{unit:'米'});if(relative)entityRef(relative);add(definition,'continuous','持续跟随',{kind:'enum',options:['true','false'],optional:true});}
   }else if(type==='TeleportAction'){
    const position=child(definition,'Position'),world=child(position,'WorldPosition'),lane=child(position,'LanePosition');
    if(world){for(const attribute of ['x','y','z'])add(world,attribute,'世界坐标 '+attribute.toUpperCase(),{unit:'米',optional:attribute==='z'});for(const attribute of ['h','p','r'])add(world,attribute,'姿态 '+attribute,{unit:'弧度',optional:true});}
    else if(lane){add(lane,'roadId','来源道路 ID',{kind:'text'});add(lane,'laneId','来源车道 ID',{integer:true});add(lane,'s','道路 s 坐标',{unit:'米',min:0});add(lane,'offset','车道横向偏移',{unit:'米',optional:true});const orientation=child(lane,'Orientation');for(const attribute of ['h','p','r'])add(orientation,attribute,'姿态 '+attribute,{unit:'弧度',optional:true});add(orientation,'type','姿态参考方式',{kind:'enum',options:['absolute','relative'],optional:true});}
    else action.readonlyReason='当前 Teleport 位置既非 WorldPosition 也非 LanePosition，保留源位置定义。';
   }else if(type==='FollowTrajectoryAction'){
    const timing=child(child(definition,'TimeReference'),'Timing'),mode=child(definition,'TrajectoryFollowingMode');
    add(timing,'domainAbsoluteRelative','轨迹时间参考',{kind:'enum',options:['absolute','relative']});add(timing,'scale','时间缩放比例',{min:0,exclusiveMin:true});add(timing,'offset','时间偏移',{unit:'秒'});add(mode,'followingMode','轨迹跟随方式',{kind:'enum',options:['position','follow']});
    if(!timing&&!mode)action.readonlyReason='该轨迹未定义可编辑 Timing 或 TrajectoryFollowingMode；轨迹几何保留原定义。';
   }
   if(!initial&&trigger.time&&!action.readonlyReason)add(trigger.time,'value','Event 触发时间（同 Event 动作共用）',{unit:'秒',min:0});
  }
  if(action.readonlyReason)action.fields=[];actions.push(action);
 }
 function walk(node,path,ancestors,scope,source,forcedReason=''){
  scope=scopes(node,scope);const initial=ancestors.some(n=>n.name==='Init');
  if(node.name==='Action'||initial&&['PrivateAction','GlobalAction'].includes(node.name)){describe(node,path,ancestors,scope,source,forcedReason);return;}
  if(node.name==='CatalogReference'&&ancestors.some(n=>n.name==='ManeuverGroup')){describe(node,path,ancestors,scope,source,forcedReason||'目录调用只读；导入对应 Catalog 后可查看其动作定义，不在此处展开调用参数。');const item=actions.at(-1);item.type='CatalogReference';item.typeLabel='目录引用';item.name=`目录引用 ${node.attributes.catalogName??''} / ${node.attributes.entryName??''}`;return;}
  node.children.forEach((c,i)=>walk(c,[...path,i],[...ancestors,node],scope,source,forcedReason));
 }
 // Parameter overrides change values, not the set of names declared in the source scope.
 walk(root,[],[],{},{id:'scenario',name:'当前 XOSC（内联）',kind:'scenario'});
 for(const [index,catalog]of catalogs.entries()){
  const text=typeof catalog==='string'?catalog:catalog.xml,node=catalogTree(text),name=typeof catalog==='string'?child(node,'Catalog').attributes.name:catalog.name??child(node,'Catalog').attributes.name;
  walk(node,[],[],{},{id:'catalog'+index,name:'目录 '+name,kind:'catalog'},'目录动作只读；尚未展开目录参数与调用绑定。请修改原目录后重新导入。');
 }
 return {revision,actions};
}

function validateValue(value,field,action){
 if(!['string','number'].includes(typeof value))throw Error(`${field.label} 需要文本或数值`);if(String(value)===field.value)return field.value;const text=String(value).trim();
 if(text===field.value)return field.value;
 if(text===''&&field.optional)return null;if(!text||text.length>256)throw Error(`${field.label} 不能为空或超过 256 字符`);
 if(/^\$[A-Za-z_]\w*$/.test(text)){if(!action.parameterNames.includes(text.slice(1)))throw Error(`${field.label} 引用了未声明参数`);return text;}
 if(field.kind==='enum'){if(!field.options?.includes(text))throw Error(`${field.label} 不在允许选项中`);return text;}
 if(field.kind==='text')return text;
 if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)||field.integer&&!/^[+-]?\d+$/.test(text))throw Error(`${field.label} 需要${field.integer?'整数':'有限数值'}；已有表达式可原样保留，不执行 JavaScript`);
 const number=Number(text);if(!Number.isFinite(number)||field.min!==undefined&&(field.exclusiveMin?number<=field.min:number<field.min)||field.max!==undefined&&number>field.max)throw Error(`${field.label} 超出允许范围`);return text;
}
function patchAttribute(tag,name,value){
 const matches=[...tag.matchAll(/([^\s=<>/]+)\s*=\s*("[^"]*"|'[^']*')/g)].filter(match=>match[1]===name);
 if(matches.length>1)throw Error('源属性重复，无法安全编辑');
 if(matches.length){const match=matches[0],quote=match[2][0],valueStart=match.index+match[0].indexOf(quote),start=match.index,end=match.index+match[0].length;return value===null?tag.slice(0,start)+tag.slice(end):tag.slice(0,valueStart+1)+xmlEscape(value)+tag.slice(end-1);}
 if(value===null)return tag;return tag.replace(/\/?\s*>$/,ending=>` ${name}="${xmlEscape(value)}"${ending}`);
}

/** Patch only allowlisted source attributes; indexed paths and a whole-source fingerprint reject stale edits. */
export function applyScenarioActionEdit(xml,selection,{catalogs=[],parameters={},values={}}={}){
 const inspected=inspectScenarioActions(xml,{catalogs,parameters});if(selection?.revision!==inspected.revision)throw Error('场景源文件已变化，请重新选择动作后编辑');
 const action=inspected.actions.find(item=>item.id===selection.id);if(!action||action.sourceKind!=='scenario'||action.readonlyReason)throw Error(action?.readonlyReason??'动作索引已失效或不属于可编辑的当前场景');
 if(!values||typeof values!=='object'||Array.isArray(values))throw Error('动作字段无效');const allowed=new Map(action.fields.map(field=>[field.key,field])),patches=new Map(),root=inspectScenario(xml).root,tags=openingTags(xml,root);
 for(const [key,value]of Object.entries(values)){
  const field=allowed.get(key);if(!field)throw Error('不允许编辑未知动作属性');const next=validateValue(value,field,action);if(next===field.value||next===null&&!field.present)continue;
  const locator=pathKey(field.nodePath),tag=tags.get(locator);if(!tag)throw Error('动作属性位置已失效');patches.set(locator,{...tag,text:patchAttribute(patches.get(locator)?.text??tag.text,field.attribute,next)});
 }
 let updated=xml;for(const patch of [...patches.values()].sort((a,b)=>b.start-a.start))updated=updated.slice(0,patch.start)+patch.text+updated.slice(patch.end);inspectScenario(updated);return {xml:updated,catalogs};
}
