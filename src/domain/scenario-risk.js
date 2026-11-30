import {LOW_SPEED_BASELINE_MODEL,LOW_SPEED_LIMIT_MPS} from './scenario-low-speed-risk.js';
import {riskBaselineMetadata,UNBRAKED_BASELINE_MODEL} from './scenario-risk-baseline.js';
const EPS=1e-9;
const angle=value=>Math.atan2(Math.sin(value),Math.cos(value));
const norm=value=>Math.hypot(...value);
const dot=(a,b)=>a.reduce((sum,value,index)=>sum+value*b[index],0);
const sub=(a,b)=>a.map((value,index)=>value-b[index]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const finiteVector=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
const nativePosition=state=>[state.position[0],-state.position[2],state.position[1]];
const interpolate=(a,b,u)=>a.map((value,index)=>value+(b[index]-value)*u);

function axesFor(state){
 const h=state.heading,p=state.pitch??0,r=state.roll??0,ch=Math.cos(h),sh=Math.sin(h),cp=Math.cos(p),sp=Math.sin(p),cr=Math.cos(r),sr=Math.sin(r);
 // Rz(heading) Ry(pitch) Rx(roll), in the native XOSC x/y/z frame.
 return [[ch*cp,sh*cp,-sp],[ch*sp*sr-sh*cr,sh*sp*sr+ch*cr,cp*sr],[ch*sp*cr+sh*sr,sh*sp*cr-ch*sr,cp*cr]];
}

function boxFor(state,entity){
 const axes=axesFor(state),center=nativePosition(state);
 for(let axis=0;axis<3;axis++)for(let k=0;k<3;k++)center[k]+=axes[axis][k]*entity.center[axis];
 return {center,axes,half:[entity.dimensions.length/2,entity.dimensions.width/2,entity.dimensions.height/2]};
}

function separation(a,b){
 const delta=sub(b.center,a.center),axes=[...a.axes,...b.axes];
 for(const u of a.axes)for(const v of b.axes){const product=cross(u,v),length=norm(product);if(length>1e-10)axes.push(product.map(value=>value/length));}
 let maximum=-Infinity;
 for(const axis of axes){let radius=0;for(let k=0;k<3;k++)radius+=a.half[k]*Math.abs(dot(axis,a.axes[k]))+b.half[k]*Math.abs(dot(axis,b.axes[k]));maximum=Math.max(maximum,Math.abs(dot(delta,axis))-radius);}
 return maximum;
}

/** Read-only diagnostics use precisely the evaluator's poses, OBBs and brake law.
 * SAT clearance is a separating-axis margin, not Euclidean surface distance.
 * No physical impact point is inferred from an OBB overlap.
 */
export function createScenarioRiskDiagnostic(run,risk,{lead=2}={}){
 if(!run?.frames?.length||!Array.isArray(run.entities))throw Error('缺少已保存的运行轨迹');
 const entities=run.entities.filter(e=>!e.referenceOnly&&e.category!=='landmark');
 if(!entities.some(e=>e.name===run.ego)||entities.some(e=>!finiteVector(e.center)||!['length','width','height'].every(k=>Number.isFinite(e.dimensions?.[k])&&e.dimensions[k]>0)))throw Error('车辆包围盒信息不完整');
 const tracks=new Map(entities.map(e=>[e.name,sourceTrack(run.frames,e.name)])),entity=entities.find(e=>e.name===run.ego),start=run.frames[0].time,end=run.frames.at(-1).time;
 const baselineModel=run?.riskBaseline?.model??risk?.baseline?.model;
 const modes=[{id:'baseline',label:baselineModel===LOW_SPEED_BASELINE_MODEL?'低速原始带方向运动':baselineModel==='recorded-ego-motion-v1'?'已记录参考运动（保留原减速）':'不减速基准',track:tracks.get(run.ego),collisionTime:risk?.firstCollisionTime,collisionActors:risk?.collisions?.[0]?.actors??[]}];
 for(const [id,label,evidence]of [['full','全力制动',risk],['moderate','3 m/s² 制动',risk?.comparison]]){
  const trial=evidence?.trials?.find(t=>Math.abs(t.lead-lead)<1e-8),commandTime=risk?.firstCollisionTime-lead,options=evidence?.options;
  let track=null,reason='缺少该提前量的完整试验';
  if(trial?.available&&typeof trial.avoided==='boolean'&&Number.isFinite(commandTime)&&commandTime>=start&&options&&Math.abs(trial.commandTime-commandTime)<1e-7&&Math.abs(trial.effectiveBrakeTime-commandTime-options.reactionTime)<1e-7){
   const candidate=brakeTrack(tracks.get(run.ego),entity,commandTime,{...options,restrictDirection:run?.riskBaseline?.model===LOW_SPEED_BASELINE_MODEL});
   if(!candidate.diagnostic){track=candidate;reason='';}else reason=candidate.diagnostic;
  }
  modes.push({id,label,track,reason,commandTime,effectiveBrakeTime:trial?.effectiveBrakeTime,stopTime:track?track.effectiveBrakeTime+track.stoppingTime:null,stoppingDistance:track?.stoppingDistance,collisionTime:trial?.collisionTime,collisionActors:trial?.collisionActors??[],avoided:trial?.avoided});
 }
 function sample(id,time){
  if(!Number.isFinite(time)||time<start||time>end)throw RangeError('诊断时间超出已知轨迹');
  const mode=modes.find(m=>m.id===id);if(!mode?.track)return null;
  const boxes=entities.map(e=>{const state=(e.name===run.ego?mode.track:tracks.get(e.name)).at(time);if(!state?.visible)return null;const box=boxFor(state,e),corners=[];
   for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])corners.push(box.center.map((v,k)=>v+x*box.half[0]*box.axes[0][k]+y*box.half[1]*box.axes[1][k]+z*box.half[2]*box.axes[2][k]));
   return {name:e.name,speed:state.speed,position:nativePosition(state),...box,corners};}).filter(Boolean),ego=boxes.find(b=>b.name===run.ego);
  return {time,boxes,pairs:ego?boxes.filter(b=>b!==ego).map(b=>({actor:b.name,clearance:separation(ego,b),overlap:separation(ego,b)<=EPS})):[]};
 }
 return {ego:run.ego,start,end,lead,modes:modes.map(({track,...m})=>({...m,available:Boolean(track)})),sample};
}

