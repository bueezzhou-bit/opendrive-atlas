import {quantizeGeneralizationValue} from './scenario-sampling-grid.js';

export function automaticRandom(seed){let state=2166136261;for(const c of String(seed))state=Math.imul(state^c.charCodeAt(0),16777619);return ()=>{state+=0x6d2b79f5;let t=state;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}

/** LHS is guaranteed for the raw unit-cube pool, not for a filtered/quantized subset. */
export function latinHypercubeProposals(dimensions,count,seed){
 const random=automaticRandom(seed),unit=Array.from({length:count},()=>({}));
 for(const d of dimensions){const bins=Array.from({length:count},(_,i)=>i);for(let i=count-1;i>0;i--){const j=Math.floor(random()*(i+1));[bins[i],bins[j]]=[bins[j],bins[i]];}for(let i=0;i<count;i++)unit[i][d.id]=(bins[i]+random())/count;}
 return {unit,values:unit.map(row=>mapUnitPoint(row,dimensions))};
}

function mapUnitPoint(row,dimensions){
 return Object.fromEntries(dimensions.map(d=>{
  const u=row[d.id],value=d.integer?Math.min(d.max,Math.floor(d.min+u*(d.max-d.min+1))):d.min+u*(d.max-d.min);
  return [d.id,quantizeGeneralizationValue(value,d)];
 }));
}

const primes=[2,3,5,7,11,13,17,19,23,29,31,37];
function radicalInverse(index,base){
 let factor=1,result=0;
 while(index>0){factor/=base;result+=(index%base)*factor;index=Math.floor(index/base);}
 return result;
}

/** Shifted Halton proposals share a stable shift for a task and use its persisted cursor. */
export function haltonProposals(dimensions,count,seed,cursor=0){
 const random=automaticRandom(seed+':halton'),shifts=dimensions.map(()=>random());
 return Array.from({length:count},(_,i)=>{
  const row=Object.fromEntries(dimensions.map((d,j)=>[d.id,(radicalInverse(cursor+i+1,primes[j])+shifts[j])%1]));
  return mapUnitPoint(row,dimensions);
 });
}
