/** Conservative reference-motion checks, not a tire/dynamics or vehicle certification model. */
export const VEHICLE_KINEMATICS_POLICY=Object.freeze({version:'vehicle-reference-motion-v1',minimumSpeed:2,maximumSlipAngle:10*Math.PI/180,minimumLateralSpeed:.5,slipDuration:.35,maximumAcceleration:20,window:.15,settlingTime:.5});
const categories=new Set(['car','sedan','suv','van','truck','bus','motorcycle','motorbike']);
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x)),cache=new WeakMap();
export function inspectVehicleKinematics(run){
 if(!run||typeof run!=='object')return {policy:VEHICLE_KINEMATICS_POLICY.version,passed:true,actors:[],violations:[]};
 if(cache.has(run))return cache.get(run);
 const policy=VEHICLE_KINEMATICS_POLICY,tracks=new Map((Array.isArray(run.entities)?run.entities:[]).filter(e=>e&&!e.referenceOnly&&categories.has(e.category)).map(e=>[e.name,{entity:e,segments:[],current:null}]));
 for(const [index,frame]of (Array.isArray(run.frames)?run.frames:[]).entries())for(const s of Array.isArray(frame?.states)?frame.states:[]){const track=tracks.get(s?.name);if(!track)continue;const previous=track.current?.at(-1);if(!Number.isFinite(frame.time)||!s.visible||s.jump||!Array.isArray(s.position)||!s.position.every(Number.isFinite)||!Number.isFinite(s.heading)){track.current=null;continue;}if(!previous||previous.index!==index-1||frame.time<=previous.time||frame.time-previous.time>.5){track.current=[];track.segments.push(track.current);}track.current.push({time:frame.time,index,state:s});}
 const actors=[],violations=[];
 for(const [name,track]of tracks){let samples=0,maximumLateralSpeed=0,maximumSlipAngle=0,maximumSlipDuration=0,maximumAcceleration=0;const evidence=[];
  for(const segment of track.segments){samples+=segment.length;let slipStart=null,left=0,right=0;
   for(let i=1;i<segment.length;i++){const a=segment[i-1],b=segment[i],dt=b.time-a.time,vx=(b.state.position[0]-a.state.position[0])/dt,vz=(b.state.position[2]-a.state.position[2])/dt,h=a.state.heading+wrap(b.state.heading-a.state.heading)/2,speed=Math.hypot(vx,vz),lateral=Math.abs(vx*Math.sin(h)+vz*Math.cos(h)),longitudinal=Math.abs(vx*Math.cos(h)-vz*Math.sin(h)),angle=Math.atan2(lateral,longitudinal);
    maximumLateralSpeed=Math.max(maximumLateralSpeed,lateral);if(speed>=policy.minimumSpeed)maximumSlipAngle=Math.max(maximumSlipAngle,angle);
    if(speed>=policy.minimumSpeed&&lateral>policy.minimumLateralSpeed&&angle>policy.maximumSlipAngle){slipStart??=a.time;maximumSlipDuration=Math.max(maximumSlipDuration,b.time-slipStart);if(b.time-slipStart>=policy.slipDuration&&!evidence.some(e=>e.code==='sustained-vehicle-sideslip'))evidence.push({code:'sustained-vehicle-sideslip',start:slipStart,time:b.time,lateralSpeed:lateral,slipAngle:angle});}else slipStart=null;
    if(b.time-segment[0].time<policy.settlingTime)continue;
    while(left<i&&b.time-segment[left].time>policy.window+.075)left++;
    right=Math.max(right,i);while(right+1<segment.length&&segment[right].time-b.time<policy.window)right++;
    const before=segment[left],after=segment[right],dt1=b.time-before.time,dt2=after.time-b.time;if(dt1<policy.window*.75||dt2<policy.window*.75)continue;
    const ax=((after.state.position[0]-b.state.position[0])/dt2-(b.state.position[0]-before.state.position[0])/dt1)/((dt1+dt2)/2),az=((after.state.position[2]-b.state.position[2])/dt2-(b.state.position[2]-before.state.position[2])/dt1)/((dt1+dt2)/2),acceleration=Math.hypot(ax,az);maximumAcceleration=Math.max(maximumAcceleration,acceleration);
    if(acceleration>policy.maximumAcceleration&&!evidence.some(e=>e.code==='gross-vehicle-acceleration'))evidence.push({code:'gross-vehicle-acceleration',time:b.time,acceleration});
   }
  }
  const row={actor:name,category:track.entity.category,samples,maximumLateralSpeed,maximumSlipAngle,maximumSlipDuration,maximumAcceleration,violations:evidence};actors.push(row);for(const e of evidence)violations.push({actor:name,...e});
 }
 const result={policy:policy.version,passed:violations.length===0,actors,violations,scope:'Consecutive visible reference samples; reverse motion supported, gaps excluded, first 0.5 s acceleration settling excluded; engineering guard only'};cache.set(run,result);return result;
}
