const MAX_CONTROLS=65;
const finitePosition=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const angle=v=>Math.atan2(Math.sin(v),Math.cos(v));
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));

/** The adapted run owns Ego identity; source-only references and landmarks have no editable motion. */
export function editableScenarioActors(run){
 if(!run?.ego||!Array.isArray(run.entities)||!Array.isArray(run.frames))return [];
 const present=new Set();for(const frame of run.frames)if(Array.isArray(frame.states))for(const state of frame.states)present.add(state.name);
 return run.entities.filter(e=>e.name!==run.ego&&!e.referenceOnly&&e.category!=='landmark'&&present.has(e.name));
}

function track(run,name){
 if(!run?.ego||!Array.isArray(run.entities)||!Array.isArray(run.frames)||!run.frames.length||run.frames.length>4000)throw Error('场景采样数据无效，请重新适配');
 if(typeof name!=='string'||!name)throw Error('参与者名称无效');
 const entities=run.entities.filter(e=>e.name===name);
 if(entities.length!==1||name===run.ego||entities[0].referenceOnly||entities[0].category==='landmark')throw Error('只能编辑非主车、非引用且非地标的参与者轨迹');
 const segments=[],samples=[];let previous=null,lastTime=-Infinity;
 for(const [frameIndex,frame]of run.frames.entries()){
  if(!Number.isFinite(frame.time)||frame.time<0||frame.time<=lastTime||!Array.isArray(frame.states))throw Error('场景帧时间必须有限、非负且严格递增');
  lastTime=frame.time;const states=frame.states.filter(s=>s.name===name);
  if(states.length>1)throw Error('场景帧包含重复参与者');
  const state=states[0];if(!state){previous=null;continue;}
  if(!finitePosition(state.position)||!Number.isFinite(state.heading)||!Number.isFinite(state.speed)||state.distance!==undefined&&!Number.isFinite(state.distance))throw Error('参与者轨迹包含非有限坐标或运动状态');
  if(!previous||state.jump||Boolean(state.visible)!==Boolean(previous.state.visible))segments.push([]);
  const sample={frameIndex,time:frame.time,state,segment:segments.length-1};segments.at(-1).push(sample);samples.push(sample);previous=sample;
 }
 if(!samples.length)throw Error('该参与者没有可编辑轨迹');
 return {segments,samples};
}

// The compact source fingerprint travels with controls, so applying an older edit cannot overwrite a newer run.
function revisionFor(name,samples){
 const text=JSON.stringify([name,samples.map(s=>[s.frameIndex,s.time,s.state.position,s.state.heading,s.state.speed,s.state.distance,s.state.jump,s.state.visible])]);
 let a=2166136261,b=2246822519;
 for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,3266489917);}
 return 'v1:'+text.length+':'+(a>>>0).toString(16)+':'+(b>>>0).toString(16);
}

/** Controls retain every discontinuity boundary; optional points cover about one second each. */
export function controlsForScenarioActor(run,name,{maxControls=MAX_CONTROLS}={}){
 if(!Number.isInteger(maxControls)||maxControls<1||maxControls>MAX_CONTROLS)throw RangeError('轨迹控制点上限必须为 1 至 65');
 const {segments,samples}=track(run,name),keep=new Set(),revision=revisionFor(name,samples);
 for(const segment of segments){keep.add(segment[0].frameIndex);keep.add(segment.at(-1).frameIndex);}
 const mandatory=new Set(keep),hasSaved=Object.hasOwn(run.trajectoryControlFrames??{},name),saved=hasSaved?run.trajectoryControlFrames[name]:null;
 if(hasSaved){
  const frames=new Set(samples.map(sample=>sample.frameIndex));
  if(!Array.isArray(saved)||!saved.length||saved.length>maxControls||new Set(saved).size!==saved.length||saved.some(frameIndex=>!Number.isInteger(frameIndex)||!frames.has(frameIndex))||[...mandatory].some(frameIndex=>!saved.includes(frameIndex)))throw Error('已保存的轨迹控制点集合无效，请重新适配');
  return samples.filter(sample=>saved.includes(sample.frameIndex)).map(sample=>({frameIndex:sample.frameIndex,time:sample.time,position:[...sample.state.position],actor:name,revision,maxControls,segment:sample.segment,visible:Boolean(sample.state.visible),mandatory:mandatory.has(sample.frameIndex)}));
 }
 if(keep.size>maxControls)throw RangeError(`轨迹包含 ${keep.size} 个必要边界点，超过 ${maxControls} 点编辑上限；请缩短场景时长`);
 const duration=segments.reduce((sum,s)=>sum+s.at(-1).time-s[0].time,0),count=Math.min(maxControls,samples.length,Math.max(keep.size,Math.ceil(duration)+segments.length));
 const candidates=samples.filter(s=>!keep.has(s.frameIndex)).map(s=>({...s,gap:Math.min(s.time-segments[s.segment][0].time,segments[s.segment].at(-1).time-s.time)}));
 while(keep.size<count){
  let best=null;for(const candidate of candidates)if(!keep.has(candidate.frameIndex)&&(!best||candidate.gap>best.gap))best=candidate;
  if(!best)break;keep.add(best.frameIndex);
  for(const candidate of candidates)if(candidate.segment===best.segment)candidate.gap=Math.min(candidate.gap,Math.abs(candidate.time-best.time));
 }
 return samples.filter(s=>keep.has(s.frameIndex)).map(s=>({frameIndex:s.frameIndex,time:s.time,position:[...s.state.position],actor:name,revision,maxControls,segment:s.segment,visible:Boolean(s.state.visible),mandatory:mandatory.has(s.frameIndex)}));
}

