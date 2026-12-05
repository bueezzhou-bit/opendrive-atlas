import {calibrationPointNetworks,refineMapFromPoints} from '/domain/viewer-georeference-point-fit.js';
import {calibrationMapPlan} from '/domain/viewer-calibration-map.js';
import '/vendor/proj4.js';
import {calibrateMapGeoreference} from '/domain/viewer-georeference-calibration.js';
import {calibrationRoadInventory,refineMapGeoreference} from '/domain/viewer-georeference-refinement.js';
import {relocateMap} from '/domain/map-geolocation.js';

self.onmessage=async({data:{reference,edited,radius,mode,coarse,pairs}})=>{
 try{
  const [gt,source]=await Promise.all([reference.text(),edited.text()]);
  if(mode==='inventory'){
   self.postMessage({inventory:[calibrationRoadInventory(gt),calibrationRoadInventory(source)]});return;
  }
  const proj4=globalThis.proj4;
  if(mode==='point-inventory'){
   self.postMessage({networks:calibrationPointNetworks(gt,source,{proj4,coarse})});return;
  }
  const result=mode==='point-refine'?refineMapFromPoints(gt,source,{proj4,coarse,pairs}):
   mode==='refine'?refineMapGeoreference(gt,source,{proj4,coarse,pairs,radius}):
   calibrateMapGeoreference(gt,source,{proj4,radius});
  const file=await relocateMap(edited,null,{georeference:result.georeference});
  const plan=calibrationMapPlan(gt,source,{proj4,before:coarse,after:result.georeference});
  const buffers=Object.values(plan).flatMap(roads=>roads.flatMap(road=>
   [road.positions,road.white,road.yellow,road.edges,road.laneBoundaries,road.centers].map(values=>values.buffer)));
  self.postMessage({result,file,plan},buffers);
 }catch(error){self.postMessage({error:error.message});}
};
