import test from 'node:test';
import assert from 'node:assert/strict';
import proj4 from '../vendor/proj4.cjs';
import {parseXml,children,child} from '../src/domain/xml-lite.js';
import {parseViewerRoad,readMapStream} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
import {buildRouteGraph,laneCenter,snapRoutePoint,planRoute} from '../src/domain/viewer-route.js';
import {exportViewerMapGroup} from '../src/domain/viewer-map-group-export.js';
import {prettyXmlChunks} from '../src/domain/xml-format.js';
import {readMapGeolocation,mapGeolocation} from '../src/domain/map-geolocation.js';
import {buildViewerRoadIndex} from '../src/domain/viewer-road-index.js';
import {connectedGroupFixture} from './fixtures/map-group-roundtrip.js';
import {createRoad} from '../src/domain/viewer-design.js';
import {createViewerJunctionMovements} from '../src/domain/viewer-optimize.js';

const group={kind:'map',id:'selected'},selected=root=>children(root,'road').filter(r=>children(r,'userData').some(n=>n.attributes.code==='atlas.map.group'&&n.attributes.value==='selected'));
const attributes=node=>({name:node.name,attributes:node.attributes,children:node.children.map(attributes),text:node.text});
const download=xml=>[...prettyXmlChunks(exportViewerMapGroup(xml,group).xml)].join('');
function routed(roads,junctions=[]){const graph=buildRouteGraph(roads,junctions),first=graph.byRoad.get('R0'),last=graph.byRoad.get('R2'),a=snapRoutePoint(graph,'R0',laneCenter(first,0,-1,5)),b=snapRoutePoint(graph,'R2',laneCenter(last,0,-1,last.length-5));return {graph,route:planRoute(graph,[a,b])};}

test('large-origin precision survives ten formatted exports and actual streaming/index reimports without any scalar loss',async()=>{
 for(const origin of [0,1e6+.123456789,1e9+.123456789])for(const offsetHeading of [0,.371234567890123]){
  const original=connectedGroupFixture({x:origin,y:-origin+.987654321,offsetHeading}),root=parseXml(original),before=selected(root).map(attributes),sourceRoads=selected(root).map(parseViewerRoad),reference=routed(sourceRoads),metadata=(await readMapGeolocation(new File([original],'source.xodr'))).metadata;
  assert.equal(reference.graph.issueCount,0);let current=original;for(let round=0;round<10;round++){
   current=download(current);const file=new File([current],'roundtrip.xodr'),rows=[];await readMapStream(file.stream().pipeThrough(new TextDecoderStream()),r=>rows.push(r));const nextRoot=parseXml(current),after=routed(rows);
   assert.deepEqual(selected(nextRoot).map(attributes),before);assert.deepEqual(child(child(nextRoot,'header'),'offset').attributes,child(child(root,'header'),'offset').attributes);assert.equal(child(child(nextRoot,'header'),'geoReference').text,metadata.georeference);
   assert.equal(after.graph.issueCount,reference.graph.issueCount);assert.equal(after.route.distance,reference.route.distance);
   const nextMetadata=(await readMapGeolocation(file)).metadata;for(let i=0;i<3;i++)for(let j=0;j<=20;j++){const station=sourceRoads[i].length*j/20,a=pointOnRoad(sourceRoads[i],station),b=pointOnRoad(rows[i],station);assert.deepEqual(b,a);assert.deepEqual(mapGeolocation(nextMetadata,[b.x,b.y],proj4).current,mapGeolocation(metadata,[a.x,a.y],proj4).current);}
   const index=await buildViewerRoadIndex(file,'precision-'+round);assert.equal(index.elements.filter(e=>e.name==='road').length,3);
  }
 }
});

test('junction connections, lane links and a traversable lane route survive standalone export and indexed reimport',async()=>{
 let xml='<OpenDRIVE><header revMajor="1" revMinor="6"><geoReference>+proj=utm +zone=50 +datum=WGS84 +units=m</geoReference><offset x="500000" y="3500000" z="13.123456789012345" hdg="0.123456789012345"/></header></OpenDRIVE>';
 for(const [a,b]of [[[-90,0],[-20,0]],[[20,0],[90,0]],[[0,90],[0,20]],[[0,-20],[0,-90]]])xml=createRoad(xml,[a,b].map(([x,y])=>({x,y,z:0})),{type:'town',shoulder:0,curb:0,median:0,sections:[{s:0,left:1,right:1,width:3.5,endWidth:3.5,mark:'broken'}]}).xml;
 xml=createViewerJunctionMovements(xml,'J',[{roadId:'drawn_1',end:'end'},{roadId:'drawn_2',end:'start'},{roadId:'drawn_3',end:'end'},{roadId:'drawn_4',end:'start'}]).xml;
 const root=parseXml(xml);for(const road of children(root,'road'))road.children.push({name:'userData',attributes:{code:'atlas.map.group',value:'selected'},children:[],text:''});
 const {serializeXml}=await import('../src/domain/xml-lite.js');xml=serializeXml(root);const output=download(xml),loaded=[],junctions=[],file=new File([output],'junction.xodr');await readMapStream(file.stream().pipeThrough(new TextDecoderStream()),r=>loaded.push(r),()=>{},()=>{},j=>junctions.push(j));
 assert.deepEqual(children(parseXml(output),'junction').map(attributes),children(parseXml(xml),'junction').map(attributes));assert.deepEqual(selected(parseXml(output)).map(attributes),selected(parseXml(xml)).map(attributes));
 const route=roads=>{const graph=buildRouteGraph(roads,junctions),first=graph.byRoad.get('drawn_1'),last=graph.byRoad.get('drawn_2');return planRoute(graph,[snapRoutePoint(graph,first.id,laneCenter(first,0,-1,5)),snapRoutePoint(graph,last.id,laneCenter(last,0,-1,last.length-5))]);};
 const before=route(children(parseXml(xml),'road').map(parseViewerRoad)),after=route(loaded);assert.equal(after.distance,before.distance);assert.deepEqual(after.segments,before.segments);assert(after.segments.length>=3);assert.equal(junctions.length,1);
});

test('submillimetre decimal text and curved geometry coefficients survive export exactly',()=>{
 const extra='<road id="CURVE" length="23.45678901234567" junction="-1"><planView><geometry s="0" x="1000000000.1234567890123" y="-1000000000.9876543210987" hdg="0.1234567890123456789" length="23.45678901234567"><paramPoly3 aU="1.234567890123456e-12" bU="23.45678901234567" cU="-1.234567890123456e-8" dU="4.567890123456789e-10" aV="0" bV="0" cV="1.234567890123456" dV="-0.1234567890123456" pRange="normalized"/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center></laneSection></lanes><userData code="atlas.map.group" value="selected"/></road>';
 const xml=connectedGroupFixture().replace('</OpenDRIVE>',extra+'</OpenDRIVE>'),expected=selected(parseXml(xml)).map(attributes);let current=xml;for(let i=0;i<10;i++)current=download(current);assert.deepEqual(selected(parseXml(current)).map(attributes),expected);
});
