const smooth=u=>u*u*u*(10+u*(-15+6*u)),derivative=u=>30*u*u*(1-u)*(1-u);
const turnTemplates=new Set(['rule-RR-066','rule-standard-RTC-2025007785-C-022','rule-standard-RTC-2025007785-C-146','rule-standard-RTC-2025007785-C-115','rule-standard-RTC-2025007785-C-186']);
const supported=new Set(['functional-matrix-fm-025','unit-standard-20261123-ut-003','functional-matrix-fm-027','rule-RR-066','rule-RR-033']);
/** Explicit engineering alternatives for four diagnosed templates; not source Action equivalence. */
export function templateGeometryReplacement(original,templateId,{variant=0}={}){
 if(!supported.has(templateId)&&!turnTemplates.has(templateId))return {allowed:false,reason:'No reviewed geometry replacement contract for this template'};
 const motionActor=templateId==='rule-standard-RTC-2025007785-C-022'?'TurningLeadVehicle':original.ego,run=structuredClone(original),initial=original.frames[0].states.find(s=>s.name===motionActor);
 if(!initial?.visible)return {allowed:false,reason:'The core Ego initial pose is unavailable'};
 const removed=run.entities.filter(e=>['AtlasInteractionVehicle','AtlasRampFollowingVehicle','SupplementalWrongWayVehicle'].includes(e.name)).map(e=>e.name);
 run.entities=run.entities.filter(e=>!removed.includes(e.name));
 const radius=5+Math.max(0,Math.min(1,variant))*.3,segments=[];
 let pose={x:initial.position[0],y:-initial.position[2],h:0},time=0;
 const append=(duration,length,curvature=0,reverse=false)=>{const start={...pose},sign=reverse?-1:1;
  const at=u=>{const distance=sign*length*smooth(u),h=start.h+curvature*distance;return {x:start.x+(curvature?(Math.sin(h)-Math.sin(start.h))/curvature:distance*Math.cos(start.h)),y:start.y+(curvature?(-Math.cos(h)+Math.cos(start.h))/curvature:distance*Math.sin(start.h)),h,speed:sign*length*derivative(u)/duration};};
  segments.push({start:time,end:time+duration,at});pose=at(1);time+=duration;
 };
 let contract,duration,lightWindow=null;
 if(['functional-matrix-fm-025','unit-standard-20261123-ut-003'].includes(templateId)){
  pose.y=-4.5;append(7,radius*Math.PI/3,1/radius);append(7,radius*Math.PI/3,-1/radius,true);append(7,radius*Math.PI/3,1/radius);append(8,8+variant*4);duration=40;
  contract='Three-point turn: forward left arc, reverse right arc, forward left arc, then departure; all direction changes occur at rest; curvature respects the declared axle envelope.';
 }else if(templateId==='functional-matrix-fm-027'){
  const obstacle=original.frames[0].states.find(s=>s.name==='RearObstacle');
  if(!obstacle?.visible||obstacle.position[0]>=initial.position[0]-6)return {allowed:false,reason:'The required rear obstacle lacks a separated initial pose'};
  pose.y=-obstacle.position[2];append(6,1.5+variant*.5,0,true);duration=20;
  contract='Reverse toward the retained rear obstacle at low speed, stop with a positive body clearance, and hold; the original supplemental interference is omitted explicitly.';
 }else if(turnTemplates.has(templateId)){
  const pedestrian=run.entities.find(e=>e.category==='pedestrian');
  if(!pedestrian)return {allowed:false,reason:'The pedestrian required by this yield-and-turn template is missing'};
  pose.y=-radius;append(8,35);append(Math.max(1,original.duration+1-8),0);if(templateId==='rule-standard-RTC-2025007785-C-186')lightWindow=[time-3,time+12+.5];append(12,Math.PI*radius,1/radius);append(8,12);duration=Math.max(time+2,original.duration);
  contract='Approach and wait until the retained pedestrian has finished crossing; then make a feasible U-turn and depart. The wider authored turn remains on the original 14 m carriageway.';
 }else{
  const obstacle=original.frames[0].states.find(s=>s.name==='AccidentVehicle');
  if(!obstacle?.visible)return {allowed:false,reason:'The accident vehicle required by this stopping template is missing'};
  let detection=original.frames.find(f=>f.ruleStates?.RuleState_accidentDetected==='active')?.time;
  if(!Number.isFinite(detection))return {allowed:false,reason:'The retained accident-detection input has no active event'};
  detection=Math.max(.1,detection);const braking=4,travel=obstacle.position[0]-initial.position[0]-7-variant,speed=travel/(detection+braking/2);
  if(!(travel>0&&speed>0&&speed<=15))return {allowed:false,reason:'A bounded accident-stop approach is not available'};
  const start={...pose};segments.push({start:0,end:detection+braking,at:u=>{const t=u*(detection+braking),b=Math.max(0,Math.min(braking,t-detection)),q=b/braking,d=speed*Math.min(t,detection)+speed*braking/2*(q+Math.sin(Math.PI*q)/Math.PI);return {x:start.x+d,y:start.y,h:0,speed:t<=detection?speed:speed*(1+Math.cos(Math.PI*q))/2};}});time=detection+braking;pose=segments[0].at(1);duration=Math.max(time+3,original.duration);
  contract='Retain the accident-detection activation and parked accident vehicle; brake smoothly after detection and stop with an explicit body clearance.';
 }
 if(templateId==='unit-standard-20261123-ut-003'&&run.replayInputs)run.replayInputs.stateEvents=(run.replayInputs.stateEvents??[]).filter(event=>event.name!=='RuleState_gear');
 if(lightWindow&&run.replayInputs)run.replayInputs.lightEvents=(run.replayInputs.lightEvents??[]).filter(event=>event.actor!==motionActor||event.type!=='indicatorLeft');
 let cursor=0;run.frames=[];
 for(let i=0;i<=Math.ceil(duration/.05);i++){
  const t=Math.min(duration,i*.05);while(cursor+1<original.frames.length&&original.frames[cursor+1].time<=t+1e-8)cursor++;
  const frame=structuredClone(original.frames[cursor]);frame.time=t;frame.states=frame.states.filter(s=>!removed.includes(s.name));
  if(templateId==='unit-standard-20261123-ut-003')frame.ruleStates={...frame.ruleStates,RuleState_gear:t>=7&&t<14?'reverse':'drive'};
  const state=frame.states.find(s=>s.name===motionActor),segment=segments.find(s=>t<=s.end+1e-8)??segments.at(-1),value=segment.at(Math.max(0,Math.min(1,(t-segment.start)/(segment.end-segment.start))));
  if(motionActor!==original.ego){const follower=frame.states.find(s=>s.name===original.ego),first=original.frames[0].states.find(s=>s.name===original.ego),u=Math.min(1,t/8);follower.position=[first.position[0]+4*smooth(u),first.position[1],first.position[2]];follower.heading=0;follower.speed=4*derivative(u)/8;}
  if(lightWindow){const active=t>=lightWindow[0]&&t<lightWindow[1];state.lights={...state.lights,indicatorLeft:{mode:active?2:0,emitting:active}};}
  state.position=[value.x,initial.position[1],-value.y];state.heading=value.h;state.speed=t>time?0:value.speed;state.jump=false;
  // Native compilation recomputes road coordinates; stale source station fields are not evidence.
  for(const key of ['sourceRoadId','sourceLaneId','sourceS','sourceT','sourceLaneOffset','localLateral','referenceHeading'])delete state[key];
  run.frames.push(frame);
 }
 run.duration=duration;run.ended=true;
 if(lightWindow)contract+=' The left indicator begins flashing three seconds before the turn and is switched off after completion; native re-execution must confirm this authored timing.';
 return {allowed:true,run,removed,contract,radiusM:radius,model:'reviewed-template-bicycle-reference-v1',scope:'Explicit fixed engineering replacement. Preserves required core participants and local input channels; does not claim the original trajectory or Action timing is equivalent.'};
}