function sourcePose(a,b,t){
 if(!a)return null;if(!b||t<=a.time+EPS||b.state.jump||a.state.visible!==b.state.visible)return a.state;
 const u=Math.max(0,Math.min(1,(t-a.time)/(b.time-a.time)));
 return {...a.state,position:interpolate(a.state.position,b.state.position,u),heading:a.state.heading+angle(b.state.heading-a.state.heading)*u,pitch:(a.state.pitch??0)+angle((b.state.pitch??0)-(a.state.pitch??0))*u,roll:(a.state.roll??0)+angle((b.state.roll??0)-(a.state.roll??0))*u,speed:a.state.speed+(b.state.speed-a.state.speed)*u,...(Number.isFinite(a.state.distance)&&Number.isFinite(b.state.distance)?{distance:a.state.distance+(b.state.distance-a.state.distance)*u}:{})};
}

function indexAt(times,time){let lo=0,hi=times.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(times[mid]<=time+EPS)lo=mid;else hi=mid-1;}return lo;}

function sourceTrack(frames,name){
 const samples=frames.map(frame=>({time:frame.time,state:frame.states.find(state=>state.name===name)??null})),times=samples.map(sample=>sample.time);
 return {samples,times,at(time){const index=indexAt(times,time),a=samples[index],b=samples[index+1];return a.state?sourcePose(a,b?.state?b:null,time):null;},bound(a,b,radius){
  const index=indexAt(times,(a+b)/2),first=samples[index],next=samples[index+1];
  if(!first.state||!next?.state||next.state.jump||first.state.visible!==next.state.visible)return 0;
  const duration=next.time-first.time,linear=norm(sub(next.state.position,first.state.position))/duration,rotation=['heading','pitch','roll'].reduce((sum,key)=>sum+Math.abs(angle((next.state[key]??0)-(first.state[key]??0))),0)/duration;
  return linear+radius*rotation;
 },motionBound(start,end,radius){
  const index=indexAt(times,(start+end)/2),first=samples[index],next=samples[index+1];
  if(!first?.state||!next?.state||start<first.time-EPS||end>next.time+EPS)return null;
  if(next.state.jump||first.state.visible!==next.state.visible)return {from:[0,0,0],to:[0,0,0],rotation:0};
  const duration=next.time-first.time,velocity=sub(next.state.position,first.state.position).map(v=>v/duration),rotation=radius*['heading','pitch','roll'].reduce((sum,key)=>sum+Math.abs(angle((next.state[key]??0)-(first.state[key]??0))),0)/duration;
  return {from:velocity,to:velocity,rotation};
 }};
}

function pairMotionBound(pair,start,end){
 const a=pair.ego.motionBound?.(start,end,pair.egoEntity.radius),b=pair.target.motionBound?.(start,end,pair.targetEntity.radius);
 // On a common interpolation interval, relative affine velocity removes common
 // translation exactly. Angular corner motion still adds conservatively.
 return a&&b?Math.max(norm(sub(a.from,b.from)),norm(sub(a.to,b.to)))+a.rotation+b.rotation:pair.ego.bound(start,end,pair.egoEntity.radius)+pair.target.bound(start,end,pair.targetEntity.radius);
}

