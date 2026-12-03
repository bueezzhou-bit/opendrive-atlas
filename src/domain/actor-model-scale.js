/** Display scaling preserves authored proportions; it never edits XOSC dimensions. */
export function actorDisplayModel(entity){
 const selected=typeof entity.displayModel==='string'&&entity.displayModel.trim()?entity.displayModel:entity.category;
 return selected==='car'?'sedan':selected;
}
export function actorModelScale(kind,entity,size){
 const source={width:size.x,height:size.y,length:size.z},requested=entity.dimensions??{},height=Number(requested.height),length=Number(requested.length);
 let scale=1,reason=null;
 if(kind==='pedestrian'&&Number.isFinite(height)&&height>0&&size.y>0)scale=height/size.y;
 else if(!['bicycle','motorcycle'].includes(kind)&&Number.isFinite(length)&&length>.5&&size.z>0){
  const ratio=length/size.z;
  // This asset is a 12 m city bus. A car/pedestrian display override, or a car-sized
  // catalog stub, is not a request for a miniature bus. The 25% fit band is a display
  // assumption for this asset family, not a vehicle dimension standard.
  if(kind==='bus'&&(entity.category!=='bus'||ratio<.75||ratio>1.25))reason='bus-size-mismatch';
  else scale=ratio;
 }
 return {scale,source,requested:{...requested},reason};
}
