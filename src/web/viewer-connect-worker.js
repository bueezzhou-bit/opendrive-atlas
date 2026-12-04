import {mapDraftImpact} from '/domain/viewer-map-impact.js';
import {readSurfaceMarkEditor,patchSurfaceMark} from '/domain/viewer-surface-mark-edit.js';
import {laneLocations} from '/domain/lane-location.js';
import {readLaneProperties,editLaneProperties} from '/domain/viewer-lane-properties.js';
import {repairRouteIssue} from '/domain/viewer-route-repair.js';
import {importStructureTemplate} from '/domain/viewer-structure-template.js';
import {mergeViewerMaps} from '/domain/viewer-map-merge.js';
import {registerViewerMapGroup,mapRegistrationBounds} from '/domain/viewer-map-registration.js';
import {readJunctionContext} from '/domain/viewer-junction-context.js';
import {readJunctionTraffic,patchJunctionTraffic} from '/domain/junction-traffic.js';
import {placeJunctionTraffic} from '/domain/junction-traffic-placement.js';
import {createRoad,configureRoad,createViewerRoundabout,readRoadDesign} from '/domain/viewer-design.js';
import {groupMovePoints,moveViewerGroup} from '/domain/viewer-groups.js';
import {roadShapePoints,readRoadShapeOptions,editRoadShape,extendRoadShape,moveRoad} from '/domain/viewer-shape.js';
import { connectViewerXml } from '/domain/viewer-connect.js';
import { deleteViewerRoad,deleteViewerJunction,deleteViewerRoads } from '/domain/viewer-delete.js';
import { assignViewerJunction } from '/domain/viewer-junction.js';
import { connectViewerJunction } from '/domain/viewer-junction-connect.js';
import {buildViewerRoadIndex} from '/domain/viewer-road-index.js';
import {optimizeViewerRoad,optimizeViewerJunction,laneEditorOptions,editLaneMovements,createViewerJunctionMovements} from '/domain/viewer-optimize.js';
self.onmessage=async({data:{file,scopedXml,mapToken,fromId,toId,vertexBudget,action='connect',roadId,junctionId,fromEnd,toEnd,mappings,arms,points,distance,endpoint,pointCount,design,transform,roundabout,group,template,placement,roadIds,diagnostic,traffic,surfaceMark,origin,shapeOptions,laneChanges,targets,importedFile,baseName,registration}})=>{
  try{
    const xml=scopedXml??await file.text();
    if(action==='mergeMap'&&placement?.mode==='geographic'&&!globalThis.proj4)await import('/vendor/proj4.js');
    if(action==='mapDraftImpact'){self.postMessage({type:'impact',...mapDraftImpact(xml,await importedFile.text())});return;}
    if(action==='readSurfaceMarks'){self.postMessage({type:'surfaceMarks',roads:readSurfaceMarkEditor(xml,{roadId,junctionId})});return;}
    if(action==='junctionContext'){self.postMessage({type:'junctionContext',...readJunctionContext(xml,junctionId)});return;}
    if(action==='junctionTraffic'){const result=readJunctionTraffic(xml,junctionId);result.items=placeJunctionTraffic(xml,result.items,origin,{step:file.size>100*1024*1024?5:2});for(const item of result.items)if(item.placementWarning)result.warnings.push(item.placementWarning);self.postMessage({type:'junctionTraffic',...result});return;}
    if(action==='mapRegistrationBounds'){self.postMessage({type:'bounds',...mapRegistrationBounds(xml)});return;}
    if(action==='groupPoints'){self.postMessage({type:'points',...groupMovePoints(xml,group)});return;}
    if(action==='designOptions'){self.postMessage({type:'design',...readRoadDesign(xml,roadId)});return;}
    if(action==='shapeDirections'){self.postMessage({type:'directions',...readRoadShapeOptions(xml,roadId,{points,options:shapeOptions})});return;}
    if(action==='shapePoints'){
      const adjusted=Array.isArray(points),resampling=adjusted&&points.length!==pointCount;
      if(resampling&&shapeOptions?.controlHeadings?.slice(1,-1).some(value=>value!=null))throw Error('存在手动内部朝向，请先完成调整并更新地图，再重新采样控制点');
      const source=resampling?editRoadShape(xml,roadId,points,shapeOptions).xml:xml,nextPoints=adjusted&&!resampling?points:roadShapePoints(source,roadId,pointCount),nextOptions={...shapeOptions};
      if(resampling&&shapeOptions?.controlHeadings){nextOptions.controlHeadings=Array(nextPoints.length).fill(null);nextOptions.controlHeadings[0]=shapeOptions.controlHeadings[0];nextOptions.controlHeadings[nextPoints.length-1]=shapeOptions.controlHeadings.at(-1);}
      self.postMessage({type:'points',adjusted,...readRoadShapeOptions(source,roadId,{points:nextPoints,options:nextOptions}),points:nextPoints,shapeOptions:nextOptions});return;
    }
    if(action==='laneLocations'){const source=design?configureRoad(xml,roadId,design).xml:xml;self.postMessage({type:'laneLocations',items:laneLocations(source,roadId,targets,origin)});return;}
    if(action==='laneProperties'){self.postMessage({type:'laneProperties',sections:readLaneProperties(xml,roadId)});return;}
    if(action==='laneOptions'){self.postMessage({type:'options',...laneEditorOptions(xml,fromId,toId,fromEnd,toEnd)});return;}
    const options={vertexBudget,step:file.size>100*1024*1024?5:2};
    const result=action==='mergeMap'?mergeViewerMaps(xml,await importedFile.text(),{baseName,name:importedFile.name,placement,proj4:globalThis.proj4}):action==='registerMapGroup'?registerViewerMapGroup(xml,group,registration):action==='editLaneProperties'?{...editLaneProperties(xml,roadId,laneChanges),id:roadId,affected:[roadId]}:action==='configureSurfaceMark'?patchSurfaceMark(xml,surfaceMark):action==='configureJunctionTraffic'?patchJunctionTraffic(xml,junctionId,traffic):action==='repairRouteIssue'?repairRouteIssue(xml,diagnostic):action==='deleteRoads'?deleteViewerRoads(xml,roadIds):action==='importTemplate'?importStructureTemplate(xml,template,placement):action==='deleteJunction'?deleteViewerJunction(xml,junctionId):action==='moveGroup'?moveViewerGroup(xml,group,transform):action==='moveRoad'?moveRoad(xml,roadId,transform):action==='createRoad'?createRoad(xml,points,design):action==='roundabout'?createViewerRoundabout(xml,roundabout):action==='configureRoad'?configureRoad(xml,roadId,design):action==='extendShape'?extendRoadShape(xml,roadId,distance,endpoint):action==='shape'?editRoadShape(xml,roadId,points,shapeOptions):action==='laneConnect'?editLaneMovements(xml,fromId,toId,junctionId,fromEnd,toEnd,mappings):action==='junctionMovements'?createViewerJunctionMovements(xml,junctionId,arms,options.vertexBudget):action==='optimizeRoad'?optimizeViewerRoad(xml,roadId):action==='optimizeJunction'?optimizeViewerJunction(xml,junctionId):action==='connectJunction'?connectViewerJunction(xml,fromId,toId,junctionId,options):action==='junction'?assignViewerJunction(xml,roadId,junctionId):action==='delete'?deleteViewerRoad(xml,roadId):connectViewerXml(xml,fromId,toId,options);
    const output=new File([result.xml],file.name.replace(/(?:_connected|_edited)?\.xodr$/i,'')+'_edited.xodr',{type:'application/xml'});
    if(output.size>512*1024*1024)throw new Error('编辑后文件超过 512 MiB，请先分区');
    const mapIndex=mapToken?await buildViewerRoadIndex(output,crypto.randomUUID()):undefined;
    self.postMessage({type:'done',file:output,mapIndex,id:result.id,length:result.length,vertices:result.vertices,removed:result.removed,batchDeleted:result.batchDeleted,junctionDeleted:result.junctionDeleted,removedRoadIds:result.removedRoadIds,cleanedRoads:result.cleanedRoads,direct:result.direct,junctionEdited:result.junctionEdited,junctionCreated:result.junctionCreated,junctionBatch:result.junctionBatch,movementCount:result.movementCount,junctionId:result.junctionId,optimized:result.optimized,affected:result.affected,report:result.report,catalog:result.catalog,mapGroupId:result.mapGroupId,trafficEdited:result.trafficEdited,trafficId:result.trafficId});
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
