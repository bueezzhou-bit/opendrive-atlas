import {parseXml,serializeXml,child,children,descendants,xmlEscape as e} from './xml-lite.js';

const pathKinds=new Set(['Story','Act','ManeuverGroup','Maneuver','Event','Action']);
const lightTypes=new Set(['daytimeRunningLights','lowBeam','highBeam','fogLights','fogLightsFront','fogLightsRear','brakeLights','warningLights','indicatorLeft','indicatorRight','reversingLights','licensePlateIllumination','specialPurposeLights','tailLights']);
const modeNames=['off','on','flashing'];
const finiteTime=t=>Number.isFinite(t)&&t>=0;
const environmentCache=new WeakMap();
export function replayMotionRole(run){
 const inherited=(run?.replayInputs?.parameters??run?.source?.parameters??[]).find(p=>p.name==='AtlasReplayMotionRole')?.value;
 return run?.riskBaseline?.model==='unbraked-route-v1'&&run.riskBaseline.changed===true||inherited==='unbraked-risk-counterfactual'?'unbraked-risk-counterfactual':'recorded-execution';
}

/** Display explicitly retained inline environment input. Catalog contents remain separately resolved resources. */
export function replayEnvironmentInputs(run){
 const inputs=run?.replayInputs;if(!inputs)return [];if(environmentCache.has(inputs))return environmentCache.get(inputs);
 const parameters=new Map((inputs.parameters??[]).map(p=>[p.name,p.value])),resolve=value=>{const visited=new Set();while(/^\$[A-Za-z_]\w*$/.test(value??'')){const key=value.slice(1);if(visited.has(key)||!parameters.has(key))return null;visited.add(key);value=parameters.get(key);}return value;};
 const output=[];
 for(const item of [...(inputs.environmentInit??[]).map(xml=>({time:0,xml})),...(inputs.environmentEvents??[])]){
  const environment=child(parseXml(item.xml),'Environment');if(!environment)continue;
  const weather=child(environment,'Weather'),dateTime=resolve(child(environment,'TimeOfDay')?.attributes.dateTime),hour=typeof dateTime==='string'&&/^\d{4}-\d\d-\d\dT\d\d:/.test(dateTime)?Number(dateTime.slice(11,13)):null;
  const visible=resolve(child(weather,'Fog')?.attributes.visualRange),friction=resolve(child(environment,'RoadCondition')?.attributes.frictionScaleFactor),row={time:item.time,source:'retained-xosc-input'};
  if(hour!==null)Object.assign(row,{night:hour<6||hour>=19,dateTime});
  if(visible!==null&&visible!==undefined&&Number.isFinite(Number(visible)))Object.assign(row,{visibility:Number(visible),fog:Number(visible)<10000});
  if(friction!==null&&friction!==undefined&&Number.isFinite(Number(friction)))row.friction=Number(friction);
  output.push(row);
 }
 output.sort((a,b)=>a.time-b.time);environmentCache.set(inputs,output);return output;
}

