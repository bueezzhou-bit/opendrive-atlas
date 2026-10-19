/** Deterministic verge planting; offsets are metres from the road-side anchor. */
export function vegetationLayout(kind,seed,treeHeight=6){
 const n=Math.abs(seed)%1;
 const rows=kind==='park'?5:kind==='traditional'?3:kind==='rural'?4:1;
 return Array.from({length:rows},(_,i)=>{
  const shrub=i%2===1;
  const variant=shrub?(i===3?3:n>.5?2:1):0;
  return {outward:5+i*6,along:i?(n-.5)*14+(i%2?5:-5):0,
   height:variant===3?.25+n*.2:variant===2?.6+n*.35:shrub?1.1+n*1.2:treeHeight*(.8+n*.4),variant,rotation:n*Math.PI*2+i};
 });
}
