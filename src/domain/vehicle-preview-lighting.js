const angle=value=>Math.atan2(Math.sin(value),Math.cos(value));
const indicators=new Set(['left','right','hazard','off']);
export const isPreviewCar=kind=>['sedan','car','suv','truck','van','bus'].includes(kind);

/** Display inference only; this never adds source actions or changes vehicle motion. */
export function previewVehicleLighting({state,mode='day',time=0,futureHeading=null,previousIndicator='off',ended=false}={}){
 const explicit=state?.vehicleLights,visible=state?.visible!==false;
 const headlights=visible&&(typeof explicit?.headlights==='boolean'?explicit.headlights:mode==='night');
 let indicator=indicators.has(explicit?.indicator)?explicit.indicator:'off';const inferred=!indicators.has(explicit?.indicator);
 if(inferred&&!ended&&visible&&Number(state?.speed)>.6&&Number.isFinite(state?.heading)&&Number.isFinite(futureHeading)){
  const delta=angle(futureHeading-state.heading),on=7*Math.PI/180,off=3.5*Math.PI/180;
  if(delta>on||previousIndicator==='left'&&delta>off)indicator='left';
  else if(delta< -on||previousIndicator==='right'&&delta< -off)indicator='right';
 }
 if(!visible)indicator='off';
 const phase=((Number(time)||0)%.8+.8)%.8;
 return {headlights,indicator,blinkOn:indicator!=='off'&&phase<.4,inferred,headlightSource:typeof explicit?.headlights==='boolean'?'explicit':'environment'};
}

/** The look-ahead must remain inside the same visible, continuous actor segment. */
export function futureScenarioHeading(frames,name,time,lookAhead=1.2){
 if(!frames?.length||!Number.isFinite(time))return null;let lo=0,hi=frames.length-1;
 while(lo+1<hi){const mid=(lo+hi)>>1;if(frames[mid].time<=time)lo=mid;else hi=mid;}
 let previous=frames[lo].states.find(state=>state.name===name);if(!previous||previous.visible===false||previous.jump)return null;
 const target=Math.min(time+lookAhead,frames.at(-1).time);if(target-time<.2)return null;
 for(let index=lo+1;index<frames.length;index++){
  const frame=frames[index],state=frame.states.find(value=>value.name===name),dt=frame.time-frames[index-1].time;
  if(!state||state.visible===false||state.jump||!Number.isFinite(state.heading))return null;
  const gap=Math.hypot(...state.position.map((value,axis)=>value-previous.position[axis]));
  if(gap>20||gap>Math.max(2,Math.max(Math.abs(state.speed)||0,Math.abs(previous.speed)||0)*dt*3)||Math.abs(angle(state.heading-previous.heading))>Math.PI*.67)return null;
  if(frame.time>=target){const t=Math.max(0,Math.min(1,(target-frames[index-1].time)/Math.max(dt,1e-9)));return previous.heading+angle(state.heading-previous.heading)*t;}
  previous=state;
 }
 return null;
}

export function futureRouteHeading(points,distance,speed){
 if(points?.length<2||!Number.isFinite(distance)||!(speed>.6))return null;const total=points.at(-1).distance;if(total-distance<.5)return null;
 const at=Math.min(total,distance+Math.max(3,Math.min(14,speed*1.2)));
 const position=d=>{let lo=0,hi=points.length-1;while(lo+1<hi){const mid=(lo+hi)>>1;if(points[mid].distance<=d)lo=mid;else hi=mid;}const a=points[lo],b=points[hi],t=Math.max(0,Math.min(1,(d-a.distance)/Math.max(1e-9,b.distance-a.distance)));return a.position.map((value,axis)=>value+(b.position[axis]-value)*t);};
 const a=position(Math.max(0,at-1)),b=position(Math.min(total,at+1));return Math.hypot(b[0]-a[0],b[2]-a[2])>.001?Math.atan2(-(b[2]-a[2]),b[0]-a[0]):null;
}
