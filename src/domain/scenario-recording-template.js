import {exportAdaptedScenario} from './scenario-export.js';
import {inspectScenario} from './scenario-import.js';

export function recordingActorChoices(run,{ego='Ego'}={}){
 const distances=new Map((run.entities??[]).filter(e=>!e.referenceOnly).map(e=>[e.name,Infinity]));
 for(const frame of run.frames??[]){
  const center=frame.states.find(s=>s.name===ego);if(!center)continue;
  for(const state of frame.states)if(distances.has(state.name))distances.set(state.name,Math.min(distances.get(state.name),Math.hypot(state.position[0]-center.position[0],state.position[2]-center.position[2])));
 }
 return [...distances].map(([name,distance])=>({name,distance})).sort((a,b)=>a.name===ego?-1:b.name===ego?1:a.distance-b.distance||a.name.localeCompare(b.name));
}

/** Freeze an explicitly selected recording subset, including each actor's appearance/disappearance. */
export function recordingTemplate(run,{names,ego='Ego',mapName,sourceId,recordingFile}={}){
 if(!Array.isArray(names)||!names.length||names.length>64||new Set(names).size!==names.length||!names.includes(ego))throw Error('请选择主车及最多 64 个不重复的参与者');
 const entities=names.map(name=>run.entities?.find(e=>e.name===name&&!e.referenceOnly));
 if(entities.some(e=>!e))throw Error('所选参与者不存在于实录');
 if(!mapName||!run.frames?.length||!Number.isFinite(run.duration)||run.duration<=0)throw Error('实录或来源地图无效');
 const first=new Map(),previous=new Map(),selected=new Set(names);
 for(const frame of run.frames)for(const state of frame.states)if(selected.has(state.name)&&!first.has(state.name))first.set(state.name,state);
 if(names.some(name=>!first.has(name)))throw Error('所选参与者没有实录轨迹');
 let lastTime=-Infinity;
 const frames=run.frames.map(frame=>{
  if(!Number.isFinite(frame.time)||frame.time<=lastTime)throw Error('实录时间需要严格递增');lastTime=frame.time;
  const states=new Map(frame.states.filter(s=>selected.has(s.name)).map(s=>[s.name,s]));
  return {...frame,time:frame.time,states:names.map(name=>{
   const actual=states.get(name),pose=actual??previous.get(name)??first.get(name);
   if(!Array.isArray(pose.position)||pose.position.length!==3||!pose.position.every(Number.isFinite)||!Number.isFinite(pose.heading))throw Error('实录含无效坐标');
   const value={...pose,visible:Boolean(actual&&actual.visible!==false),jump:Boolean(actual&&(actual.jump||previous.has(name)&&previous.get(name).visible===false)),speed:actual?.speed??0};
   previous.set(name,value);return value;
  })};
 });
 const snapshot={...run,entities,frames,adaptation:{mode:'controller-recording-snapshot'}};
 const xml=exportAdaptedScenario(snapshot,mapName);
 if(new TextEncoder().encode(xml).length>8*1024*1024)throw Error('轨迹副本超过 8 MiB，请减少参与者');
 inspectScenario(xml);
 return {xml,run:snapshot,provenance:{kind:'controller-recording-snapshot',sourceId,recordingFile,selectedActors:[...names],totalActors:run.entities.filter(e=>!e.referenceOnly).length,duration:run.duration,liveController:false}};
}
