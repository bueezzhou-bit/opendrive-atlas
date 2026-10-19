/** Project bounded RFC 7946 features; vertical datum must be explicitly opted in. */
export function projectFeatureCollection(collection,projection,{base=0,originY=0,offsetZ=0,useElevation=false}={}){
 if(collection?.type!=='FeatureCollection'||!Array.isArray(collection.features))throw Error('需要 GeoJSON FeatureCollection');
 if(collection.features.length>5000)throw Error('最多导入 5000 个要素');
 let vertices=0;const seen=new Set(),features=[];let skipped=0;
 for(const [i,f] of collection.features.entries()){
  const g=f.geometry;if(!g||!['Point','LineString','Polygon'].includes(g.type)){skipped++;continue;}
  const id='feature/'+String(f.id??i);if(seen.has(id))throw Error('重复要素 ID：'+id);seen.add(id);
  const source=g.type==='Point'?[g.coordinates]:g.type==='Polygon'?g.coordinates?.[0]:g.coordinates;
  if(!Array.isArray(source)||source.length<(g.type==='Point'?1:g.type==='Polygon'?4:2))throw Error('无效要素几何：'+id);
  if(g.type==='Polygon'&&(source[0]?.[0]!==source.at(-1)?.[0]||source[0]?.[1]!==source.at(-1)?.[1]))throw Error('面要素外环未闭合：'+id);
  const points=source.map(p=>{if(++vertices>100000)throw Error('要素顶点超过 10 万');if(!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>180||Math.abs(p[1])>85)throw Error('无效 WGS84 坐标：'+id);const local=projection.toLocal(p);const y=useElevation&&Number.isFinite(p[2])?p[2]-originY-offsetZ:base;if(![...local,y].every(Number.isFinite))throw Error('投影坐标无效');return [local[0],y,local[1]];});
  features.push({id,name:String(f.properties?.name??''),type:g.type,points,heightSource:useElevation?'source-if-present':'estimated-base'});
 }
 return {features,skipped};
}
export function featurePlacements(feature,spacing=0,limit=512){
 if(!Number.isFinite(spacing)||spacing<0)throw Error('间距必须大于等于 0');
 const p=feature.points;
 if(feature.type==='Point')return [{p:p[0],heading:0}];
 if(feature.type==='Polygon'){const center=[0,1,2].map(k=>(p.reduce((a,v)=>Math.min(a,v[k]),Infinity)+p.reduce((a,v)=>Math.max(a,v[k]),-Infinity))/2);return [{p:center,heading:0}];}
 const lengths=p.slice(1).map((q,i)=>Math.hypot(...q.map((v,k)=>v-p[i][k]))),total=lengths.reduce((a,b)=>a+b,0);
 if(total<.001)throw Error('线要素长度为零');const distances=spacing>0?Array.from({length:Math.min(limit+1,Math.floor(total/spacing)+1)},(_,i)=>i*spacing):[total/2];
 if(distances.length>limit)throw Error('沿线模型超过 '+limit+' 个，请增大间距');
 return distances.map(d=>{let i=0;while(i<lengths.length-1&&d>lengths[i])d-=lengths[i++];const a=p[i],b=p[i+1],t=lengths[i]?d/lengths[i]:0;return {p:a.map((v,k)=>v+(b[k]-v)*t),heading:Math.atan2(-(b[2]-a[2]),b[0]-a[0])};});
}
