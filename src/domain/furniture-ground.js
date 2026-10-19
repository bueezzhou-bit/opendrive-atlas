/** Find the owning road's rendered surface. Never snap to another deck at a junction. */
export function createSurfaceSampler(positions,cellSize=20) {
  const cells=new Map();
  for(let i=0;i<positions.length;i+=9){
    const x=[positions[i],positions[i+3],positions[i+6]],z=[positions[i+2],positions[i+5],positions[i+8]];
    for(let a=Math.floor(Math.min(...x)/cellSize);a<=Math.floor(Math.max(...x)/cellSize);a++)for(let b=Math.floor(Math.min(...z)/cellSize);b<=Math.floor(Math.max(...z)/cellSize);b++){
      const key=a+','+b;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(i);
    }
  }
  return (x,z)=>{
    const triangles=cells.get(Math.floor(x/cellSize)+','+Math.floor(z/cellSize))??[];
    for(const i of triangles){
      const ax=positions[i],az=positions[i+2],bx=positions[i+3],bz=positions[i+5],cx=positions[i+6],cz=positions[i+8];
      const d=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);if(Math.abs(d)<1e-12)continue;
      const a=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/d,b=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/d,c=1-a-b;
      if(Math.min(a,b,c)>=-1e-7)return a*positions[i+1]+b*positions[i+4]+c*positions[i+7];
    }
    return null;
  };
}

/** A bounded nearest reference-line search provides a roadside extension, not a global snap. */
export function nearestReference(x,z,reference){
  let best=null;
  for(let i=0;i<reference.length-1;i++){
    const a=reference[i],b=reference[i+1],dx=b.p[0]-a.p[0],dz=b.p[2]-a.p[2],length=dx*dx+dz*dz;
    const raw=length?((x-a.p[0])*dx+(z-a.p[2])*dz)/length:0,f=Math.max(0,Math.min(1,raw));
    const distance=Math.hypot(x-a.p[0]-f*dx,z-a.p[2]-f*dz);
    if(!best||distance<best.distance)best={s:a.s+(b.s-a.s)*f,distance,outside:(i===0&&raw<0)||(i===reference.length-2&&raw>1)};
  }
  return best;
}
