import {child,children,descendants} from './xml-lite.js';

// Indices are pinned to SE_VehicleLightType in the bundled esmini 3.9.0 header.
export const RULE_LIGHT_TYPES={daytimeRunningLights:0,lowBeam:1,highBeam:2,fogLights:3,fogLightsFront:4,fogLightsRear:5,brakeLights:6,warningLights:7,indicatorLeft:8,indicatorRight:9,reversingLights:10,tailLights:11,licensePlateIllumination:12,specialPurposeLights:13};
const labels={officerGesture:'交警指挥输入',vehicleFault:'车辆故障输入',policeReport:'本地报警事件',door:'车门状态输入',hornCommand:'鸣笛命令',waterInspection:'水情查验输入',ODD:'ODD 判定输入'};
export function scenarioRuleInputProgram(root){
 const observed=scenarioRuleObservations(root);if(!observed)return null;
 const parameters=children(child(root,'ParameterDeclarations'),'ParameterDeclaration'),values=new Map(parameters.map(p=>[p.attributes.name,p.attributes.value]));
 const resolve=value=>{const used=new Set();while(/^\$\w+$/.test(value??'')){const name=value.slice(1);if(used.has(name)||!values.has(name))return null;used.add(name);value=values.get(name);}return value;};
 const definitions=observed.states.map(s=>({...s,label:labels[s.name.slice(10)]??s.name,kind:s.name==='RuleState_policeReport'?'local-event':'local-state',externalInterfaceVerified:false}));
 const names=new Set(definitions.map(d=>d.name)),changes=[];
 function walk(node,event=null){
  if(node.name==='Event')event=node;
  if(node.name==='ParameterAction'&&names.has(node.attributes.parameterRef)){
   const raw=child(node,'SetAction')?.attributes.value,value=resolve(raw),groups=children(child(event,'StartTrigger'),'ConditionGroup');
   const conditions=groups.length===1?children(groups[0],'Condition'):[],condition=conditions.length===1?conditions[0]:null,time=child(child(condition,'ByValueCondition'),'SimulationTimeCondition');
   const seconds=Number(resolve(time?.attributes.value)),delay=Number(resolve(condition?.attributes.delay??'0'));
   const at=event&&time&&['greaterOrEqual','greaterThan'].includes(time.attributes.rule)&&Number.isFinite(seconds)&&seconds>=0&&Number.isFinite(delay)&&delay>=0?seconds+delay:null;
   changes.push({name:node.attributes.parameterRef,value,sourceValue:raw??'',event:event?.attributes.name??'Init',time:event?at:0,conditionKnown:!event||at!==null});
  }
  for(const next of node.children??[])walk(next,event);
 }
 walk(root);
 return {model:'xosc-local-rule-inputs-v1',profile:'rule-template-v1',definitions,changes,notice:'XOSC 明示的本地输入与事件，不代表真实外部接口已验证。'};
}
export function scenarioRuleObservations(root){
 const parameters=children(child(root,'ParameterDeclarations'),'ParameterDeclaration');
 if(parameters.find(p=>p.attributes.name==='RuleObservationProfile')?.attributes.value!=='rule-template-v1')return null;
 const states=parameters.filter(p=>p.attributes.name?.startsWith('RuleState_')).map(p=>{
  if(p.attributes.parameterType!=='string'||!/^RuleState_[A-Za-z0-9_]{1,64}$/.test(p.attributes.name)||String(p.attributes.value??'').length>256)throw Error('模板观察状态需要有界的 RuleState_ 字符串参数');
  return {name:p.attributes.name,type:'string',initialValue:p.attributes.value??''};
 });
 const names=new Set(children(child(root,'Entities'),'ScenarioObject').map(e=>e.attributes.name));
 const value=parameters.find(p=>p.attributes.name==='RuleObservationLights')?.attributes.value??'';
 const lights=value?value.split(';').map(pair=>{
  const [actor,type,...extra]=pair.split(':');
  if(extra.length||!names.has(actor)||!Object.hasOwn(RULE_LIGHT_TYPES,type))throw Error('模板灯光观察引用了未知参与者或灯光类型');
  return {actor,type,index:RULE_LIGHT_TYPES[type]};
 }):[];
 if(states.length>32||lights.length>32||new Set(lights.map(l=>l.actor+':'+l.type)).size!==lights.length)throw Error('模板观察状态或灯光数量超限或重复');
 for(const action of descendants(root,'ParameterAction'))if(action.attributes.parameterRef?.startsWith('RuleState_')&&String(child(action,'SetAction')?.attributes.value??'').length>256)throw Error('模板状态变更值超过长度限制');
 return {model:'native-rule-inputs-v1',states,lights};
}