/** A bounded continuous-time test: a separating midpoint axis and point-speed bound prove clearance.
 * Unresolved intervals are retained instead of declaring that sparse samples are collision-free. */
function sweep(pair,start,end,budget,options){
 const middle=(start+end)/2,dt=end-start;
 if(++budget.checks>options.maxChecks){budget.exhausted=true;return {unknown:true,interval:[start,end],reason:'check-budget'};}
 const sa=pair.ego.at(middle),sb=pair.target.at(middle);
 if(!sa?.visible||!sb?.visible)return null;
 const gap=separation(boxFor(sa,pair.egoEntity),boxFor(sb,pair.targetEntity)),bound=pairMotionBound(pair,start,end);
 if(gap>bound*dt/2+EPS)return null;
 if(dt<=options.timeTolerance){
  if(gap<=EPS)return {time:middle,interval:[start,end]};
  for(const time of [start,end]){const a=pair.ego.at(time),b=pair.target.at(time);if(a?.visible&&b?.visible&&separation(boxFor(a,pair.egoEntity),boxFor(b,pair.targetEntity))<=EPS)return {time,interval:[start,end]};}
  return {unknown:true,interval:[start,end],reason:'time-resolution'};
 }
 const left=sweep(pair,start,middle,budget,options);
 if(left&&!left.unknown)return left;
 const right=sweep(pair,middle,end,budget,options);
 if(right&&!right.unknown){
  // A clearance/collision transition may be bounded to the requested tolerance.
  if(left?.unknown&&right.time-left.interval[0]>options.timeTolerance*2)return left;
  return {...right,interval:[left?.interval[0]??right.interval[0],right.interval[1]]};
 }
 return left??right;
}

function inspectPairs(ego,targets,times,budget,options,{firstOnly=false}={}){
 const collisions=[],uncertain=[];
 for(const target of targets){
  const pair={ego,target:target.track,egoEntity:ego.entity,targetEntity:target.entity};let hit=null;
  for(let index=0;index<times.length;index++){
   const time=times[index],a=ego.at(time),b=target.track.at(time);
   if(++budget.checks>options.maxChecks){budget.exhausted=true;uncertain.push({actor:target.entity.name,reason:'check-budget',interval:[time,times.at(-1)]});break;}
   if(a?.visible&&b?.visible&&separation(boxFor(a,ego.entity),boxFor(b,target.entity))<=EPS){hit={time,interval:[time,time]};break;}
   if(index===times.length-1)continue;
   const result=sweep(pair,time,times[index+1],budget,options);
   if(result?.unknown)uncertain.push({actor:target.entity.name,...result});
   else if(result){hit=result;break;}
   if(budget.exhausted)break;
  }
  if(hit){collisions.push({actors:[ego.entity.name,target.entity.name],time:hit.time,timeBounds:hit.interval});if(firstOnly)break;}
  if(budget.exhausted)break;
 }
 collisions.sort((a,b)=>a.time-b.time);
 return {collisions,uncertain};
}

