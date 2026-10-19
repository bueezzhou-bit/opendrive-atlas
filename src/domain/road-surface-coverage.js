/** A display boundary check against rendered road triangles, never a nearest-road snap. */
export function createRoadSurfaceCoverage(parts,{cellSize=24,heightTolerance=2}={}){
 if(!Number.isFinite(cellSize)||cellSize<=0||!Number.isFinite(heightTolerance)||heightTolerance<0)throw Error('Invalid road coverage options');
 const entries=[],cells=new Map(),large=[];
 const cell=(x,z)=>Math.floor(x/cellSize)+','+Math.floor(z/cellSize);
 for(const part of parts){
  const positions=part.positions;if(!positions?.length||positions.length%9)continue;
  const bounds=part.bounds?[...part.bounds]:[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
  if(!part.bounds)for(let i=0;i<positions.length;i+=3)for(let axis=0;axis<3;axis++){bounds[axis]=Math.min(bounds[axis],positions[i+axis]);bounds[axis+3]=Math.max(bounds[axis+3],positions[i+axis]);}
  if(bounds.length!==6||!bounds.every(Number.isFinite))continue;
  const entry={positions,bounds,roadId:part.roadId,index:null,largeTriangles:[]},id=entries.push(entry)-1;
  const loX=Math.floor(bounds[0]/cellSize),hiX=Math.floor(bounds[3]/cellSize),loZ=Math.floor(bounds[2]/cellSize),hiZ=Math.floor(bounds[5]/cellSize);
  if((hiX-loX+1)*(hiZ-loZ+1)>4096){large.push(id);continue;}
  for(let x=loX;x<=hiX;x++)for(let z=loZ;z<=hiZ;z++){const key=x+','+z;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(id);}
 }
 function triangleIndex(entry){
  if(entry.index)return entry.index;const index=new Map(),p=entry.positions;
  for(let i=0;i<p.length;i+=9){const loX=Math.floor(Math.min(p[i],p[i+3],p[i+6])/cellSize),hiX=Math.floor(Math.max(p[i],p[i+3],p[i+6])/cellSize),loZ=Math.floor(Math.min(p[i+2],p[i+5],p[i+8])/cellSize),hiZ=Math.floor(Math.max(p[i+2],p[i+5],p[i+8])/cellSize);
   if((hiX-loX+1)*(hiZ-loZ+1)>256){entry.largeTriangles.push(i);continue;}
   for(let x=loX;x<=hiX;x++)for(let z=loZ;z<=hiZ;z++){const key=x+','+z;if(!index.has(key))index.set(key,[]);index.get(key).push(i);}
  }
  entry.index=index;return index;
 }
 return position=>{
  if(!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite)||!entries.length)return {status:'unknown'};
  const [x,y,z]=position,key=cell(x,z),ids=[...(cells.get(key)??[]),...large];let closest=null;
  for(const id of ids){const entry=entries[id],b=entry.bounds;if(x<b[0]-1e-5||x>b[3]+1e-5||z<b[2]-1e-5||z>b[5]+1e-5)continue;const p=entry.positions,index=triangleIndex(entry);
   for(const i of [...(index.get(key)??[]),...entry.largeTriangles]){
    const ax=p[i],az=p[i+2],bx=p[i+3],bz=p[i+5],cx=p[i+6],cz=p[i+8],den=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);if(Math.abs(den)<1e-12)continue;
    const a=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/den,d=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/den,c=1-a-d;if(Math.min(a,d,c)<-1e-6)continue;
    const height=a*p[i+1]+d*p[i+4]+c*p[i+7],gap=Math.abs(y-height);if(!closest||gap<closest.heightGap)closest={roadId:entry.roadId,height,heightGap:gap};
   }
  }
  return closest?{status:closest.heightGap<=heightTolerance?'inside':'outside',...closest}:{status:'outside'};
 };
}
