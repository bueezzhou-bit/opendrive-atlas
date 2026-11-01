import test from 'node:test';
import assert from 'node:assert/strict';
import {parseXml,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad,profileValue,sampleViewerRoad,readMapStream} from '../src/domain/viewer-map.js';
import {normalizeViewerLaneSections} from '../src/domain/viewer-lane-sections.js';
import {buildRouteGraph,laneCenter,snapRoutePoint,planRoute} from '../src/domain/viewer-route.js';
import {readScenarioRoadContext} from '../src/domain/scenario-road-context.js';
const lane=(id,body)=>`<lane id="${id}" type="driving"><link><predecessor id="${id}"/><successor id="${id}"/></link>${body}</lane>`;
const width=(a,b=0)=>`<width sOffset="0" a="${a}" b="${b}" c="0" d="0"/>`;
const xml=`<OpenDRIVE><road id="sides" length="40" junction="-1"><planView><geometry s="0" x="0" y="0" hdg="0" length="40"><line/></geometry></planView><lanes><laneSection s="0"><left>${lane(1,width(3,.02)+'<roadMark sOffset="0" type="broken" color="white"/><height sOffset="0" inner="0" outer="0.1"/><height sOffset="18" inner="0.2" outer="0.4"/><speed sOffset="0" max="10" unit="m/s"/><speed sOffset="18" max="5" unit="m/s"/>')}</left><center><lane id="0" type="none"/></center><right>${lane(-1,width(3.5))}</right></laneSection><laneSection s="10" singleSide="true"><right>${lane(-1,width(3.5))}</right></laneSection><laneSection s="25" singleSide="true"><left>${lane(1,width(3.5,.02)+'<height sOffset="0" inner="0.2" outer="0.4"/>')}</left></laneSection></lanes></road></OpenDRIVE>`;
const parsed=()=>parseViewerRoad(children(parseXml(xml),'road')[0]);
test('single-sided changes retain the other side and rebase local profiles without rewriting source',()=>{
 const node=children(parseXml(xml),'road')[0],before=structuredClone(node),road=parseViewerRoad(node);assert.deepEqual(node,before);assert.deepEqual(road.sections.map(s=>s.s),[0,10,25]);assert(road.sections.every(s=>s.lanes.some(l=>l.id===-1)&&s.lanes.some(l=>l.id===1)&&s.lanes.some(l=>l.id===0)));
 const left=road.sections[1].lanes.find(l=>l.id===1);assert(Math.abs(profileValue(left.widths,12,'sOffset')-3.44)<1e-12);assert.equal(left.marks[0].phaseS,0);assert.equal(left.heights[1].sOffset,8);assert.equal(left.speeds[1].sOffset,8);assert.equal(left.heights[1].outer,.4);assert.equal(left.speeds[1].max,5);assert.equal(left.links.find(l=>l.type==='predecessor').id,'1');
 const right=road.sections[1].lanes.find(l=>l.id===-1);assert.equal(right.links.find(l=>l.type==='successor').id,'-1');assert.equal(sampleViewerRoad(road,2).sections,3);
});
test('normalized side intervals route and scenario-map adaptation use the same lane centers',async()=>{
 const road=parsed(),g=buildRouteGraph([road]);assert.equal(g.issueCount,0,JSON.stringify(g.issues));const start=snapRoutePoint(g,'sides',laneCenter(road,0,-1,2)),end=snapRoutePoint(g,'sides',laneCenter(road,2,-1,38)),route=planRoute(g,[start,end]);assert(Math.abs(route.distance-(end.s-start.s))<1e-9);assert(Math.abs(route.distance-36)<1e-3);assert.equal(route.segments.length,3);
 const context=await readScenarioRoadContext(new File([xml],'sides.xodr'),new Set(['sides']));assert.deepEqual(context.roads[0].sections,road.sections);
 const streamed=[];async function* chunks(){for(let i=0;i<xml.length;i+=31)yield xml.slice(i,i+31);}await readMapStream(chunks(),r=>streamed.push(r));assert.deepEqual(streamed[0].sections,road.sections);
});
test('synthetic cuts use identity links while real side boundaries keep original renumbering',()=>{
 const base={id:-1,widths:[{sOffset:0,a:3,b:.1,c:.01,d:.001}],borders:[],marks:[],heights:[],speeds:[],links:[{type:'predecessor',id:'-3'},{type:'successor',id:'-2'}]};
 const sections=[{s:0,lanes:[base],present:['right'],singleSide:false},{s:10,singleSide:true,present:['left'],lanes:[{...base,id:1,links:[]}]},{s:20,singleSide:true,present:['right'],lanes:[{...base,id:-2,links:[{type:'predecessor',id:'-1'}]}]}],out=normalizeViewerLaneSections(sections,30),right=out.map(s=>s.lanes.find(l=>l.id<0));
 assert.deepEqual(right[0].links,[{type:'predecessor',id:'-3'},{type:'successor',id:'-1'}]);assert.deepEqual(right[1].links,[{type:'predecessor',id:'-1'},{type:'successor',id:'-2'}]);assert.equal(right[2].links[0].id,'-1');assert(Math.abs(profileValue(right[1].widths,5,'sOffset')-profileValue(base.widths,15,'sOffset'))<1e-9);
});
test('explicit empty sides remove lanes, invalid side ordering and conflicting same-station definitions reject',()=>{
 const sections=[{s:0,singleSide:false,present:['right'],lanes:[{id:-1,widths:[],links:[]}]},{s:10,singleSide:true,present:['right'],lanes:[]}];assert.equal(normalizeViewerLaneSections(sections,20)[1].lanes.length,0);
 assert.throws(()=>normalizeViewerLaneSections([sections[1],sections[0]],20),/升序/);assert.throws(()=>normalizeViewerLaneSections([{...sections[0],s:1,singleSide:true}],20),/起点/);assert.throws(()=>normalizeViewerLaneSections([sections[0],{...sections[1],s:0}],20),/冲突/);
});
