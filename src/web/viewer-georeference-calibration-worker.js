import {calibrationPointNetworks,refineMapFromPoints} from '/domain/viewer-georeference-point-fit.js';
import {createCalibrationMapPlanner} from '/domain/viewer-calibration-map.js';
import {parseXml} from '/domain/xml-lite.js';
import '/vendor/proj4.js';
import {calibrateMapGeoreference} from '/domain/viewer-georeference-calibration.js';
import {calibrationRoadInventory,refineMapGeoreference} from '/domain/viewer-georeference-refinement.js';
import {relocateMap} from '/domain/map-geolocation.js';

let session,queue=Promise.resolve();
self.onmessage=({data})=>{queue=queue.then(()=>handle(data));};
async function handle({id,reference,edited,radius,mode,coarse,pairs}){
 try{
  if(reference&&edited){
   const [gt,source]=await Promise.all([reference.text(),edited.text()]);
   session={gt:parseXml(gt),source:parseXml(source),edited,planner:null};
  }
  const {gt,source}=session;
  if(mode==='inventory'){
   self.postMessage({id,inventory:[calibrationRoadInventory(gt),calibrationRoadInventory(source)]});return;
  }
  const proj4=globalThis.proj4;
  if(mode==='point-inventory'){
   self.postMessage({id,networks:calibrationPointNetworks(gt,source,{proj4,coarse})});return;
  }
  self.postMessage({id,progress:'正在拟合配准参数…'});
  const result=mode==='point-refine'?refineMapFromPoints(gt,source,{proj4,coarse,pairs}):
   mode==='refine'?refineMapGeoreference(gt,source,{proj4,coarse,pairs,radius}):
   calibrateMapGeoreference(gt,source,{proj4,radius});
  const file=await relocateMap(session.edited,null,{georeference:result.georeference});
  self.postMessage({id,progress:'已计算配准参数，正在生成道路叠图…'});
  session.planner??=createCalibrationMapPlanner(gt,source,proj4);
  const plan=session.planner({before:coarse,after:result.georeference,afterOnly:Boolean(coarse)});
  const buffers=Object.values(plan).flatMap(roads=>roads.flatMap(road=>
   [road.positions,road.white,road.yellow,road.edges,road.laneBoundaries,road.centers].map(values=>values.buffer)));
  self.postMessage({id,result,file,plan},buffers);
 }catch(error){self.postMessage({id,error:error.message});}
}