function validateControls(run,name,controls){
 if(!Array.isArray(controls)||!controls.length||controls.length>MAX_CONTROLS)throw Error('轨迹控制点为空或超过编辑上限');
 if(!controls.every(control=>control&&typeof control==='object'))throw Error('轨迹控制点定义无效');
 const expected=controlsForScenarioActor(run,name,{maxControls:controls[0].maxControls}),expectedByFrame=new Map(expected.map(control=>[control.frameIndex,control])),{segments,samples}=track(run,name),samplesByFrame=new Map(samples.map(sample=>[sample.frameIndex,sample])),mandatory=new Set(segments.flatMap(segment=>[segment[0].frameIndex,segment.at(-1).frameIndex])),byFrame=new Map();
 for(const control of controls){
  if(!Number.isInteger(control.frameIndex)||byFrame.has(control.frameIndex)||!finitePosition(control.position))throw Error('控制点索引重复或坐标无效');
  const original=samplesByFrame.get(control.frameIndex);
  if(!original||!original.state.visible&&!expectedByFrame.has(control.frameIndex)||control.time!==original.time||control.actor!==name||control.revision!==expected[0].revision||control.maxControls!==expected[0].maxControls||control.segment!==original.segment||control.visible!==Boolean(original.state.visible)||control.mandatory!==mandatory.has(control.frameIndex))throw Error('控制点所属参与者、时间或源轨迹已过期，请重新选择参与者');
  byFrame.set(control.frameIndex,control);
 }
 if(expected.some(control=>!byFrame.has(control.frameIndex)&&(control.mandatory||!control.visible)))throw Error('连续段首末、跳变或隐藏边界控制点必须保留');
 return {expected,byFrame};
}

// Reconstruct only intervals opened by removed keys. Uneven source times remain the parameter;
// vertical samples stay with the pending surface profile until the normal grounding step.
function reconnectRemovedControls(segments,positions,controls,removedFrames){
 const removed=new Set(removedFrames);
 for(const segment of segments){
  const anchors=controls.filter(control=>control.segment===segment[0].segment).sort((a,b)=>a.time-b.time);
  const tangent=index=>{
   const a=anchors[Math.max(0,index-1)],b=anchors[Math.min(anchors.length-1,index+1)],duration=b.time-a.time;
   return duration?b.position.map((value,axis)=>(value-a.position[axis])/duration):[0,0,0];
  };
  for(let index=0;index<anchors.length-1;index++){
   const a=anchors[index],b=anchors[index+1];
   if(!segment.some(sample=>removed.has(sample.frameIndex)&&sample.frameIndex>a.frameIndex&&sample.frameIndex<b.frameIndex))continue;
   const duration=b.time-a.time,va=tangent(index),vb=tangent(index+1);
   for(const sample of segment){
    if(sample.frameIndex<=a.frameIndex||sample.frameIndex>=b.frameIndex)continue;
    const u=(sample.time-a.time)/duration,u2=u*u,u3=u2*u,position=[...positions.get(sample.frameIndex)];
    for(const axis of [0,2])position[axis]=(2*u3-3*u2+1)*a.position[axis]+(u3-2*u2+u)*duration*va[axis]+(-2*u3+3*u2)*b.position[axis]+(u3-u2)*duration*vb[axis];
    if(!finitePosition(position))throw Error('删除控制点产生非有限坐标，请缩小编辑幅度');
    positions.set(sample.frameIndex,position);
   }
  }
 }
}

function movementSign(state,velocity){
 if(state.speed<0)return -1;if(state.speed>0)return 1;
 return velocity[0]*Math.cos(state.heading)-velocity[2]*Math.sin(state.heading)<0?-1:1;
}

function velocityAt(samples,index){
 const current=samples[index],previous=samples[index-1],next=samples[index+1];
 if(!previous&&!next)return [0,0,0];
 if(!previous)return next.position.map((v,k)=>(v-current.position[k])/(next.time-current.time));
 if(!next)return current.position.map((v,k)=>(v-previous.position[k])/(current.time-previous.time));
 const before=current.time-previous.time,after=next.time-current.time;
 return current.position.map((v,k)=>(v-previous.position[k])/before*after/(before+after)+(next.position[k]-v)/after*before/(before+after));
}

