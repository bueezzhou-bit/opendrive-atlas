import {isAtlasTimedReplay,validateScenarioTrajectories} from './scenario-trajectory-validation.js';
import {inspectScenario} from './scenario-import.js';
import {child,children,descendants} from './xml-lite.js';
import {scenarioTerminationPlan} from './scenario-termination-policy.js';

/** Resolve only numeric literals, aliases and simple unit scaling; never evaluate source code. */
function resolver(parameters){
 return function resolve(raw,seen=new Set()){
  const text=String(raw??'').trim();
  if(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text))return Number(text);
  const ref=/^\$(\w+)$/.exec(text);if(ref){if(seen.has(ref[1]))return NaN;seen.add(ref[1]);return resolve(parameters[ref[1]],seen);}
  const scaled=/^\$\{\s*\$(\w+)\s*([*/])\s*(\d+(?:\.\d+)?)\s*\}$/.exec(text);
  if(scaled){const value=resolve('$'+scaled[1],seen),factor=Number(scaled[3]);return scaled[2]==='/'?value/factor:value*factor;}
  return NaN;
 };
}

/** A bounded logical prefilter for the explicitly recognized rear-overtake/cut-in pattern.
 * Unknown templates remain executable candidates; this is not a general dynamics proof. */
export function automaticFeasibility(xml,{parameters={},fallbackDuration=30,extended=true}={}){
 const {root,entities}=inspectScenario(xml),p={};
 for(const d of children(child(root,'ParameterDeclarations'),'ParameterDeclaration'))p[d.attributes.name]=d.attributes.value;
 Object.assign(p,parameters);const number=resolver(p),storyboard=child(root,'Storyboard');
 const result={model:'template-semantic-prefilter-v1',accepted:true,reasons:[],warnings:[],estimatedSeconds:null,estimatedDistance:null,supported:false};
 let termination;try{termination=scenarioTerminationPlan(root,{parameters,fallbackDuration});}catch(error){result.accepted=false;result.reasons.push({code:'execution-window-invalid',message:error.message});return result;}
 if(extended&&isAtlasTimedReplay(root)){
  result.supported=true;
  try{validateScenarioTrajectories(root,{parameters,checkReplayMotion:true});}
  catch(error){result.accepted=false;result.reasons.push({code:'replay-trajectory-invalid',message:error.message,proof:true});}
  return result;
 }
 if(entities.length!==2||descendants(root,'ParameterAction').length||descendants(storyboard,'AssignRouteAction').length||descendants(storyboard,'FollowTrajectoryAction').length)return result;
 const init=descendants(child(storyboard,'Init'),'Private');
 const ego=init.find(n=>descendants(n,'AbsoluteTargetSpeed').length===1),target=init.find(n=>n!==ego);
 if(!ego||!target||descendants(target,'AbsoluteTargetSpeed').length||descendants(target,'RelativeTargetSpeed').length)return result;
 const egoName=ego.attributes.entityRef,targetName=target.attributes.entityRef;
 const ep=descendants(ego,'LanePosition')[0]?.attributes,tp=descendants(target,'LanePosition')[0]?.attributes;
 if(!ep||!tp||ep.roadId!==tp.roadId||!Number.isFinite(number(ep.s))||!Number.isFinite(number(tp.s))||number(ep.laneId)>=0||number(tp.laneId)>=0||ep.laneId===tp.laneId)return result;
 const resolveName=(value,scope)=>{for(let i=0;i<16&&/^\$\w+$/.test(value??'');i++)value=scope[value.slice(1)];return value;};
 const events=[];let unsafe=false;
 function walk(node,scope=p,actors=[]){
  scope={...scope};for(const d of children(child(node,'ParameterDeclarations'),'ParameterDeclaration'))scope[d.attributes.name]=d.attributes.value;
  if(node.name==='ManeuverGroup')actors=children(child(node,'Actors'),'EntityRef').map(n=>resolveName(n.attributes.entityRef,scope));
  if(node.name==='Event')events.push({node,actors,scope});
  if(node!==child(storyboard,'Init')&&['ControllerAction','SynchronizeAction'].includes(node.name))unsafe=true;
  for(const next of node.children??[])walk(next,scope,actors);
 }
 for(const story of children(storyboard,'Story'))walk(story);
 if(unsafe||events.some(e=>e.actors.length!==1||e.actors[0]!==targetName)||events.some(e=>descendants(e.node,'TeleportAction').length))return result;
 const relative=events.flatMap(e=>descendants(e.node,'RelativeTargetSpeed'));
 if(relative.length!==1||relative[0].attributes.entityRef!==egoName||relative[0].attributes.speedTargetValueType!=='factor'||relative[0].attributes.continuous!=='true')return result;
 const cut=events.find(e=>descendants(e.node,'LaneChangeAction').some(a=>descendants(a,'RelativeTargetLane').some(l=>l.attributes.entityRef===egoName&&number(l.attributes.value)===0)));
 if(!cut)return result;
 const conditions=descendants(child(cut.node,'StartTrigger'),'TimeHeadwayCondition');
 if(conditions.length!==1||conditions[0].attributes.rule!=='greaterThan'||resolveName(conditions[0].attributes.entityRef,cut.scope)!==targetName)return result;
 const otherSpeed=events.filter(e=>descendants(e.node,'AbsoluteTargetSpeed').length);
 if(otherSpeed.some(e=>!descendants(child(e.node,'StartTrigger'),'TimeHeadwayCondition').some(c=>c.attributes.rule==='greaterThan'&&resolveName(c.attributes.entityRef,e.scope)===targetName)))return result;
 const relativeScope=events.find(e=>descendants(e.node,'RelativeTargetSpeed').includes(relative[0]))?.scope??p;
 const speed=number(descendants(ego,'AbsoluteTargetSpeed')[0].attributes.value),factor=resolver(relativeScope)(relative[0].attributes.value),gap=number(ep.s)-number(tp.s),headway=resolver(cut.scope)(conditions[0].attributes.value);
 if(![speed,factor,gap,headway].every(Number.isFinite))return result;
 result.supported=true;if(speed<=0){result.accepted=false;result.reasons.push({code:'rear-overtake-stationary',message:'识别到同向从后方超车模板，但主车及倍率跟随车的参考速度不为正'});return result;}
 if(gap>0&&factor<=1){result.accepted=false;result.reasons.push({code:'rear-overtake-speed-order',message:'识别到目标车从后方超车再切入的模板；目标速度倍率须大于1，当前组合不满足该功能语义约束'});}
 if(gap>0&&factor>1){const dynamics=descendants(cut.node,'LaneChangeActionDynamics')[0]?.attributes,changeSeconds=dynamics?.dynamicsDimension==='time'?number(dynamics.value):NaN;result.estimatedSeconds=Number.isFinite(changeSeconds)?Math.max(0,(gap+headway*speed)/(speed*(factor-1)))+changeSeconds:null;result.estimatedDistance=result.estimatedSeconds===null?null:result.estimatedSeconds*speed;result.warnings.push({code:'trigger-time-estimate',message:'触发时间为同向匀速近似，仅用于排序，不证明道路动力学可行或动作一定完成'});}
 if(extended&&descendants(storyboard,'LaneChangeAction').length===1){
  const dynamics=descendants(cut.node,'LaneChangeActionDynamics')[0]?.attributes;
  const duration=dynamics?.dynamicsDimension==='time'?resolver(cut.scope)(dynamics.value):NaN;
  if(duration>termination.duration){result.accepted=false;result.reasons.push({code:'cut-in-action-exceeds-window',message:'换道动作设定时长超过场景完整执行窗口，即使从零秒启动也无法完成。',proof:true});}
 }
 const braking=otherSpeed.flatMap(e=>descendants(e.node,'AbsoluteTargetSpeed').map(n=>resolver(e.scope)(n.attributes.value)));
 if(braking.some(v=>Number.isFinite(v)&&v>speed*factor)){result.accepted=false;result.reasons.push({code:'brake-target-above-start-speed',message:'识别到前车制动动作，但目标速度高于其制动前参考速度，请核对制动参数'});}
 return result;
}
