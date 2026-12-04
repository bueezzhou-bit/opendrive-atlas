import test from 'node:test';
import proj4 from '../vendor/proj4.cjs';
import {mapDraftImpact,mapImpactOnRoute} from '../src/domain/viewer-map-impact.js';
import {exportViewerMapGroup} from '../src/domain/viewer-map-group-export.js';
import assert from 'node:assert/strict';
import {mergeViewerMaps,indexMapGroups} from '../src/domain/viewer-map-merge.js';
import {parseXml,child,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad,sampleViewerRoad} from '../src/domain/viewer-map.js';
import {moveViewerGroup,groupMovePoints} from '../src/domain/viewer-groups.js';
import {buildViewerRoadIndex,readIndexedContext} from '../src/domain/viewer-road-index.js';

const road=(id,x=0,extra='',junction='-1')=>`<road id="${id}" name="道路 ${id}" length="20" junction="${junction}"><planView><geometry s="0" x="${x}" y="0" hdg="0" length="20"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes>${extra}</road>`;
const map=(roads,extra='',header='<header revMajor="1" revMinor="6"/>')=>`<OpenDRIVE>${header}${roads}${extra}</OpenDRIVE>`;
const members=xml=>children(parseXml(xml),'road').map(parseViewerRoad);
const sameRoads=(a,b)=>assert.deepEqual(a.map(r=>r.geometrySegments),b.map(r=>r.geometrySegments));

test('merge isolates repeated road IDs and preserves coordinates, original bytes, lanes and durable groups',()=>{
 const base=map(road('1',0)),incoming=map(road('1',100));const result=mergeViewerMaps(base,incoming,{baseName:'原图.xodr',name:'新增图.xodr'}),rows=members(result.xml),groups=indexMapGroups(rows);
 assert.equal(rows.length,2);assert.equal(groups.size,2);assert.equal(new Set(rows.map(r=>r.id)).size,2);assert.equal(rows[0].id,'1');sameRoads(rows,[...members(base),...members(incoming)]);
 assert.equal(rows[1].sections[0].lanes.find(l=>l.id===-1).widths[0].a,3.5);assert(result.xml.includes('<geometry s="0" x="0" y="0" hdg="0" length="20"><line/></geometry>'));
 assert.equal(rows[0].mapGroupName,'原图.xodr');assert.equal(rows[1].mapGroupName,'新增图.xodr');assert.equal(sampleViewerRoad(rows[1],3,[0,0,0]).mapGroupId,result.mapGroupId);
 const again=mergeViewerMaps(result.xml,incoming,{name:'第三次.xodr'}),next=members(again.xml);assert.equal(indexMapGroups(next).size,3);assert.equal(next[0].mapGroupId,rows[0].mapGroupId);assert.equal(next[1].mapGroupId,rows[1].mapGroupId);assert.equal(new Set(next.map(r=>r.id)).size,3);
});

test('references follow the imported network including junctions, controllers, signals, objects and junction groups',()=>{
 const details='<link><successor elementType="road" elementId="2" contactPoint="start"/></link><objects><object id="O"/><objectReference id="O"/></objects><signals><signal id="S"><dependency id="S2"/><reference elementType="object" elementId="O"/></signal><signal id="S2"/><signalReference id="S"/></signals>';
 const extra='<controller id="C"><control signalId="S"/></controller><junction id="J"><connection id="0" incomingRoad="1" connectingRoad="2" contactPoint="start"><laneLink from="-1" to="-1"/></connection><priority high="1" low="2"/><controller id="C"/></junction><junctionGroup id="G"><junctionReference junction="J"/></junctionGroup>';
 const incoming=map(road('1',100,details)+road('2',120,'','J'),extra),result=mergeViewerMaps(map(road('1')),incoming),root=parseXml(result.xml),roads=children(root,'road'),a=roads[1],b=roads[2],junction=child(root,'junction'),controller=child(root,'controller'),signal=child(child(a,'signals'),'signal');
 assert.equal(child(child(a,'link'),'successor').attributes.elementId,b.attributes.id);assert.equal(b.attributes.junction,junction.attributes.id);assert.equal(child(junction,'connection').attributes.incomingRoad,a.attributes.id);assert.equal(child(junction,'connection').attributes.connectingRoad,b.attributes.id);assert.equal(child(junction,'controller').attributes.id,controller.attributes.id);assert.equal(child(controller,'control').attributes.signalId,signal.attributes.id);
 assert.equal(child(child(root,'junctionGroup'),'junctionReference').attributes.junction,junction.attributes.id);assert.equal(child(child(junction,'connection'),'laneLink').attributes.from,'-1');assert.equal(child(signal,'reference').attributes.elementId,child(child(a,'objects'),'object').attributes.id);
 assert.deepEqual(root.children.map(n=>n.name),['header','road','road','road','controller','junction','junctionGroup']);
});

test('merge refuses open references, duplicate roads and incompatible coordinate frames without changing inputs',()=>{
 const base=map(road('1')),incoming=map(road('2',0,'<link><successor elementType="road" elementId="1" contactPoint="start"/></link>'));
 assert.throws(()=>mergeViewerMaps(base,incoming),/未闭合引用/);assert.throws(()=>mergeViewerMaps(base,map(road('2')+road('2'))),/重复/);
 const withHeader=header=>map(road('2'),'',header);
 assert.throws(()=>mergeViewerMaps(base,withHeader('<header><geoReference>+proj=utm</geoReference></header>')),/坐标系/);assert.throws(()=>mergeViewerMaps(base,withHeader('<header><offset x="1" y="0" z="0" hdg="0"/></header>')),/坐标系/);
 assert.throws(()=>mergeViewerMaps(base,'<OpenDRIVE><header/></OpenDRIVE>'),/不含道路/);assert.equal(base,map(road('1')));
});

