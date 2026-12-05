import {evaluateSegment,pointOnRoad} from './geometry.js';
import {calibrationFrame,calibrationRoad} from './viewer-georeference-calibration.js';
import {sampleViewerRoad} from './viewer-map.js';
import {children,parseXml} from './xml-lite.js';

function mapContext(xml,proj4,editable){
 const root=typeof xml==='string'?parseXml(xml):xml,{frame,crs}=calibrationFrame(root,proj4,editable);
 const [x,y,,heading]=frame.offset,c=Math.cos(heading),s=Math.sin(heading);
 const absolute=(a,b)=>[x+c*a-s*b,y+s*a+c*b];
 return {crs,absolute,roads:children(root,'road').map(calibrationRoad)};
}

function planGeometry(map){
 const step=Math.max(2,map.roads.reduce((sum,road)=>sum+road.length,0)/30000);
 return map.roads.map(road=>{
  // Mesh sampling is local to the road so large source offsets do not eat its lane widths.
  const first=road.geometrySegments[0],mesh=sampleViewerRoad(road,step,[first.x,0,-first.y],{planView:true});
  const local=([x,,z])=>[first.x+x,first.y-z];
  const footprints=[],points=[],repeats=[];
  function place(object){
   const [x,y]=local(object.p),c=Math.cos(object.heading),s=Math.sin(object.heading);
   const at=(u,v)=>[x+c*u-s*v,y+s*u+c*v];
   const length=Number(object.length),width=Number(object.width),radius=Number(object.radius);
   if(length>0&&width>0)footprints.push({points:[at(-length/2,-width/2),at(length/2,-width/2),at(length/2,width/2),at(-length/2,width/2)],closed:true});
   else if(radius>0)footprints.push({points:Array.from({length:16},(_,i)=>at(radius*Math.cos(i*Math.PI/8),radius*Math.sin(i*Math.PI/8))),closed:true});
   else points.push([x,y]);
  }
  for(const [index,object] of mesh.objects.entries()){
   if(object.surfaceMarkExtent)continue;
   if(object.renderRepeat?.placements.length){
    for(const placement of object.renderRepeat.placements){
     if(placement.end)repeats.push([local(placement.p),local(placement.end.p)]);else place(placement);
    }
    continue;
   }
   const [x,y]=local(object.p),c=Math.cos(object.heading),s=Math.sin(object.heading);
   let outlined=false;
   for(const outline of road.objectMarkings[index]?.outlines??[]){
    const corners=[...outline.local.map(p=>[x+Number(p.u)*c-Number(p.v)*s,y+Number(p.u)*s+Number(p.v)*c]),
     ...outline.road.map(p=>{const {x,y}=pointOnRoad(road,Number(p.s),Number(p.t));return [x,y];}),
     ...outline.global.map(p=>[Number(p.x),Number(p.y)])].filter(p=>p.every(Number.isFinite));
    if(corners.length<2)continue;
    footprints.push({points:corners,closed:corners.length>2&&!['false','0'].includes(outline.closed)});outlined=true;
   }
   if(!outlined)place(object);
  }
  const reference=road.geometrySegments.map(segment=>{
   const count=Math.max(1,Math.ceil(segment.length/step));
   return Array.from({length:count+1},(_,i)=>{const {x,y}=evaluateSegment(segment,segment.length*i/count);return [x,y];});
  });
  return {local,mesh,footprints,points,repeats,reference,signals:mesh.signals.map(o=>local(o.p))};
 });
}

function projectPlan(roads,map,transform){
 return roads.map(({local,mesh,footprints,points,repeats,reference,signals})=>{
  const bounds=[Infinity,Infinity,-Infinity,-Infinity],projected=transform?new Map():null;
  const project=([x,y])=>{
   let row=projected?.get(x),cached=row?.get(y);
   if(cached)return cached;
   const absolute=map.absolute(x,y),[a,b]=transform?transform.forward(absolute):absolute;
   if(!Number.isFinite(a)||!Number.isFinite(b))throw Error('地图点超出投影适用范围');
   bounds[0]=Math.min(bounds[0],a);bounds[1]=Math.min(bounds[1],b);
   bounds[2]=Math.max(bounds[2],a);bounds[3]=Math.max(bounds[3],b);
   if(projected){if(!row)projected.set(x,row=new Map());row.set(y,[a,b]);}
   return [a,b];
  };
  const vertices=values=>{
   const data=new Float64Array(values.length/3*2);
   for(let i=0,j=0;i<values.length;i+=3,j+=2)data.set(project(local([values[i],0,values[i+2]])),j);
   return data;
  };
  return {bounds,positions:vertices(mesh.positions),white:vertices(mesh.white),yellow:vertices(mesh.yellow),
   edges:vertices(mesh.edges),laneBoundaries:vertices(mesh.laneBoundaries),centers:vertices(mesh.centers),
   footprints:footprints.map(outline=>({...outline,points:outline.points.map(project)})),
   points:points.map(project),signals:signals.map(project),repeats:repeats.map(line=>line.map(project)),reference:reference.map(line=>line.map(project))};
 });
}

export function calibrationMapPlan(gtXml,editedXml,{proj4,before,after}){
 return createCalibrationMapPlanner(gtXml,editedXml,proj4)({before,after});
}

export function createCalibrationMapPlanner(gtXml,editedXml,proj4){
 const gt=mapContext(gtXml,proj4,false),edited=mapContext(editedXml,proj4,true);
 const reference=planGeometry(gt),source=planGeometry(edited);
 return ({before,after,afterOnly=false})=>{
  const final=proj4(new proj4.Proj(after),gt.crs);
  if(afterOnly)return {after:projectPlan(source,edited,final)};
  const first=proj4(before?new proj4.Proj(before):edited.crs,gt.crs);
  return {reference:projectPlan(reference,gt),before:projectPlan(source,edited,first),after:projectPlan(source,edited,final)};
 };
}
