import test from 'node:test';
import assert from 'node:assert/strict';
import {projectDiagnosticRoads,readDiagnosticRoads} from '../src/domain/scenario-diagnostic-roads.js';

const lane=(id,marks=[])=>({id,type:id?'driving':'none',widths:id?[{sOffset:0,a:3.5,b:0,c:0,d:0}]:[],borders:[],marks});
const road=()=>({id:'r',length:12,geometrySegments:[{s:0,x:0,y:10,hdg:0,length:12,type:'line'}],offsets:[],elevation:[],bank:[],sections:[{s:0,lanes:[lane(0,[{sOffset:0,type:'solid',color:'yellow'}]),lane(-1,[{sOffset:0,type:'broken',color:'white'}]),lane(-2)]}]});

test('diagnostic roads preserve target XY, lane widths and authored mark types without mutation',()=>{
 const source=road(),before=structuredClone(source),result=projectDiagnosticRoads([source]);assert.equal(result.coordinateSystem,'native-xy');assert.equal(result.source,'target-xodr');assert.equal(result.roads[0].surfaces.length,2);
 assert.deepEqual(result.roads[0].surfaces[0].points[0],[0,10]);assert.deepEqual(result.roads[0].surfaces[0].points.at(-1),[0,6.5]);assert(result.roads[0].lines.some(line=>line.type==='solid'&&line.color==='yellow'));assert(result.roads[0].lines.some(line=>line.type==='broken'));assert.equal(result.roads[0].lines.filter(line=>line.type==='edge').length,1);assert.deepEqual(source,before);
 const banked=road();banked.bank=[{s:0,a:Math.PI/3,b:0,c:0,d:0}];assert(Math.abs(projectDiagnosticRoads([banked]).roads[0].surfaces[0].points.at(-1)[1]-8.25)<1e-9);
});

test('road schematics expose point-budget truncation and do not invent missing road paint',()=>{
 const source=road();for(const lane of source.sections[0].lanes)lane.marks=[];const result=projectDiagnosticRoads([source]);assert(result.roads[0].lines.every(line=>line.type==='edge'));assert.equal(projectDiagnosticRoads([source],{maxPoints:16}).truncated,true);assert.throws(()=>projectDiagnosticRoads([source],{step:0}));
});

test('road worker input reads the actual selected XODR and keeps missing data explicit',async()=>{
 const xml='<OpenDRIVE><header revMajor="1" revMinor="6"/><road id="r" length="12" junction="-1"><planView><geometry s="0" x="20" y="30" hdg="0" length="12"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/><roadMark sOffset="0" type="broken" color="white"/></lane></right></laneSection></lanes></road></OpenDRIVE>',result=await readDiagnosticRoads(new Blob([xml]),['r']);assert.equal(result.roads.length,1);assert.deepEqual(result.roads[0].surfaces[0].points[0],[20,30]);assert.equal((await readDiagnosticRoads(new Blob([xml]),['absent'])).roads.length,0);await assert.rejects(()=>readDiagnosticRoads(null,['r']));
});
