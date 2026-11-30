/** A bounded reference path, not a vehicle dynamics or steering feasibility model. */
export function referencePose(knots,time,{reverse=()=>false}={}){
 let i=knots.findIndex(k=>k[0]>=time);
 if(i<=0)return {...knots[i===0?0:knots.length-1][1]};
 const [ta,a]=knots[i-1],[tb,b]=knots[i],chord=Math.hypot(b.x-a.x,b.y-a.y);
 if(chord<1e-9)return {...a};
 const backwards=reverse((ta+tb)/2),offset=backwards?Math.PI:0;
 const u=Math.max(0,Math.min(1,(time-ta)/(tb-ta))),s=u*u*(3-2*u),q=1-s,reach=chord/3;
 const p={x:a.x+reach*Math.cos(a.h+offset),y:a.y+reach*Math.sin(a.h+offset)},r={x:b.x-reach*Math.cos(b.h+offset),y:b.y-reach*Math.sin(b.h+offset)};
 const dx=3*q*q*(p.x-a.x)+6*q*s*(r.x-p.x)+3*s*s*(b.x-r.x),dy=3*q*q*(p.y-a.y)+6*q*s*(r.y-p.y)+3*s*s*(b.y-r.y);
 return {x:q*q*q*a.x+3*q*q*s*p.x+3*q*s*s*r.x+s*s*s*b.x,y:q*q*q*a.y+3*q*q*s*p.y+3*q*s*s*r.y+s*s*s*b.y,z:a.z+(b.z-a.z)*s,h:Math.atan2(dy,dx)-offset};
}

export function referenceHeadingErrors(run,{actor='Ego',minimumDistance=.02,maximumError=.3}={}){
 const failures=[];
 for(let i=1;i<run.frames.length;i++){
  const before=run.frames[i-1],after=run.frames[i],a=before.states.find(s=>s.name===actor),b=after.states.find(s=>s.name===actor);if(!a||!b)continue;
  const dx=b.position[0]-a.position[0],dy=-(b.position[2]-a.position[2]);if(Math.hypot(dx,dy)<minimumDistance)continue;
  let error=Math.abs(Math.atan2(Math.sin(Math.atan2(dy,dx)-a.heading),Math.cos(Math.atan2(dy,dx)-a.heading)));
  if(before.ruleStates?.RuleState_gear==='reverse')error=Math.abs(Math.PI-error);
  if(error>maximumError)failures.push({time:before.time,error});
 }
 return failures;
}
