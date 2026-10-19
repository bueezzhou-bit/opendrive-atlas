import test from 'node:test';
import assert from 'node:assert/strict';
import {importStructureTemplate} from '../src/domain/viewer-structure-template.js';
import {createViewerRoundabout} from '../src/domain/viewer-roundabout.js';
import {groupMovePoints,moveViewerGroup} from '../src/domain/viewer-groups.js';
import {parseXml,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad,sampleViewerRoad} from '../src/domain/viewer-map.js';
const blank='<OpenDRIVE><header revMajor="1" revMinor="6"/></OpenDRIVE>';
test('template import namespaces internal references and supports repeat import and rigid group moves',()=>{
 const template={name:'Test & "<roundabout>" O\'Brien',center:{x:0,y:0,z:0},xml:createViewerRoundabout(blank,{radius:25,armCount:3}).xml};
 const first=importStructureTemplate(blank,template,{x:100,y:200,z:5,rotation:30}),second=importStructureTemplate(first.xml,template,{x:400,y:500});
 const root=parseXml(second.xml),roads=children(root,'road').map(parseViewerRoad),ids=new Set(roads.map(r=>r.id));assert.equal(ids.size,roads.length);assert.equal(roads.length,first.catalog.length*2);
 for(const road of roads)for(const link of road.links)if(link.elementType==='road')assert(ids.has(link.elementId));
 const group={kind:'template',id:first.catalog[0].templateId},before=groupMovePoints(second.xml,group),moved=moveViewerGroup(second.xml,group,{x:10,y:-20,z:3,rotation:0}),after=groupMovePoints(moved.xml,group);
 assert.equal(before.points.length,after.points.length);for(let i=0;i<before.points.length;i++){assert(Math.abs(after.points[i].x-before.points[i].x-10)<1e-5);assert(Math.abs(after.points[i].y-before.points[i].y+20)<1e-5);assert(Math.abs(after.points[i].z-before.points[i].z-3)<1e-5);}
 assert.equal(sampleViewerRoad(roads[0],2).templateId,group.id);
 assert.equal(sampleViewerRoad(roads[0],2).templateName,template.name);
});
