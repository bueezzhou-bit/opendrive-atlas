/** Projected size, not map extent, determines which details are visible. */
export function projectedDiameter(radius,distance,fov,height){return radius*height/(Math.max(.1,distance)*Math.tan(fov*Math.PI/360));}
export function detailLevel(pixels,previous='far'){
 const near=previous==='near'?100:140,mid=previous==='far'?32:24;
 return pixels>=near?'near':pixels>=mid?'mid':'far';
}
export function renderPixelRatio(deviceRatio=1){return Math.min(2,Math.max(1,deviceRatio));}
