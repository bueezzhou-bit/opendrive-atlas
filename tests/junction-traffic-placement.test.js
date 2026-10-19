import test from 'node:test';
import assert from 'node:assert/strict';
import {placeJunctionTraffic} from '../src/domain/junction-traffic-placement.js';

const close=(actual,expected)=>assert(Math.abs(actual-expected)<1e-5,`${actual} != ${expected}`);
const road=(id,content,{x=100,y=200,bank=.1}={})=>`<road id="${id}" junction="J" length="100"><planView><geometry s="0" x="${x}" y="${y}" hdg="0" length="100"><line/></geometry></planView><elevationProfile><elevation s="0" a="10" b=".1" c="0" d="0"/></elevationProfile><lateralProfile><superelevation s="0" a="${bank}" b="0" c="0" d="0"/></lateralProfile><lanes><laneSection s="0"><right><lane id="-1" type="driving"><width sOffset="0" a="4" b="0" c="0" d="0"/><height sOffset="0" inner=".4" outer=".4"/></lane></right></laneSection></lanes>${content}</road>`;
const target=(id,roadId='arm',element='signal',kind='light')=>({id,roadId,element,kind});

test('scoped selection positions use rendered bank, lane height, source mounting and local origin',()=>{
 const xml=`<OpenDRIVE>${road('arm','<signals><signal id="lamp" s="10" t="-2" zOffset="4" hOffset=".25" orientation="+" height="1.8" width=".5" length=".2"/></signals>')}</OpenDRIVE>`,origin=[100,5,-200];
 const [item]=placeJunctionTraffic(xml,[target('lamp')],origin,{step:2}),p=item.placement;
 assert(p);assert.deepEqual(p.p,[10,6,2]);close(p.groundY,6-2*Math.tan(.1)+.4);assert.equal(p.zOffset,4);close(p.heading,Math.PI+.25);assert.equal(p.height,1.8);assert.equal(p.width,.5);assert.equal(p.length,.2);
 assert(xml.includes('zOffset="4"'));assert(!xml.includes('groundY'));
 // The display correction is optional; the original reference-line frame remains available.
 close(p.p[1]+p.zOffset,10);close(p.groundY+p.zOffset+p.height/2,10-2*Math.tan(.1)+.4+.9);
});

test('explicit remote references, object signs and unknown lines retain their own exact source identity',()=>{
 const xml=`<OpenDRIVE>${road('arm','<objects><object id="same" s="20" t="-5" zOffset="1" hdg=".4" type="trafficSign"/></objects><signals><signal id="line" s="30" t="0" name="Stop_Line"/></signals>')}${road('remote','<signals><signal id="same" s="40" t="-2" zOffset="6"/></signals>',{x:1000,y:2000,bank:0})}<road id="unrelated" length="bad"/></OpenDRIVE>`;
 const selected=[target('same','remote'),target('same','arm','object','sign'),target('line','arm','signal','unknown')],result=placeJunctionTraffic(xml,selected,[100,5,-200],{step:5});
 assert.deepEqual(result[0].placement.p,[940,9,-1798]);assert.equal(result[0].placement.zOffset,6);
 assert.deepEqual(result[1].placement.p,[20,7,5]);close(result[1].placement.groundY,7-5*Math.tan(.1));close(result[1].placement.heading,.4);assert.equal(result[1].placement.height,1);assert.equal(result[1].placement.length,.045);
 assert.deepEqual(result[2].placement.p,[30,8,0]);assert.equal(result[2].placement.height,0);assert(!result.some(item=>item.placementWarning));
 assert.deepEqual(selected,[target('same','remote'),target('same','arm','object','sign'),target('line','arm','signal','unknown')]);
});

test('missing, duplicate, out-of-range and invalid definitions cannot invent a selection position',()=>{
 const xml=`<OpenDRIVE>${road('arm','<signals><signal id="duplicate" s="10"/><signal id="duplicate" s="20"/><signal id="outside" s="101"/><signal id="invalid" s="20" t="NaN"/><signal id="valid" s="20"/></signals>')}${road('duplicateRoad','')}${road('duplicateRoad','')}</OpenDRIVE>`;
 const targets=[target('duplicate'),target('outside'),target('invalid'),target('absent'),target('valid','missing'),target('valid','duplicateRoad'),{...target('valid'),ambiguous:true}];
 for(const item of placeJunctionTraffic(xml,targets)){assert.equal(item.placement,null);assert(item.placementWarning);}
 const [valid]=placeJunctionTraffic(xml,[target('valid')]);assert(valid.placement);assert.equal(valid.placement.zOffset,0);
 assert.throws(()=>placeJunctionTraffic(xml,[],[0,NaN,0]),/原点/);assert.throws(()=>placeJunctionTraffic(xml,[],[0,0,0],{step:0}),/步长/);
});

test('tilted signal and object sign plates retain renderer rotations while lamps remain upright',()=>{
 const xml=`<OpenDRIVE>${road('arm','<objects><object id="plate" s="10" t="-2" pitch=".25" roll="-.4" hdg=".5"/></objects><signals><signal id="signal-plate" s="20" t="-2" pitch="-.1" roll=".3" hOffset=".2"/><signal id="lamp" s="30" t="-2" pitch="ignored" roll="ignored"/><signal id="invalid" s="40" t="-2" pitch="NaN"/></signals>')}</OpenDRIVE>`;
 const result=placeJunctionTraffic(xml,[target('plate','arm','object','sign'),target('signal-plate','arm','signal','sign'),target('lamp'),target('invalid','arm','signal','sign')]);
 assert.equal(result[0].placement.pitch,.25);assert.equal(result[0].placement.roll,-.4);close(result[0].placement.heading,.5);
 assert.equal(result[1].placement.pitch,-.1);assert.equal(result[1].placement.roll,.3);close(result[1].placement.heading,.2);
 assert.equal(result[2].placement.pitch,0);assert.equal(result[2].placement.roll,0);
 assert.equal(result[3].placement,null);assert.match(result[3].placementWarning,/旋转角度/);
});
