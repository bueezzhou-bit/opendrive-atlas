import {automaticFeasibility} from './automatic-feasibility.js';
import {inspectScenario,inferScenarioDuration} from './scenario-import.js';
import {scenarioMotionActions} from './scenario-motion.js';
import {parseXml,child,descendants} from './xml-lite.js';
import {generalizationDimensions} from './scenario-generalization.js';
import {displayUnit,displayValue} from './scenario-display-units.js';
import {scenarioStopTrigger} from './scenario-termination-policy.js';

export function scenarioExecutionPreflight(xml,{catalogs=[],parameters={}}={}){
 const {root}=inspectScenario(xml),story=child(root,'Storyboard');
 const actions=scenarioMotionActions(root,catalogs.map(c=>parseXml(c.xml??c))).filter(a=>!a.initial);
 const requiredElements=actions.map(a=>({name:a.name,kind:7,...(a.pathSuffix?{pathSuffix:a.pathSuffix}:{})}));
 if(!requiredElements.length)for(const condition of descendants(child(story,'StopTrigger'),'StoryboardElementStateCondition')){
  const kind=({maneuver:5,event:6,action:7,act:3})[condition.attributes.storyboardElementType];
  if(kind)requiredElements.push({name:condition.attributes.storyboardElementRef,kind});
 }
 const {dimensions}=generalizationDimensions(xml,{catalogs,parameters});
 return {model:'scenario-execution-preflight-v1',fixedDuration:inferScenarioDuration(root,parameters),stopTrigger:scenarioStopTrigger(root,parameters),semanticPrefilter:automaticFeasibility(xml,{parameters}),requiredElements,
  speeds:dimensions.filter(d=>['m/s','km/h'].includes(d.unit)).map(d=>({id:d.id,sourceValue:d.value,sourceUnit:d.unit,displayValue:displayValue(d.value,d),displayUnit:displayUnit(d),evidence:d.sourceEvidence?.unitStatus??'source-reference'})),
  stopConditions:descendants(child(story,'StopTrigger'),'StoryboardElementStateCondition').map(n=>({...n.attributes})),
  diagnostics:requiredElements.length?[]:['未识别可追踪的关键动作，按原始自然结束证据判定；动态结束条件不作时长保证。']};
}

export function scenarioExecutionState(run,preflight){
 const termination=run.executionEvidence?.termination;
 if(!preflight?.requiredElements?.length)return {stage:run.ended?'completed':'execution-incomplete',complete:run.ended===true,termination};
 if(run.executionEvidence?.model!=='storyboard-events-v1')return {stage:'evidence-unavailable',complete:false};
 const states=preflight.requiredElements.map(required=>run.executionEvidence.elements.filter(e=>e.name===required.name&&e.kind===required.kind&&(!required.pathSuffix||String(e.path??'').replaceAll('::','/').endsWith(required.pathSuffix))));
 const observed=states.every(matches=>matches.some(e=>e.started));
 const complete=states.every(matches=>matches.some(e=>e.completed));
 return {stage:!observed?'trigger-unobserved':!complete?'action-running':run.ended?'completed':'observation-pending',complete:observed&&complete&&run.ended===true,termination};
}