function brakeTrack(source,entity,commandTime,options){
 const effectTime=commandTime+options.reactionTime,initial=source.at(effectTime),samples=source.samples;
 if(!initial?.visible)return {diagnostic:'ego-not-visible-at-brake'};
 const index=indexAt(source.times,effectTime),next=samples[index+1],current=samples[index];
 if(!next?.state||next.state.jump||!next.state.visible)return {diagnostic:'ego-brake-path-unavailable'};
 const speed=norm(sub(next.state.position,current.state.position))/(next.time-current.time),reported=Math.abs(initial.speed);
 if(Math.abs(speed-reported)>Math.max(2,reported*.35))return {diagnostic:'ego-path-speed-disagreement'};
 const delta=sub(next.state.position,current.state.position),alignment=delta[0]*Math.cos(initial.heading)-delta[2]*Math.sin(initial.heading),direction=Math.abs(initial.speed)<.05?(Math.abs(alignment)>EPS?Math.sign(alignment):0):Math.sign(initial.speed);
 if(options.restrictDirection){const reaction=samples.filter(p=>p.time>=commandTime-EPS&&p.time<=effectTime+EPS&&Math.abs(p.state?.speed??0)>=.05).map(p=>Math.sign(p.state.speed));if(new Set(reaction).size>1)return {diagnostic:'low-speed-direction-change-during-reaction'};}
 const points=[{time:effectTime,state:initial,distance:0}];
 for(let i=index+1;i<samples.length;i++){
  const sample=samples[i],previous=samples[i-1];
  if(options.restrictDirection&&direction&&Math.abs(sample.state?.speed??0)>=.05&&Math.sign(sample.state.speed)!==direction)break;
  if(!sample.state||sample.state.jump||!sample.state.visible||!previous.state?.visible)return {diagnostic:'ego-brake-path-discontinuity'};
  points.push({...sample,distance:points.at(-1).distance+norm(sub(sample.state.position,points.at(-1).state.position))});
 }
 const stoppingTime=speed/options.deceleration,stoppingDistance=speed*stoppingTime/2,available=points.at(-1).distance,remaining=source.times.at(-1)-effectTime,tau=Math.min(Math.max(0,remaining),stoppingTime),required=speed*tau-options.deceleration*tau*tau/2;
 if(required>available+1e-7)return {diagnostic:options.restrictDirection?'low-speed-stop-crosses-direction-boundary':'ego-brake-path-exhausted'};
 const distances=points.map(point=>point.distance),knots=[commandTime,effectTime,effectTime+stoppingTime].filter(time=>time>source.times[0]&&time<source.times.at(-1));
 for(const point of points)if(point.distance>EPS&&point.distance<stoppingDistance-EPS){const time=effectTime+(speed-Math.sqrt(Math.max(0,speed*speed-2*options.deceleration*point.distance)))/options.deceleration;if(time<source.times.at(-1))knots.push(time);}
 const stationAt=time=>{const dt=Math.max(0,Math.min(stoppingTime,time-effectTime));return speed*dt-options.deceleration*dt*dt/2;};
 const segmentAt=time=>{
  const station=Math.min(available,stationAt(time));let lo=0,hi=points.length-1;while(lo<hi){const mid=Math.floor((lo+hi)/2);if(distances[mid]<station-EPS)lo=mid+1;else hi=mid;}
  return Math.max(0,lo-1);
 };
 return {entity,knots,speed,stoppingTime,stoppingDistance,effectiveBrakeTime:effectTime,at(time){
  if(time<=effectTime+EPS)return source.at(time);
  if(speed<=EPS)return {...initial,visible:source.at(time)?.visible??false,jump:source.at(time)?.jump??false,speed:0};
  const i=segmentAt(time),a=points[i],b=points[i+1],span=b.distance-a.distance,u=span>EPS?Math.max(0,Math.min(1,(stationAt(time)-a.distance)/span)):0,pose=sourcePose(a,b,a.time+(b.time-a.time)*u),live=source.at(time);
  return {...pose,visible:live?.visible??false,jump:live?.jump??false,speed:(options.restrictDirection?(direction||1):1)*Math.max(0,speed-options.deceleration*(time-effectTime))};
 },bound(start,end,radius){
  if((start+end)/2<=effectTime)return source.bound(start,end,radius);
  const i=segmentAt((start+end)/2),a=points[i],b=points[i+1],span=b.distance-a.distance,maxSpeed=Math.max(0,speed-options.deceleration*Math.max(0,start-effectTime)),rotation=['heading','pitch','roll'].reduce((sum,key)=>sum+Math.abs(angle((b.state[key]??0)-(a.state[key]??0))),0);
  return maxSpeed*(1+(span>EPS?radius*rotation/span:0));
 },motionBound(start,end,radius){
  if(end<=effectTime+EPS)return source.motionBound?.(start,end,radius)??null;
  if(start<effectTime-EPS)return null;
  const i=segmentAt((start+end)/2);
  if(segmentAt(start+EPS)!==i||segmentAt(Math.max(start,end-EPS))!==i)return null;
  const a=points[i],b=points[i+1],span=b.distance-a.distance;
  if(span<=EPS)return {from:[0,0,0],to:[0,0,0],rotation:0};
  const direction=sub(b.state.position,a.state.position).map(v=>v/span),fromSpeed=Math.max(0,speed-options.deceleration*Math.max(0,start-effectTime)),toSpeed=Math.max(0,speed-options.deceleration*Math.max(0,end-effectTime)),rotation=radius*fromSpeed*['heading','pitch','roll'].reduce((sum,key)=>sum+Math.abs(angle((b.state[key]??0)-(a.state[key]??0))),0)/span;
  return {from:direction.map(v=>v*fromSpeed),to:direction.map(v=>v*toSpeed),rotation};
 }};
}

const defaults={deceleration:8,reactionTime:0,leadMin:.8,leadMax:2.2,leadStep:.1,maxSampleGap:.1,maxChecks:1000000,timeTolerance:.001};

