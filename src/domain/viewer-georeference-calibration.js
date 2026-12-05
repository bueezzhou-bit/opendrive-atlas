import {child,children,parseXml} from './xml-lite.js';
import {parseViewerRoad} from './viewer-map.js';
import {laneCenter} from './viewer-route.js';
import {mapCoordinateFrame} from './viewer-map-registration.js';

const laneTypes=new Set(['driving','entry','exit','onRamp','offRamp','connectingRamp']);
const WGS84='EPSG:4326';
const planar=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const parsedRoads=new WeakMap();

export function calibrationRoad(node){
 let road=parsedRoads.get(node);
 if(!road){road=parseViewerRoad(node);parsedRoads.set(node,road);}
 return road;
}
export function calibrationFrame(root,proj4,editable){
 const header=child(root,'header');
 if(root.name!=='OpenDRIVE'||children(header,'geoReference').length!==1||children(header,'offset').length>1)throw Error('请提供包含唯一 geoReference 的 OpenDRIVE 地图');
 const frame=mapCoordinateFrame({georeference:child(header,'geoReference').text,offset:child(header,'offset')?.attributes});
 const crs=new proj4.Proj(frame.projection);
 if(crs.projName==='longlat'||(crs.to_meter??1)!==1)throw Error('经纬度匹配需要米制平面投影');
 if(editable&&(crs.projName!=='tmerc'||!/(?:^|\s)\+proj=tmerc(?:\s|$)/.test(frame.projection)))throw Error('待校准地图需使用 PROJ 文本格式的横轴墨卡托投影（+proj=tmerc）');
 return {frame,crs};
}
function readNetwork(xml,proj4,editable){
 const root=typeof xml==='string'?parseXml(xml):xml,{frame,crs}=calibrationFrame(root,proj4,editable);
 const sections=[];
 let laneLength=0;
 for(const node of children(root,'road')){
  const road=calibrationRoad(node);
  road.sections.forEach((section,index)=>{
   const end=road.sections[index+1]?.s??road.length;
   for(const lane of section.lanes){
    if(!lane.id||!laneTypes.has(lane.type)||end-section.s<.2)continue;
    sections.push({road,index,lane:lane.id,start:section.s,end});
    laneLength+=end-section.s;
   }
  });
 }
 const [x,y,,heading]=frame.offset,c=Math.cos(heading),s=Math.sin(heading);
 const maxSamples=40000,step=Math.max(3,laneLength/maxSamples),points=[];
 for(const item of sections){
  const count=Math.max(1,Math.ceil((item.end-item.start)/step));
  for(let index=0;index<count;index++){
   const station=item.start+(item.end-item.start)*(index+.5)/count;
   const q=laneCenter(item.road,item.index,item.lane,station),a=q[0],b=-q[2];
   if(Number.isFinite(a)&&Number.isFinite(b))points.push([x+c*a-s*b,y+s*a+c*b]);
  }
 }
 if(points.length<20)throw Error('可用于经纬度匹配的行车道中心采样点不足');
 return {frame,crs,points:spread(points,maxSamples)};
}
function spread(points,maximum){
 if(points.length<=maximum)return points;
 return Array.from({length:maximum},(_,i)=>points[Math.floor((i+.5)*points.length/maximum)]);
}
function indexPoints(points,cell=16){
 const columns=new Map();
 for(const p of points){
  const x=Math.floor(p[0]/cell),y=Math.floor(p[1]/cell);
  let column=columns.get(x);
  if(!column)columns.set(x,column=new Map());
  const list=column.get(y);
  if(list)list.push(p);else column.set(y,[p]);
 }
 function distanceSquared(x,y,threshold){
  let best=threshold*threshold;
  const x0=Math.floor((x-threshold)/cell),x1=Math.floor((x+threshold)/cell);
  const y0=Math.floor((y-threshold)/cell),y1=Math.floor((y+threshold)/cell);
  for(let ix=x0;ix<=x1;ix++){
   const column=columns.get(ix);
   if(!column)continue;
   for(let iy=y0;iy<=y1;iy++){
    const list=column.get(iy);
    if(list)for(const p of list){const dx=p[0]-x,dy=p[1]-y;best=Math.min(best,dx*dx+dy*dy);}
   }
  }
  return best;
 }
 return distanceSquared;
}
function meanClipped(points,index,dx,dy,radius){
 let sum=0;
 const threshold=radius*radius;
 for(const p of points)sum+=index(p[0]+dx,p[1]+dy,radius);
 return sum/(points.length*threshold);
}
function searchTranslation(reference,edited,radius){
 const target=indexPoints(reference),source=indexPoints(edited),wideTarget=indexPoints(reference,85),wideSource=indexPoints(edited,85);
 const coarseReference=spread(reference,220),coarseEdited=spread(edited,220);
 const fineReference=spread(reference,700),fineEdited=spread(edited,700);
 const weight=reference.length<=edited.length?.7:.3;
 const quality=(x,y,limit,coarse=false)=>
  weight*meanClipped(coarse?coarseReference:fineReference,coarse?wideSource:source,-x,-y,limit)+
  (1-weight)*meanClipped(coarse?coarseEdited:fineEdited,coarse?wideTarget:target,x,y,limit);
 const step=Math.max(10,radius/10),first=[];
 for(let i=-10;i<=10;i++)for(let j=-10;j<=10;j++){
  const x=i*step,y=j*step;if(Math.abs(x)>radius||Math.abs(y)>radius)continue;
  first.push({x,y,score:quality(x,y,Math.max(18,step*1.12),true)});
 }
 first.sort((a,b)=>a.score-b.score);
 let candidates=[];
 for(const item of first){
  if(!candidates.some(c=>Math.hypot(c.x-item.x,c.y-item.y)<step*1.9))candidates.push(item);
  if(candidates.length===5)break;
 }
 for(const scale of [step/3,step/9,step/27,step/81,step/243].filter(n=>n>.12)){
  const next=[];
  for(const center of candidates)for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
   const x=center.x+i*scale,y=center.y+j*scale;
   if(Math.abs(x)>radius||Math.abs(y)>radius)continue;
   next.push({x,y,score:quality(x,y,Math.max(7,scale*2.2))});
  }
  next.sort((a,b)=>a.score-b.score);candidates=[];
  for(const item of next){
   if(!candidates.some(c=>Math.hypot(c.x-item.x,c.y-item.y)<scale*2.5))candidates.push(item);
   if(candidates.length===3)break;
  }
 }
 const limit=10;
 candidates.push({x:0,y:0,score:0});
 for(const item of candidates)item.score=quality(item.x,item.y,limit);
 candidates.sort((a,b)=>a.score-b.score);
 return candidates[0];
}
function estimate(points,to){
 const nearest=indexPoints(to),samples=spread(points,4000);
 let near=0,splitSum=0,closer=0;const close=[];
 for(const [x,y] of samples){
  const d=nearest(x,y,25);
  splitSum+=d;
  if(d<100){near++;close.push(Math.sqrt(d));}
  if(d<9)closer++;
 }
 close.sort((a,b)=>a-b);
 return {samples:samples.length,within10m:near/samples.length,within3m:closer/samples.length,medianWithin10m:close[Math.floor(close.length/2)]??null,truncatedRms:Math.sqrt(splitSum/samples.length)};
}

