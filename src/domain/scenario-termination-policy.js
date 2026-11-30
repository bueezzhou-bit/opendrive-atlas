import {child,children} from './xml-lite.js';
import {inferScenarioDuration} from './scenario-import.js';

export const XOSC_STOP_POLICY='xosc-first-v1';
export const SCENARIO_DURATION_CAP=180;
export const LIBRARY_REPLAY_DURATION_CAP=220;

/** Only the direct Storyboard stop ends a scenario; Act stops and empty groups do not. */
export function scenarioStopTrigger(root,parameters={}){
 const trigger=child(child(root,'Storyboard'),'StopTrigger');
 const present=children(trigger,'ConditionGroup').some(group=>children(group,'Condition').length>0);
 return {present,fixedDuration:present?inferScenarioDuration(root,parameters):null};
}

export function scenarioTerminationPlan(root,{parameters={},fallbackDuration=30,maxDuration=SCENARIO_DURATION_CAP,libraryReplay=false}={}){
 if(!Number.isFinite(maxDuration)||maxDuration<.1||maxDuration>(libraryReplay?LIBRARY_REPLAY_DURATION_CAP:SCENARIO_DURATION_CAP))throw Error('场景执行资源上限无效');
 const stop=scenarioStopTrigger(root,parameters);
 if(!stop.present){
  if(!Number.isFinite(fallbackDuration)||fallbackDuration<.1||fallbackDuration>maxDuration)throw Error('无StopTrigger时的仿真上限须为0.1–180秒');
  return {model:XOSC_STOP_POLICY,source:'configured-limit',duration:fallbackDuration,stopTrigger:stop};
 }
 // A proven monotonic time group bounds an OR trigger. Leave two native ticks for strict >.
 const duration=stop.fixedDuration===null?maxDuration:Math.max(.1,stop.fixedDuration+.02);
 if(duration>maxDuration)throw Error('XOSC StopTrigger需要至少 '+duration.toFixed(2)+' 秒，超过当前 '+maxDuration+' 秒执行能力；未按备用时长提前截断');
 return {model:XOSC_STOP_POLICY,source:'stop-trigger',duration,stopTrigger:stop};
}
