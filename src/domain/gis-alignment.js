const finitePoint=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
export function transformPoint(p,t){const c=Math.cos(t.angle),s=Math.sin(t.angle);return [c*p[0]-s*p[1]+t.x,s*p[0]+c*p[1]+t.y,p[2]+t.z];}
export function alignmentResiduals(pairs,t){if(!pairs.length)return {rms:0,max:0,verticalRms:0,errors:[]};const errors=pairs.map(({source,target})=>{const p=transformPoint(source,t);return {horizontal:Math.hypot(p[0]-target[0],p[1]-target[1]),vertical:p[2]-target[2]};});return {rms:Math.sqrt(errors.reduce((s,e)=>s+e.horizontal**2,0)/errors.length),max:Math.max(...errors.map(e=>e.horizontal)),verticalRms:Math.sqrt(errors.reduce((s,e)=>s+e.vertical**2,0)/errors.length),errors};}
/** Rigid, metre-preserving control-point fit; no scale or implicit vertical datum conversion. */
export function solveAlignment(pairs,{rotation=true,height=false}={}){
 if(!Array.isArray(pairs)||pairs.length<1||pairs.length>20||pairs.some(p=>!finitePoint(p.source)||!finitePoint(p.target)))throw Error('需要 1–20 对有效控制点');
 const mean=key=>[0,1,2].map(k=>pairs.reduce((v,p)=>v+p[key][k],0)/pairs.length),a=mean('source'),b=mean('target');let angle=0;
 if(rotation){if(pairs.length<2)throw Error('旋转配准至少需要两对控制点；一对点请选择仅平移');let dot=0,cross=0,spread=0;for(const p of pairs){const x=p.source[0]-a[0],y=p.source[1]-a[1],u=p.target[0]-b[0],v=p.target[1]-b[1];dot+=x*u+y*v;cross+=x*v-y*u;spread+=x*x+y*y;}if(spread<.01||Math.hypot(dot,cross)<.01)throw Error('控制点重合或分布退化，请重新选点');angle=Math.atan2(cross,dot);}
 const c=Math.cos(angle),s=Math.sin(angle),transform={x:b[0]-c*a[0]+s*a[1],y:b[1]-s*a[0]-c*a[1],z:height?b[2]-a[2]:0,angle};return {...transform,...alignmentResiduals(pairs,transform)};
}
