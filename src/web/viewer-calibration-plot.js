export const calibrationColors={reference:'#5ed8ec',before:'#f4a456',after:'#ff83d8'};
export const calibrationDashes={reference:[],before:[2,13],after:[8,7]};

export function calibrationBounds(series){
 const result=[Infinity,Infinity,-Infinity,-Infinity];
 for(const points of series)for(const [x,y] of points){
  result[0]=Math.min(x,result[0]);result[1]=Math.min(y,result[1]);
  result[2]=Math.max(x,result[2]);result[3]=Math.max(y,result[3]);
 }
 return result.every(Number.isFinite)?result:[0,0,1,1];
}

export function createCalibrationPlot(canvas,{draw,pick}={}){
 const ctx=canvas.getContext('2d');
 let width=canvas.width,height=canvas.height;
 let cx=0,cy=0,scale=1,fittedScale=1,bounds=[0,0,1,1],drag=null,frame=null;
 const pixel=([x,y])=>[(x-cx)*scale+width/2,height/2-(y-cy)*scale];
 const world=([x,y])=>[cx+(x-width/2)/scale,cy+(height/2-y)/scale];
 const eventPixel=event=>{
  const rect=canvas.getBoundingClientRect();
  return [(event.clientX-rect.left)*width/rect.width,(event.clientY-rect.top)*height/rect.height];
 };
 function paint(){
  frame=null;
  ctx.fillStyle='#0c1721';ctx.fillRect(0,0,width,height);
  draw?.({ctx,pixel,width,height,scale});
 }
 function redraw(){if(frame===null)frame=requestAnimationFrame(paint);}
 const fitScale=([x0,y0,x1,y1])=>Math.min(Math.max(1,width-36)/Math.max(1,x1-x0),Math.max(1,height-36)/Math.max(1,y1-y0));
 function focus(area){
  const [x0,y0,x1,y1]=area;
  cx=(x0+x1)/2;cy=(y0+y1)/2;
  scale=Math.min(fittedScale*180,fitScale(area));
  redraw();
 }
 function reset(){fittedScale=fitScale(bounds);focus(bounds);}
 new ResizeObserver(([{contentRect}])=>{
  const nextWidth=Math.round(contentRect.width),nextHeight=Math.round(contentRect.height);
  if(!nextWidth||!nextHeight||(width===nextWidth&&height===nextHeight))return;
  const zoomLevel=scale/fittedScale;
  width=canvas.width=nextWidth;height=canvas.height=nextHeight;
  fittedScale=fitScale(bounds);scale=fittedScale*zoomLevel;
  redraw();
 }).observe(canvas);
 function zoom(factor,at=[width/2,height/2]){
  const [x,y]=world(at);
  scale=Math.max(fittedScale*.5,Math.min(fittedScale*180,scale*factor));
  cx=x-(at[0]-width/2)/scale;cy=y-(height/2-at[1])/scale;
  redraw();
 }
 canvas.addEventListener('wheel',event=>{
  event.preventDefault();
  zoom(Math.exp(-Math.max(-150,Math.min(150,event.deltaY))*.003),eventPixel(event));
 },{passive:false});
 canvas.addEventListener('pointerdown',event=>{
  if(event.button!==0)return;
  drag={id:event.pointerId,start:eventPixel(event),cx,cy,moved:false};
  canvas.setPointerCapture(event.pointerId);
 });
 canvas.addEventListener('pointermove',event=>{
  if(drag?.id!==event.pointerId)return;
  const [x,y]=eventPixel(event),dx=x-drag.start[0],dy=y-drag.start[1];
  if(!drag.moved&&Math.hypot(dx,dy)<5)return;
  drag.moved=true;cx=drag.cx-dx/scale;cy=drag.cy+dy/scale;
  canvas.classList.add('is-panning');redraw();
 });
 canvas.addEventListener('pointerup',event=>{
  if(drag?.id!==event.pointerId)return;
  const moved=drag.moved;drag=null;canvas.classList.remove('is-panning');
  if(!moved&&pick?.(world(eventPixel(event)),9*width/canvas.getBoundingClientRect().width/scale)){
   if(frame!==null)cancelAnimationFrame(frame);
   paint();
  }
 });
 canvas.addEventListener('lostpointercapture',()=>{drag=null;canvas.classList.remove('is-panning');});
 return {redraw,reset,zoom,focus,fit(next){bounds=next;reset();}};
}

const pickPaths=new WeakMap();
export function drawCalibrationLines({ctx,pixel,scale},lines,color,dash=[]){
 let entry=pickPaths.get(lines);
 if(!entry){
  const origin=lines.find(line=>line.points.length)?.points[0]??[0,0],path=new Path2D();
  for(const {points} of lines)for(const [i,[x,y]] of points.entries()){
   if(i)path.lineTo(x-origin[0],y-origin[1]);else path.moveTo(x-origin[0],y-origin[1]);
  }
  entry={path,origin};pickPaths.set(lines,entry);
 }
 ctx.save();ctx.translate(...pixel(entry.origin));ctx.scale(scale,-scale);
 ctx.strokeStyle=color;ctx.lineWidth=1.5/scale;ctx.setLineDash(dash.map(length=>length/scale));
 ctx.stroke(entry.path);ctx.restore();
}

export function mountCalibrationZoom(host,plot){
 const toolbar=document.createElement('div');toolbar.className='calibration-zoom';
 for(const [label,title,action] of [['＋','放大',()=>plot.zoom(1.5)],['−','缩小',()=>plot.zoom(1/1.5)],['复位','复位视图',()=>plot.reset()]]){
  const button=document.createElement('button');button.type='button';button.textContent=label;
  button.title=title;button.setAttribute('aria-label',title);button.onclick=action;toolbar.append(button);
 }
 host.append(toolbar);
}

export function drawCalibrationMarker(ctx,[x,y],index,color){
 ctx.fillStyle='#0c1721';
 ctx.strokeStyle=color;ctx.lineWidth=2;
 ctx.beginPath();ctx.arc(x,y,9,0,Math.PI*2);ctx.fill();ctx.stroke();
 ctx.fillStyle=color;ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillText(String(index+1),x,y);
}

const pickBounds=new WeakMap();
export function nearestCalibrationPoint(lines,[x,y],radius){
 let best=null,distance=radius*radius;
 for(const line of lines){
  let bounds=pickBounds.get(line);
  if(!bounds){bounds=calibrationBounds([line.points]);pickBounds.set(line,bounds);}
  const [x0,y0,x1,y1]=bounds;
  if(x<x0-radius||x>x1+radius||y<y0-radius||y>y1+radius)continue;
  for(let i=1;i<line.points.length;i++){
  const [ax,ay,as]=line.points[i-1],[bx,by,bs]=line.points[i];
  const dx=bx-ax,dy=by-ay,len=dx*dx+dy*dy;
  if(len<=1e-12)continue;
  const t=Math.min(1,Math.max(0,((x-ax)*dx+(y-ay)*dy)/len));
  const point=[ax+t*dx,ay+t*dy],d=(point[0]-x)**2+(point[1]-y)**2;
  if(d<distance){
   distance=d;best={point,roadId:line.roadId,laneId:line.laneId,station:as+t*(bs-as)};
  }
  }
 }
 return best;
}
