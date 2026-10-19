/** Least-squares height plane in scene X/Y/Z; centered to retain precision on large maps. */
export function wheelSupportPlane(points,center){
 if(points.length<3||!points.every(p=>p.every(Number.isFinite)))return null;
 const n=points.length,mean=points.reduce((v,p)=>v.map((x,i)=>x+p[i]/n),[0,0,0]);let xx=0,zz=0,xz=0,xy=0,zy=0;
 for(const p of points){const x=p[0]-mean[0],y=p[1]-mean[1],z=p[2]-mean[2];xx+=x*x;zz+=z*z;xz+=x*z;xy+=x*y;zy+=z*y;}
 const det=xx*zz-xz*xz;if(Math.abs(det)<1e-10)return null;const a=(xy*zz-zy*xz)/det,b=(zy*xx-xy*xz)/det,k=Math.hypot(a,1,b);
 return {normal:[-a/k,1/k,-b/k],height:mean[1]+a*(center[0]-mean[0])+b*(center[2]-mean[2])};
}
export const followBlend=(dt,response=5)=>1-Math.exp(-response*Math.max(0,dt));

/** Geometric Ackermann steering, in the vehicle's +Z-forward/+X-right frame. */
export function wheelSteering(curvature,wheelbase,lateral,front=true){
 if(!front||!Number.isFinite(curvature))return 0;
 return Math.max(-.6,Math.min(.6,Math.atan2(wheelbase*curvature,Math.max(.2,1-lateral*curvature))));
}
export function routeCurvature(points,distance,span=2){
 if(points.length<3)return 0;
 const position=d=>{let lo=0,hi=points.length-1;while(lo+1<hi){const mid=(lo+hi)>>1;if(points[mid].distance<=d)lo=mid;else hi=mid;}const a=points[lo],b=points[hi],t=Math.max(0,Math.min(1,(d-a.distance)/Math.max(1e-9,b.distance-a.distance)));return a.position.map((v,i)=>v+(b.position[i]-v)*t);};
 const total=points.at(-1).distance,center=Math.max(Math.min(span,total/2),Math.min(total-span,distance)),step=Math.min(span,total/2),a=position(center-step),b=position(center),c=position(center+step),ux=b[0]-a[0],uz=b[2]-a[2],vx=c[0]-b[0],vz=c[2]-b[2],den=Math.hypot(ux,uz)*Math.hypot(vx,vz)*Math.hypot(c[0]-a[0],c[2]-a[2]);
 return den>1e-9?2*(uz*vx-ux*vz)/den:0;
}
/** Smoothstep velocity has zero acceleration and jerk at braking boundaries. */
export function createStopProfile(distance,requestedSpeed,maxDeceleration=2.5){
 if(!(distance>0)||!(requestedSpeed>0)||!(maxDeceleration>0)||![distance,requestedSpeed,maxDeceleration].every(Number.isFinite))throw Error('Invalid playback profile');
 const speed=Math.min(requestedSpeed,Math.sqrt(distance*maxDeceleration/.9375)),brakeTime=1.875*speed/maxDeceleration,brakeDistance=speed*brakeTime/2,cruiseDistance=Math.max(0,distance-brakeDistance),cruiseTime=cruiseDistance/speed;
 return {distance,speed,brakeTime,brakeDistance,cruiseDistance,cruiseTime,duration:cruiseTime+brakeTime};
}
export function sampleStopProfile(profile,time){
 const t=Math.max(0,time);if(t>=profile.duration)return {distance:profile.distance,speed:0,braking:true,done:true};
 if(t<profile.cruiseTime)return {distance:t*profile.speed,speed:profile.speed,braking:false,done:false};
 const u=(t-profile.cruiseTime)/profile.brakeTime,v=1-10*u**3+15*u**4-6*u**5;
 return {distance:Math.min(profile.distance,profile.cruiseDistance+profile.speed*profile.brakeTime*(u-2.5*u**4+3*u**5-u**6)),speed:Math.max(0,profile.speed*v),braking:true,done:false};
}
