/** Audit unmodified source geometry before publishing candidate templates. */
import {createReadStream} from 'node:fs';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {buildRouteGraph} from '../src/domain/viewer-route.js';
import {readMapStream} from '../src/domain/viewer-map.js';

const source=process.argv[2]??'chongqing_10km_repaired.xodr';
const input=process.argv[3],destination=process.argv[4];
if(!input||!destination)throw Error('Usage: node scripts/audit-source-template-candidates.mjs SOURCE CANDIDATES_JSON REPORT_JSON');
const plan=JSON.parse(await readFile(input,'utf8'));
const hash=createHash('sha256');for await(const chunk of createReadStream(source))hash.update(chunk);
if(hash.digest('hex')!==plan.sourceSha256)throw Error('Source hash differs from candidate scan.');
const wanted=new Set(plan.candidates.flatMap(c=>c.roads)),wantedJunctions=new Set(plan.candidates.flatMap(c=>c.junctions));
const byRoad=new Map(),byJunction=new Map();
await readMapStream(createReadStream(source,{encoding:'utf8'}),road=>{if(wanted.has(road.id))byRoad.set(road.id,road);},()=>{},()=>{},junction=>{if(wantedJunctions.has(junction.attributes.id))byJunction.set(junction.attributes.id,junction);});
console.log(JSON.stringify({loadedRoads:byRoad.size,loadedJunctions:byJunction.size,candidates:plan.candidates.length}));
const results=[];
for(const candidate of plan.candidates){
 const roadIds=new Set(candidate.roads),junctionIds=new Set(candidate.junctions);
 const roads=candidate.roads.map(id=>structuredClone(byRoad.get(id)));
 for(const road of roads){
  const cuts=road.links.filter(link=>!(link.elementType==='road'?roadIds:junctionIds).has(link.elementId));
  road.links=road.links.filter(link=>!cuts.includes(link));
  for(const cut of cuts){
   const section=road.sections.at(cut.type==='predecessor'?0:-1);
   for(const lane of section?.lanes??[])lane.links=lane.links.filter(link=>link.type!==cut.type);
  }
 }
 const graph=buildRouteGraph(roads,candidate.junctions.map(id=>byJunction.get(id)));
 const neighbours=new Map([...new Set([...graph.nodes.values()].map(node=>node.road.id))].map(id=>[id,new Set()]));
 for(const node of graph.nodes.values())for(const edge of node.edges){
  const target=graph.nodes.get(edge.id);neighbours.get(node.road.id).add(target.road.id);neighbours.get(target.road.id).add(node.road.id);
 }
 const pending=new Set(neighbours.keys()),components=[];
 while(pending.size){
  const seed=pending.values().next().value,queue=[seed],members=[];pending.delete(seed);
  while(queue.length){const id=queue.pop();members.push(id);for(const next of neighbours.get(id)){if(pending.delete(next))queue.push(next);}}
  components.push(members.sort());
 }
 const codes={};for(const issue of graph.diagnostics.filter(d=>d.severity==='error'))codes[issue.code]=(codes[issue.code]??0)+1;
 results.push({junctionId:candidate.feature.junctionId,family:candidate.family,roadIds:candidate.roads,
  issueCount:graph.issueCount,openCount:graph.openCount,codes,routableRoads:neighbours.size,routableComponents:components.length,components,
  errors:graph.diagnostics.filter(d=>d.severity==='error').map(({roadId,laneId,code,gap,targetRoadId,message})=>({roadId,laneId,code,gap,targetRoadId,message}))});
 if(results.length%100===0)console.log(JSON.stringify({checked:results.length,accepted:results.filter(r=>!r.issueCount&&r.routableComponents===1).length}));
}
await writeFile(destination,JSON.stringify({sourceSha256:plan.sourceSha256,method:'buildRouteGraph; error-free and one weak component of routable roads; open boundary ports permitted',candidates:results},null,2));
const counts={};for(const result of results)if(!result.issueCount&&result.routableComponents===1)counts[result.family]=(counts[result.family]??0)+1;
console.log(JSON.stringify({checked:results.length,acceptedByFamily:counts,report:destination}));