/** Geometric counterfactual under a user-configurable kinematic model; not a crash or safety certificate. */
function evaluateSingleScenarioRisk(run,configuration={},preparation=null){
 const options={...defaults,...configuration,restrictDirection:run?.riskBaseline?.model===LOW_SPEED_BASELINE_MODEL},diagnostics=[],assumptions=[
  'Engineering heuristic only; no tyre, road-friction, actuator, impact, perception or driver model.',
  'Visible non-reference actors are collision participants; hidden and reference-only actors are excluded.',
  'Native bounding-box dimensions, centre offsets and heading/pitch/roll define solid oriented boxes; touching counts as collision.',
  'Between recorded frames, position and shortest Euler angles are interpolated; source sampling cannot establish the unrecorded physical motion.',
  'Targets keep their original timed paths. After reaction time, Ego uses the configured constant deceleration along its original spatial path and its station-dependent orientation.',
  'Risk bins use the minimum successful sampled lead: <=1.2 s low, <=1.7 s medium, <=2.2 s high; all complete trials failing is unavoidable within this scan only.'
 ];
 const reportedOptions=Object.fromEntries(Object.keys(defaults).map(key=>[key,Number.isFinite(options[key])?options[key]:null]));
 const result={status:'inconclusive',baseline:riskBaselineMetadata(run),baselineCollision:null,firstCollisionTime:null,collisions:[],level:'unknown',requiredLeadTime:null,trials:[],assumptions,diagnostics,options:reportedOptions,coverage:{start:null,end:null,naturalEnd:run?.ended===true,checks:0,uncertainIntervals:[]}};
 const invalid=code=>{diagnostics.push(code);return result;};
 if(run?.riskBaseline&&!((result.baseline.model===UNBRAKED_BASELINE_MODEL&&['prepared','unchanged'].includes(result.baseline.status))||(result.baseline.model===LOW_SPEED_BASELINE_MODEL&&result.baseline.status==='recorded'&&run.riskBaseline.observedMaximumSpeedMps<=run.riskBaseline.maximumSpeedMps)))return invalid(result.baseline.model===LOW_SPEED_BASELINE_MODEL?'low-speed-baseline-unavailable':'unbraked-baseline-unavailable');
 if(result.baseline.model===LOW_SPEED_BASELINE_MODEL&&(!Array.isArray(run?.frames)||run.riskBaseline.maximumSpeedMps!==LOW_SPEED_LIMIT_MPS||run.frames.some(f=>{const s=f.states?.find(s=>s.name===run.ego);return !s||!s.visible||s.jump||!Number.isFinite(s.speed)||Math.abs(s.speed)>LOW_SPEED_LIMIT_MPS+1e-5;})))return invalid('low-speed-evidence-invalid');
 if(configuration.baselineModel===LOW_SPEED_BASELINE_MODEL&&result.baseline.model!==LOW_SPEED_BASELINE_MODEL)return invalid('required-low-speed-baseline-missing');
 if(result.baseline.model===LOW_SPEED_BASELINE_MODEL)assumptions.push('Independent low-speed signed-motion model; original deceleration, standstill and reverse gear are retained. Braking is refused if its reaction/stopping path crosses a direction transition. Not comparable to the forward unbraked envelope.');
 if(configuration.baselineModel===UNBRAKED_BASELINE_MODEL&&result.baseline.model!==UNBRAKED_BASELINE_MODEL)return invalid('required-unbraked-baseline-missing');
 if(result.baseline.model===UNBRAKED_BASELINE_MODEL)assumptions.push('Baseline Ego retains recorded acceleration and launch with a nondecreasing speed envelope along the known spatial path/planned route. Source Ego deceleration is removed only in this explicit danger baseline; targets keep their recorded timing. Preview and exported replay use these same dense baseline poses.');
 if(!Number.isFinite(options.deceleration)||options.deceleration<=0||options.deceleration>100||!Number.isFinite(options.reactionTime)||options.reactionTime<0||options.reactionTime>30||!Number.isFinite(options.leadMin)||options.leadMin<=0||!Number.isFinite(options.leadMax)||options.leadMax<options.leadMin||options.leadMax>10||!Number.isFinite(options.leadStep)||options.leadStep<=0||(options.leadMax-options.leadMin)/options.leadStep>100||!Number.isFinite(options.maxSampleGap)||options.maxSampleGap<=0||!Number.isFinite(options.timeTolerance)||options.timeTolerance<=0||options.timeTolerance>.1||!Number.isInteger(options.maxChecks)||options.maxChecks<1||options.maxChecks>5000000)return invalid('invalid-options');
 let tracks,ego,targetTracks,times,start,budget,conditional=false;
 const condition=message=>{if(!diagnostics.includes(message))diagnostics.push(message);conditional=true;};
 if(preparation?.context){
  const context=preparation.context;({tracks,ego,targetTracks,times,start,conditional}=context);
  // Both models retain the original per-model budget, including baseline checks.
  // Only immutable trajectory accessors are shared; evidence and budgets are independent.
  budget={...context.budget};diagnostics.push(...context.diagnostics);
  Object.assign(result,structuredClone(context.baseline));
 }else{
  if(!Array.isArray(run?.entities)||run.entities.length>64||!Array.isArray(run?.frames)||run.frames.length<2||run.frames.length>4000||typeof run.ego!=='string')return invalid('invalid-run');
  const names=new Set();
  for(const entity of run.entities){if(typeof entity?.name!=='string'||!entity.name||names.has(entity.name))return invalid('invalid-entity-identity');names.add(entity.name);}
  const entities=run.entities.filter(entity=>!entity.referenceOnly&&entity.category!=='landmark'),egoEntity=entities.find(entity=>entity.name===run.ego),targets=entities.filter(entity=>entity.name!==run.ego);
  if(!egoEntity)return invalid('missing-ego-or-target');
  if(!targets.length){
   result.coverage.declaredTargetActors=0;
   assumptions.push('No target actors are declared. The pairwise collision result excludes road boundaries, traffic-rule, perception and unmodelled obstacles.');
  }
  const validated=entities.map(entity=>({...entity,center:Array.isArray(entity.center)?[...entity.center]:null,dimensions:{...entity.dimensions}}));
  let geometryMissing=false;
  for(const entity of validated){if(!finiteVector(entity.center)||!['length','width','height'].every(key=>Number.isFinite(entity.dimensions[key])&&entity.dimensions[key]>0)){diagnostics.push('missing-or-invalid-bounding-box:'+entity.name);geometryMissing=true;}else entity.radius=norm(entity.center)+norm([entity.dimensions.length/2,entity.dimensions.width/2,entity.dimensions.height/2]);}
  if(geometryMissing)return result;
  let previousTime=-Infinity;
  if(run.ended!==true)condition('scenario-not-naturally-ended');
  for(const frame of run.frames){
   if(!Number.isFinite(frame.time)||frame.time<0||frame.time<=previousTime||!Array.isArray(frame.states))return invalid('invalid-frame-time-or-states');
   if(Number.isFinite(previousTime)&&frame.time-previousTime>options.maxSampleGap+EPS)condition('source-sample-gap-exceeded');
   previousTime=frame.time;const seen=new Set();
   for(const state of frame.states){
    if(!state||!names.has(state.name)||seen.has(state.name))return invalid('invalid-state-identity');seen.add(state.name);
    if(!finiteVector(state.position)||!Number.isFinite(state.heading)||!Number.isFinite(state.speed)||['pitch','roll'].some(key=>state[key]!==undefined&&!Number.isFinite(state[key]))||typeof state.visible!=='boolean')return invalid('invalid-state-geometry:'+state.name);
    if(state.jump&&state.visible)condition('visible-jump:'+state.name);
   }
  }
  times=run.frames.map(frame=>frame.time);start=times[0];const end=times.at(-1);result.coverage.start=start;result.coverage.end=end;
  if(end-start>180+EPS)return invalid('duration-budget-exceeded');
  if(Number.isFinite(run.duration)&&Math.abs(run.duration-end)>options.maxSampleGap+EPS)condition('duration-frame-coverage-mismatch');
  tracks=new Map(validated.map(entity=>[entity.name,{entity,track:sourceTrack(run.frames,entity.name)}]));ego={...tracks.get(run.ego).track,entity:tracks.get(run.ego).entity};targetTracks=targets.map(entity=>tracks.get(entity.name));budget={checks:0,exhausted:false};
  for(const {entity,track}of tracks.values())for(let index=1;index<track.samples.length;index++){
   const a=track.samples[index-1].state,b=track.samples[index].state;
   if(Boolean(a)!==Boolean(b))condition('actor-presence-boundary:'+entity.name);
   if(a&&b&&a.visible!==b.visible)condition('actor-visibility-boundary:'+entity.name);
  }
  for(const {entity,track}of tracks.values())if(!track.samples.some(sample=>sample.state))condition('missing-actor-track:'+entity.name);
  const baseline=inspectPairs(ego,targetTracks,times,budget,options);
  result.collisions=baseline.collisions;result.baselineCollision=baseline.collisions.length?true:baseline.uncertain.length?null:false;result.firstCollisionTime=baseline.collisions[0]?.time??null;
  result.coverage.uncertainIntervals=baseline.uncertain;
  if(baseline.uncertain.length)condition('baseline-continuous-coverage-unresolved');
  if(preparation&&result.baselineCollision===true&&options.deceleration>3)preparation.context={tracks,ego,targetTracks,times,start,conditional,budget:{...budget},diagnostics:[...diagnostics],baseline:structuredClone({collisions:result.collisions,baselineCollision:result.baselineCollision,firstCollisionTime:result.firstCollisionTime,coverage:result.coverage})};
 }
 if(!result.baselineCollision){if(!conditional&&!budget.exhausted){result.status='evaluated';result.level='none';}if(budget.exhausted)diagnostics.push('check-budget');result.coverage.checks=budget.checks;return result;}
 const leads=[];for(let i=0;i<=100;i++){const lead=options.leadMin+i*options.leadStep;if(lead>options.leadMax+EPS)break;leads.push(Number(lead.toFixed(9)));}if(Math.abs(leads.at(-1)-options.leadMax)>EPS)leads.push(options.leadMax);
 for(const lead of leads){
  const commandTime=result.firstCollisionTime-lead,trial={lead,available:false,avoided:null,collisionTime:null,commandTime,effectiveBrakeTime:commandTime+options.reactionTime,diagnostics:[]};result.trials.push(trial);
  if(commandTime<start-EPS){trial.diagnostics.push('brake-before-observed-start');continue;}
  if(budget.exhausted){trial.diagnostics.push('check-budget');continue;}
  if(trial.effectiveBrakeTime>=result.firstCollisionTime){trial.available=true;trial.avoided=false;trial.collisionTime=result.firstCollisionTime;trial.diagnostics.push('reaction-finishes-after-baseline-collision');continue;}
  const braked=brakeTrack(tracks.get(run.ego).track,ego.entity,commandTime,{...options,restrictDirection:run?.riskBaseline?.model===LOW_SPEED_BASELINE_MODEL});
  if(braked.diagnostic){trial.diagnostics.push(braked.diagnostic);continue;}
  trial.available=true;trial.initialSpeed=braked.speed;trial.stoppingTime=braked.stoppingTime;trial.stoppingDistance=braked.stoppingDistance;
  const knots=[...new Set([...times,...braked.knots])].sort((a,b)=>a-b),tested=inspectPairs(braked,targetTracks,knots,budget,options);
  trial.collisionTime=tested.collisions[0]?.time??null;trial.avoided=trial.collisionTime!==null?false:tested.uncertain.length?null:true;
  if(tested.collisions.length){trial.collisionActors=[...tested.collisions[0].actors];trial.collisionTimeBounds=[...tested.collisions[0].timeBounds];}
  if(tested.uncertain.length){trial.diagnostics.push('continuous-coverage-unresolved');trial.uncertainIntervals=tested.uncertain;}
 }
 const firstSuccess=result.trials.find(trial=>trial.avoided===true),earlierUnknown=firstSuccess&&result.trials.some(trial=>trial.lead<firstSuccess.lead&&trial.avoided===null);
 if(!conditional&&!budget.exhausted&&firstSuccess&&!earlierUnknown){result.requiredLeadTime=firstSuccess.lead;result.level=firstSuccess.lead<=1.2+EPS?'low':firstSuccess.lead<=1.7+EPS?'medium':firstSuccess.lead<=2.2+EPS?'high':'critical';result.status='evaluated';}
 else if(!conditional&&!budget.exhausted&&result.trials.every(trial=>trial.available&&trial.avoided===false)){result.status='evaluated';result.level='unavoidable';}
 else if(!firstSuccess)diagnostics.push('no-complete-avoidance-classification');
 if(result.trials.some((trial,index)=>trial.avoided===false&&result.trials.slice(0,index).some(previous=>previous.avoided===true)))diagnostics.push('non-monotonic-avoidance-window');
 if(budget.exhausted)diagnostics.push('check-budget');
 result.coverage.checks=budget.checks;return result;
}

