const clamp=(value,lo,hi)=>Math.max(lo,Math.min(hi,value));
const smooth=(value,lo,hi)=>{const t=clamp((value-lo)/(hi-lo),0,1);return t*t*(3-2*t);};

/** Managed clips use typical display cadence (Walk 1.2 s at 1.3 m/s, Run 0.8 s at 3.2 m/s).
 * Visual gait only. Integrate clip clocks so changing speed never seeks to elapsed * speed. */
export function createActorLocomotion(kind){
 let phase={idle:0,walk:0,run:0,ride:0},weights={idle:1,walk:0,run:0,ride:0},initialized=false;
 return {step(speed,dt,{reset=false}={}){
  if(reset){phase={idle:0,walk:0,run:0,ride:0};initialized=false;}
  const velocity=Number.isFinite(speed)?Math.abs(speed):0,seconds=Number.isFinite(dt)?clamp(dt,0,.5):0,moving=smooth(velocity,.04,.28),running=smooth(velocity,1.8,2.8),pedestrian=kind==='pedestrian',cycling=kind==='bicycle';
  const target=pedestrian?{idle:1-moving,walk:moving*(1-running),run:moving*running,ride:0}:{idle:cycling?0:1,walk:0,run:0,ride:cycling?1:0};
  const blend=initialized?1-Math.exp(-seconds*9):1;for(const key of Object.keys(weights))weights[key]+=(target[key]-weights[key])*blend;initialized=true;
  if(seconds>0){phase.idle+=seconds;phase.walk+=seconds*(velocity>.04?clamp(velocity/1.3,.15,1.8):0);phase.run+=seconds*(velocity>.04?clamp(velocity/3.2,.3,2):0);phase.ride+=seconds*(velocity>.08?clamp(velocity/(2*Math.PI*.34*2.2),0,2):0);}
  return {speed:velocity,phase:{...phase},weights:{...weights},gait:pedestrian?(velocity<.15?'idle':running>.5?'run':'walk'):cycling?'ride':'idle'};
 },reset(){phase={idle:0,walk:0,run:0,ride:0};weights={idle:1,walk:0,run:0,ride:0};initialized=false;}};
}
