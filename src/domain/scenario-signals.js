import {child,children,descendants} from './xml-lite.js';
const node=(name,attributes={},items=[])=>({name,attributes,children:items,text:''});
export function signalColors(value,semantics=''){
 const text=String(value).trim().toLowerCase(),parts=text.split(';').map(p=>p.trim()),keys=['red','yellow','green'];if(parts.length===3&&parts.every(p=>['on','off','true','false','1','0','flashing'].includes(p))){const colors=Object.fromEntries(keys.map((key,i)=>[key,['on','true','1','flashing'].includes(parts[i])]));if(parts.includes('flashing'))colors.flashing=keys.filter((_,i)=>parts[i]==='flashing');return colors;}
 const flash=text.match(/^(red|yellow|amber|green)[ -](?:flash|flashing)$/)??text.match(/^(?:flash|flashing)[ -](red|yellow|amber|green)$/);if(flash){const key=flash[1]==='amber'?'yellow':flash[1];return {...Object.fromEntries(keys.map(k=>[k,k===key])),flashing:[key]};}
 if(['red','stop'].includes(text))return {red:true,yellow:false,green:false};
 if(['green','go'].includes(text))return {red:false,yellow:false,green:true};
 if(['yellow','amber','attention'].includes(text))return {red:false,yellow:true,green:false};
 if(['off','none'].includes(text))return {red:false,yellow:false,green:false};
 if(semantics==='stop')return {red:true,yellow:false,green:false};if(semantics==='go')return {red:false,yellow:false,green:true};if(['attention_stop','attention_go'].includes(semantics))return {red:false,yellow:true,green:false};return null;
}
export function signalProgramColor(program,id,state){const head=program?.headColors&&Object.hasOwn(program.headColors,id)?program.headColors[id]:null;return head&&Object.hasOwn(head,state)?head[state]:program?.colors&&Object.hasOwn(program.colors,state)?program.colors[state]:undefined;}
function fixedLampColor(value,head){
 if(String(head?.country).toLowerCase()!=='opendrive'||!['on','flashing'].includes(value))return null;
 const type=String(head.type),key=({1000020:'red',1000008:'yellow',1000012:'green',1000021:'green',1000023:'red'})[type]??(type==='1000022'&&['10','20'].includes(String(head.subtype??head.subType))?'yellow':null);
 if(!key)return null;
 return {red:key==='red',yellow:key==='yellow',green:key==='green',...(value==='flashing'?{flashing:[key]}:{})};
}
/** Bridge unsupported signal sequencing through native parameter actions/conditions. */
export function bridgeScenarioSignals(root,mapControllers=[],colorOverrides={},mapSignals=[],{previewOnly=false}={}){
 const declarations=child(root,'ParameterDeclarations')??node('ParameterDeclarations');if(!child(root,'ParameterDeclarations'))root.children.unshift(declarations);
 const parameterValues=Object.fromEntries(children(declarations,'ParameterDeclaration').map(p=>[p.attributes.name,p.attributes.value]));
 const resolve=value=>String(value??'').replace(/^\$(\w+)$/,(_,key)=>parameterValues[key]??'$'+key);
 const unmapped=new Map();
 const allStates=new Map(),program={controllers:[],signals:[],actions:[],colors:{green:{red:false,yellow:false,green:true}},headColors:Object.create(null),defined:false};
 const declare=(name,type,value)=>{if(children(declarations,'ParameterDeclaration').some(p=>p.attributes.name===name))throw Error('场景使用了保留的 _atlas_ 参数名');declarations.children.push(node('ParameterDeclaration',{name,parameterType:type,value}));return name;};
 function color(state,semantics,id){
  const value=resolve(state);
  const explicit=(Object.hasOwn(colorOverrides,value)?colorOverrides[value]:null)??signalColors(value,semantics);
  const heads=mapSignals.filter(head=>head.id===id);
  const colors=explicit??(heads.length===1?fixedLampColor(value,heads[0]):null);
  if(!colors&&!previewOnly)throw Error(`无法识别灯态“${value}”，请配置红黄绿灯映射`);
  if(!colors&&!unmapped.has(value))unmapped.set(value,new Set());
  if(!colors&&id!==undefined)unmapped.get(value).add(String(id));
  const normalized={red:colors?.red===true,yellow:colors?.yellow===true,green:colors?.green===true,...(colors?.flashing?.length?{flashing:colors.flashing.filter(k=>['red','yellow','green'].includes(k))}:{})};
  if(explicit)program.colors[value]=normalized;
  if(id!==undefined){program.headColors[id]??=Object.create(null);program.headColors[id][value]=normalized;}
  return value;
 }
 function signal(id){if(allStates.has(id))return allStates.get(id);const i=allStates.size,item={id,controlled:false,var:declare('_atlas_light_'+i,'string','green'),command:declare('_atlas_lightcmd_'+i,'string',''),counter:declare('_atlas_lightcnt_'+i,'int','0')};allStates.set(id,item);program.signals.push(item);return item;}
 for(const [i,controller] of descendants(child(root,'RoadNetwork'),'TrafficSignalController').entries()){
  if(controller.attributes.reference)throw Error('带 reference 的相位联动需先展开为独立控制器');const name=controller.attributes.name,group=mapControllers.find(c=>c.id===name)?.signals??[];
  const phases=children(controller,'Phase').map(p=>{const duration=Number(resolve(p.attributes.duration));if(!Number.isFinite(duration)||duration<=0)throw Error(`控制器 ${name} 的相位时长无效`);const states={};for(const item of children(p,'TrafficSignalState')){states[item.attributes.trafficSignalId]=color(item.attributes.state,p.attributes.semantics,item.attributes.trafficSignalId);signal(item.attributes.trafficSignalId);}const grouped=child(p,'TrafficSignalGroupState');if(grouped){if(!group.length)throw Error(`来源 XODR 缺少控制器 ${name} 的灯头关联`);for(const id of group){states[id]=color(grouped.attributes.state,p.attributes.semantics,id);signal(id);}}return {name:p.attributes.name,duration,states};});
  if(!phases.length)throw Error(`控制器 ${name} 没有相位`);const delay=Number(resolve(controller.attributes.delay??0));if(!Number.isFinite(delay)||delay<0)throw Error('信号控制器延迟无效');program.controllers.push({name,phases,delay,var:declare('_atlas_phase_'+i,'string',phases[0].name),command:declare('_atlas_cmd_'+i,'string',''),counter:declare('_atlas_count_'+i,'int','0')});program.defined=true;
 }
 const counterAction=param=>{const name='_atlas_signal_counter_'+program.actions.length;program.actions.push({name,counter:param});return node('Action',{name},[node('GlobalAction',{},[node('ParameterAction',{parameterRef:param},[node('SetAction',{value:'0'})])])]);};
 function walk(parent){for(const n of [...parent.children]){
  if(n.name==='TrafficSignalAction'){
   const control=child(n,'TrafficSignalControllerAction'),state=child(n,'TrafficSignalStateAction');let item,value;
   if(control){item=program.controllers.find(p=>p.name===control.attributes.trafficSignalControllerRef);if(!item)throw Error('信号动作引用了未定义控制器');value=control.attributes.phase;if(!item.phases.some(p=>p.name===value))throw Error(`未定义相位 ${value}`);}
   else if(state){item=signal(state.attributes.name);item.controlled=true;value=color(state.attributes.state,undefined,state.attributes.name);}
   else throw Error('未支持的信号控制动作');program.defined=true;
   n.name='ParameterAction';n.attributes={parameterRef:item.command};n.children=[node('SetAction',{value})];
   // The caller rewrites the containing InfrastructureAction into a direct parameter GlobalAction.
   n.attributes._counter=item.counter;
  }
  if(n.name==='TrafficSignalCondition'){const item=signal(n.attributes.name);const value=color(n.attributes.state,undefined,n.attributes.name),mapped=signalProgramColor(program,item.id,value);if(mapped.green&&!mapped.red&&!mapped.yellow)item.default=value;n.name='ParameterCondition';n.attributes={parameterRef:item.var,value,rule:'equalTo'};n.children=[];}
  if(n.name==='TrafficSignalControllerCondition'){const item=program.controllers.find(p=>p.name===n.attributes.trafficSignalControllerRef);if(!item)throw Error('信号条件引用未定义控制器');n.name='ParameterCondition';n.attributes={parameterRef:item.var,value:n.attributes.phase,rule:'equalTo'};n.children=[];}
  walk(n);
  if(n.name==='GlobalAction'){const infrastructure=child(n,'InfrastructureAction'),parameter=infrastructure&&child(infrastructure,'ParameterAction');if(parameter){n.children=[parameter];}}
 }
 for(const n of [...parent.children])if(n.name==='Action'){
  const parameter=child(child(n,'GlobalAction'),'ParameterAction');if(parameter?.attributes._counter){const counter=parameter.attributes._counter;delete parameter.attributes._counter;parent.children.push(counterAction(counter));}
 }
 }
 walk(root);for(const c of program.controllers)for(const p of c.phases)for(const id of Object.keys(p.states))signal(id).controlled=true;
 for(const p of descendants(root,'ParameterAction'))delete p.attributes._counter;
 // Signal phases are handled by this bridge, not handed to an unsupported native sequencer.
 const network=child(root,'RoadNetwork');if(network)network.children=network.children.filter(n=>n.name!=='TrafficSignals');
 if(unmapped.size)program.warnings=[...unmapped].map(([state,heads])=>`灯态“${state}”未映射${heads.size?'（信号 '+[...heads].join('、')+'）':''}，预览中不点亮对应灯色，原状态仍参与场景条件判断。`);
 return program;
}