/** Apply timed displacement within each continuous segment. The source run and all other actors are immutable. */
export function applyScenarioActorControls(run,name,controls,{replacements=[]}={}){
 const {expected,byFrame}=validateControls(run,name,controls),{segments}=track(run,name),removedFrames=expected.filter(control=>!byFrame.has(control.frameIndex)).map(control=>control.frameIndex);
 const replaced=new Map();
 if(!Array.isArray(replacements)||replacements.length>segments.length)throw Error('重绘轨迹分段定义无效');
 const replacedSegments=new Set();
 for(const replacement of replacements){
  const segment=segments[replacement?.segment];
  if(!segment||replacedSegments.has(replacement.segment)||replacement.actor!==name||replacement.revision!==expected[0].revision||replacement.startFrameIndex!==segment[0].frameIndex||replacement.endFrameIndex!==segment.at(-1).frameIndex||!segment[0].state.visible||!Array.isArray(replacement.positions)||replacement.positions.length!==segment.length)throw Error('重绘轨迹所属参与者、连续段或源轨迹已过期');
  for(const [index,sample]of segment.entries()){
   const position=replacement.positions[index];if(!finitePosition(position)||position[1]!==sample.state.position[1]&&replacement.followSurface!==true)throw Error('重绘轨迹坐标无效或改变了原高度');
   replaced.set(sample.frameIndex,position);
  }
  replacedSegments.add(replacement.segment);
 }
 const edits=new Map();
 for(const segment of segments){
  const keys=segment.filter(s=>byFrame.has(s.frameIndex)).map(s=>({...s,delta:byFrame.get(s.frameIndex).position.map((v,k)=>v-(replaced.get(s.frameIndex)??s.state.position)[k])}));
  if(keys.some(s=>!s.delta.every(Number.isFinite)))throw Error('轨迹编辑幅度无效');
  const reconnect=!replacedSegments.has(segment[0].segment)&&segment.some(sample=>removedFrames.includes(sample.frameIndex));
  if(!reconnect&&keys.every(s=>s.delta.every(v=>v===0))&&segment.every(s=>!replaced.has(s.frameIndex)||replaced.get(s.frameIndex).every((v,k)=>v===s.state.position[k])))continue;
  let cursor=0;
  const moved=segment.map(s=>{
   while(cursor<keys.length-2&&s.time>keys[cursor+1].time)cursor++;
   const a=keys[cursor],b=keys[Math.min(cursor+1,keys.length-1)],fraction=b.time===a.time?0:(s.time-a.time)/(b.time-a.time),u=Math.max(0,Math.min(1,fraction)),blend=u*u*(3-2*u),control=byFrame.get(s.frameIndex);
   const position=control?[...control.position]:(replaced.get(s.frameIndex)??s.state.position).map((v,k)=>v+a.delta[k]+(b.delta[k]-a.delta[k])*blend);
   if(!finitePosition(position))throw Error('轨迹编辑产生非有限坐标');
   const state={...s.state,position};if(position[1]!==s.state.position[1])state.airborne=true;
   return {...s,position,state};
  });
  if(reconnect){const positions=new Map(moved.map(sample=>[sample.frameIndex,sample.position]));reconnectRemovedControls([segment],positions,controls,removedFrames);for(const sample of moved)sample.state.position=sample.position=positions.get(sample.frameIndex);}
  const firstDelta=moved[0].position.map((v,k)=>v-segment[0].state.position[k]),translation=moved.every((s,index)=>s.position.every((v,k)=>Math.abs(v-segment[index].state.position[k]-firstDelta[k])<=1e-10));
  let distance=segment[0].state.distance??0;
  for(const [index,s]of moved.entries()){
   if(!translation){
    const velocity=velocityAt(moved,index),speed=Math.hypot(...velocity),sign=movementSign(segment[index].state,velocity),horizontal=Math.hypot(velocity[0],velocity[2]);
    if(index){const previous=moved[index-1],delta=s.position.map((v,k)=>v-previous.position[k]);distance+=gap(s.position,previous.position)*movementSign(segment[index].state,delta);}
    if(!Number.isFinite(speed)||!Number.isFinite(distance))throw Error('轨迹速度或距离超出有限范围，请缩小编辑幅度');
    s.state.speed=speed<1e-10?0:speed*sign;s.state.distance=distance;
    if(horizontal>1e-10)s.state.heading=angle(Math.atan2(-velocity[2],velocity[0])+(sign<0?Math.PI:0));
    if(s.position[1]!==segment[index].state.position[1]&&speed>1e-10)s.state.pitch=Math.atan2(velocity[1]*sign,horizontal);
   }
   edits.set(s.frameIndex,s.state);
  }
 }
 const result={...run,frames:run.frames.map((frame,index)=>edits.has(index)?{...frame,states:frame.states.map(state=>state.name===name?edits.get(index):state)}:frame)};
 if(removedFrames.length||controls.some(control=>!expected.some(original=>original.frameIndex===control.frameIndex)))result.trajectoryControlFrames={...run.trajectoryControlFrames,[name]:controls.map(control=>control.frameIndex).sort((a,b)=>a-b)};
 return result;
}

function selectedControls(controls,selection){
 if(!Array.isArray(selection)||selection.some(index=>!Number.isInteger(index)||index<0||index>=controls.length))throw Error('控制点选择无效');
 return [...new Set(selection)].filter(index=>controls[index].visible).sort((a,b)=>a-b);
}

