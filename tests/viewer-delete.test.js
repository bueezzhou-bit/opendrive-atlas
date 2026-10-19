import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {deleteViewerRoad} from '../src/domain/viewer-delete.js';
import {connectViewerXml} from '../src/domain/viewer-connect.js';
import {parseXml,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad} from '../src/domain/viewer-map.js';
const demo=await readFile(new URL('../src/web/examples/viewer-demo.xodr',import.meta.url),'utf8');
const a=demo.match(/<road id="3"[\s\S]*?<\/road>/)[0],b=a.replace('<road id="3"','<road id="B.2"').replace('y="-210"','y="300"');
const source=`<OpenDRIVE><header/>${a}${b}</OpenDRIVE>`;
test('delete connector cleans reciprocal road and endpoint lane links before reconnect',()=>{
 const connected=connectViewerXml(source,'3','B.2'),deleted=deleteViewerRoad(connected.xml,connected.id);
 const roads=children(parseXml(deleted.xml),'road').map(parseViewerRoad);
 assert.equal(roads.length,2);assert.equal(deleted.cleanedRoads,2);
 for(const r of roads){assert.equal(r.links.length,0);for(const s of r.sections)for(const l of s.lanes)assert.equal(l.links.length,0);}
 assert.equal(children(parseXml(connectViewerXml(deleted.xml,'3','B.2').xml),'road').length,3);
 assert.throws(()=>deleteViewerRoad(source,'missing'),/找不到/);
 assert.throws(()=>deleteViewerRoad(deleteViewerRoad(source,'3').xml,'B.2'),/最后/);
});
test('deletion preserves comments and cleans empty junctions and controllers',()=>{
 const xml=source.replace('<header/>','<header/><!-- preserved -->').replace('</OpenDRIVE>','<junction id="j"><connection id="0" incomingRoad="3" connectingRoad="B.2"/></junction><controller id="c"><control signalId="s2"/></controller></OpenDRIVE>');
 const result=deleteViewerRoad(xml,'3');assert.ok(result.xml.includes('<!-- preserved -->'));assert.equal(children(parseXml(result.xml),'junction').length,0);assert.equal(children(parseXml(result.xml),'controller').length,0);
});