/** Retain non-kinematic inputs alongside native evidence, without changing a pose or risk result. */
export function retainScenarioReplayInputs(run,xml,parameters={}){
 if(!xml)return run;
 if(typeof xml!=='string'||xml.length>8*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('无法安全保留场景输入 XML');
 const root=parseXml(xml);if(root.name!=='OpenSCENARIO')throw Error('场景输入需要 OpenSCENARIO XML');
 const bindings=children(child(root,'ParameterDeclarations'),'ParameterDeclaration').map(p=>({...p.attributes}));
 const observedParameters=new Map((run.source?.parameters??[]).map(p=>[p.name,p.value]));
 for(const p of bindings)if(Object.hasOwn(parameters,p.name))p.value=String(parameters[p.name]);else if(observedParameters.has(p.name))p.value=String(observedParameters.get(p.name));
 const values=new Map(bindings.map(p=>[p.name,p.value])),resolve=value=>{const seen=new Set();while(/^\$[A-Za-z_]\w*$/.test(value??'')){const name=value.slice(1);if(seen.has(name)||!values.has(name))return null;seen.add(name);value=values.get(name);}return value;};
 const inputs={model:'sampled-functional-inputs-v1',parameters:bindings,environmentInit:[],environmentEvents:[],stateEvents:[],lightEvents:[],sourceVersion:child(root,'FileHeader')?.attributes.revMinor??'2'};
 const observed=run.executionEvidence?.elements??[];
 function walk(node,path=[],actors=[],initial=false){
  initial=initial||node.name==='Init';
  if(pathKinds.has(node.name))path=[...path,node.attributes.name??''];
  if(node.name==='Private')actors=[node.attributes.entityRef];
  if(node.name==='ManeuverGroup')actors=children(child(node,'Actors'),'EntityRef').map(r=>r.attributes.entityRef);
  const observedAction=observed.find(o=>o.kind===7&&o.path===path.join('/')&&o.started&&o.completed);
  const time=initial?0:observedAction?.time;
  if(node.name==='EnvironmentAction'){
   if(initial)inputs.environmentInit.push(serializeXml(node));
   else if(finiteTime(time))inputs.environmentEvents.push({time,xml:serializeXml(node)});
   else if(!observed.length)throw Error('缺少环境动作执行证据，无法保真导出环境变化');
  }
  if(node.name==='ParameterAction'&&node.attributes.parameterRef?.startsWith('RuleState_')&&finiteTime(time))inputs.stateEvents.push({name:node.attributes.parameterRef,value:resolve(child(node,'SetAction')?.attributes.value),time});
  if(node.name==='LightStateAction'&&finiteTime(time)){
   const type=child(child(node,'LightType'),'VehicleLight')?.attributes.vehicleLightType,mode=resolve(child(node,'LightState')?.attributes.mode);
   if(type)for(const actor of actors)inputs.lightEvents.push({actor,type,mode,time,xml:serializeXml(node)});
  }
  for(const next of node.children??[])walk(next,path,actors,initial);
 }
 walk(root);return {...run,replayInputs:inputs};
}

/** Replay observed state changes, preserving declared payloads and performed environment/light actions. */
export function scenarioReplayInputFragments(run,entities,{trigger}){
 const retained=run.replayInputs??{},sourceParameters=retained.parameters??run.source?.parameters??[],bindings=new Map(sourceParameters.map(p=>[p.name,p]));
 const declarations=new Map(),stateNames=new Set(),initialLights=new Map(),actorEvents=new Map(),globalEvents=[];
 let events=0;const event=(name,action,time)=>{if(++events>100000)throw Error('本地输入回放事件超过导出预算');return `<Event name="${name}" priority="parallel"><Action name="${name}">${action}</Action>${trigger(Math.max(0,time-1e-6),name+'Time')}</Event>`;};
 const addParameter=(name,type,value)=>declarations.set(name,{name,parameterType:type,value:String(value??'')});
 const motionRole=replayMotionRole(run);addParameter('AtlasReplayMotionRole','string',motionRole);
 function dependencies(xml){
  const pending=[...xml.matchAll(/\$([A-Za-z_]\w*)/g)].map(m=>m[1]),seen=new Set();
  while(pending.length){const name=pending.pop();if(seen.has(name))continue;seen.add(name);const p=bindings.get(name);if(!p)continue;if(!declarations.has(name))addParameter(name,p.parameterType??'string',p.value);for(const m of String(p.value).matchAll(/\$([A-Za-z_]\w*)/g))pending.push(m[1]);}
 }
 for(const p of sourceParameters)if(p.name?.startsWith('Functional'))addParameter(p.name,p.parameterType??'string',p.value);
 for(const frame of run.frames)for(const name of Object.keys(frame.ruleStates??{}))stateNames.add(name);
 if(stateNames.size>32)throw Error('本地状态数量超过观察协议预算');
 if(run.source?.ruleInputs?.definitions?.length&&!stateNames.size)throw Error('缺少本地状态观察证据，请执行源场景后再导出');
 const fallbackTimes=(name,value)=>{
  const changes=run.source?.ruleInputs?.changes?.filter(c=>c.name===name&&c.value===value)??[],times=[];
  for(const change of changes){const matches=(run.executionEvidence?.elements??[]).filter(v=>v.kind===6&&v.name===change.event&&v.started&&v.completed);if(matches.length===1&&finiteTime(matches[0].time))times.push(matches[0].time);}
  return times;
 };
 for(const name of stateNames){
  if(!/^RuleState_[A-Za-z0-9_]{1,64}$/.test(name))throw Error('本地状态名称不符合观察协议');
  let previous,previousTime=0;
  for(const frame of run.frames){if(!Object.hasOwn(frame.ruleStates??{},name))continue;const value=frame.ruleStates[name];if(typeof value!=='string'||value.length>256||!finiteTime(frame.time))throw Error('本地状态值或时刻无效');
   if(previous===undefined){addParameter(name,'string',value);previous=value;previousTime=frame.time;continue;}
   if(value!==previous){const native=[...(retained.stateEvents??[]).filter(v=>v.name===name&&v.value===value).map(v=>v.time),...fallbackTimes(name,value)].filter(t=>t>=previousTime-1e-7&&t<=frame.time+1e-7),time=native.length?Math.max(...native):Math.max(previousTime,frame.time-Math.min(run.engineStep??.01,(frame.time-previousTime)/2));globalEvents.push(event('LocalInput'+events,`<GlobalAction><ParameterAction parameterRef="${e(name)}"><SetAction value="${e(value)}"/></ParameterAction></GlobalAction>`,time));previous=value;}
   previousTime=frame.time;
  }
 }
 const lightPairs=[];let lightMinor=2;
 for(const actor of entities){
  const types=new Set(run.frames.flatMap(f=>Object.keys(f.states.find(s=>s.name===actor.name)?.lights??{})));
  for(const type of types){
   if(!lightTypes.has(type))throw Error('无法按OpenSCENARIO导出灯光类型：'+type);
   if(type==='tailLights'){
    // esmini can expose the 1.4 enum even for a 1.3 source. Untouched slots
    // are not commands; configured tail lights require a truthful 1.4 header.
    const values=run.frames.map(f=>f.states.find(s=>s.name===actor.name)?.lights?.[type]).filter(Boolean);
    if(values.every(v=>v.mode===3&&!v.emitting))continue;
    lightMinor=4;
   }
   lightPairs.push(actor.name+':'+type);let previous,previousTime=0;
   for(const frame of run.frames){const light=frame.states.find(s=>s.name===actor.name)?.lights?.[type];if(!light)continue;const mode=modeNames[light.mode]??(light.mode===3&&!light.emitting?'unset':null);if(!mode)throw Error('未知原生灯态');
    // SE_LightState mode 3 is untouched/unknown, not an explicit off command.
    if(mode==='unset'){if(previous!==undefined&&previous!=='unset')throw Error('无法将已配置灯光恢复为原生未配置状态');previous='unset';previousTime=frame.time;continue;}
    const source=(retained.lightEvents??[]).filter(v=>v.actor===actor.name&&v.type===type&&v.mode===mode&&v.time<=frame.time+1e-7).sort((a,b)=>b.time-a.time)[0];
    let xml=source?.xml??`<LightStateAction transitionTime="0"><LightType><VehicleLight vehicleLightType="${e(type)}"/></LightType><LightState mode="${mode}"/></LightStateAction>`;
    const root=parseXml(xml);child(root,'LightState').attributes.mode=mode;xml=serializeXml(root);dependencies(xml);
    const action=`<PrivateAction><AppearanceAction>${xml}</AppearanceAction></PrivateAction>`;
    if(previous===undefined)initialLights.set(actor.name,(initialLights.get(actor.name)??'')+action);
    else if(mode!==previous){const time=source&&source.time>=previousTime-1e-7?source.time:Math.max(previousTime,frame.time-Math.min(run.engineStep??.01,(frame.time-previousTime)/2));actorEvents.set(actor.name,(actorEvents.get(actor.name)??'')+event('VehicleLight'+events,action,time));}
    previous=mode;previousTime=frame.time;
   }
  }
 }
 if(lightPairs.length>32)throw Error('灯光回放观察数量超限');
 if(stateNames.size||lightPairs.length)addParameter('RuleObservationProfile','string','rule-template-v1');
 if(lightPairs.length)addParameter('RuleObservationLights','string',lightPairs.join(';'));
 const environmentInit=(retained.environmentInit??[]).map(xml=>{dependencies(xml);return `<GlobalAction>${xml}</GlobalAction>`;}).join('');
 for(const item of retained.environmentEvents??[]){dependencies(item.xml);globalEvents.push(event('Environment'+events,`<GlobalAction>${item.xml}</GlobalAction>`,item.time));}
 if(sourceParameters.length){const provenance=bindings.get('AtlasReplaySourceParameters')?.value??JSON.stringify(sourceParameters);addParameter('AtlasReplaySourceParameters','string',provenance);}
 const environmentXML=environmentInit+(retained.environmentEvents??[]).map(v=>v.xml).join(''),catalogs=environmentXML.includes('CatalogReference')?'<EnvironmentCatalog><Directory path="catalogs"/></EnvironmentCatalog>':'';
 const globals=globalEvents.length?`<ManeuverGroup name="InputReplay" maximumExecutionCount="1"><Actors selectTriggeringEntities="false"/><Maneuver name="Inputs">${globalEvents.join('')}</Maneuver></ManeuverGroup>`:'';
 return {parameters:[...declarations.values()].map(p=>`<ParameterDeclaration name="${e(p.name)}" parameterType="${e(p.parameterType)}" value="${e(p.value)}"/>`).join(''),environmentInit,initialLights,actorEvents,globals,catalogs,motionRole,minor:Math.max(lightMinor,Math.min(4,Number(retained.sourceVersion??run.source?.version?.split('.')[1])||2))};
}
