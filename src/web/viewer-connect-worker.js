import {repairRouteIssue} from '/domain/viewer-route-repair.js';
import {importStructureTemplate} from '/domain/viewer-structure-template.js';
import {readJunctionContext} from '/domain/viewer-junction-context.js';
import {readJunctionTraffic,patchJunctionTraffic} from '/domain/junction-traffic.js';
import {placeJunctionTraffic} from '/domain/junction-traffic-placement.js';
import {createRoad,configureRoad,createViewerRoundabout,readRoadDesign} from '/domain/viewer-design.js';
import {groupMovePoints,moveViewerGroup} from '/domain/viewer-groups.js';
import {roadShapePoints,editRoadShape,extendRoadShape,moveRoad} from '/domain/viewer-shape.js';
import { connectViewerXml } from '/domain/viewer-connect.js';
import { deleteViewerRoad,deleteViewerJunction,deleteViewerRoads } from '/domain/viewer-delete.js';
import { assignViewerJunction } from '/domain/viewer-junction.js';
import { connectViewerJunction } from '/domain/viewer-junction-connect.js';
import {optimizeViewerRoad,optimizeViewerJunction,laneEditorOptions,editLaneMovements,createViewerJunctionMovements} from '/domain/viewer-optimize.js';
self.onmessage=async({data:{file,fromId,toId,vertexBudget,action='connect',roadId,junctionId,fromEnd,toEnd,mappings,arms,points,distance,pointCount,design,transform,roundabout,group,template,placement,roadIds,diagnostic,traffic,origin}})=>{
  try{
    const xml=await file.text();
    if(action==='junctionContext'){self.postMessage({type:'junctionContext',...readJunctionContext(xml,junctionId)});return;}
    if(action==='junctionTraffic'){const result=readJunctionTraffic(xml,junctionId);result.items=placeJunctionTraffic(xml,result.items,origin,{step:file.size>100*1024*1024?5:2});for(const item of result.items)if(item.placementWarning)result.warnings.push(item.placementWarning);self.postMessage({type:'junctionTraffic',...result});return;}
    if(action==='groupPoints'){self.postMessage({type:'points',...groupMovePoints(xml,group)});return;}
    if(action==='designOptions'){self.postMessage({type:'design',...readRoadDesign(xml,roadId)});return;}
    if(action==='shapePoints'){const adjusted=Array.isArray(points);const source=adjusted&&points.length!==pointCount?editRoadShape(xml,roadId,points).xml:xml;self.postMessage({type:'points',adjusted,points:adjusted&&points.length===pointCount?points:roadShapePoints(source,roadId,pointCount)});return;}
    if(action==='laneOptions'){self.postMessage({type:'options',...laneEditorOptions(xml,fromId,toId,fromEnd,toEnd)});return;}
    const options={vertexBudget,step:file.size>100*1024*1024?5:2};
    const result=action==='configureJunctionTraffic'?patchJunctionTraffic(xml,junctionId,traffic):action==='repairRouteIssue'?repairRouteIssue(xml,diagnostic):action==='deleteRoads'?deleteViewerRoads(xml,roadIds):action==='importTemplate'?importStructureTemplate(xml,template,placement):action==='deleteJunction'?deleteViewerJunction(xml,junctionId):action==='moveGroup'?moveViewerGroup(xml,group,transform):action==='moveRoad'?moveRoad(xml,roadId,transform):action==='createRoad'?createRoad(xml,points,design):action==='roundabout'?createViewerRoundabout(xml,roundabout):action==='configureRoad'?configureRoad(xml,roadId,design):action==='extendShape'?extendRoadShape(xml,roadId,distance):action==='shape'?editRoadShape(xml,roadId,points):action==='laneConnect'?editLaneMovements(xml,fromId,toId,junctionId,fromEnd,toEnd,mappings):action==='junctionMovements'?createViewerJunctionMovements(xml,junctionId,arms,options.vertexBudget):action==='optimizeRoad'?optimizeViewerRoad(xml,roadId):action==='optimizeJunction'?optimizeViewerJunction(xml,junctionId):action==='connectJunction'?connectViewerJunction(xml,fromId,toId,junctionId,options):action==='junction'?assignViewerJunction(xml,roadId,junctionId):action==='delete'?deleteViewerRoad(xml,roadId):connectViewerXml(xml,fromId,toId,options);
    const output=new File([result.xml],file.name.replace(/(?:_connected|_edited)?\.xodr$/i,'')+'_edited.xodr',{type:'application/xml'});
    if(output.size>512*1024*1024)throw new Error('编辑后文件超过 512 MiB，请先分区');
    self.postMessage({type:'done',file:output,id:result.id,length:result.length,vertices:result.vertices,removed:result.removed,batchDeleted:result.batchDeleted,junctionDeleted:result.junctionDeleted,removedRoadIds:result.removedRoadIds,cleanedRoads:result.cleanedRoads,direct:result.direct,junctionEdited:result.junctionEdited,junctionCreated:result.junctionCreated,junctionBatch:result.junctionBatch,movementCount:result.movementCount,junctionId:result.junctionId,optimized:result.optimized,affected:result.affected,report:result.report,catalog:result.catalog,trafficEdited:result.trafficEdited,trafficId:result.trafficId});
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
