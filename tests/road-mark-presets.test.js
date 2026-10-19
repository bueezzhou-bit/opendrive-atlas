import test from 'node:test';
import assert from 'node:assert/strict';
import {markAttributes,markPreset,markStripes,markIntervals} from '../src/domain/road-mark-presets.js';
import {createRoad,readRoadDesign} from '../src/domain/viewer-design.js';
import {parseXml,child} from '../src/domain/xml-lite.js';
import {parseViewerRoad,sampleViewerRoad} from '../src/domain/viewer-map.js';
test('mark presets round trip color, compound type and bold width through OpenDRIVE',()=>{
 const keys=['yellow solid solid','yellow solid','yellow broken','broken solid','solid broken','wide broken'];
 for(const key of keys)assert.equal(markPreset({attributes:markAttributes(key)}),key);
 const c={type:'town',shoulder:0,curb:0,median:0,sections:[{s:0,left:0,right:2,width:3.5,endWidth:3.5,mark:'broken',laneMarks:{0:'yellow solid solid','-1':'solid broken','-2':'wide broken'}}]};
 const result=createRoad('<OpenDRIVE></OpenDRIVE>',[{x:0,y:0,z:0},{x:27,y:0,z:0}],c),read=readRoadDesign(result.xml,result.id).design;
 assert.deepEqual(read.sections[0].laneMarks,c.sections[0].laneMarks);assert.match(result.xml,/weight="bold"/);
 const mesh=sampleViewerRoad(parseViewerRoad(child(parseXml(result.xml),'road')),2);assert.ok(mesh.yellow.length>0);assert.ok(mesh.white.length>0);
});
test('compound stripes preserve solid intervals and mirror inner outer order',()=>{
 const m=markAttributes('broken solid'),left=markStripes(m,1),right=markStripes(m,-1),center=markStripes(m,0);
 assert.ok(left[0].shift<left[1].shift);assert.ok(right[0].shift>right[1].shift);assert.ok(center[0].shift>center[1].shift);
 assert.deepEqual(markIntervals('broken',2,11,0),[[2,3],[9,11]]);assert.deepEqual(markIntervals('solid',2,11,0),[[2,11]]);assert.equal(markAttributes('wide broken').width,.3);
});