/** Retain full-brake admission evidence and separately evaluate the same run at 3 m/s². */
export function evaluateScenarioRisk(run,configuration={}){
 const preparation={},result=evaluateSingleScenarioRisk(run,configuration,preparation),deceleration=result.options.deceleration;
 const comparisonOptions={...result.options,deceleration:3,...(configuration.baselineModel?{baselineModel:configuration.baselineModel}:{})};
 let comparison;
 if(!Number.isFinite(deceleration)||deceleration<3){
  comparison={status:'inconclusive',baselineCollision:result.baselineCollision,firstCollisionTime:result.firstCollisionTime,collisions:[],level:'unknown',requiredLeadTime:null,trials:[],assumptions:[...result.assumptions],diagnostics:['full-deceleration-below-comparison-or-invalid'],options:comparisonOptions,coverage:{...result.coverage,checks:0,uncertainIntervals:[]}};
 }else if(deceleration===3||result.baselineCollision===false){
  // Identical models, or an unchanged non-colliding baseline, need no second geometric scan.
  comparison=structuredClone(result);comparison.options=comparisonOptions;comparison.coverage.checks=0;
  comparison.reusedEvidence=deceleration===3?'identical-deceleration':'non-colliding-baseline';
 }else if(result.baselineCollision===null&&!result.trials.length){
  comparison={status:'inconclusive',baselineCollision:null,firstCollisionTime:null,collisions:[],level:'unknown',requiredLeadTime:null,trials:[],assumptions:[...result.assumptions],diagnostics:['full-braking-evidence-unavailable'],options:comparisonOptions,coverage:{...result.coverage,checks:0,uncertainIntervals:[]}};
 }else comparison=evaluateSingleScenarioRisk(run,{...configuration,deceleration:3},preparation);
 result.comparison={model:'dual-braking-v1',deceleration:3,...comparison};
 return result;
}