/** Bulk translation keeps the compact control identity and leaves hidden points untouched. */
export function translateScenarioControls(controls,selection,{x=0,z=0}={}){
 if(!Array.isArray(controls)||!controls.every(point=>finitePosition(point?.position))||!Number.isFinite(x)||!Number.isFinite(z))throw Error('平移坐标无效');
 const selected=new Set(selectedControls(controls,selection));
 const result=controls.map((point,index)=>({...point,position:selected.has(index)?[point.position[0]+x,point.position[1],point.position[2]+z]:[...point.position]}));
 if(result.some(point=>!finitePosition(point.position)))throw Error('平移幅度超出有限范围');return result;
}

function pendingTrajectory(run,name,controls,replacements){
 const pending=applyScenarioActorControls(run,name,controls,{replacements}),{segments}=track(run,name),positions=new Map();
 for(const [index,frame]of pending.frames.entries()){const state=frame.states.find(state=>state.name===name);if(state)positions.set(index,[...state.position]);}
 return {segments,positions};
}

function replacementEdit(run,name,controls,segments,positions){
 if([...positions.values()].some(position=>!finitePosition(position)))throw Error('轨迹编辑产生非有限坐标，请缩小编辑幅度');
 const revision=controls[0].revision;
 return {controls:controls.map(point=>({...point,position:[...positions.get(point.frameIndex)]})),replacements:segments.filter(segment=>segment[0].state.visible).map(segment=>({actor:name,revision,segment:segment[0].segment,startFrameIndex:segment[0].frameIndex,endFrameIndex:segment.at(-1).frameIndex,followSurface:segment.some(sample=>positions.get(sample.frameIndex)[1]!==sample.state.position[1]),positions:segment.map(sample=>[...positions.get(sample.frameIndex)])}))};
}

/** Add a key on an unoccupied real frame nearest the clicked pending path, without replacing existing keys. */
export function insertScenarioActorControl(run,name,controls,segmentId,position,{replacements=[]}={}){
 if(!finitePosition(position))throw Error('新增控制点坐标无效');
 const {segments,positions}=pendingTrajectory(run,name,controls,replacements),samples=segments[segmentId];
 if(!Number.isInteger(segmentId)||!samples||!samples[0].state.visible||samples.length<3)throw Error('请选择至少含三个采样帧的可见连续段');
 if(controls.length>=MAX_CONTROLS)throw Error('轨迹控制点已达 65 点上限');
 const occupied=new Set(controls.map(control=>control.frameIndex)),anchors=controls.filter(control=>control.segment===segmentId).sort((a,b)=>a.time-b.time);
 let chosen=null,hasAvailable=false;
 for(let index=0;index<anchors.length-1;index++){
  const left=anchors[index],right=anchors[index+1],interval=samples.filter(sample=>sample.frameIndex>=left.frameIndex&&sample.frameIndex<=right.frameIndex),available=interval.filter(sample=>!occupied.has(sample.frameIndex));
  if(available.length)hasAvailable=true;
  let closest=null;
  for(let sampleIndex=0;sampleIndex<interval.length-1;sampleIndex++){
   const a=interval[sampleIndex],b=interval[sampleIndex+1],p=positions.get(a.frameIndex),q=positions.get(b.frameIndex),dx=q[0]-p[0],dz=q[2]-p[2],length=dx*dx+dz*dz,u=length?Math.max(0,Math.min(1,((position[0]-p[0])*dx+(position[2]-p[2])*dz)/length)):0,distance=Math.hypot(position[0]-p[0]-u*dx,position[2]-p[2]-u*dz),time=a.time+(b.time-a.time)*u;
   if(!closest||distance<closest.distance)closest={distance,time};
  }
  if(!chosen||closest.distance<chosen.distance||closest.distance===chosen.distance&&!chosen.available.length&&available.length)chosen={...closest,available};
 }
 if(!hasAvailable)throw Error('当前连续段的真实采样帧均已有控制点，无法继续增加');
 if(!chosen.available.length)throw Error('最近轨迹区间的真实采样帧均已有控制点，请在其他区间增加');
 const sample=chosen.available.reduce((best,current)=>Math.abs(current.time-chosen.time)<Math.abs(best.time-chosen.time)?current:best),frameIndex=sample.frameIndex,previousPosition=[...positions.get(frameIndex)],added={...anchors[0],frameIndex,time:sample.time,position:[...position],segment:segmentId,visible:true,mandatory:false},next=[...controls,added].sort((a,b)=>a.frameIndex-b.frameIndex);
 // Freeze the pending samples first, then use normal timed displacement for the new key's local influence.
 const base=replacementEdit(run,name,controls,segments,positions),candidate=applyScenarioActorControls(run,name,next,{replacements:base.replacements});
 for(const [index,frame]of candidate.frames.entries()){const state=frame.states.find(state=>state.name===name);if(state)positions.set(index,[...state.position]);}
 return {...replacementEdit(run,name,next,segments,positions),frameIndex,selectedIndex:next.findIndex(control=>control.frameIndex===frameIndex),previousPosition};
}