test('map movement transforms only the chosen group and retains global outlines and nested roundabout centers',async()=>{
 const extra='<objects><object id="O"><outline><cornerGlobal x="100" y="2" z="3"/></outline></object></objects><signals><signal id="S"><positionInertial x="105" y="4" z="5" hdg="0"/></signal></signals><userData code="atlas.roundabout" value="R"/><userData code="atlas.roundabout.center" value="110,0,2"/>';
 const merged=mergeViewerMaps(map(road('1')),map(road('1',100,extra)),{name:'组 B'}),baseBefore=children(parseXml(merged.xml),'road')[0],moved=moveViewerGroup(merged.xml,{kind:'map',id:merged.mapGroupId},{x:10,y:5,z:2}),root=parseXml(moved.xml),rows=children(root,'road');
 assert.deepEqual(rows[0],baseBefore);assert.equal(members(moved.xml)[1].geometrySegments[0].x,110);assert.deepEqual(members(moved.xml)[1].roundaboutCenter,[120,5,4]);
 assert.equal(child(child(child(child(rows[1],'objects'),'object'),'outline'),'cornerGlobal').attributes.x,'110');assert.equal(child(child(child(rows[1],'signals'),'signal'),'positionInertial').attributes.z,'7');
 const file=new File([moved.xml],'merged.xodr'),index=await buildViewerRoadIndex(file,'merged'),scope=await readIndexedContext(file,index,{kind:'group',group:{kind:'map',id:merged.mapGroupId}});assert.equal(members(scope).length,1);assert.equal(groupMovePoints(scope,{kind:'map',id:merged.mapGroupId}).roadIds[0],rows[1].attributes.id);
});

test('existing template groups remain independent and foreign XML namespaces stay intact',()=>{
 const extra='<userData code="atlas.template" value="T"/><userData code="atlas.template.name" value="内层模板"/>';
 const base=map(road('1',0,extra)),incoming=map(road('1',100,extra+'<ext:data ext:roadId="1">A &amp; B<!--keep--></ext:data>')).replace('<OpenDRIVE>','<OpenDRIVE xmlns:ext="urn:foreign">');
 const result=mergeViewerMaps(base,incoming),rows=members(result.xml);assert.equal(rows[0].templateId,'T');assert.notEqual(rows[1].templateId,'T');assert(result.xml.includes('ext:roadId="1"'));assert(result.xml.includes('<!--keep-->'));assert(result.xml.includes('xmlns:ext="urn:foreign"'));
 const moved=moveViewerGroup(result.xml,{kind:'template',id:rows[1].templateId},{x:3});assert.equal(members(moved.xml)[0].geometrySegments[0].x,0);assert.equal(members(moved.xml)[1].geometrySegments[0].x,103);
});


test('geographic merge uses the first projection and preserves connections and elevations',()=>{
 const a='+proj=tmerc +lat_0=31 +lon_0=121 +k=1 +x_0=2000 +y_0=3000 +datum=WGS84 +units=m +no_defs';
 const b=a.replace('x_0=2000','x_0=2100').replace('y_0=3000','y_0=3200');
 const h=(proj,x,y,z)=>`<header><geoReference><![CDATA[${proj}]]></geoReference><offset x="${x}" y="${y}" z="${z}" hdg="0"/></header>`;
 const base=map(road('first'),'',h(a,2000,3000,8)),source=map(road('a',0,'<link><successor elementType="road" elementId="b" contactPoint="start"/></link><elevationProfile><elevation s="0" a="3" b="0" c="0" d="0"/></elevationProfile>')+road('b',20),'',h(b,2110,3215,22));
 const merged=mergeViewerMaps(base,source,{placement:{mode:'geographic'},proj4});
 const rows=members(merged.xml);
 assert.deepEqual(rows[0].geometrySegments,members(base)[0].geometrySegments);
 assert.ok(Math.abs(rows[1].geometrySegments[0].x-10)<1e-6);
 assert.ok(Math.abs(rows[1].geometrySegments[0].y-15)<1e-6);
 assert.equal(rows[1].elevation[0].a,17);
 assert.equal(rows[1].links[0].elementId,rows[2].id);
 const exported=exportViewerMapGroup(merged.xml,{kind:'map',id:merged.mapGroupId});
 assert.equal(exported.georeference,a);
 assert.deepEqual(members(exported.xml).map(r=>r.geometrySegments),rows.slice(1).map(r=>r.geometrySegments));
 const distorting=b.replace('+k=1','+k=0.9');
 assert.throws(()=>mergeViewerMaps(base,source.replace(b,distorting),{placement:{mode:'geographic'},proj4}),/几何/);
});

test('draft impact distinguishes route links, signal changes, geography and untouched roads',()=>{
 const a=map(road('1')+road('2',20));
 const b=map(road('1',0,'<link><successor elementType="road" elementId="2"/></link><signals><signal id="new"/></signals>')+road('2',20)+road('3',40));
 const impact=mapDraftImpact(a,b);
 assert.deepEqual(impact.changes.map(({id,kinds})=>[id,kinds]),[['1',['topology','signals']],['3',['added']]]);
 assert.deepEqual(mapImpactOnRoute(impact,{dense:[{roadId:'1'}]}),{status:'affected',roads:['1']});
 assert.equal(mapImpactOnRoute(impact,{dense:[{roadId:'2'}]}).status,'unknown');
 assert.equal(mapDraftImpact(a,b.replace('<header revMajor="1" revMinor="6"/>','<header><offset x="1"/></header>')).geoChanged,true);
});
