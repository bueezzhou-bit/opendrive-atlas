import {sampleSignalTiming,sampleSignalColor,sourceSignalStartTime} from './scenario-signal-timing.js';
import {signalProgramColor} from './scenario-signals.js';
export function routeSignalBindings(route,run=null,overrides={}){
 const sourceSignals=run?.signalProgram?.signals?.filter(s=>s.controlled)??[],bindings=[];
 for(const head of route.signalHeads??[]){let best=null;for(let i=1;i<route.dense.length;i++){const a=route.dense[i-1],b=route.dense[i],dx=b.position[0]-a.position[0],dz=b.position[2]-a.position[2],vv=dx*dx+dz*dz;if(vv<1e-8)continue;const t=Math.max(0,Math.min(1,((head.position[0]-a.position[0])*dx+(head.position[2]-a.position[2])*dz)/vv)),gap=Math.hypot(head.position[0]-a.position[0]-dx*t,head.position[2]-a.position[2]-dz*t),heading=Math.atan2(-dz,dx);if(!best||gap<best.gap)best={gap,heading,distance:a.distance+(b.distance-a.distance)*t};}
  if(!best||best.gap>20||Math.cos(head.heading-best.heading)>-.3)continue;
  const key=JSON.stringify([head.roadId,head.id]),exact=sourceSignals.find(s=>s.id===head.id);let source=exact?'signal:'+exact.id:run?'manual':'green';if(Object.hasOwn(overrides,key))source=overrides[key];bindings.push({...head,key,source,distance:best.distance,automatic:exact?'exact-id':'unbound'});
 }
 return bindings.sort((a,b)=>a.distance-b.distance);
}
export function boundSignalStates(run,frame,bindings,time=frame?.time??0){return bindings.flatMap(head=>{
 if(head.source==='manual')return [];
 if(head.source==='timing'){const timing=run?.signalTimings?.[head.key];return timing?[{...head,...sampleSignalTiming(timing,time)}]:[];}
 let color={red:false,yellow:false,green:head.source==='green'};
 if(head.source.startsWith('signal:')){const id=head.source.slice(7),state=frame?.signals?.[id];color=sampleSignalColor(signalProgramColor(run?.signalProgram,id,state),time,{start:sourceSignalStartTime(run,frame,id)});}
 // Legacy controller-only choices cannot identify one lamp in a multi-head phase.
 return [{...head,...color}];
});}