/** Remove optional visible keys without deleting replay frames or discontinuity boundaries. */
export function removeScenarioActorControls(run,name,controls,selection,{replacements=[]}={}){
 const {segments,positions}=pendingTrajectory(run,name,controls,replacements),selected=selectedControls(controls,selection);
 if(selection.some(index=>controls[index].mandatory))throw Error('连续段首末及跳变边界控制点必须保留');
 if(!selected.length||selected.length!==new Set(selection).size)throw Error('请选择可删除的可见中间控制点');
 const removed=new Set(selected),retained=controls.filter((control,index)=>!removed.has(index));
 reconnectRemovedControls(segments,positions,retained,selected.map(index=>controls[index].frameIndex));
 return replacementEdit(run,name,retained,segments,positions);
}

/** Smooth actual samples in each selected continuous range, never just the displayed sparse polygon. */
export function smoothScenarioActorControls(run,name,controls,selection,{replacements=[],iterations=2,strength=.5}={}){
 if(!Number.isInteger(iterations)||iterations<1||iterations>8||!Number.isFinite(strength)||strength<=0||strength>1)throw Error('平滑参数无效');
 const {segments,positions}=pendingTrajectory(run,name,controls,replacements),selected=selectedControls(controls,selection),ranges=[];
 for(const index of selected){const previous=ranges.at(-1);if(previous&&index===previous.at(-1)+1&&controls[index].segment===controls[previous[0]].segment)previous.push(index);else ranges.push([index]);}
 let changed=false;
 for(const range of ranges){
  if(range.length<2)continue;const first=controls[range[0]],last=controls[range.at(-1)],samples=segments[first.segment].filter(sample=>sample.frameIndex>=first.frameIndex&&sample.frameIndex<=last.frameIndex);if(samples.length<3)continue;
  for(let iteration=0;iteration<iterations;iteration++){
   const next=samples.map(sample=>[...positions.get(sample.frameIndex)]);
   for(let index=1;index<samples.length-1;index++){
    const before=samples[index-1],current=samples[index],after=samples[index+1],a=positions.get(before.frameIndex),p=positions.get(current.frameIndex),b=positions.get(after.frameIndex),fraction=(current.time-before.time)/(after.time-before.time);
    for(const axis of [0,2])next[index][axis]=p[axis]*(1-strength)+(a[axis]+(b[axis]-a[axis])*fraction)*strength;
   }
   for(const [index,sample]of samples.entries())positions.set(sample.frameIndex,next[index]);
  }
  changed=true;
 }
 if(!changed)throw Error('请选择至少两个相邻控制点，且区间内至少有三个连续可见采样帧');
 return replacementEdit(run,name,controls,segments,positions);
}

/** Replace a visible segment with the drawn planar polyline at the original frame times and heights. */
export function redrawScenarioActorSegment(run,name,controls,segmentId,polyline,{replacements=[],followSurface=false}={}){
 if(!Array.isArray(polyline)||polyline.length<2||polyline.length>65||!polyline.every(finitePosition))throw Error('重绘需要 2 至 65 个有效点');
 const {segments,positions}=pendingTrajectory(run,name,controls,replacements),samples=segments[segmentId];
 if(!Number.isInteger(segmentId)||!samples||!samples[0].state.visible||samples.length<3)throw Error('请选择至少含三个采样帧的可见连续段');
 const path=polyline,distances=[0];
 for(let index=1;index<path.length;index++)distances.push(distances.at(-1)+Math.hypot(path[index][0]-path[index-1][0],path[index][2]-path[index-1][2]));
 const length=distances.at(-1);if(!Number.isFinite(length)||length<=1e-8)throw Error('重绘路径不能全部重合或超出有限范围');
 for(const [sample,point]of [[samples[0],path[0]],[samples.at(-1),path.at(-1)]]){const height=followSurface?point[1]:positions.get(sample.frameIndex)[1];positions.set(sample.frameIndex,[point[0],height,point[2]]);}
 let cursor=0;
 for(let index=1;index<samples.length-1;index++){
  const sample=samples[index],distance=length*(sample.time-samples[0].time)/(samples.at(-1).time-samples[0].time);
  while(cursor<path.length-2&&distances[cursor+1]<distance)cursor++;
  while(cursor<path.length-2&&distances[cursor+1]===distances[cursor])cursor++;
  const a=path[cursor],b=path[cursor+1],fraction=(distance-distances[cursor])/Math.max(1e-12,distances[cursor+1]-distances[cursor]),position=positions.get(sample.frameIndex);
  positions.set(sample.frameIndex,[a[0]+(b[0]-a[0])*fraction,followSurface?a[1]+(b[1]-a[1])*fraction:position[1],a[2]+(b[2]-a[2])*fraction]);
 }
 return replacementEdit(run,name,controls,segments,positions);
}

