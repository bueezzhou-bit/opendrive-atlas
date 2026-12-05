import {children,parseXml} from './xml-lite.js';
import {evaluateSegment,pointOnRoad} from './geometry.js';
import {parseViewerRoad} from './viewer-map.js';
import {laneCenter} from './viewer-route.js';
import {calibrationFrame,shiftCalibrationOrigin} from './viewer-georeference-calibration.js';

const laneTypes=new Set(['driving','entry','exit','onRamp','offRamp','connectingRamp']);
const subtract=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const distance=(a,b)=>Math.hypot(...subtract(a,b));
const add=(a,b)=>[a[0]+b[0],a[1]+b[1]];
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];

function context(xml,proj4,editable){
 const root=parseXml(xml),{frame,crs}=calibrationFrame(root,proj4,editable);
 const [x,y,,heading]=frame.offset,c=Math.cos(heading),s=Math.sin(heading);
 const absolute=(a,b)=>[x+c*a-s*b,y+s*a+c*b];
 return {crs,frame,absolute,roads:new Map(children(root,'road').map(node=>{
  const road=parseViewerRoad(node);return [road.id,road];
 }))};
}
function coordinate(map,road,laneId,station,index){
 if(laneId===null){
  const {x,y}=pointOnRoad(road,station);return map.absolute(x,y);
 }
 const p=laneCenter(road,index,laneId,station);
 return map.absolute(p[0],-p[2]);
}
function sample(map,road,laneId,index,start,end,project,step){
 const count=Math.max(1,Math.ceil((end-start)/step)),points=[];
 for(let i=0;i<=count;i++){
  const s=start+(end-start)*i/count,p=project(coordinate(map,road,laneId,s,index));
  if(!p.every(Number.isFinite))throw Error('地图点超出投影适用范围');
  points.push([p[0],p[1],s]);
 }
 return {roadId:road.id,laneId,points};
}
function roadLines(map,project){
 const roads=[...map.roads.values()],step=Math.max(2,roads.reduce((sum,road)=>sum+road.length,0)/42000);
 return roads.flatMap(road=>road.geometrySegments.map(segment=>{
  const count=Math.max(1,Math.ceil(segment.length/step)),points=[];
  for(let i=0;i<=count;i++){
   const distance=segment.length*i/count,{x,y}=evaluateSegment(segment,distance),p=project(map.absolute(x,y));
   if(!p.every(Number.isFinite))throw Error('地图点超出投影适用范围');
   points.push([p[0],p[1],segment.s+distance]);
  }
  return {roadId:road.id,laneId:null,points};
 }));
}

function extract(map,project){
 const lanes=[],records=[];
 let laneLength=0;
 for(const road of map.roads.values()){
  if(!Number.isFinite(road.length)||road.length<=0)continue;
  road.sections.forEach((section,index)=>{
   const end=road.sections[index+1]?.s??road.length;
   if(end<=section.s)return;
   for(const lane of section.lanes){
    if(!lane.id||!laneTypes.has(lane.type))continue;
    laneLength+=end-section.s;
    records.push({road,index,laneId:lane.id,start:section.s,end});
   }
  });
 }
 const laneStep=Math.max(2,laneLength/65000);
 for(const {road,index,laneId,start,end} of records)lanes.push(sample(map,road,laneId,index,start,end,project,laneStep));
 return {reference:roadLines(map,project),lanes};
}

export function calibrationPointNetworks(gtXml,editedXml,{proj4,coarse}){
 const gt=context(gtXml,proj4,false),edited=context(editedXml,proj4,true),transform=proj4(new proj4.Proj(coarse),gt.crs);
 return {reference:extract(gt,p=>p),edited:extract(edited,p=>transform.forward(p))};
}

