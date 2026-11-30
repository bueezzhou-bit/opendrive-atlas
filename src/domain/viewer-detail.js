/** Projected size, not map extent, determines which details are visible. */
export function projectedDiameter(radius,distance,fov,height){return radius*height/(Math.max(.1,distance)*Math.tan(fov*Math.PI/360));}
export function detailLevel(pixels,previous='far'){
 const near=previous==='near'?100:140,mid=previous==='far'?32:24;
 return pixels>=near?'near':pixels>=mid?'mid':'far';
}
export function renderPixelRatio(deviceRatio=1){return Math.min(2,Math.max(1,deviceRatio));}

/** Preserve fractional frame budget across display ticks, rather than rounding 45 FPS down to 30. */
export function renderSchedule(time,previous,maxFps=60){
 if(!Number.isFinite(time))return null;
 if(!Number.isFinite(previous)||time<previous)return time;
 const interval=1000/(Number.isFinite(maxFps)&&maxFps>0?maxFps:60),elapsed=time-previous;
 if(elapsed+1e-6<interval)return null;
 return previous+Math.max(1,Math.floor((elapsed+1e-6)/interval))*interval;
}
