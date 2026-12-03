import {inspectReferenceGeometry} from './scenario-reference-geometry.js';
import {inspectVehicleKinematics} from './scenario-vehicle-kinematics.js';
const vehicles=new Set(['car','sedan','suv','van','truck','bus','motorcycle','motorbike']),wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
/** Three box filters smooth reference positions; linear endpoint extension preserves moving boundaries. */
function filter(values,radius){const n=values.length,prefix=new Float64Array(n+1);for(let i=0;i<n;i++)prefix[i+1]=prefix[i]+values[i];return values.map((_,i)=>{const a=i-radius,b=i+radius,lo=Math.max(0,a),hi=Math.min(n-1,b),left=Math.max(0,-a),right=Math.max(0,b-n+1),firstSlope=values[1]-values[0],lastSlope=values[n-1]-values[n-2];return (prefix[hi+1]-prefix[lo]+left*values[0]-firstSlope*left*(left+1)/2+right*values[n-1]+lastSlope*right*(right+1)/2)/(2*radius+1);});}
export function reconstructVehicleReference(original,{halfWindow=.25}={}){
 if(!original?.frames?.length||!Number.isFinite(halfWindow)||halfWindow<0)throw Error('Invalid reference reconstruction input');
 const run=structuredClone(original),diagnostics=[];
 for(const entity of run.entities.filter(e=>vehicles.has(e.category)&&!e.referenceOnly)){
  const segments=[];let segment=null,last=-2;
  for(let i=0;i<run.frames.length;i++){const f=run.frames[i],state=f.states.find(s=>s.name===entity.name);if(!state?.visible||state.jump||!state.position?.every(Number.isFinite)){segment=null;continue;}if(!segment||i!==last+1||f.time-run.frames[last].time>.5){segment=[];segments.push(segment);}segment.push({time:f.time,state});last=i;}
  let maximumDeviationM=0,maximumYawRate=0,maximumLateralAcceleration=0;
  for(const points of segments){if(points.length<4)continue;const intervals=points.slice(1).map((p,i)=>p.time-points[i].time).sort((a,b)=>a-b),dt=intervals[intervals.length>>1],radius=Math.max(0,Math.round(halfWindow/dt));if(!(dt>0))throw Error('Reference clock is not increasing');const before=points.map(p=>[...p.state.position]);
   for(let axis=0;axis<3;axis++){let values=before.map(p=>p[axis]);if(radius)for(let pass=0;pass<3;pass++)values=filter(values,radius);for(let i=0;i<points.length;i++)points[i].state.position[axis]=values[i];}
   const headings=[];let sign=1;for(let i=0;i<points.length;i++){const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],delta=b.state.position.map((v,k)=>v-a.state.position[k]),elapsed=b.time-a.time,speed=Math.hypot(delta[0],delta[2])/elapsed;if(Math.abs(points[i].state.speed)>.1)sign=Math.sign(points[i].state.speed);points[i].state.speed=speed*sign;headings.push(speed>.05?Math.atan2(-delta[2],delta[0])+(sign<0?Math.PI:0):null);maximumDeviationM=Math.max(maximumDeviationM,Math.hypot(...points[i].state.position.map((v,k)=>v-before[i][k])));}
   let h=headings.find(v=>v!==null)??points[0].state.heading;for(let i=0;i<points.length;i++){if(headings[i]!==null)h+=wrap(headings[i]-h);points[i].state.heading=h;if(i){const elapsed=points[i].time-points[i-1].time,speed=Math.max(Math.abs(points[i].state.speed),Math.abs(points[i-1].state.speed)),yaw=Math.abs(wrap(h-points[i-1].state.heading))/elapsed;if(speed>1)maximumYawRate=Math.max(maximumYawRate,yaw);maximumLateralAcceleration=Math.max(maximumLateralAcceleration,speed*yaw);}}
  }
  diagnostics.push({actor:entity.name,maximumDeviationM,maximumYawRate,maximumLateralAcceleration});
 }
 const motion=inspectVehicleKinematics(run),turnsValid=diagnostics.every(d=>d.maximumYawRate<=.8&&d.maximumLateralAcceleration<=6);
 const geometry=inspectReferenceGeometry(run);return {run,passed:motion.passed&&turnsValid&&geometry.passed,motion,geometry,diagnostics,model:'observed-reference-position-smoothing-v1',halfWindow,scope:'New fixed reference, not original Action equivalence or validated vehicle dynamics; reverse, hidden gaps and moving endpoints retained'};
}

/** Stretch only demanding intervals, sharing one clock across all actors and scene inputs. */
export function retimeVehicleReference(original,{maximumDuration=180}={}){
 let run=structuredClone(original);const oldTimes=run.frames.map(f=>f.time);let outcome;
 for(let iteration=0;iteration<7;iteration++){
  outcome=reconstructVehicleReference(run,{halfWindow:0});run=outcome.run;if(!outcome.geometry.passed)return {passed:false,reason:'Spatial turning radius or stationary rotation cannot be repaired by time stretching',geometry:outcome.geometry};if(outcome.passed)return {...outcome,timeMap:oldTimes.map((t,i)=>[t,run.frames[i].time]),duration:run.duration,iterations:iteration};
  const factors=new Array(run.frames.length).fill(1);
  for(const entity of run.entities.filter(e=>vehicles.has(e.category)&&!e.referenceOnly))for(let i=1;i<run.frames.length-1;i++){
   const a=run.frames[i-1],b=run.frames[i],c=run.frames[i+1],x=a.states.find(s=>s.name===entity.name),y=b.states.find(s=>s.name===entity.name),z=c.states.find(s=>s.name===entity.name);if(!x?.visible||!y?.visible||!z?.visible||x.jump||y.jump||z.jump)continue;const dt=b.time-a.time,next=c.time-b.time;if(dt<=0||next<=0||dt>.5||next>.5)continue;const v1=y.position.map((v,k)=>(v-x.position[k])/dt),v2=z.position.map((v,k)=>(v-y.position[k])/next),acc=Math.hypot(v2[0]-v1[0],v2[2]-v1[2])/((dt+next)/2),speed=Math.hypot(v1[0],v1[2]),yaw=speed>.1?Math.abs(wrap(y.heading-x.heading))/dt:0;factors[i]=Math.max(factors[i],Math.sqrt(acc/6),speed>1?yaw/.55:1,Math.sqrt(speed*yaw/3));
  }
  const deltas=run.frames.slice(1).map((f,i)=>f.time-run.frames[i].time).sort((a,b)=>a-b),step=deltas[deltas.length>>1],radius=Math.max(1,Math.ceil(.65/step)),extended=new Array(factors.length),deque=[];let head=0,right=-1;
  for(let i=0;i<factors.length;i++){const end=Math.min(factors.length-1,i+radius);while(right<end){right++;while(deque.length>head&&factors[deque.at(-1)]<=factors[right])deque.pop();deque.push(right);}while(deque[head]<i-radius)head++;extended[i]=factors[deque[head]];}
  let smooth=extended;for(let pass=0;pass<3;pass++)smooth=filter(smooth,Math.max(1,Math.ceil(.25/step))).map(v=>Math.max(1,v));const previous=run.frames.map(f=>f.time);for(let i=1;i<run.frames.length;i++)run.frames[i].time=run.frames[i-1].time+(previous[i]-previous[i-1])*(smooth[i]+smooth[i-1])/2;run.duration=run.frames.at(-1).time;if(run.duration>maximumDuration)return {passed:false,reason:'Demanding motion requires more than the native duration cap',duration:run.duration};
 }
 return {...outcome,passed:false,reason:'Adaptive time reconstruction did not converge'};
}
