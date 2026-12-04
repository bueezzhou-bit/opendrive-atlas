import {signalProgramColor} from '../domain/scenario-signals.js';
const keys=['red','yellow','green'];
const names={red:'红灯',yellow:'黄灯',green:'绿灯'};

/** Compress executed source states only; missing/unknown states are never called off. */
export function sourceSignalTimeline(run,id){
 const end=Number(run?.duration);if(!Number.isFinite(end)||end<=0)return [];
 const frames=(run.frames??[]).filter(f=>Number.isFinite(f.time)&&f.time>=0&&f.time<=end).slice().sort((a,b)=>a.time-b.time),changes=[];
 let previous=Symbol('unset');
 for(const frame of frames){const state=frame.signals?.[id];if(state===previous)continue;previous=state;
  if(changes.at(-1)?.start===frame.time)changes.pop();changes.push({start:frame.time,state});
 }
 if(!changes.length||changes[0].start>0)changes.unshift({start:0,state:undefined});
 return changes.map((change,index)=>{const color=signalProgramColor(run.signalProgram,id,change.state),colors=color?keys.filter(k=>color[k]===true):[],flashing=color?colors.filter(k=>color.flashing?.includes(k)):[],unknown=!color;
  return {start:change.start,duration:(changes[index+1]?.start??end)-change.start,colors,flashing,unknown,state:change.state,
   label:unknown?(change.state===undefined?'未记录':`未识别：${change.state}`):colors.length?colors.map(k=>names[k]+(flashing.includes(k)?'闪烁':'')).join(' + '):'全灭',period:flashing.length?1:null};
 }).filter(phase=>phase.duration>1e-8);
}

/** Relative spans stay measurable while an unfinished form contains invalid numbers. */
export function signalTimelineSpans(phases){
 let start=0;const values=phases.map(p=>{const duration=Number(p.duration),span={start,duration:Number.isFinite(duration)&&duration>0?duration:0};start+=span.duration;return span;});
 return values.map(span=>({...span,fraction:start?span.duration/start:1/Math.max(1,values.length)}));
}

/** Summaries preview the pending transaction without changing its committed source. */
export function signalSummaryTimeline(run,head,pendingTiming=null){
 const timing=pendingTiming??(head.source==='timing'?run?.signalTimings?.[head.key]:null);
 if(timing){const phases=timing.phases.map(phase=>({...phase}));if(Number(timing.delay)>0)phases.unshift({state:'off',duration:Number(timing.delay),period:1,delay:true});return {kind:pendingTiming?'draft':'timing',label:pendingTiming?'待应用':'周期',source:false,phases};}
 if(head.source?.startsWith('signal:'))return {kind:'source',label:'源',source:true,phases:sourceSignalTimeline(run,head.source.slice(7))};
 if(['green','off'].includes(head.source))return {kind:'fixed',label:'固定',source:false,phases:[{state:head.source,duration:Number(run?.duration)||0,period:1}]};
 return {kind:'manual',label:'未关联',source:false,phases:[]};
}

export function sourceMapSignalBindings(run,signals,choices={}){
 const controlled=new Set(run?.signalProgram?.signals?.filter(signal=>signal.controlled).map(signal=>String(signal.id)));
 const heads=Map.groupBy(signals,signal=>String(signal.id));
 return [...controlled].flatMap(id=>{
  const candidates=heads.get(id);
  if(candidates?.length!==1)return [];
  const [head]=candidates;
  if(head.atlasCountdownDevice||head.atlasTrafficFace==='countdown')return [];
  const key=JSON.stringify([head.roadId,id]);
  return [{...head,id,key,source:choices[key]??'signal:'+id,automatic:'exact-id'}];
 });
}
