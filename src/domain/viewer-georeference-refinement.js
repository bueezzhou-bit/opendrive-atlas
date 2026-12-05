import {children,parseXml} from './xml-lite.js';
import {pointOnRoad} from './geometry.js';
import {laneCenter} from './viewer-route.js';
import {calibrationFrame,calibrationRoad,shiftCalibrationOrigin} from './viewer-georeference-calibration.js';

const laneTypes=new Set(['driving','entry','exit','onRamp','offRamp','connectingRamp']);
function network(roads){
 return roads.map(calibrationRoad);
}
export function calibrationRoadInventory(xml){
 return network(children(typeof xml==='string'?parseXml(xml):xml,'road')).map(road=>({
  id:road.id,name:road.name,length:road.length,
  lanes:[...new Set(road.sections.flatMap(s=>s.lanes.filter(l=>l.id&&laneTypes.has(l.type)).map(l=>l.id)))].sort((a,b)=>a-b)
 }));
}

function paths(road,selection,frame){
 const {laneId}=selection,start=selection.start??0,end=selection.end??road.length;
 if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>road.length+.00001||end-start<3)throw Error(`道路 ${road.id} 的里程范围无效（至少 3 m）`);
 const actualEnd=Math.min(road.length,end),step=Math.max(.45,(end-start)/460);
 const [x,y,,angle]=frame.offset,c=Math.cos(angle),s=Math.sin(angle);
 const coordinates=(a,b)=>[x+c*a-s*b,y+s*a+c*b];
 function sample(a,b,get){
  const n=Math.ceil((b-a)/step),line=[];
  for(let i=0;i<=n;i++)line.push(get(a+(b-a)*i/n));
  if(line.some(p=>!p.every(Number.isFinite)))throw Error('选中线路包含无效坐标');
  return line;
 }
 if(laneId==null)return [sample(start,actualEnd,station=>{const p=pointOnRoad(road,station);return coordinates(p.x,p.y);})];
 const lines=[];
 for(const [i,section] of road.sections.entries()){
  const a=Math.max(section.s,start),b=Math.min(road.sections[i+1]?.s??road.length,actualEnd);
  if(b-a<.05||!section.lanes.some(l=>l.id===laneId&&laneTypes.has(l.type)))continue;
  lines.push(sample(a,b,station=>{const p=laneCenter(road,i,laneId,station);return coordinates(p[0],-p[2]);}));
 }
 if(!lines.length)throw Error(`道路 ${road.id} 的所选里程内缺少车道 ${laneId}`);
 return lines;
}

function segments(lines){
 const result=[];
 for(const line of lines)for(let i=1;i<line.length;i++){
  const [x,y]=line[i-1],dx=line[i][0]-x,dy=line[i][1]-y,length=Math.hypot(dx,dy);
  if(length>1e-5)result.push({x,y,dx,dy,length,ux:dx/length,uy:dy/length});
 }
 return result;
}
function closest(x,y,target,{radius=Infinity,heading=null,interior=false}={}){
 let best=null,d2=radius*radius;
 for(const line of target){
  if(heading&&Math.abs(line.ux*heading.ux+line.uy*heading.uy)<.82)continue;
  const u=(x-line.x)*line.ux+(y-line.y)*line.uy;
  if(interior&&(u<0||u>line.length))continue;
  const t=Math.max(0,Math.min(line.length,u));
  const dx=line.x+t*line.ux-x,dy=line.y+t*line.uy-y,dist=dx*dx+dy*dy;
  if(dist<d2){best={distance:Math.sqrt(dist),dx,dy,nx:-line.uy,ny:line.ux};d2=dist;}
 }
 return best;
}
function correspondence(pair,x,y,radius){
 const matches=[];
 for(const [i,line] of pair.edited.entries()){
  const p=[line.x+line.dx*.5,line.y+line.dy*.5];
  const fit=closest(p[0]+x,p[1]+y,pair.reference,{radius,heading:line,interior:true});
  if(fit)matches.push({...fit,index:i,native:pair.native[i]});
 }
 return matches;
}
function fitStep(matches){
 const ordered=matches.map(m=>m.distance).sort((a,b)=>a-b);
 const huber=Math.max(.25,ordered[Math.floor(ordered.length/2)]*1.8);
 let xx=0,xy=0,yy=0,bx=0,by=0;
 for(const {distance,dx,dy,nx,ny} of matches){
  const weight=Math.min(1,huber/Math.max(distance,1e-9)),e=dx*nx+dy*ny;
  xx+=weight*nx*nx;xy+=weight*nx*ny;yy+=weight*ny*ny;bx+=weight*nx*e;by+=weight*ny*e;
 }
 const trace=xx+yy,delta=Math.hypot(xx-yy,2*xy),major=(trace+delta)/2,minor=(trace-delta)/2;
 if(!major)return {x:0,y:0,axisOnly:true};
 if(minor<major*.035){
  const a=Math.atan2(2*xy,xx-yy)/2,ux=Math.cos(a),uy=Math.sin(a),amount=(bx*ux+by*uy)/major;
  return {x:ux*amount,y:uy*amount,axisOnly:true};
 }
 const det=xx*yy-xy*xy;
 return {x:(yy*bx-xy*by)/det,y:(xx*by-xy*bx)/det,axisOnly:false};
}

