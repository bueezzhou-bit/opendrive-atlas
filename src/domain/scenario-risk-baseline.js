export const UNBRAKED_BASELINE_MODEL='unbraked-route-v1';
const EPS=1e-8;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const vector=value=>Array.isArray(value)&&value.length===3&&value.every(finite);
const angle=value=>Math.atan2(Math.sin(value),Math.cos(value));
const gap=(a,b)=>Math.hypot(...a.map((value,index)=>value-b[index]));
const mix=(a,b,u)=>a.map((value,index)=>value+(b[index]-value)*u);

function routeAt(points,station){
 let lo=0,hi=points.length-1;
 if(station<=points[0].distance)hi=1;
 else if(station>=points.at(-1).distance)lo=hi-1;
 else while(lo+1<hi){const middle=(lo+hi)>>1;if(points[middle].distance<=station)lo=middle;else hi=middle;}
 const a=points[lo],b=points[hi],u=(station-a.distance)/(b.distance-a.distance),before=points[Math.max(0,lo-1)].position,after=points[Math.min(points.length-1,hi+1)].position;
 // Match the planned-route frame used by adaptScenario, without extending its endpoints.
 const ha=Math.atan2(-(b.position[2]-before[2]),b.position[0]-before[0]),hb=Math.atan2(-(after[2]-a.position[2]),after[0]-a.position[0]);
 return {position:mix(a.position,b.position,u),heading:ha+angle(hb-ha)*Math.max(0,Math.min(1,u)),bank:(a.bank??0)*(1-u)+(b.bank??0)*u,roadId:u<.5?a.roadId:b.roadId,surfaceRoads:[...new Set([...(a.surfaceRoads??[a.roadId]),...(b.surfaceRoads??[b.roadId])].filter(id=>id!==undefined))]};
}

function poseAt(path,station){
 let lo=0,hi=path.length-1;
 while(lo+1<hi){const middle=(lo+hi)>>1;if(path[middle].arc<=station)lo=middle;else hi=middle;}
 const a=path[lo],b=path[hi],u=Math.max(0,Math.min(1,(station-a.arc)/(b.arc-a.arc))),sa=a.state,sb=b.state;
 const pose={position:mix(sa.position,sb.position,u),heading:sa.heading+angle(sb.heading-sa.heading)*u,pitch:(sa.pitch??0)+angle((sb.pitch??0)-(sa.pitch??0))*u,roll:(sa.roll??0)+angle((sb.roll??0)-(sa.roll??0))*u};
 if(finite(sa.distance)&&finite(sb.distance))pose.distance=sa.distance+(sb.distance-sa.distance)*u;
 if(finite(sa.localLateral)&&finite(sb.localLateral))pose.localLateral=sa.localLateral+(sb.localLateral-sa.localLateral)*u;
 for(const key of ['roadId','surfaceRoads'])if((u<.5?sa:sb)[key]!==undefined)pose[key]=structuredClone((u<.5?sa:sb)[key]);
 return pose;
}

// Native timed replay stores world poses. Recover a station only when several
// consecutive poses agree with a unique, forward segment of the saved route.
function recoverReplayTail(samples,points){
 const tail=samples.slice(-5);
 if(tail.length<3)return null;
 const recovered=[];
 let previous=null;
 for(const {state} of tail){
  if(state.airborne===true)return null;
  const matches=[];
  for(let index=1;index<points.length;index++){
   const a=points[index-1],b=points[index];
   const delta=b.position.map((v,i)=>v-a.position[i]);
   const lengthSquared=delta.reduce((sum,v)=>sum+v*v,0);
   if(lengthSquared<EPS||Math.hypot(delta[0],delta[2])<EPS)continue;
   const u=delta.reduce((sum,v,i)=>sum+v*(state.position[i]-a.position[i]),0)/lengthSquared;
   if(u< -EPS||u>1+EPS)continue;
   const fraction=Math.max(0,Math.min(1,u));
   const error=gap(state.position,mix(a.position,b.position,fraction));
   if(error>.05)continue;
   const station=a.distance+fraction*(b.distance-a.distance);
   const frame=routeAt(points,station);
   if(Math.abs(angle(state.heading-frame.heading))>Math.PI/6)continue;
   matches.push({station,error});
  }
  if(!matches.length||matches.at(-1).station-matches[0].station>.05)return null;
  const station=matches.reduce((best,current)=>current.error<best.error?current:best).station;
  if(previous){
   const advance=station-previous.station;
   if(advance< -EPS||Math.abs(advance-gap(state.position,previous.state.position))>.05)return null;
  }
  previous={state,station};recovered.push(station);
 }
 return recovered;
}

