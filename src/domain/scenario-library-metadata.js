import {parseXml,child,children,descendants} from './xml-lite.js';

/** Descriptive source evidence, not a prediction of collision or driver response. */
export function describeLibraryScenario(xml,entry,run=null){
 const root=parseXml(xml),values=Object.fromEntries(descendants(root,'ParameterDeclaration').map(n=>[n.attributes.name,n.attributes.value]));
 const resolve=value=>String(value??'').replace(/^\$(\w+)$/,(_,key)=>values[key]??'$'+key);
 const actors=entry.actors??[],ego=run?.ego??actors.find(a=>/^ego$/i.test(a.name))?.name??actors.find(a=>a.type==='车辆')?.name??actors[0]?.name;
 const behavior=new Map(actors.map(a=>[a.name,new Set()])),initial=new Map();
 function actions(node,names,init=false){
  for(const name of names){const set=behavior.get(name);if(!set)continue;
   for(const speed of descendants(node,'SpeedAction')){const target=descendants(speed,'AbsoluteTargetSpeed')[0],value=Number(resolve(target?.attributes.value)),dynamics=descendants(speed,'SpeedActionDynamics')[0]?.attributes;
    if(init){if(Number.isFinite(value)){initial.set(name,value);set.add(value===0?'初始静止':'初始行驶');}}
    else set.add(value===0?'减速停车':dynamics?.dynamicsDimension==='rate'&&Number(resolve(dynamics.value))<0||initial.has(name)&&value<initial.get(name)?'减速行驶':'调整车速');
   }
   if(descendants(node,'LaneChangeAction').length)set.add('变换车道');
   if(descendants(node,'LaneOffsetAction').length)set.add('车道内横向移动');
   if(descendants(node,'FollowTrajectoryAction').length)set.add('沿设定轨迹行驶');
   if(descendants(node,'AssignRouteAction').length)set.add('沿设定路线行驶');
   if(descendants(node,'LongitudinalDistanceAction').length)set.add('保持纵向间距');
  }
 }
 for(const priv of descendants(child(root,'Storyboard'),'Private'))actions(priv,[resolve(priv.attributes.entityRef)],true);
 for(const group of descendants(root,'ManeuverGroup'))actions(group,children(child(group,'Actors'),'EntityRef').map(n=>resolve(n.attributes.entityRef)));
 if(run)for(const actor of actors){const states=run.frames.flatMap(f=>{const s=f.states.find(s=>s.name===actor.name);return s?.visible!==false&&s?[s]:[];});if(states.length>1){const set=behavior.get(actor.name),speeds=states.map(s=>Number(s.speed)||0);if(Math.max(...speeds)-Math.min(...speeds)>1)set.add(speeds.at(-1)<speeds[0]?'减速行驶':'车速变化');const turn=Math.atan2(Math.sin(states.at(-1).heading-states[0].heading),Math.cos(states.at(-1).heading-states[0].heading));set.add(Math.abs(turn)>.3?'转向行驶':'直行');}}
 const type=a=>({car:'轿车',truck:'货车',bus:'客车',bicycle:'自行车',motorbike:'摩托车'})[a.category]??a.type;
 const road=entry.id==='asam-t'?'信控 T 字路口':entry.environment??'道路场景';
 const participantTags=actors.filter(a=>a.type!=='地物').map(a=>(a.name===ego?'主车':'目标')+'：'+type(a));
 const egoTags=[...(behavior.get(ego)??[])].map(text=>'主车'+text),targetTags=actors.filter(a=>a.name!==ego&&a.type!=='地物').flatMap(a=>[...(behavior.get(a.name)??[])].map(text=>'目标'+type(a)+text));
 const hasSignals=descendants(root,'TrafficSignalController').length||descendants(root,'TrafficSignalStateAction').length;
 const other=hasSignals?['信号灯：按源时序控制']:[];
 const facets={road:[road],participants:[...new Set(participantTags)],ego:[...new Set(egoTags)],target:[...new Set(targetTags)],other};
 const tags=[...new Set(Object.values(facets).flat())];
 const moving=actors.filter(a=>a.type!=='地物');
 const parts=[`${road}场景，包含${moving.length}个交通参与者`,egoTags.length?egoTags.join('、'):'主车行为以源场景配置为准',targetTags.length?targetTags.join('、'):'',hasSignals?'车辆动作与信号相位条件共同构成路口交互':''].filter(Boolean);
 const narratives={'asam-t':'两辆轿车在信控 T 字路口交互：一车沿来向行驶，另一车在指定绿灯相位触发后启动，路口信号按设定时序切换。可用于观察通行行为与相位触发关系。','esmini-cut-in_simple':'主车在直线路段行驶，邻车从相邻车道切入并随后制动，形成切入后跟驰减速的交互场景。','esmini-slow-lead-vehicle':'主车接近前方慢行车辆，场景通过不同车速构成纵向跟驰交互。'};
 return {facets,tags,description:run?parts.join('；')+'。':narratives[entry.id]??parts.join('；')+'。',ego};
}
