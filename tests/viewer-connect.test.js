import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { connectViewerXml } from '../src/domain/viewer-connect.js';
import { parseXml, children } from '../src/domain/xml-lite.js';
import { parseViewerRoad, surfacePoint } from '../src/domain/viewer-map.js';

const demo=await readFile(new URL('../src/web/examples/viewer-demo.xodr',import.meta.url),'utf8');
const a=demo.match(/<road id="3"[\s\S]*?<\/road>/)[0];
const b=a.replace('<road id="3"','<road id="B.2"').replace('y="-210"','y="300"');
const source=`<OpenDRIVE><header revMajor="1" revMinor="4"/>${a}${b}</OpenDRIVE>`;
test('viewer connection exports reciprocal links, preserves signals, and closes both interfaces',()=>{
  const result=connectViewerXml(source,'3','B.2');
  const roads=children(parseXml(result.xml),'road').map(parseViewerRoad),from=roads.find(r=>r.id==='3'),to=roads.find(r=>r.id==='B.2'),newRoad=roads.find(r=>r.id===result.id);
  assert.equal(roads.length,3);assert.equal(from.links[0].elementId,result.id);assert.equal(to.links[0].elementId,result.id);
  assert.equal(from.signals[0].id,'s2');assert.equal(to.signals[0].id,'s2');
  for(const [left,right]of[[from,newRoad],[newRoad,to]]){
    assert.ok(Math.hypot(...surfacePoint(left,left.length,0).map((v,i)=>v-surfacePoint(right,0,0)[i]))<1e-6);
    for(const lane of left.sections.at(-1).lanes.filter(l=>l.id)){
      const id=lane.links.find(l=>l.type==='successor').id,target=right.sections[0].lanes.find(l=>String(l.id)===id);
      assert.equal(target.links.find(l=>l.type==='predecessor').id,String(lane.id));
    }
  }
  assert.throws(()=>connectViewerXml(result.xml,'3','B.2'),/successor/);
});
test('invalid pair and backwards alignment fail before creating an output',()=>{
  assert.throws(()=>connectViewerXml(source,'3','3'),/不同/);
  assert.throws(()=>connectViewerXml(source,'3','missing'),/找不到/);
  assert.throws(()=>connectViewerXml(source,'B.2','3'),/朝向/);
  assert.throws(()=>connectViewerXml(demo,'1','2'),/successor/);
  assert.throws(()=>connectViewerXml(source,'3','B.2',{vertexBudget:0}),/预算/);
});

test('commented XML examples are preserved and do not participate in road selection',()=>{
  const commented=source.replace('<header','<!--'+a+'--><header');
  const result=connectViewerXml(commented,'3','B.2');assert.ok(result.xml.includes('<!--'+a+'-->'));
});
