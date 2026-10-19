import test from 'node:test';
import assert from 'node:assert/strict';
import {optimizeViewerRoad,optimizeViewerJunction,editLaneMovements,laneEditorOptions,createViewerJunctionMovements} from '../src/domain/viewer-optimize.js';
import {parseXml,children,child} from '../src/domain/xml-lite.js';
import {parseViewerRoad,profileValue} from '../src/domain/viewer-map.js';
const road=(id,x,count,links='')=>`<road id="${id}" length="30" junction="-1"><link>${links}</link><planView><geometry s="0" x="${x}" y="0" hdg="0" length="30"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right>${Array.from({length:count},(_,i)=>`<lane id="-${i+1}" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane>`).join('')}</right></laneSection></lanes></road>`;
test('road optimization repairs a 3-1-3 bottleneck and adds reciprocal lane mappings',()=>{
 const a=road('a',0,3,'<successor elementType="road" elementId="b" contactPoint="start"/>'),b=road('b',30,1,'<predecessor elementType="road" elementId="a" contactPoint="end"/><successor elementType="road" elementId="c" contactPoint="start"/>'),c=road('c',60,3,'<predecessor elementType="road" elementId="b" contactPoint="end"/>');
 const result=optimizeViewerRoad(`<OpenDRIVE>${a}${b}${c}</OpenDRIVE>`,'b'),roads=children(parseXml(result.xml),'road').map(parseViewerRoad);
 assert.equal(roads[1].sections[0].lanes.length,4);for(const r of roads)for(const l of r.sections[0].lanes.filter(l=>l.id))assert.equal(profileValue(l.widths,0,'sOffset'),3.5);
 assert.equal(roads[0].sections[0].lanes.find(l=>l.id===-3).links[0].id,'-3');assert.equal(roads[1].sections[0].lanes.find(l=>l.id===-3).links.length,2);
 assert.throws(()=>optimizeViewerRoad(`<OpenDRIVE>${a}${b}</OpenDRIVE>`,'b'),/唯一/);
});
test('junction optimization restores missing laneLink table and supplements existing straight lane direction',()=>{
 const a=road('a',0,2,'<successor elementType="junction" elementId="J"/>'),b=road('b',50,2,'<predecessor elementType="junction" elementId="J"/>');
 const connector=`<road id="conn" length="20" junction="J"><link><predecessor elementType="road" elementId="a" contactPoint="end"/><successor elementType="road" elementId="b" contactPoint="start"/></link><planView><geometry s="0" x="30" y="-1.75" hdg="0" length="20"><line/></geometry></planView><lanes><laneOffset s="0" a="1.75" b="0" c="0" d="0"/><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><link><predecessor id="-1"/><successor id="-1"/></link><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes><userData code="osm-inferred-movement" value="straight"/></road>`;
 const xml=`<OpenDRIVE>${a}${b}${connector}<junction id="J"><connection id="bad" incomingRoad="missing" connectingRoad="conn" contactPoint="start"><laneLink from="-99" to="-99"/></connection></junction></OpenDRIVE>`;
 const result=optimizeViewerJunction(xml,'J'),root=parseXml(result.xml),connections=children(child(root,'junction'),'connection');
 assert.equal(result.catalog.length,1);assert.equal(connections.length,2);assert.ok(connections.every(c=>c.attributes.incomingRoad==='a'));
 assert.deepEqual(connections.map(c=>child(c,'laneLink').attributes.from).sort(),['-1','-2']);
 assert.equal(optimizeViewerJunction(result.xml,'J').catalog.length,0);
 assert.match(result.xml,/osm-inferred-movement/);
 const restricted=xml.replace('<road id="a"', '<road id="a"').replace('</road>', '<userData code="osm-provenance" value="{&quot;tags&quot;:{&quot;turn:lanes&quot;:&quot;through|right&quot;}}"/></road>');
 assert.equal(optimizeViewerJunction(restricted,'J').catalog.length,0);
 const unsupported=road('unknown',100,1).replace('junction="-1"','junction="J"');
 const collision=xml.replace('<junction id="J">',unsupported+'<junction id="J"><connection id="optimized_0" incomingRoad="a" connectingRoad="unknown" contactPoint="start"><laneLink from="-1" to="-1"/></connection>');
 const fixed=children(child(parseXml(optimizeViewerJunction(collision,'J').xml),'junction'),'connection');
 assert.equal(new Set(fixed.map(c=>c.attributes.id)).size,fixed.length);
});

