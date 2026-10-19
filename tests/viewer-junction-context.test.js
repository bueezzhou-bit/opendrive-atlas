import {deleteViewerJunction} from '../src/domain/viewer-delete.js';
import {children,parseXml} from '../src/domain/xml-lite.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readJunctionContext} from '../src/domain/viewer-junction-context.js';
import {createViewerJunctionMovements} from '../src/domain/viewer-optimize.js';
const road=(id,x,y,h)=>`<road id="${id}" name="${id}" junction="-1" length="26"><link/><planView><geometry s="0" x="${x}" y="${y}" hdg="${h}" length="26"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes></road>`;
const xml=`<OpenDRIVE>${road('west',-30,0,0)}${road('east',4,0,0)}${road('north',0,30,-Math.PI/2)}${road('unrelated',100,100,0)}</OpenDRIVE>`;
test('junction generation accepts outgoing-only arms and context includes their correct endpoints',()=>{
 const result=createViewerJunctionMovements(xml,'J',[{roadId:'west',end:'end'},{roadId:'east',end:'start'},{roadId:'north',end:'end'}]);
 assert(result.catalog.some(m=>m.fromRoadId==='west'&&m.toRoadId==='east'));
 const context=readJunctionContext(result.xml,'J');assert.equal(context.exists,true);
 assert.deepEqual(context.arms.map(a=>[a.roadId,a.end]).sort(),[['east','start'],['north','end'],['west','end']]);
 assert.equal(context.connectorIds.length,result.movementCount);assert.deepEqual(context.warnings,[]);
 assert.deepEqual(readJunctionContext(result.xml,'new').arms,[]);
});
test('connector-only references are recovered without including unrelated roads',()=>{
 const source='<OpenDRIVE><road id="a" junction="-1"/><road id="b" junction="-1"/><road id="c" junction="J"><link><predecessor elementType="road" elementId="a" contactPoint="end"/><successor elementType="road" elementId="b" contactPoint="start"/></link></road><junction id="J"/></OpenDRIVE>';
 assert.deepEqual(readJunctionContext(source,'J').arms.map(a=>[a.roadId,a.end]),[['a','end'],['b','start']]);
});

test('junction deletion preserves all external geometry, clears references and permits reconstruction',()=>{
 const arms=[{roadId:'west',end:'end'},{roadId:'east',end:'start'},{roadId:'north',end:'end'}];
 const built=createViewerJunctionMovements(xml,'J',arms);
 const grouped=built.xml.replace('</OpenDRIVE>','<junctionGroup id="G"><junctionReference junction="J"/></junctionGroup></OpenDRIVE>');
 const deleted=deleteViewerJunction(grouped,'J'),root=parseXml(deleted.xml);
 assert.equal(deleted.removedRoadIds.length,built.movementCount);
 assert.equal(children(root,'road').length,4);assert.equal(children(root,'junction').length,0);assert.equal(children(root,'junctionGroup').length,0);
 assert(!deleted.xml.includes('elementType="junction"'));
 for(const road of children(parseXml(xml),'road')){const after=children(root,'road').find(r=>r.attributes.id===road.attributes.id);assert.deepEqual(after.children.find(n=>n.name==='planView'),road.children.find(n=>n.name==='planView'));}
 assert(createViewerJunctionMovements(deleted.xml,'J',arms).movementCount>0);
 assert.throws(()=>deleteViewerJunction(deleted.xml,'J'),/找不到/);
});
test('deleting a direct junction clears only endpoint lane links',()=>{
 const source='<OpenDRIVE><road id="a" junction="-1"><link><successor elementType="junction" elementId="D"/></link><lanes><laneSection s="0"><right><lane id="-1"><link><predecessor id="-2"/><successor id="-3"/></link></lane></right></laneSection></lanes></road><junction id="D" type="direct"><connection id="0" incomingRoad="a" linkedRoad="b"/></junction></OpenDRIVE>';
 const deleted=deleteViewerJunction(source,'D');assert(deleted.xml.includes('<predecessor id="-2"/>'));assert(!deleted.xml.includes('<successor'));assert(deleted.xml.includes('<road id="a"'));assert(!deleted.xml.includes('<junction'));
});