/** Reuse the evaluated brake track for observation; never replace the retained baseline or export. */
export function createScenarioBrakingPreview(run,risk,{lead=2}={}){
 const unavailable=reason=>({status:'unavailable',reason,run:null});
 if(!Array.isArray(run?.frames)||run.frames.length<2||run.frames.length>4000||!Array.isArray(run.entities)||run.entities.length>64||!Number.isFinite(lead)||lead<=0)return unavailable('invalid-preview-input');
 const options=risk?.options,trial=risk?.trials?.find(item=>Math.abs(item.lead-lead)<1e-8),collision=risk?.firstCollisionTime;
 if(risk?.baselineCollision!==true||!Number.isFinite(collision))return unavailable('baseline-collision-unconfirmed');
 if(!trial?.available||typeof trial.avoided!=='boolean'||!Number.isFinite(trial.commandTime)||!Number.isFinite(trial.effectiveBrakeTime)||!options||!Number.isFinite(options.deceleration)||options.deceleration<=0||!Number.isFinite(options.reactionTime)||options.reactionTime<0)return unavailable('braking-trial-unavailable');
 const commandTime=collision-lead,effectiveBrakeTime=commandTime+options.reactionTime;
 if(Math.abs(trial.commandTime-commandTime)>1e-7||Math.abs(trial.effectiveBrakeTime-effectiveBrakeTime)>1e-7||commandTime<run.frames[0].time||effectiveBrakeTime>=run.frames.at(-1).time)return unavailable('braking-timing-mismatch');
 const source=sourceTrack(run.frames,run.ego),entity=run.entities.find(item=>item.name===run.ego),braked=brakeTrack(source,entity,commandTime,{...options,restrictDirection:run?.riskBaseline?.model===LOW_SPEED_BASELINE_MODEL});
 if(braked.diagnostic)return unavailable(braked.diagnostic);
 // Include spatial and brake boundaries. Bound interpolation of constant deceleration
 // to a 20 ms interval, rather than using the baseline's coarse frame intervals.
 const times=new Set([...source.times,...braked.knots]),start=source.times[0],end=source.times.at(-1),stop=Math.min(end,effectiveBrakeTime+braked.stoppingTime),step=.02;
 for(let i=1;effectiveBrakeTime+i*step<stop;i++)times.add(effectiveBrakeTime+i*step);
 const sorted=[...times].filter(time=>time>=start&&time<=end).map(time=>{const near=source.times[indexAt(source.times,time+1e-8)];return Math.abs(near-time)<=1e-8?near:time;}).sort((a,b)=>a-b).filter((time,index,array)=>!index||time-array[index-1]>1e-8);
 if(sorted.length>16000||sorted.length*run.entities.length>500000)return unavailable('braking-preview-capacity');
 const tracks=new Map(run.entities.map(item=>[item.name,sourceTrack(run.frames,item.name)])),output=structuredClone(run);
 output.frames=sorted.map(time=>{const {states,...metadata}=run.frames[indexAt(source.times,time)];return {...structuredClone(metadata),time,states:run.entities.map(item=>item.name===run.ego?braked.at(time):tracks.get(item.name).at(time)).filter(Boolean).map(state=>structuredClone(state))};});
 // Original dense frames remain exact for every non-Ego actor; additional samples
 // follow the same interpolation as the evaluator.
 output.brakingPreview={model:'evaluated-full-brake-preview-v1',lead,deceleration:options.deceleration,reactionTime:options.reactionTime,baselineCollisionTime:collision,commandTime,effectiveBrakeTime,initialSpeed:braked.speed,stoppingDistance:braked.stoppingDistance,stopTime:effectiveBrakeTime+braked.stoppingTime,avoided:trial.avoided,collisionTime:trial.collisionTime??null,collisionActors:trial.collisionActors??[],maxInterpolationError:options.deceleration*step*step/8};
 if(output.egoLocalRoute)output.egoLocalRoute={...output.egoLocalRoute,waypoints:output.frames.map(frame=>{const state=frame.states.find(item=>item.name===run.ego);return {time:frame.time,position:[...state.position],heading:state.heading,speed:state.speed,roadId:state.roadId};})};
 return {status:'ready',run:output,trial:structuredClone(trial)};
}