/** Remove Ego speed decreases only for an explicitly requested risk baseline.
 * Other actors keep their original timed states. No unseen road or endpoint tangent is invented. */
export function prepareUnbrakedRiskRun(run,{route,maxSampleGap=.1}={}){
 const output=run&&typeof run==='object'?structuredClone(run):{};
 const metadata={model:UNBRAKED_BASELINE_MODEL,status:'inconclusive',ego:typeof run?.ego==='string'?run.ego:'',changed:false,speedPolicy:'nondecreasing-recorded-speed-envelope',pathSource:'recorded-ego-path',collisionSource:'first-geometric-collision-in-unbraked-run',start:null,end:null,sourceProfile:[],diagnostics:[]};
 output.riskBaseline=metadata;
 const invalid=reason=>{metadata.diagnostics.push(reason);return output;};
 if(!finite(maxSampleGap)||maxSampleGap<=0||!Array.isArray(run?.frames)||run.frames.length<2||run.frames.length>4000||!metadata.ego)return invalid('invalid-unbraked-baseline-input');
 const samples=[],path=[];let previous=null,arc=0,envelope=0,needed=0,reduced=false;
 for(const frame of run.frames){
  if(!frame||!finite(frame.time)||frame.time<0||!Array.isArray(frame.states))return invalid('invalid-unbraked-frame');
  const matches=frame.states.filter(state=>state?.name===run.ego),state=matches[0];
  if(matches.length!==1||!vector(state?.position)||!finite(state.speed)||!finite(state.heading)||['pitch','roll'].some(key=>state[key]!==undefined&&!finite(state[key])))return invalid('missing-or-invalid-unbraked-ego-state');
  if(state.visible!==true||state.jump)return invalid('discontinuous-unbraked-ego-path');
  if(state.speed<-.001)return invalid('reverse-unbraked-ego-path-unsupported');
  if(previous){
   const dt=frame.time-previous.time;if(dt<=0||dt>maxSampleGap+EPS)return invalid('unbraked-source-sample-gap');
   const distance=gap(previous.state.position,state.position),expected=(Math.max(0,previous.state.speed)+Math.max(0,state.speed))*dt/2;
   if(Math.abs(distance-expected)>Math.max(.2,expected*.25))return invalid('unbraked-source-speed-path-disagreement');
   if(distance<=EPS&&['heading','pitch','roll'].some(key=>Math.abs(angle((state[key]??0)-(previous.state[key]??0)))>.01))return invalid('unbraked-in-place-rotation-unsupported');
   arc+=distance;
   const nextEnvelope=Math.max(envelope,state.speed,0);needed+=(envelope+nextEnvelope)*dt/2;envelope=nextEnvelope;
  }else envelope=Math.max(0,state.speed);
  if(envelope-state.speed>Math.max(.000001,envelope*.000001))reduced=true;
  samples.push({time:frame.time,state,envelope,station:needed});
  metadata.sourceProfile.push({time:frame.time,speed:state.speed,distance:arc,envelopeSpeed:envelope});
  if(!path.length||arc-path.at(-1).arc>EPS)path.push({arc,state});
  previous={time:frame.time,state};
 }
 metadata.start=samples[0].time;metadata.end=samples.at(-1).time;metadata.requiredDistance=needed;metadata.recordedDistance=arc;metadata.availableDistance=arc;
 const points=route?.dense;
 const validRoute=()=>Array.isArray(points)&&points.length>=2&&points.length<=50000&&!points.some((point,index)=>!vector(point?.position)||!finite(point.distance)||point.distance<0||index>0&&point.distance<=points[index-1].distance||point.bank!==undefined&&!finite(point.bank));
 let last=samples.at(-1).state;
 // Route recovery re-expresses the stationary tail in a new lateral frame.
 // Test path completion in the original frame, before that coordinate change.
 const sourceTail=path.slice(-2).map(point=>point.state.localLateral);
 const unfinishedLateral=sourceTail.every(finite)&&Math.abs(sourceTail[1]-sourceTail[0])>.02;
 if(last.distance==null&&run.adaptation?.source==='edited-source'&&validRoute()){
  const stations=recoverReplayTail(samples,points);
  if(stations){
   const start=samples.length-stations.length;
   for(const [offset,distance]of stations.entries()){
    const index=start+offset,prior=samples[index].state;
    if(finite(prior.distance))continue;
    const state={...prior,distance,localLateral:0};
    samples[index].state=state;
    output.frames[index].states.find(item=>item.name===run.ego).distance=distance;
    const anchor=path.findLast(item=>item.state===prior);
    if(anchor)anchor.state=state;
   }
   last=samples.at(-1).state;
   if(path.length)path.at(-1).state={...path.at(-1).state,distance:last.distance,localLateral:0};
   metadata.recoveredRouteStation=last.distance;
  }
 }
 if(!reduced){metadata.status='unchanged';return output;}
 if(path.length<2)return invalid('insufficient-unbraked-spatial-path');
 if(needed>arc+EPS){
  if(!validRoute())return invalid('unbraked-planned-route-unavailable');
  const station=last.distance,lateral=last.localLateral??0;
  if(!finite(station)||station<points[0].distance-EPS||station>points.at(-1).distance+EPS||!finite(lateral))return invalid('unbraked-route-station-unavailable');
  if(samples.some((sample,index)=>finite(sample.state.distance)&&index>0&&finite(samples[index-1].state.distance)&&sample.state.distance<samples[index-1].state.distance-EPS))return invalid('unbraked-route-station-reversal');
  const anchor=routeAt(points,station),expected=[anchor.position[0]-Math.sin(anchor.heading)*lateral,anchor.position[1]+lateral*Math.sin(anchor.bank),anchor.position[2]-Math.cos(anchor.heading)*lateral];
  if(gap(expected,last.position)>.1||Math.abs(angle(last.heading-anchor.heading))>Math.PI/6||last.airborne===true)return invalid('unbraked-route-tail-not-continuous');
  if(unfinishedLateral)return invalid('unbraked-local-path-incomplete');
  // Only known planned stations beyond the executed path extend the envelope baseline.
  for(const point of points){
   if(point.distance<=station+EPS)continue;
   const frame=routeAt(points,point.distance),state={...last,position:[frame.position[0]-Math.sin(frame.heading)*lateral,frame.position[1]+lateral*Math.sin(frame.bank),frame.position[2]-Math.cos(frame.heading)*lateral],heading:frame.heading,pitch:0,roll:0,distance:point.distance,localLateral:lateral,roadId:frame.roadId,surfaceRoads:frame.surfaceRoads};
   const distance=gap(path.at(-1).state.position,state.position);if(distance<=EPS)continue;
   arc+=distance;path.push({arc,state});
   if(arc>=needed-EPS)break;
  }
  metadata.pathSource='recorded-ego-path-and-planned-route';metadata.availableDistance=arc;
  // Planned station lengths and sampled 3D chords can differ by millimetres.
  // Permit only numerical discretisation error; poseAt still clamps to the known endpoint.
  if(needed>arc+Math.max(.001,needed*.00001))return invalid('unbraked-planned-route-exhausted');
 }
 output.frames=output.frames.map((frame,index)=>({...frame,states:frame.states.map(state=>state.name===run.ego?{...state,...poseAt(path,samples[index].station),speed:samples[index].envelope,visible:true,jump:false}:state)}));
 metadata.changed=true;metadata.status='prepared';
 if(run.egoLocalRoute)output.egoLocalRoute={...output.egoLocalRoute,waypoints:output.frames.map(frame=>{const state=frame.states.find(item=>item.name===run.ego);return {time:frame.time,position:[...state.position],heading:state.heading,distance:state.distance,speed:state.speed,roadId:state.roadId};})};
 return output;
}