function changeOrigin(definition,lon,lat){
 const remainder=definition.split(/\s+/).filter(token=>!/^\+(?:lon_0|lat_0)=/.test(token));
 return [...remainder,'+lon_0='+lon.toFixed(12),'+lat_0='+lat.toFixed(12)].join(' ');
}

export function calibrateMapGeoreference(gtXml,editedXml,{proj4,radius=1000}={}){
 if(!Number.isFinite(radius)||radius<20||radius>1500)throw Error('搜索半径应在 20–1500 m');
 const gt=readNetwork(gtXml,proj4,false),edited=readNetwork(editedXml,proj4,true);
 const transform=proj4(edited.crs,gt.crs),projected=edited.points.map(p=>transform.forward(p));
 if(projected.some(p=>!planar(p)))throw Error('待校准地图存在超出投影适用区的坐标');
 const shift=searchTranslation(gt.points,projected,radius);
 const {georeference,longitude,latitude}=shiftCalibrationOrigin(proj4,edited.crs,gt.crs,edited.frame.projection,shift);
 const calibrated=proj4(new proj4.Proj(georeference),gt.crs);
 const updated=edited.points.map(p=>calibrated.forward(p));
 if(updated.some(p=>!planar(p)))throw Error('用反算的 geoReference 复投影失败');
 const before=estimate(gt.points,projected),after=estimate(gt.points,updated);
 const editedBefore=estimate(projected,gt.points),editedAfter=estimate(updated,gt.points);
 let maxProjectionDrift=0;
 for(let i=0;i<updated.length;i++)maxProjectionDrift=Math.max(maxProjectionDrift,Math.hypot(updated[i][0]-projected[i][0]-shift.x,updated[i][1]-projected[i][1]-shift.y));
 const improved=after.within10m>before.within10m+.02&&after.truncatedRms<before.truncatedRms||
  editedAfter.within10m>editedBefore.within10m+.02&&editedAfter.truncatedRms<editedBefore.truncatedRms;
 const reliable=improved&&Math.max(after.within10m,editedAfter.within10m)>=.12;
 return {georeference,longitude,latitude,east:shift.x,north:shift.y,
  before,after,editedBefore,editedAfter,improved,reliable,maxProjectionDrift,
  overlay:{reference:spread(gt.points,4500),before:spread(projected,4500),after:spread(updated,4500)}};
}


export function shiftCalibrationOrigin(proj4,edited,gt,definition,{x,y}){
 const origin=proj4(edited,gt).forward([edited.x0??0,edited.y0??0]);
 const coordinates=proj4(gt,WGS84).forward([origin[0]+x,origin[1]+y]);
 if(!planar(coordinates)||Math.abs(coordinates[0])>180||Math.abs(coordinates[1])>=85)throw Error('反算出的投影原点超出经纬度范围');
 return {georeference:changeOrigin(definition,...coordinates),longitude:coordinates[0],latitude:coordinates[1]};
}