test('explicit lane movements preserve mappings, support endpoint reversal and reject duplicates',()=>{
 const xml=`<OpenDRIVE>${road('a',0,2)}${road('b',60,2)}</OpenDRIVE>`;
 const r=editLaneMovements(xml,'a','b','J','end','start',[{from:-1,to:-2},{from:-2,to:-1}]);
 const root=parseXml(r.xml),conns=children(root,'road').filter(n=>n.attributes.junction==='J').map(parseViewerRoad);
 assert.equal(conns.length,2);assert.equal(conns[0].sections[0].lanes.find(l=>l.id===-1).links.find(l=>l.type==='successor').id,'-2');
 assert.throws(()=>editLaneMovements(r.xml,'a','b','J','end','start',[{from:-1,to:-2}]),/已存在/);
 assert.throws(()=>editLaneMovements(xml,'a','b','J','end','start',[{from:1,to:-1}]),/方向/);
 const reverse=xml.replaceAll('<right>','<left>').replaceAll('</right>','</left>').replaceAll('id="-1" type="driving"','id="1" type="driving"').replaceAll('id="-2" type="driving"','id="2" type="driving"');
 assert.equal(laneEditorOptions(reverse,'b','a','start','end').from.length,2);
 assert.equal(editLaneMovements(reverse,'b','a','J','start','end',[{from:1,to:2}]).catalog.length,1);
});

test('multi-arm junction enumerates default lane movements and joins selected endpoints',()=>{
 const approach=(id,x,y,heading,count=2)=>`<road id="${id}" name="${id}" length="26" junction="-1"><link/><planView><geometry s="0" x="${x}" y="${y}" hdg="${heading}" length="26"><line/></geometry></planView><lanes><laneSection s="0"><left>${Array.from({length:count},(_,i)=>i+1).map(n=>`<lane id="${n}" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane>`).join('')}</left><center><lane id="0" type="none"/></center><right>${Array.from({length:count},(_,i)=>-(i+1)).map(n=>`<lane id="${n}" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane>`).join('')}</right></laneSection></lanes></road>`;
 const xml=`<OpenDRIVE>${approach('west',-30,0,0)}${approach('east',4,0,0)}${approach('north',0,30,-Math.PI/2)}</OpenDRIVE>`;
 const result=createViewerJunctionMovements(xml,'J1',[{roadId:'west',end:'end'},{roadId:'east',end:'start'},{roadId:'north',end:'end'}]);
 const root=parseXml(result.xml),junction=children(root,'junction')[0],connectors=children(root,'road').filter(r=>r.attributes.junction==='J1');
 assert.equal(result.junctionBatch,true);assert.ok(result.movementCount>=3);assert.equal(connectors.length,result.movementCount);assert.equal(children(junction,'connection').length,result.movementCount);
 assert.ok(result.catalog.some(m=>m.fromRoadId==='west'&&m.toRoadId==='east'&&m.turn==='直行'&&m.fromLane===-1&&m.toLane===-1));assert.ok(result.catalog.some(m=>m.fromRoadId==='west'&&m.toRoadId==='east'&&m.turn==='直行'&&m.fromLane===-2&&m.toLane===-2));assert.ok(result.catalog.some(m=>m.fromRoadId==='west'&&m.toRoadId==='north'&&m.turn==='左转'&&m.fromLane===-1));assert.ok(!result.catalog.some(m=>m.fromRoadId==='west'&&m.toRoadId==='north'&&m.fromLane===-2));
 assert.throws(()=>createViewerJunctionMovements(result.xml,'J1',[{roadId:'west',end:'end'},{roadId:'east',end:'start'},{roadId:'north',end:'end'}]),/已存在/);
 const threeLane=createViewerJunctionMovements(`<OpenDRIVE>${approach('west',-30,0,0,3)}${approach('east',4,0,0,3)}${approach('north',0,30,-Math.PI/2,3)}</OpenDRIVE>`,'J3',[{roadId:'west',end:'end'},{roadId:'east',end:'start'},{roadId:'north',end:'end'}]);
 assert.deepEqual(threeLane.catalog.filter(m=>m.fromRoadId==='west'&&m.toRoadId==='east').map(m=>m.fromLane),[-2,-2,-3]);
 assert.ok(children(root,'road').filter(r=>['west','east','north'].includes(r.attributes.id)).every(r=>children(child(r,'link'),'predecessor').length+children(child(r,'link'),'successor').length===1));
 const medianRoad=`<road id="median" length="26" junction="-1"><link/><planView><geometry s="0" x="-30" y="0" hdg="0" length="26"><line/></geometry></planView><lanes><laneSection s="0"><left><lane id="1" type="median"><width sOffset="0" a="0.3" b="0" c="0" d="0"/></lane>${[2,3].map(n=>`<lane id="${n}" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane>`).join('')}</left><center><lane id="0" type="none"/></center><right><lane id="-1" type="median"><width sOffset="0" a="0.3" b="0" c="0" d="0"/></lane>${[-2,-3].map(n=>`<lane id="${n}" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane>`).join('')}</right></laneSection></lanes></road>`,uTurn=createViewerJunctionMovements(`<OpenDRIVE>${medianRoad}${approach('east',4,0,0)}${approach('north',0,30,-Math.PI/2)}</OpenDRIVE>`,'J2',[{roadId:'median',end:'end'},{roadId:'east',end:'start'},{roadId:'north',end:'end'}]);
 assert.ok(uTurn.catalog.some(m=>m.fromRoadId==='median'&&m.toRoadId==='median'&&m.turn==='掉头'&&m.fromLane===-2&&m.toLane===2));
 assert.throws(()=>createViewerJunctionMovements(xml,'J1',[{roadId:'west',end:'end'},{roadId:'east',end:'start'}]),/3–12/);
});

