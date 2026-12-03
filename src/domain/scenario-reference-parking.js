const diagonal=new Set(['functional-matrix-fm-069','functional-matrix-fm-077','functional-matrix-fm-085']),departure=new Set(['functional-matrix-fm-070','functional-matrix-fm-078','functional-matrix-fm-086']),pedestrian=new Set(['functional-matrix-fm-071','functional-matrix-fm-079','functional-matrix-fm-087']);
const smooth=u=>u*u*u*(10+u*(-15+6*u)),derivative=u=>30*u*u*(1-u)*(1-u);
/** Full parking maneuvers replace cropped tails; every reverse/forward transition stops. */
export function parkingReferenceReplacement(original,templateId,{variant=0}={}){
 if(!diagonal.has(templateId)&&!departure.has(templateId)&&!pedestrian.has(templateId))return {allowed:false};
 const hasPedestrian=pedestrian.has(templateId),enter=diagonal.has(templateId),run=structuredClone(original),first=original.frames[0]?.states.find(s=>s.name===original.ego),ped=run.entities.find(e=>e.name==='ParkingPedestrian');
 if(!first||hasPedestrian&&!ped)return {allowed:false,reason:'The required Ego or parking pedestrian is missing'};
 const removed=run.entities.filter(e=>['SupplementalWrongWayVehicle','AtlasInteractionVehicle','AtlasRampFollowingVehicle'].includes(e.name)).map(e=>e.name);run.entities=run.entities.filter(e=>!removed.includes(e.name));
 const radius=6+variant*.3,angle=Math.PI/4,straight=(6.5-radius*(1-Math.cos(angle)))/Math.sin(angle),approach=80-radius*Math.sin(angle)-straight*Math.cos(angle),segments=[];
 let pose={x:enter?20:80,y:enter?-12:-5.5,h:enter?0:angle},time=0;
 function append(duration,length,curvature=0,reverse=false){const start={...pose},sign=reverse?-1:1,at=u=>{const distance=sign*length*smooth(u),h=start.h+curvature*distance;return {x:start.x+(curvature?(Math.sin(h)-Math.sin(start.h))/curvature:distance*Math.cos(start.h)),y:start.y+(curvature?(-Math.cos(h)+Math.cos(start.h))/curvature:distance*Math.sin(start.h)),h,speed:sign*length*derivative(u)/duration};};segments.push({start:time,end:time+duration,at});pose=at(1);time+=duration;}
 if(enter){append(18,approach-20);append(6,radius*angle,1/radius);append(7,straight);}else{append(7,straight,0,true);append(7,radius*angle,1/radius,true);append(hasPedestrian?10:20,(hasPedestrian?92:105)-approach);if(hasPedestrian){append(8,0);append(12,18);}}
 const duration=time+4;run.frames=[];let cursor=0;
 if(run.replayInputs)run.replayInputs.stateEvents=(run.replayInputs.stateEvents??[]).filter(e=>!['RuleState_parkingBay','RuleState_gear'].includes(e.name));
 for(let i=0;i<=Math.ceil(duration/.05);i++){
  const t=Math.min(duration,i*.05);while(cursor+1<original.frames.length&&original.frames[cursor+1].time<=t)cursor++;
  const frame=structuredClone(original.frames[cursor]);frame.time=t;frame.states=frame.states.filter(s=>!removed.includes(s.name));const ego=frame.states.find(s=>s.name===run.ego),segment=segments.find(s=>t<=s.end+1e-8)??segments.at(-1),u=Math.max(0,Math.min(1,(t-segment.start)/(segment.end-segment.start))),value=segment.at(u);
  ego.position=[value.x,first.position[1],-value.y];ego.heading=value.h;ego.speed=t>time?0:value.speed;ego.visible=true;ego.jump=false;
  for(const key of ['sourceRoadId','sourceLaneId','sourceS','sourceT','sourceLaneOffset','localLateral','referenceHeading'])delete ego[key];
  frame.ruleStates={...frame.ruleStates,RuleState_parkingBay:enter?t<18?'searching':t<31?'bay-80-free':'occupied-by-ego':hasPedestrian&&t>=18&&t<32?'yielding-for-pedestrian':t<14?'exiting':'vacated',RuleState_gear:!enter&&t<14?'reverse':'drive'};
  if(hasPedestrian){const actor=frame.states.find(s=>s.name===ped.name),q=Math.max(0,Math.min(1,(t-24)/6));actor.position=[100,0,16-8*smooth(q)];actor.heading=Math.PI/2;actor.speed=8*derivative(q)/6;actor.visible=true;actor.jump=false;for(const key of ['sourceRoadId','sourceLaneId','sourceS','sourceT','sourceLaneOffset','localLateral','referenceHeading'])delete actor[key];}
  run.frames.push(frame);
 }
 run.duration=duration;run.ended=true;
 return {allowed:true,run,removed,model:'reviewed-parking-bicycle-v1',radiusM:radius,contract:enter?'Approach the retained free diagonal bay, enter with feasible curvature and stop fully in the bay.':hasPedestrian?'Reverse fully out of the bay, stop before the crossing pedestrian, wait until clear, and depart along the aisle.':'Reverse fully out of the bay, stop before changing direction, and join the aisle.',scope:'Full fixed engineering parking reference on the original map; retained parked vehicles and required pedestrian remain; no real parking controller or sensor compliance is claimed'};
}
