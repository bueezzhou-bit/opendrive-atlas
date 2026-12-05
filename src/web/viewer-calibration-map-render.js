const pathCache=new WeakMap();
const overviewCache=new WeakMap();

function overview(roads){
 const cached=overviewCache.get(roads);if(cached)return cached;
 const first=roads.find(road=>Number.isFinite(road.bounds[0]));
 const origin=first?first.bounds.slice(0,2):[0,0],path=new Path2D();
 for(const road of roads)for(const points of road.reference)for(const [index,[x,y]] of points.entries()){
  if(index)path.lineTo(x-origin[0],y-origin[1]);else path.moveTo(x-origin[0],y-origin[1]);
 }
 const value={origin,path};overviewCache.set(roads,value);return value;
}

function roadPaths(road){
 if(pathCache.has(road))return pathCache.get(road);
 const [originX,originY]=road.bounds;
 function triangles(values){
  const path=new Path2D();
  for(let i=0;i<values.length;i+=6){
   const a=values[i],b=values[i+1],c=values[i+2],d=values[i+3],e=values[i+4],f=values[i+5];
   path.moveTo(a-originX,b-originY);
   if((c-a)*(f-b)-(d-b)*(e-a)>0){path.lineTo(c-originX,d-originY);path.lineTo(e-originX,f-originY);}
   else{path.lineTo(e-originX,f-originY);path.lineTo(c-originX,d-originY);}
   path.closePath();
  }
  return path;
 }
 function segments(values){
  const path=new Path2D();
  for(let i=0;i<values.length;i+=4){
   if(i===0||values[i]!==values[i-2]||values[i+1]!==values[i-1])path.moveTo(values[i]-originX,values[i+1]-originY);
   path.lineTo(values[i+2]-originX,values[i+3]-originY);
  }
  return path;
 }
 function append(path,points,closed=false){
  points.forEach(([x,y],i)=>{if(i)path.lineTo(x-originX,y-originY);else path.moveTo(x-originX,y-originY);});
  if(closed)path.closePath();
 }
 const footprints=new Path2D(),features=new Path2D(),reference=new Path2D();
 for(const outline of road.footprints)append(footprints,outline.points,outline.closed);
 for(const line of road.repeats)append(features,line);
 for(const line of road.reference)append(reference,line);
 const paths={surface:triangles(road.positions),white:triangles(road.white),yellow:triangles(road.yellow),
  edges:segments(road.edges),lanes:segments(road.laneBoundaries),centers:segments(road.centers),reference,footprints,features};
 pathCache.set(road,paths);return paths;
}

export function drawCalibrationMap({ctx,pixel,width,height,scale},layers,display){
 function strokeLayer(item,path){
  ctx.strokeStyle=item.color;ctx.globalAlpha=1;
  ctx.lineWidth=(item.dash.length?1.8:2.6)/scale;
  ctx.setLineDash(item.dash.map(value=>value/scale));ctx.lineDashOffset=item.dashOffset/scale;
  ctx.stroke(path);
 }
 // At this scale multi-lane paint is below legible screen widths on large networks.
 if(display!=='centers'&&scale<.35&&layers.some(layer=>layer.roads.length>700)){
  for(const layer of layers){
   const {origin,path}=overview(layer.roads);
   ctx.save();ctx.translate(...pixel(origin));ctx.scale(scale,-scale);strokeLayer(layer,path);ctx.restore();
  }
  return display==='network';
 }
 const visible=[];
 for(const {roads,color,dash,dashOffset} of layers)for(const road of roads){
  const [x0,y0,x1,y1]=road.bounds;
  if(!Number.isFinite(x0))continue;
  const [left,bottom]=pixel([x0,y0]),[right,top]=pixel([x1,y1]);
  if(right< -5||left>width+5||bottom< -5||top>height+5)continue;
  visible.push({road,color,dash,dashOffset,left,bottom,paths:roadPaths(road)});
 }
 function paint({left,bottom},draw){
  ctx.save();ctx.translate(left,bottom);ctx.scale(scale,-scale);draw();ctx.restore();
 }
 if(display!=='network'){
  for(const item of visible)paint(item,()=>strokeLayer(item,item.paths[display]));
  return false;
 }
 for(const item of visible)paint(item,()=>{ctx.fillStyle=item.color;ctx.globalAlpha=.24;ctx.fill(item.paths.surface);});
 for(const item of visible){
  const {color,road,paths}=item;
  paint(item,()=>{
   ctx.strokeStyle=color;ctx.lineWidth=.65/scale;ctx.globalAlpha=.55;ctx.stroke(paths.lanes);
   ctx.stroke(paths.footprints);ctx.stroke(paths.features);
   strokeLayer(item,road.positions.length?paths.edges:paths.reference);
   ctx.fillStyle='#e6edf2';ctx.fill(paths.white);ctx.fillStyle='#efcd63';ctx.fill(paths.yellow);
  });
  ctx.fillStyle=color;
  for(const point of road.points){const [x,y]=pixel(point);ctx.fillRect(x-1,y-1,2,2);}
  for(const point of road.signals){const [x,y]=pixel(point);ctx.fillRect(x-2,y-2,4,4);ctx.strokeStyle='#0c1721';ctx.strokeRect(x-2,y-2,4,4);}
 }
 return false;
}