/** Ground edited continuous segments on the current mesh; leave other actors and source samples intact. */
export function groundScenarioActorTrajectory(run,name,surface,{previous=run,strict=true,maxSurfaceDelta=2}={}){
 if(typeof surface!=='function'||!Number.isFinite(maxSurfaceDelta)||maxSurfaceDelta<0)throw Error('缺少可确认的道路表面，无法贴地');
 const {segments}=track(run,name),edits=new Map(),checks=[];
 for(const segment of segments){
  if(!segment[0].state.visible||!segment.some(sample=>{const original=previous.frames[sample.frameIndex]?.states.find(state=>state.name===name);return !original||sample.state.position.some((value,axis)=>Math.abs(value-original.position[axis])>1e-9);} ))continue;
  const moved=segment.map(sample=>{
   const position=[...sample.state.position],hit=surface(position,{frameIndex:sample.frameIndex,state:sample.state});let status=hit?.status??'unknown';
   if(status==='inside'&&(!Number.isFinite(hit.height)||Math.abs(hit.height-position[1])>maxSurfaceDelta))status='different-level';
   checks.push({frameIndex:sample.frameIndex,status});
   if(status!=='inside')return {...sample,position,state:{...sample.state,position}};
   position[1]=hit.height;return {...sample,position,state:{...sample.state,position,airborne:false,roadId:hit.roadId??sample.state.roadId,surfaceRoads:hit.roadId!==undefined?[String(hit.roadId)]:sample.state.surfaceRoads,surfaceGrounded:true}};
  });
  let distance=segment[0].state.distance??0;
  for(const [index,sample]of moved.entries()){
   const velocity=velocityAt(moved,index),speed=Math.hypot(...velocity),horizontal=Math.hypot(velocity[0],velocity[2]),sign=movementSign(segment[index].state,velocity);
   if(index)distance+=gap(sample.position,moved[index-1].position)*sign;
   if(!Number.isFinite(speed)||!Number.isFinite(distance))throw Error('贴地轨迹超出有效范围');
   sample.state.speed=speed<1e-10?0:speed*sign;sample.state.distance=distance;
   if(horizontal>1e-10)sample.state.heading=angle(Math.atan2(-velocity[2],velocity[0])+(sign<0?Math.PI:0));
   if(sample.state.surfaceGrounded){sample.state.pitch=horizontal>1e-10?Math.atan2(velocity[1]*sign,horizontal):0;sample.state.roll=0;}
   edits.set(sample.frameIndex,sample.state);
  }
 }
 const invalid=checks.filter(check=>check.status!=='inside'),result={...run,frames:run.frames.map((frame,index)=>edits.has(index)?{...frame,states:frame.states.map(state=>state.name===name?edits.get(index):state)}:frame),trajectorySurface:{actor:name,verified:invalid.length===0,checks}};
 if(strict&&invalid.length){const error=Error(`目标轨迹有 ${invalid.length} 个采样点超出当前层路面，请调整红色轨迹后再应用`);error.candidateRun=result;throw error;}
 return result;
}

function trajectorySpeedMetrics(segments){
 let velocityJump=0,peakSpeed=0,peakAcceleration=0;
 for(const segment of segments){
  if(!segment[0].state.visible)continue;
  const edges=segment.slice(1).map((sample,index)=>{const before=segment[index],duration=sample.time-before.time,speed=gap(sample.state.position,before.state.position)/duration;return {speed,duration};});
  for(const [index,edge]of edges.entries()){
   peakSpeed=Math.max(peakSpeed,edge.speed);
   if(index){const change=Math.abs(edge.speed-edges[index-1].speed);velocityJump=Math.max(velocityJump,change);peakAcceleration=Math.max(peakAcceleration,change/((edge.duration+edges[index-1].duration)/2));}
  }
 }
 if(![velocityJump,peakSpeed,peakAcceleration].every(Number.isFinite))throw Error('轨迹时间调整产生非有限速度，请缩小编辑幅度');
 return {velocityJump,peakSpeed,peakAcceleration};
}

const cubicDistance=(u,a,b)=>(u*u*u-2*u*u+u)*a+(-2*u*u*u+3*u*u)+(u*u*u-u*u)*b;
function inverseCubicDistance(distance,a,b){
 let left=0,right=1;for(let i=0;i<56;i++){const middle=(left+right)/2;if(cubicDistance(middle,a,b)<distance)left=middle;else right=middle;}return (left+right)/2;
}

function distanceDerivatives(anchors,startSpeed,endSpeed){
 const slopes=anchors.slice(1).map((point,index)=>(point.distance-anchors[index].distance)/(point.time-anchors[index].time)),result=anchors.map((_,index)=>{
  if(!index)return startSpeed;if(index===anchors.length-1)return endSpeed;
  const before=slopes[index-1],after=slopes[index],left=anchors[index].time-anchors[index-1].time,right=anchors[index+1].time-anchors[index].time;
  if(before<=0||after<=0)return 0;
  const w1=2*right+left,w2=right+2*left;return (w1+w2)/(w1/before+w2/after);
 });
 // A single derivative belongs to both adjacent intervals. Only decrease it when enforcing
 // monotone Bezier ordinates, so the final distance curve is C1 and cannot leave the path.
 for(let index=0;index<slopes.length;index++){
  const sum=result[index]+result[index+1],limit=3*slopes[index];if(sum>limit){const scale=limit/sum;result[index]*=scale;result[index+1]*=scale;}
 }
 return result;
}

