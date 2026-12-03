/** Start a new fixed reference at the retained window, without inventing earlier motion. */
export function rebaseReferenceWindow(original){
 const start=original.frames?.[0]?.time??0;if(!(start>1e-7))return {run:original,offset:0};
 const run=structuredClone(original);for(const frame of run.frames)frame.time-=start;
 run.duration=run.frames.at(-1).time;
 if(run.replayInputs){
  const inputs=run.replayInputs,previous=(inputs.environmentEvents??[]).filter(e=>e.time<=start).sort((a,b)=>a.time-b.time).at(-1);
  if(previous)inputs.environmentInit=[previous.xml];
  inputs.environmentEvents=(inputs.environmentEvents??[]).filter(e=>e.time>start).map(e=>({...e,time:e.time-start}));
  inputs.stateEvents=(inputs.stateEvents??[]).filter(e=>e.time>start).map(e=>({...e,time:e.time-start}));
  const prior=new Map(),future=[];
  for(const event of inputs.lightEvents??[]){if(event.time<=start)prior.set(event.actor+':'+event.type,{...event,time:0});else future.push({...event,time:event.time-start});}
  inputs.lightEvents=[...prior.values(),...future];
 }
 for(const event of run.executionEvidence?.elements??[])if(Number.isFinite(event.time))event.time-=start;
 return {run,offset:start,scope:'New fixed reference begins at the first retained native frame; earlier motion is neither reconstructed nor claimed as executed'};
}
