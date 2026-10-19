import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parseXml,children,child} from '../src/domain/xml-lite.js';
import {importStructureTemplate} from '../src/domain/viewer-structure-template.js';
import {parseViewerRoad,profileValue} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';

const expected=[
 ['15794f0dff5911837e6059ed628618ad666b3526748b698c0be25cdef7b27f70',98,12],
 ['a6f47c763e09cdf34e759540eef8ef9399e2d899d8eaa33054a5203bceb5494b',68,8],
 ['a711706c130c12b788538439fa326f95c92b2486cff810c3001e8c5e04098299',279,34],
 ['1f334fab0f430819a93ad9f0c4a18cec8ff0c4d208412fa77eabaacdb327360d',242,27],
 ['d01a356d8f5bfb2e508347d08cfaa09f4f395062187038ba8b4212141e354e37',259,21],
 ['0e1d68c9a37a6052b95d76c8bdee32da879deac7e8a82566e8bd1d57b2fa5abc',167,24],
 ['b76247ec1796b072df79c018402cb7f3312a91c3c09af044954a7f4df06b4ef2',234,31]
];
const catalog=JSON.parse(readFileSync('src/web/templates/source-catalog.json','utf8'));
const templates=expected.map((_,i)=>JSON.parse(readFileSync(`src/web/templates/source-carla-town0${i+1}.json`,'utf8')));
const blank='<OpenDRIVE><header revMajor="1" revMinor="6"/></OpenDRIVE>';

test('CARLA library retains all seven pinned whole source files and the exact redistribution notice',()=>{
 const notice=readFileSync('src/web/templates/CARLA-LICENSE.txt','utf8');
 for(const [i,t]of templates.entries()){
  const root=parseXml(t.xml),[hash,roads,junctions]=expected[i];
  assert.equal(createHash('sha256').update(t.xml).digest('hex'),hash);
  assert.equal(t.sourceSha256,hash);assert.equal(Buffer.byteLength(t.xml),t.sourceBytes);
  assert.equal(children(root,'road').length,roads);assert.equal(children(root,'junction').length,junctions);
  assert.equal(t.roadIds.length,roads);assert.equal(t.junctionIds.length,junctions);assert.deepEqual(t.boundaryPorts,[]);
  assert.equal(t.license.notice,notice);assert.equal(t.license.id,'MIT');assert.match(notice,/Copyright \(c\) 2019 Computer Vision Center/);
  assert(catalog.templates.some(entry=>entry.id===t.id&&entry.sourceSha256===hash));
 }
 assert.equal(new Set(catalog.templates.map(t=>t.id)).size,catalog.templates.length);
});

test('complete CARLA templates import without losing lanes, source geometry, elevation, references or licensing',()=>{
 for(const t of templates){
  const source=parseXml(t.xml),result=importStructureTemplate(blank,t,t.center),root=parseXml(result.xml),before=children(source,'road'),after=children(root,'road');
  assert.equal(after.length,before.length);assert.equal(children(root,'junction').length,t.junctionIds.length);
  const roadIds=new Set(after.map(r=>r.attributes.id)),junctionIds=new Set(children(root,'junction').map(j=>j.attributes.id));
  for(const [i,r]of after.entries()){
   assert.deepEqual(child(r,'lanes'),child(before[i],'lanes'));
   const a=parseViewerRoad(before[i]),b=parseViewerRoad(r);
   for(const f of [0,.25,.7,1]){
    const station=a.length*f,p=pointOnRoad(a,station),q=pointOnRoad(b,station);
    for(const k of ['x','y','heading'])if(p[k]!==undefined)assert(Math.abs(p[k]-q[k])<1e-8);
    assert(Math.abs(profileValue(a.elevation,station)-profileValue(b.elevation,station))<1e-8);
   }
   for(const link of children(child(r,'link'),'predecessor').concat(children(child(r,'link'),'successor')))assert((link.attributes.elementType==='road'?roadIds:junctionIds).has(link.attributes.elementId));
   const provenance=JSON.parse(children(r,'userData').find(n=>n.attributes.code==='atlas.template.source').attributes.value);
   assert.equal(provenance.roadId,before[i].attributes.id);assert.equal(provenance.license.notice,t.license.notice);assert.equal(provenance.revision,t.sourceRevision);assert.equal(provenance.sha256,t.sourceSha256);
  }
  for(const j of children(root,'junction'))for(const c of children(j,'connection')){
   assert(roadIds.has(c.attributes.incomingRoad));assert(roadIds.has(c.attributes.connectingRoad));
  }
  assert.equal(result.catalog.filter(r=>r.templateId===result.catalog[0].templateId).length,before.length);
 }
 const first=importStructureTemplate(blank,templates[0]),twice=importStructureTemplate(first.xml,templates[0],{x:1500});
 const roads=children(parseXml(twice.xml),'road');assert.equal(new Set(roads.map(r=>r.attributes.id)).size,196);assert.notEqual(first.catalog[0].templateId,twice.catalog[0].templateId);
});
