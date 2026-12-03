const templates=new Set(['functional-matrix-fm-063','functional-matrix-fm-064','functional-matrix-fm-066','functional-matrix-fm-091','functional-matrix-fm-092']);
const smooth=u=>u*u*u*(10+u*(-15+6*u)),derivative=u=>30*u*u*(1-u)*(1-u),unit=x=>Math.max(0,Math.min(1,x));
/** A continuous swing-gate surrogate avoids interpreting disappearance as proven collision clearance. */
export function gateReferenceReplacement(original,templateId,{variant=0}={}){
 if(!templates.has(templateId))return {allowed:false};
 const gateEntity=original.entities.find(e=>e.name==='GateArm'),gate=original.frames[0]?.states.find(s=>s.name==='GateArm'),initial=original.frames[0]?.states.find(s=>s.name===original.ego);
 if(!gateEntity||!gate||!initial||Math.abs(gate.heading)>.01)return {allowed:false,reason:'Reviewed gate requires an axis-aligned source gate and Ego pose'};
 const removed=original.entities.filter(e=>['SupplementalWrongWayVehicle','AtlasInteractionVehicle','AtlasRampFollowingVehicle'].includes(e.name)).map(e=>e.name),run=structuredClone(original),half=gateEntity.dimensions.width/2,through=templateId==='functional-matrix-fm-063',end=gate.position[0]+45+variant*5,stop=gate.position[0]-15,duration=43;
 run.entities=run.entities.filter(e=>!removed.includes(e.name));run.frames=[];let cursor=0;
 if(run.replayInputs)run.replayInputs.stateEvents=(run.replayInputs.stateEvents??[]).filter(e=>!['RuleState_payment','RuleState_gate'].includes(e.name));
 for(let i=0;i<=duration/.05;i++){
  const t=i*.05;while(cursor+1<original.frames.length&&original.frames[cursor+1].time<=t)cursor++;
  const frame=structuredClone(original.frames[cursor]);frame.time=t;frame.states=frame.states.filter(s=>!removed.includes(s.name));
  const ego=frame.states.find(s=>s.name===run.ego),arm=frame.states.find(s=>s.name==='GateArm'),u=through?unit(t/40):t<=12?unit(t/12):unit((t-20)/20),distance=through?(end-initial.position[0])*smooth(u):t<=12?(stop-initial.position[0])*smooth(u):stop-initial.position[0]+(end-stop)*smooth(u);
  ego.position=[initial.position[0]+distance,initial.position[1],initial.position[2]];ego.heading=0;ego.speed=through?(end-initial.position[0])*derivative(u)/40:t<=12?(stop-initial.position[0])*derivative(u)/12:t<20?0:(end-stop)*derivative(u)/20;ego.visible=true;
  const angle=Math.PI/2*smooth(unit((t-14)/4));arm.position=[gate.position[0]+half*Math.sin(angle),gate.position[1],gate.position[2]-half+half*Math.cos(angle)];arm.heading=angle;arm.visible=true;arm.speed=half*Math.PI/2*derivative(unit((t-14)/4))/4;
  frame.ruleStates={...frame.ruleStates,RuleState_payment:t<14?'pending':'accepted-local',RuleState_gate:t<14?'closed':t<18?'opening':'open'};
  for(const state of [ego,arm]){state.jump=false;for(const key of ['sourceRoadId','sourceLaneId','sourceS','sourceT','sourceLaneOffset','localLateral','referenceHeading'])delete state[key];}
  run.frames.push(frame);
 }
 run.duration=duration;run.ended=true;
 return {allowed:true,run,removed,model:'continuous-swing-gate-reference-v1',contract:through?'ETC local acceptance precedes continuous gate opening and low-speed passage without an intermediate stop.':'Stop before the gate, accept the local credential/payment input, wait for continuous gate opening, then pass.',scope:'Engineering horizontal swing-barrier surrogate and local input sequence; no real toll, payment, actuator or interface compliance is claimed'};
}