/**
 * Retime only this actor on the existing shared clock. Edited spatial samples form a fixed
 * polyline; knots are assigned to distinct real frames and the actor is resampled on it.
 * With an explicit previous run, untouched segments remain untouched. This is a temporal
 * smoothness strategy, not a claim that acceleration or collision constraints are feasible.
 */
export function retimeScenarioActorTrajectory(run,name,options={}){
 const {previous=run,stopDistance=1e-6}=options;
 if(!Number.isFinite(stopDistance)||stopDistance<0||stopDistance>.01)throw Error('停留识别距离必须为 0 至 0.01 米');
 const {segments,samples}=track(run,name),controls=controlsForScenarioActor(run,name),hasReference=Object.hasOwn(options,'previous'),edits=new Map(),mapped=new Map(controls.map(control=>[control.frameIndex,control.frameIndex])),stopWindows=[];
 if(!previous?.frames||previous.frames.length!==run.frames.length||previous.frames.some((frame,index)=>frame.time!==run.frames[index].time))throw Error('时间平滑的参考场景必须使用同一采样时钟');
 let maxQuantizationError=0,maxDesiredTimeShift=0;
 for(const segment of segments){
  if(!segment[0].state.visible)continue;
  const isChanged=!hasReference||segment.some(sample=>{const original=previous.frames[sample.frameIndex]?.states.find(state=>state.name===name);return !original||gap(sample.state.position,original.position)>1e-9;});
  if(!isChanged)continue;
  const stopped=segment.slice(1).map((sample,index)=>gap(sample.state.position,segment[index].state.position)<=stopDistance),spans=[];
  let spanStart=0;
  for(let index=0;index<stopped.length;index++){
   if(!stopped[index])continue;
   if(index>spanStart)spans.push({start:spanStart,end:index,startStopped:spanStart>0,endStopped:true});
   const start=index;while(index+1<stopped.length&&stopped[index+1])index++;
   stopWindows.push({segment:segment[0].segment,startFrameIndex:segment[start].frameIndex,endFrameIndex:segment[index+1].frameIndex,startTime:segment[start].time,endTime:segment[index+1].time});spanStart=index+1;
  }
  if(segment.length-1>spanStart)spans.push({start:spanStart,end:segment.length-1,startStopped:spanStart>0,endStopped:false});
  for(const span of spans){
   const path=segment.slice(span.start,span.end+1);if(path.length<3)continue;
   const distances=[0];for(let index=1;index<path.length;index++)distances.push(distances.at(-1)+gap(path[index].state.position,path[index-1].state.position));
   const length=distances.at(-1),duration=path.at(-1).time-path[0].time,average=length/duration;
   if(!Number.isFinite(average)||average<=0)throw Error('轨迹的移动区间无法分配有效时间');
   const referenceSpeed=sample=>Math.abs(previous.frames[sample.frameIndex]?.states.find(state=>state.name===name)?.speed??sample.state.speed);
   let a=span.startStopped?0:Math.min(3,referenceSpeed(path[0])/average),b=span.endStopped?0:Math.min(3,referenceSpeed(path.at(-1))/average);
   if(a+b>3){const scale=3/(a+b);a*=scale;b*=scale;}
   const pathByFrame=new Map(path.map((sample,index)=>[sample.frameIndex,index])),internal=controls.filter(control=>control.segment===segment[0].segment&&control.frameIndex>path[0].frameIndex&&control.frameIndex<path.at(-1).frameIndex),anchors=[{time:path[0].time,distance:0,index:0}],firstTime=path[0].time;
   let lastIndex=0,movedHere=0,desiredHere=0;
   for(const [index,control]of internal.entries()){
    const sourceIndex=pathByFrame.get(control.frameIndex),distance=distances[sourceIndex],desiredTime=firstTime+duration*inverseCubicDistance(distance/length,a,b),lower=lastIndex+1,upper=path.length-2-(internal.length-index-1);
    if(lower>upper)throw Error('控制点过密，无法分配严格递增的时间；请减少控制点或提高场景采样率');
    let best=lower;for(let candidate=lower+1;candidate<=upper;candidate++)if(Math.abs(path[candidate].time-desiredTime)<Math.abs(path[best].time-desiredTime))best=candidate;
    const quantization=Math.abs(path[best].time-desiredTime),localStep=Math.max(path[best].time-path[best-1].time,path[best+1].time-path[best].time);
    if(quantization>localStep*1.01)throw Error('控制点过密，当前采样时钟无法平滑时间；请减少邻近控制点或提高场景采样率');
    maxQuantizationError=Math.max(maxQuantizationError,quantization);desiredHere=Math.max(desiredHere,Math.abs(desiredTime-control.time));maxDesiredTimeShift=Math.max(maxDesiredTimeShift,Math.abs(desiredTime-control.time));
    mapped.set(control.frameIndex,path[best].frameIndex);if(path[best].frameIndex!==control.frameIndex)movedHere++;
    anchors.push({time:path[best].time,distance,index:best});lastIndex=best;
   }
   anchors.push({time:path.at(-1).time,distance:length,index:path.length-1});
   // If every replay frame is a key, preserving every coordinate fixes every timestamp.
   // Refuse that conflict instead of displaying adjusted seconds with unchanged replay.
   const minStep=Math.min(...path.slice(1).map((sample,index)=>sample.time-path[index].time));
   if(internal.length===path.length-2&&!movedHere&&desiredHere>minStep*.25)throw Error('当前每帧均为控制点，无法在保留坐标的同时平滑时间；请减少控制点或提高场景采样率');
   const derivatives=distanceDerivatives(anchors,a*average,b*average);let interval=0,cursor=0;
   for(const [index,sample]of path.entries()){
    while(interval<anchors.length-2&&sample.time>anchors[interval+1].time)interval++;
    const left=anchors[interval],right=anchors[interval+1],dt=right.time-left.time,u=(sample.time-left.time)/dt,u2=u*u,u3=u2*u;
    const travelled=Math.max(left.distance,Math.min(right.distance,(2*u3-3*u2+1)*left.distance+(u3-2*u2+u)*dt*derivatives[interval]+(-2*u3+3*u2)*right.distance+(u3-u2)*dt*derivatives[interval+1]));
    while(cursor<path.length-2&&distances[cursor+1]<travelled)cursor++;
    const ratio=(travelled-distances[cursor])/(distances[cursor+1]-distances[cursor]),from=path[cursor].state.position,to=path[cursor+1].state.position;
    let position=from.map((value,axis)=>value+(to[axis]-value)*ratio);
    const anchor=anchors.find(point=>point.index===index);
    if(anchor){const sourceIndex=distances.findIndex(distance=>distance===anchor.distance);position=[...path[sourceIndex].state.position];}
    if(!finitePosition(position))throw Error('轨迹时间调整产生非有限坐标，请缩小编辑幅度');
    edits.set(sample.frameIndex,{...sample.state,position,retimeReference:path[cursor].state});
   }
  }
 }
 let changedSamples=0;
 for(const segment of segments){
  if(!segment.some(sample=>edits.has(sample.frameIndex)))continue;
  const moved=segment.map(sample=>({...sample,position:edits.get(sample.frameIndex)?.position??sample.state.position}));let distance=segment[0].state.distance??0;
  for(const [index,sample]of moved.entries()){
   const source=edits.get(sample.frameIndex),state=source??{...sample.state},reference=source?.retimeReference??sample.state,velocity=velocityAt(moved,index),sign=movementSign(reference,velocity),horizontal=Math.hypot(velocity[0],velocity[2]),speed=Math.hypot(...velocity);
   if(index)distance+=gap(sample.position,moved[index-1].position)*sign;
   if(!Number.isFinite(speed)||!Number.isFinite(distance))throw Error('轨迹时间调整产生非有限运动状态');
   delete state.retimeReference;state.speed=speed<1e-10?0:sign*speed;state.distance=distance;
   if(horizontal>1e-10)state.heading=angle(Math.atan2(-velocity[2],velocity[0])+(sign<0?Math.PI:0));
   if(state.surfaceGrounded)state.pitch=horizontal>1e-10?Math.atan2(velocity[1]*sign,horizontal):0;
   if(gap(state.position,sample.state.position)>1e-10)changedSamples++;
   edits.set(sample.frameIndex,state);
  }
 }
 const result={...run,frames:run.frames.map((frame,index)=>edits.has(index)?{...frame,states:frame.states.map(state=>state.name===name?edits.get(index):state)}:frame)},controlTimes=controls.map(control=>{const frameIndex=mapped.get(control.frameIndex);return {previousFrameIndex:control.frameIndex,frameIndex,previousTime:control.time,time:run.frames[frameIndex].time};});
 const saved=controlTimes.map(control=>control.frameIndex).sort((a,b)=>a-b);if(new Set(saved).size!==saved.length)throw Error('时间调整后的控制点发生重合，请减少控制点');
 const before=trajectorySpeedMetrics(segments),after=trajectorySpeedMetrics(track(result,name).segments),worsens=['velocityJump','peakAcceleration'].some(key=>after[key]>before[key]+1e-6*Math.max(1,before[key]));
 // A time warp is optional. A heavily constrained or already smooth edit can be better on
 // its existing clock; keep that edited geometry exactly instead of forcing a worse warp.
 if(worsens)return {...run,trajectoryRetiming:{...run.trajectoryRetiming,[name]:{strategy:'monotone-arclength-v1',applied:false,reason:'non-improving',proposed:after,changedSamples:0,movedControls:0,maxTimeShift:0,maxDesiredTimeShift,maxQuantizationError:0,controlTimes:controls.map(control=>({previousFrameIndex:control.frameIndex,frameIndex:control.frameIndex,previousTime:control.time,time:control.time})),stopWindows,before,after:before}}};
 result.trajectoryControlFrames={...run.trajectoryControlFrames,[name]:saved};
 result.trajectoryRetiming={...run.trajectoryRetiming,[name]:{strategy:'monotone-arclength-v1',applied:true,changedSamples,movedControls:controlTimes.filter(control=>control.frameIndex!==control.previousFrameIndex).length,maxTimeShift:Math.max(0,...controlTimes.map(control=>Math.abs(control.time-control.previousTime))),maxDesiredTimeShift,maxQuantizationError,controlTimes,stopWindows,before,after}};
 return result;
}
