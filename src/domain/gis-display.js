/** Fit a generic model only to rectangular, hole-free footprints. */
export function buildingModelPlacement(building){
  if(building.rings.length!==1||building.rings[0].length!==5)return null;
  const ring=building.rings[0],a=ring[0],b=ring[1],c=ring[2],d=ring[3];
  const ux=b[0]-a[0],uz=b[1]-a[1],vx=d[0]-a[0],vz=d[1]-a[1],w=Math.hypot(ux,uz),depth=Math.hypot(vx,vz);
  if(w<.1||depth<.1||Math.abs(ux*vx+uz*vz)>w*depth*.01||Math.hypot(c[0]-b[0]-d[0]+a[0],c[1]-b[1]-d[1]+a[1])>.1)return null;
  const height=building.height-building.minHeight;
  return {p:[(a[0]+c[0])/2,building.base+height/2,(a[1]+c[1])/2],s:[w,height,depth],r:-Math.atan2(uz,ux)};
}
