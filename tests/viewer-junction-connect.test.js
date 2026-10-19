import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {connectViewerJunction} from '../src/domain/viewer-junction-connect.js';
import {parseXml,children,child} from '../src/domain/xml-lite.js';
const demo=await readFile(new URL('../src/web/examples/viewer-demo.xodr',import.meta.url),'utf8'),a=demo.match(/<road id="3"[\s\S]*?<\/road>/)[0];
test('additional junction movement preserves existing movement and rejects duplicate or foreign endpoint',()=>{
 const b=a.replace('<road id="3"','<road id="B"').replace('y="-210"','y="300"'),c=b.replace('<road id="B"','<road id="C"').replace('x="0"','x="80"');
 const source=`<OpenDRIVE>${a}${b}${c}</OpenDRIVE>`,first=connectViewerJunction(source,'3','B','J1'),second=connectViewerJunction(first.xml,'3','C','J1');
 const root=parseXml(second.xml),junction=children(root,'junction')[0],connections=children(junction,'connection');
 assert.ok(connections.some(n=>n.attributes.connectingRoad===first.id));assert.ok(connections.some(n=>n.attributes.connectingRoad===second.id));
 const outer=children(root,'road').find(n=>n.attributes.id==='3');assert.equal(child(child(outer,'link'),'successor').attributes.elementId,'J1');
 assert.throws(()=>connectViewerJunction(second.xml,'3','C','J1'),/已存在/);assert.throws(()=>connectViewerJunction(second.xml,'3','C','J2'),/其他/);
});