function stats(values){
 if(!values.length)return {samples:0,rmse:null,median:null,p95:null,within1m:null};
 const ordered=[...values].sort((a,b)=>a-b),n=values.length;
 return {samples:n,rmse:Math.sqrt(values.reduce((sum,v)=>sum+v*v,0)/n),
  median:ordered[Math.ceil(n*.5)-1],p95:ordered[Math.ceil(n*.95)-1],within1m:values.filter(v=>v<=1).length/n};
}
const project=(lines,transform)=>lines.map(line=>line.map(p=>transform.forward(p)));
function selectRoads(root,ids){
 const rows=children(root,'road').filter(node=>ids.has(node.attributes.id));
 if(rows.length!==ids.size)throw Error('所选道路已变化或 ID 重复，请重新选择');
 return new Map(network(rows).map(road=>[road.id,road]));
}

export function refineMapGeoreference(gtXml,editedXml,{proj4,coarse,pairs,radius=12}={}){
 if(typeof coarse!=='string'||!Array.isArray(pairs)||pairs.length<1||pairs.length>8||!Number.isFinite(radius)||radius<1||radius>30)throw Error('请提供初次校准结果及 1–8 对有效的重叠线路');
 const gtRoot=typeof gtXml==='string'?parseXml(gtXml):gtXml,editedRoot=typeof editedXml==='string'?parseXml(editedXml):editedXml;
 const gt=calibrationFrame(gtRoot,proj4,false),edited=calibrationFrame(editedRoot,proj4,true);
 const coarseCrs=new proj4.Proj(coarse),initialTransform=proj4(edited.crs,gt.crs),coarseTransform=proj4(coarseCrs,gt.crs);
 const gtRoads=selectRoads(gtRoot,new Set(pairs.map(p=>p.reference.roadId))),editedRoads=selectRoads(editedRoot,new Set(pairs.map(p=>p.edited.roadId)));
 const data=pairs.map(({reference,edited:source})=>{
  const gtLines=paths(gtRoads.get(reference.roadId),reference,gt.frame);
  const nativeLines=paths(editedRoads.get(source.roadId),source,edited.frame);
  const coarseLines=project(nativeLines,coarseTransform),sourceSegments=segments(coarseLines);
  const nativeSegments=nativeLines.flatMap(line=>line.slice(1).map((end,i)=>[(line[i][0]+end[0])*.5,(line[i][1]+end[1])*.5]));
  if(sourceSegments.length!==nativeSegments.length)throw Error('选中线形含退化几何，请缩小选段范围');
  return {gtLines,nativeLines,coarseLines,reference:segments(gtLines),edited:sourceSegments,native:nativeSegments};
 });
 const minimum=pair=>Math.max(6,Math.ceil(pair.edited.length*.08));
 let x=0,y=0,axisOnly=false;
 for(let i=0;i<16;i++){
  const byPair=data.map(pair=>correspondence(pair,x,y,radius));
  if(byPair.some((m,k)=>m.length<minimum(data[k])))throw Error('有选段缺少足够的平行重叠，请核对道路、车道或缩小里程范围');
  const shift=fitStep(byPair.flat());
  x+=shift.x;y+=shift.y;axisOnly=shift.axisOnly;
  if(Math.hypot(x,y)>radius*1.5)throw Error('局部修正超出搜索范围，请重新选择对应线');
  if(Math.hypot(shift.x,shift.y)<.003)break;
 }
 const correction=shiftCalibrationOrigin(proj4,coarseCrs,gt.crs,coarse,{x,y});
 const transform=proj4(new proj4.Proj(correction.georeference),gt.crs);
 const results=data.map(pair=>{
  const matched=correspondence(pair,x,y,radius);
  if(matched.length<minimum(pair))throw Error('精配准后有选段缺少足够的重叠采样，请缩小里程范围');
  const compare=projector=>matched.map(m=>{
   const point=projector.forward(m.native);
   return closest(...point,pair.reference).distance;
  });
  return {before:compare(initialTransform),coarse:compare(coarseTransform),after:compare(transform),total:pair.edited.length};
 });
 const combined=key=>stats(results.flatMap(row=>row[key]));
 const before=combined('before'),first=combined('coarse'),after=combined('after');
 const report=results.map(row=>({before:stats(row.before),coarse:stats(row.coarse),after:stats(row.after),total:row.total}));
 const reliable=after.samples>=10&&after.rmse+.005<first.rmse&&report.every(row=>row.after.rmse<=row.coarse.rmse+.1);
 return {...correction,x,y,axisOnly,before,coarse:first,after,pairs:report,reliable,
  overlay:{reference:data.flatMap(pair=>pair.gtLines.flat()),
   before:data.flatMap(pair=>pair.coarseLines.flat()),after:data.flatMap(pair=>project(pair.nativeLines,transform).flat())}};
}