function resolvePoint(map,selection){
 const road=map.roads.get(selection?.roadId),{station:inputStation,laneId}=selection??{};
 if(!road||!Number.isFinite(inputStation)||inputStation< -1e-7||inputStation>road.length+1e-7||!(laneId===null||Number.isInteger(laneId)))throw Error('配准点无效，请重新选择');
 const station=Math.max(0,Math.min(road.length,inputStation));
 let index=-1;
 if(laneId!==null){
  index=road.sections.findLastIndex((sec,i)=>station>=sec.s-1e-7&&station<=(road.sections[i+1]?.s??road.length)+1e-7&&
   sec.lanes.some(lane=>lane.id===laneId&&laneTypes.has(lane.type)));
  if(index<0)throw Error('所选里程处没有对应车道，请重新选择');
 }
 return {road,laneId,station,index,point:coordinate(map,road,laneId,station,index)};
}
function localSample(map,{road,laneId,index,station},project){
 const start=Math.max(laneId===null?0:road.sections[index].s,station-45);
 const end=Math.min(laneId===null?road.length:road.sections[index+1]?.s??road.length,station+45);
 return sample(map,road,laneId,index,start,end,project,1).points;
}
function stats(values){
 const sorted=[...values].sort((a,b)=>a-b);
 return {samples:values.length,rmse:Math.sqrt(dotSum(values)/values.length),p95:sorted[Math.ceil(values.length*.95)-1],
  within1m:values.filter(v=>v<=1).length/values.length};
}
const dotSum=values=>values.reduce((sum,value)=>sum+value*value,0);

export function refineMapFromPoints(gtXml,editedXml,{proj4,coarse,pairs}={}){
 if(typeof coarse!=='string'||!Array.isArray(pairs)||!pairs.length||pairs.length>20)throw Error('请先完成初配准并选择 1–20 对对应点');
 const gt=context(gtXml,proj4,false),edited=context(editedXml,proj4,true),coarseCrs=new proj4.Proj(coarse);
 const first=proj4(coarseCrs,gt.crs),original=proj4(edited.crs,gt.crs);
 const matched=pairs.map(pair=>({reference:resolvePoint(gt,pair.reference),edited:resolvePoint(edited,pair.edited)}));
 for(const key of ['reference','edited'])for(const [i,m] of matched.entries())
  if(matched.slice(0,i).some(other=>distance(other[key].point,m[key].point)<.05))throw Error('有重复参考点，请移除重复配准对');
 const vectors=matched.map(p=>subtract(p.reference.point,first.forward(p.edited.point)));
 const seed=[median(vectors.map(v=>v[0])),median(vectors.map(v=>v[1]))];
 const scale=Math.max(.3,median(vectors.map(v=>distance(v,seed)))*1.5);
 let offset=seed;
 for(let i=0;i<7;i++){
  let sum=[0,0],weight=0;
  for(const v of vectors){
   const w=Math.min(1,scale/Math.max(distance(v,offset),.001));
   sum=add(sum,v.map(n=>n*w));weight+=w;
  }
  offset=sum.map(v=>v/weight);
 }
 const [x,y]=offset,correction=shiftCalibrationOrigin(proj4,coarseCrs,gt.crs,coarse,{x,y});
 const final=proj4(new proj4.Proj(correction.georeference),gt.crs);
 const anchors={reference:[],before:[],after:[]},overlay={reference:[],before:[],after:[]};
 const observations=matched.map(m=>{
  const {reference,edited:source}=m,a=reference.point,b=first.forward(source.point),c=final.forward(source.point);
  anchors.reference.push(a);anchors.before.push(b);anchors.after.push(c);
  overlay.reference.push(...localSample(gt,reference,p=>p));
  overlay.before.push(...localSample(edited,source,p=>first.forward(p)));
  overlay.after.push(...localSample(edited,source,p=>final.forward(p)));
  return {before:distance(a,original.forward(source.point)),coarse:distance(a,b),after:distance(a,c)};
 });
 const before=stats(observations.map(p=>p.before)),firstStats=stats(observations.map(p=>p.coarse)),after=stats(observations.map(p=>p.after));
 const reliable=after.rmse+.005<firstStats.rmse||after.rmse<.025;
 return {...correction,x,y,before,coarse:firstStats,after,pointPairs:observations,anchors,overlay,reliable};
}