/** Compact audit data can travel with risk/snapshots without copying the original speed profile. */
export function riskBaselineMetadata(run){
 const baseline=run?.riskBaseline;
 if(!baseline)return {model:'recorded-ego-motion-v1',status:'recorded',ego:typeof run?.ego==='string'?run.ego:'',changed:false,speedPolicy:'recorded-timed-motion',pathSource:'recorded-ego-path',collisionSource:'first-geometric-collision-in-recorded-run',diagnostics:[]};
 return {...(baseline.model==='low-speed-signed-motion-v1'?{maximumSpeedMps:baseline.maximumSpeedMps,observedMaximumSpeedMps:baseline.observedMaximumSpeedMps,directionConstraint:baseline.directionConstraint,directionSegments:baseline.directionSegments}:{}),model:baseline.model,status:baseline.status,ego:baseline.ego,changed:baseline.changed===true,speedPolicy:baseline.speedPolicy,pathSource:baseline.pathSource,collisionSource:baseline.collisionSource,start:finite(baseline.start)?baseline.start:null,end:finite(baseline.end)?baseline.end:null,requiredDistance:finite(baseline.requiredDistance)?baseline.requiredDistance:null,recordedDistance:finite(baseline.recordedDistance)?baseline.recordedDistance:null,recoveredRouteStation:finite(baseline.recoveredRouteStation)?baseline.recoveredRouteStation:null,availableDistance:finite(baseline.availableDistance)?baseline.availableDistance:null,diagnostics:Array.isArray(baseline.diagnostics)?baseline.diagnostics.filter(item=>typeof item==='string').slice(0,64):[]};
}
