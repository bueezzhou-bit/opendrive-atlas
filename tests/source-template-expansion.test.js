import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildRouteGraph} from '../src/domain/viewer-route.js';
import {parseViewerRoad} from '../src/domain/viewer-map.js';
import {parseXml,children} from '../src/domain/xml-lite.js';

const directory=new URL('../src/web/templates/',import.meta.url);
const catalog=JSON.parse(readFileSync(new URL('source-catalog.json',directory),'utf8'));
const baseline=JSON.parse(readFileSync(new URL('fixtures/source-template-baseline.json',import.meta.url),'utf8'));
const read=id=>JSON.parse(readFileSync(new URL(id+'.json',directory),'utf8'));

test('expanded catalog preserves every previous template payload, thumbnail and source license',()=>{
 for(const [id,hashes]of Object.entries(baseline)){
  assert(catalog.templates.some(entry=>entry.id===id),id+' was removed');
  for(const [suffix,hash]of Object.entries(hashes))assert.equal(createHash('sha256').update(readFileSync(new URL(id+suffix,directory))).digest('hex'),hash,id+suffix+' changed');
 }
});

test('source classifications keep canonical categories and expose populated, unambiguous subcategories',()=>{
 const canonical=new Set(['junction','roundabout','elevated','other']);
 const definitions=new Map(catalog.categoryDefinitions.map(def=>[def.id,def]));
 assert.equal(definitions.size,catalog.categoryDefinitions.length);
 for(const def of definitions.values()){
  assert(canonical.has(def.parent));assert(def.label.trim());
  assert(catalog.templates.some(entry=>entry.tags?.includes(def.id)),def.id+' is empty');
 }
 for(const entry of catalog.templates){
  assert(canonical.has(entry.category));assert(entry.tags?.length);
  for(const tag of entry.tags){assert(definitions.has(tag));assert.equal(definitions.get(tag).parent,entry.category);}
 }
});

test('new source templates come from a complete junction scan and include inspectable classification evidence',()=>{
 const scan=catalog.expansionAnalysis;
 assert.equal(scan.sourceSha256,catalog.sha256);
 assert.equal(Object.values(scan.familyCounts).reduce((a,b)=>a+b,0),scan.totalJunctions);
 assert.equal(Object.values(scan.approachCounts).reduce((a,b)=>a+b,0),scan.totalJunctions);
 assert(scan.totalRoads>30000&&scan.totalJunctions>2000);
 assert.equal(new Set(scan.addedTemplateIds).size,scan.addedTemplateIds.length);
 for(const id of scan.addedTemplateIds){
  assert(!Object.hasOwn(baseline,id));
  const entry=catalog.templates.find(t=>t.id===id),payload=read(id),proof=payload.classificationEvidence;
  assert(entry);assert.equal(payload.sourceSha256,catalog.sha256);
  assert.equal(proof.inferred,true);assert.equal(proof.completeJunction,true);
  assert.deepEqual(payload.junctionIds,[proof.sourceJunctionId]);
  assert.equal(proof.gapsDegrees.length,proof.approachCount);
  assert(Math.abs(proof.gapsDegrees.reduce((a,b)=>a+b,0)-360)<.6);
  if(entry.tags.includes('junction-multi'))assert(proof.approachCount>=5);
  if(entry.tags.includes('junction-merge'))assert(proof.approachCount===3&&Math.min(...proof.gapsDegrees)<45);
  assert(payload.roadIds.every(rid=>payload.sourceAudit[rid]?.lanesSha256));
  assert.deepEqual(entry.tags,payload.tags);
 }
});

test('every new template has valid lane seams and one connected component of routable roads',()=>{
 for(const id of catalog.expansionAnalysis.addedTemplateIds){
  const payload=read(id),root=parseXml(payload.xml),graph=buildRouteGraph(children(root,'road').map(parseViewerRoad),children(root,'junction'));
  assert.equal(graph.issueCount,0,id+': '+JSON.stringify(graph.issues));
  const adjacent=new Map([...new Set([...graph.nodes.values()].map(node=>node.road.id))].map(rid=>[rid,new Set()]));
  for(const node of graph.nodes.values())for(const edge of node.edges){const target=graph.nodes.get(edge.id).road.id;adjacent.get(node.road.id).add(target);adjacent.get(target).add(node.road.id);}
  assert(adjacent.size>0,id+' has no routable roads');
  const first=adjacent.keys().next().value,pending=[first],seen=new Set([first]);
  while(pending.length)for(const neighbour of adjacent.get(pending.pop()))if(!seen.has(neighbour)){seen.add(neighbour);pending.push(neighbour);}
  assert.equal(seen.size,adjacent.size,id+' contains disconnected routable roads');
  assert.equal(payload.classificationEvidence.connectivity.routableRoads,adjacent.size);
 }
});
