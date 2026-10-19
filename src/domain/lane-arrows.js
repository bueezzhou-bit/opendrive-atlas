/** Chevrons share the centerline batch, with no per-lane scene objects. */
export function laneArrowDirections(rule,lane){
 if(!lane.id||!['driving','entry','exit','onRamp','offRamp','connectingRamp','biking','bidirectional'].includes(lane.type))return [];
 const normal=(rule==='LHT'?1:-1)*Math.sign(lane.id);
 if(lane.direction==='both'||lane.type==='bidirectional')return [normal,-normal];
 if(lane.direction&& !['standard','reversed'].includes(lane.direction))return [];
 return [normal*(lane.direction==='reversed'?-1:1)];
}
export function appendLaneArrow(lines,p,q,t,direction,width=3.5){
 const span=Math.hypot(...q.map((v,i)=>v-p[i]));if(span<1e-6||width<.4)return;
 const forward=p.map((v,i)=>(q[i]-v)/span*direction),side=[-forward[2],0,forward[0]],size=Math.min(1.2,width*.38),center=p.map((v,i)=>v+(q[i]-v)*t);
 const tip=center.map((v,i)=>v+forward[i]*size*.45),base=center.map((v,i)=>v-forward[i]*size*.55);
 for(const sign of [-1,1])lines.push(...base.map((v,i)=>v+sign*side[i]*size*.4),...tip);
}
