import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {connectViewerXml} from '../src/domain/viewer-connect.js';
import {assignViewerJunction} from '../src/domain/viewer-junction.js';
import {deleteViewerRoad} from '../src/domain/viewer-delete.js';
import {parseXml,children,child} from '../src/domain/xml-lite.js';
const demo=await readFile(new URL('../src/web/examples/viewer-demo.xodr',import.meta.url),'utf8');
const a=demo.match(/<road id="3"[\s\S]*?<\/road>/)[0];
const source=y=>`<OpenDRIVE>${a}${a.replace('<road id="3"','<road id="B"').replace('y="-210"',`y="${y}"`)}</OpenDRIVE>`;
test('common junction assignment emits lane mappings and deletion cleans junction references',()=>{
 const connected=connectViewerXml(source(300),'3','B');
 const result=assignViewerJunction(connected.xml,connected.id,'J1');
 const root=parseXml(result.xml),j=child(root,'junction');assert.equal(j.attributes.id,'J1');
 assert.ok(children(j,'connection').length>0);
 for(const c of children(j,'connection'))assert.ok(children(c,'laneLink').length);
 const roads=children(root,'road');assert.equal(roads.find(r=>r.attributes.id===connected.id).attributes.junction,'J1');
 assert.equal(child(child(roads[0],'link'),'successor').attributes.elementType,'junction');
 const deleted=deleteViewerRoad(result.xml,connected.id);assert.equal(children(parseXml(deleted.xml),'junction').length,0);
});
test('coincident endpoints connect directly without a zero-length road',()=>{
 const result=connectViewerXml(source(210),'3','B');assert.equal(result.direct,true);assert.equal(children(parseXml(result.xml),'road').length,2);
});
