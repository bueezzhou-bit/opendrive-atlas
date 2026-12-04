import {signalProgramColor} from './scenario-signals.js';
const keys=['red','yellow','green'];
export const signalTimingStates=['red','yellow','green','off','red-flash','yellow-flash','green-flash'];
const off=()=>({red:false,yellow:false,green:false});
const sourceStarts=new WeakMap();
export function normalizeSignalTiming(value){
 if(!value||!Array.isArray(value.phases)||!value.phases.length||value.phases.length>32)throw Error('请配置 1–32 个信号相位');
 const delay=Number(value.delay??0);if(!Number.isFinite(delay)||delay<0||delay>180)throw Error('起始延迟需在 0–180 秒之间');
 const phases=value.phases.map(p=>{const duration=Number(p.duration),period=Number(p.period??1);if(!signalTimingStates.includes(p.state))throw Error('信号相位灯态无效');if(!Number.isFinite(duration)||duration<.05||duration>180)throw Error('相位时长需在 0.05–180 秒之间');if(!Number.isFinite(period)||period<.1||period>60)throw Error('闪烁周期需在 0.1–60 秒之间');return {state:p.state,duration,period};});
 return {delay,phases};
}
/** All blinking is evaluated against the scene clock, never wall-clock time. */
export function sampleSignalColor(color,time=0,{period=1,start=0}={}){
 if(!color)return off();const on=(((Math.max(0,time-start)+1e-9)/period)%1)<.5;return Object.fromEntries(keys.map(k=>[k,color[k]===true&&(!color.flashing?.includes(k)||on)]));
}
export function sampleSignalTiming(timing,time){
 const local=time-timing.delay;if(local<0)return off();const cycle=timing.phases.reduce((sum,p)=>sum+p.duration,0);if(!Number.isFinite(local)||!Number.isFinite(cycle)||cycle<=0||!timing.phases.length)throw Error('信号时序数据无效');let at=((local%cycle)+cycle)%cycle;
 for(const p of timing.phases){if(at<p.duration-1e-8){const key=p.state.split('-')[0],color={...off(),...(keys.includes(key)?{[key]:true}:{})};if(p.state.endsWith('-flash'))color.flashing=[key];return sampleSignalColor(color,at,{period:p.period});}at-=p.duration;}
 return sampleSignalTiming(timing,timing.delay);
}
export function sourceSignalStartTime(run,frame,id){
 const frames=run?.frames;if(!frames)return frame?.time??0;let cache=sourceStarts.get(frames);if(!cache){cache={indices:new WeakMap(frames.map((f,i)=>[f,i])),signals:new Map()};sourceStarts.set(frames,cache);}const index=frame&&cache.indices.get(frame);if(index===undefined)return frame?.time??0;
 if(!cache.signals.has(id)){let previous,start=0;cache.signals.set(id,frames.map((f,i)=>{const state=f.signals?.[id];if(!i||state!==previous)start=f.time;previous=state;return start;}));}return cache.signals.get(id)[index];
}
/** Exact manual phase/flash edges plus native sampled changes for deterministic replay. */
export function signalReplayTimes(run,bindings){
 const duration=run.duration,times=new Set([0,duration]);for(const f of run.frames)times.add(f.time);
 const add=t=>{if(t>=0&&t<=duration)times.add(Math.round(t*1e8)/1e8);if(times.size>100000)throw Error('信号时序事件过多，请减少闪烁频率或场景时长');};
 for(const head of bindings){if(head.source==='timing'&&run.signalTimings?.[head.key]){const timing=normalizeSignalTiming(run.signalTimings[head.key]),cycle=timing.phases.reduce((s,p)=>s+p.duration,0);for(let base=timing.delay;base<=duration;base+=cycle){let at=base;for(const p of timing.phases){add(at);if(p.state.endsWith('-flash'))for(let delta=p.period/2;delta<p.duration-1e-8&&at+delta<=duration;delta+=p.period/2)add(at+delta);at+=p.duration;add(at);}}}
  else if(head.source.startsWith('signal:')){const id=head.source.slice(7);let previous;for(const [index,frame] of run.frames.entries()){const state=frame.signals?.[id];if(state===previous)continue;previous=state;if(!signalProgramColor(run.signalProgram,id,state)?.flashing?.length)continue;let end=duration;for(let next=index+1;next<run.frames.length;next++)if(run.frames[next].signals?.[id]!==state){end=run.frames[next].time;break;}for(let t=frame.time+.5;t<end-1e-8;t+=.5)add(t);}}
 }
 return [...times].sort((a,b)=>a-b);
}
export function signalPhaseRemaining(timing,time){
 const elapsed=time-timing.delay;
 if(!Number.isFinite(elapsed)||elapsed<0)return null;
 const cycle=timing.phases.reduce((sum,phase)=>sum+phase.duration,0);
 if(!(cycle>0))return null;
 let local=elapsed%cycle;
 for(const phase of timing.phases){
  if(local<phase.duration-1e-8)return phase.state==='off'?null:phase.duration-local;
  local-=phase.duration;
 }
 return timing.phases[0].state==='off'?null:timing.phases[0].duration;
}
