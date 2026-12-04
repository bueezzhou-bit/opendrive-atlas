export const surfaceSymbols=[
  ['crosswalk','斑马线',3,8],['stop-line','停止线',.35,7],
  ['straight','直行箭头',5,1.5],['left','左转箭头',5,1.8],['right','右转箭头',5,1.8],
  ['straight-left','直行左转箭头',5,1.8],['straight-right','直行右转箭头',5,1.8],
  ['left-right','左右转箭头',5,1.8],['uturn','掉头箭头',5,1.8],['left-uturn','左转掉头箭头',5,1.8],
  ['fishbone','鱼骨减速标线',12,2.5],['channelizing','导流标线',8,1.8]
];
const keys=new Set(surfaceSymbols.map(row=>row[0]));
const compact=value=>String(value??'').toLowerCase().replace(/[\s_-]/g,'');
const aliases={
  crosswalk:'crosswalk',zebracrossing:'crosswalk',斑马线:'crosswalk',人行横道:'crosswalk',
  stopline:'stop-line',stoppingline:'stop-line',停止线:'stop-line',
  arrowstraight:'straight',arrowforward:'straight',直行箭头:'straight',
  arrowleft:'left',左转箭头:'left',arrowright:'right',右转箭头:'right',
  arrowstraightleft:'straight-left',arrowforwardleft:'straight-left',arrowleftforward:'straight-left',
  arrowstraightright:'straight-right',arrowforwardright:'straight-right',arrowrightforward:'straight-right',
  arrowleftright:'left-right',arrowrightleft:'left-right',arrowuturn:'uturn',掉头箭头:'uturn',
  arrowleftuturn:'left-uturn',arrowuturnleft:'left-uturn',fishbone:'fishbone',herringbone:'fishbone',鱼骨线:'fishbone',
  channelizinglinestraight:'channelizing',导流标线:'channelizing'
};
export function isEditableSurfaceMark(object,override){
  return Boolean(resolveSurfaceSymbol(object,override)||/^(patch|roadmark|crosswalk)$/i.test(object.type??''));
}

export function resolveSurfaceSymbol(object,override){
  if(keys.has(override))return override;
  for(const field of [object.subtype,object.subType,object.name,object.type]){
    const key=compact(field);
    if(Object.hasOwn(aliases,key))return aliases[key];
  }
  return null;
}

export function symbolTriangles(symbol,length,width,project,output){
  const tri=(a,b,c)=>{for(const [u,v] of [a,b,c])output.push(...project(u*length,v*width));};
  const rect=(x1,y1,x2,y2)=>{tri([x1,y1],[x2,y1],[x2,y2]);tri([x1,y1],[x2,y2],[x1,y2]);};
  const line=(a,b,thickness)=>{
    const du=(b[0]-a[0])*length,dv=(b[1]-a[1])*width,d=Math.hypot(du,dv);
    if(d<1e-7)return;
    const duOff=-dv/d*thickness/length/2,dvOff=du/d*thickness/width/2;
    const p=[a[0]+duOff,a[1]+dvOff],q=[a[0]-duOff,a[1]-dvOff],r=[b[0]+duOff,b[1]+dvOff],s=[b[0]-duOff,b[1]-dvOff];
    tri(p,q,r);tri(q,s,r);
  };
  if(symbol==='stop-line'){rect(-.5,-.5,.5,.5);return;}
  if(symbol==='crosswalk'){
    const lateral=width>=length,span=lateral?width:length,n=Math.min(80,Math.max(2,Math.round(span/.8)));
    for(let i=0;i<n;i++){
      const a=(i+.16)/n-.5,b=(i+.74)/n-.5;
      if(lateral)rect(-.5,a,.5,b);else rect(a,-.5,b,.5);
    }
    return;
  }
  const stroke=Math.min(.28,length*.16,width*.21);
  if(symbol==='channelizing'){
    const count=Math.min(100,Math.max(1,Math.floor(length/.8)));
    for(let i=0;i<count;i++)line([i/count-.5,-.44],[(i+.6)/count-.5,.44],stroke);
    return;
  }
  if(symbol==='fishbone'){
    const count=Math.min(100,Math.max(2,Math.round(length/.9)));
    for(let i=0;i<count;i++)for(const side of [-1,1])line([i/count-.5,side*.44],[(i+.75)/count-.5,0],stroke);
    return;
  }
  const heads=symbol.split('-');
  line([-.49,0],[.13,0],stroke);
  if(heads.includes('straight')){
    line([.05,0],[.24,0],stroke);tri([.5,0],[.16,.28],[.16,-.28]);
  }
  for(const side of [1,-1]){
    if(!heads.includes(side===1?'left':'right'))continue;
    const center=heads.includes('uturn')?-.1:.16;
    line([center-.15,0],[center,.12*side],stroke);
    line([center,.12*side],[center,.27*side],stroke);
    tri([center,.5*side],[center+.16,.24*side],[center-.16,.24*side]);
  }
  if(heads.includes('uturn')){
    const side=heads.includes('left')?-1:1;
    const points=[[.06,0],[.24,0],[.39,.1*side],[.43,.25*side],[.36,.38*side],[.22,.39*side],[.09,.39*side]];
    for(let i=1;i<points.length;i++)line(points[i-1],points[i],stroke);
    tri([-.14,.39*side],[.15,.51*side],[.15,.24*side]);
  }
}