test('automatic transition tapers outer lanes and inherits endpoint marking types',()=>{
 const a=road('a',0,2,'<successor elementType="road" elementId="b" contactPoint="start"/>').replaceAll('</lane>','<roadMark sOffset="0" type="solid" width="0.2"/></lane>'),b=road('b',30,1,'<predecessor elementType="road" elementId="a" contactPoint="end"/><successor elementType="road" elementId="c" contactPoint="start"/>'),c=road('c',60,3,'<predecessor elementType="road" elementId="b" contactPoint="end"/>').replaceAll('</lane>','<roadMark sOffset="0" type="broken" width="0.15"/></lane>');
 const result=optimizeViewerRoad(`<OpenDRIVE>${a}${b}${c}</OpenDRIVE>`,'b'),root=parseXml(result.xml),r=children(root,'road').find(n=>n.attributes.id==='b'),parsed=parseViewerRoad(r),outer=parsed.sections[0].lanes.find(l=>l.id===-3);assert.equal(profileValue(outer.widths,0,'sOffset'),0);assert.ok(Math.abs(profileValue(outer.widths,30,'sOffset')-3.5)<1e-8);const marks=children(child(child(child(r,'lanes'),'laneSection'),'right'),'lane').find(l=>l.attributes.id==='-1');assert.deepEqual(children(marks,'roadMark').map(n=>n.attributes.type),['solid','broken']);assert.ok(!outer.links.some(l=>l.type==='predecessor'));
});

test('mixed cross-sections keep shoulders outside changing driving lanes with reciprocal IDs',()=>{
 const shoulder=(xml,id)=>xml.replace('</right>',`<lane id="-${id}" type="shoulder"><width sOffset="0" a="1.2" b="0" c="0" d="0"/><roadMark sOffset="0" type="solid"/></lane></right>`);
 const a=shoulder(road('a',0,2,'<successor elementType="road" elementId="b" contactPoint="start"/>'),3),b=shoulder(road('b',30,1,'<predecessor elementType="road" elementId="a" contactPoint="end"/><successor elementType="road" elementId="c" contactPoint="start"/>'),2),c=shoulder(road('c',60,3,'<predecessor elementType="road" elementId="b" contactPoint="end"/>'),4);
 const out=children(parseXml(optimizeViewerRoad(`<OpenDRIVE>${a}${b}${c}</OpenDRIVE>`,'b').xml),'road').map(parseViewerRoad),lanes=out[1].sections[0].lanes.filter(l=>l.id<0);
 assert.deepEqual(lanes.map(l=>l.type),['driving','driving','driving','shoulder']);assert.equal(profileValue(lanes[3].widths,30,'sOffset'),1.2);
 assert.equal(lanes[3].links.find(l=>l.type==='predecessor').id,'-3');assert.equal(out[0].sections[0].lanes.find(l=>l.type==='shoulder').links.find(l=>l.type==='successor').id,'-4');

});
