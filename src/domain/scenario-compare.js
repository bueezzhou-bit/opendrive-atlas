import {sampleScenario} from './scenario-adapt.js';

export function largestReplayDifference(original,revision,{sameMap=false}={}){
 if(!sameMap||!original?.frames?.length||!revision?.frames?.length)return null;
 const start=Math.max(original.frames[0].time,revision.frames[0].time),end=Math.min(original.frames.at(-1).time,revision.frames.at(-1).time);
 if(end<start)return null;
 const count=Math.min(2000,Math.max(1,Math.ceil((end-start)/.05)));
 let best=null;
 for(let i=0;i<=count;i++){
  const time=start+(end-start)*i/count,other=new Map(sampleScenario(revision,time).map(state=>[state.name,state]));
  for(const actor of sampleScenario(original,time)){
   const match=other.get(actor.name);
   if(!match||actor.visible===false||match.visible===false||!actor.position?.every(Number.isFinite)||!match.position?.every(Number.isFinite))continue;
   const distance=Math.hypot(...actor.position.map((value,index)=>value-match.position[index]));
   if(!best||distance>best.distance)best={actor:actor.name,time,distance};
  }
 }
 return best;
}
