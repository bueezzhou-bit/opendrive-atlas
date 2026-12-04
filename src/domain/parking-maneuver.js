const ease=u=>u*u*u*(10+u*(-15+6*u));

/** Build a low-speed, tangent-continuous engineering reference in the bay's XY frame. */
export function parkingManeuver(bay,{depart=false,startX=20,aisle=-12,radius=6,wait=0}={}){
  const lateral=bay.y-aisle;
  const parallel=Math.abs(bay.heading)<1e-8;
  const angle=parallel?Math.acos(1-lateral/(2*radius)):bay.heading;
  const finalStraight=parallel?0:(lateral-radius*(1-Math.cos(angle)))/Math.sin(angle);
  if(!(angle>0)||finalStraight<0)throw Error('Parking bay is outside the supported maneuver geometry');
  const shiftX=(parallel?2:1)*radius*Math.sin(angle)+finalStraight*Math.cos(angle);
  const approach=bay.x-shiftX;
  if(!(approach>startX))throw Error('Parking aisle is too short');
  const legs=[];
  let pose={x:approach,y:aisle,z:bay.z??0,h:0};
  function segment(length,curvature,duration){
    const start=pose;
    const at=time=>{
      const distance=length*ease(Math.max(0,Math.min(1,time/duration))),h=start.h+curvature*distance;
      return {...start,h,x:start.x+(curvature?(Math.sin(h)-Math.sin(start.h))/curvature:distance*Math.cos(h)),
        y:start.y+(curvature?(-Math.cos(h)+Math.cos(start.h))/curvature:distance*Math.sin(h))};
    };
    legs.push({at,duration});
    pose=at(duration);
  }
  segment(radius*angle,1/radius,9);
  if(parallel)segment(radius*angle,-1/radius,9);
  else if(finalStraight>1e-6)segment(finalStraight,0,Math.max(4,finalStraight));
  const turnTime=legs.reduce((sum,leg)=>sum+leg.duration,0);
  function onTurn(time){
    for(const leg of legs){if(time<=leg.duration)return leg.at(time);time-=leg.duration;}
    return {...pose};
  }
  const approachTime=Math.ceil((approach-startX)*.65);
  const drive=(from,to,time,duration)=>({x:from+(to-from)*ease(Math.max(0,Math.min(1,time/duration))),y:aisle,z:bay.z??0,h:0});
  if(depart){
    const switchTime=turnTime+2+wait;
    return {switchTime,clearedBayAt:turnTime,duration:Math.ceil(switchTime+45),at:time=>time<=switchTime?onTurn(turnTime-Math.min(time,turnTime)):drive(approach,bay.x+35,time-switchTime,37)};
  }
  return {duration:Math.ceil(approachTime+turnTime+5),at:time=>time<=approachTime?drive(startX,approach,time,approachTime):onTurn(time-approachTime)};
}
