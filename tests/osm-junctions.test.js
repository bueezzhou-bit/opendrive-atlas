import test from 'node:test';
import assert from 'node:assert/strict';
import proj4 from '../vendor/proj4.cjs';
import {convertOsmXml} from '../src/domain/osm-import.js';
import {laneLayout,defaultLaneWidth} from '../src/domain/osm-lanes.js';
import {parseXml,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad,profileValue} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
const cross=`<osm version="0.6"><node id="1" lon="106.44" lat="29.59"/><node id="2" lon="106.441" lat="29.59"/><node id="3" lon="106.442" lat="29.59"/><node id="4" lon="106.441" lat="29.589"/><node id="5" lon="106.441" lat="29.591"/><way id="10"><nd ref="1"/><nd ref="2"/><nd ref="3"/><tag k="highway" v="primary"/><tag k="lanes" v="4"/></way><way id="12"><nd ref="4"/><nd ref="2"/><nd ref="5"/><tag k="highway" v="primary"/><tag k="lanes" v="4"/></way></osm>`;
test('class defaults, explicit per-lane width and reverse lane direction are preserved',()=>{
  assert.deepEqual(['motorway','trunk','primary','residential'].map(defaultLaneWidth),[3.75,3.5,3.5,3.25]);
  const lanes=laneLayout({highway:'primary',lanes:'3','lanes:backward':'3','width:lanes:backward':'3.2|3.5|3.75'},true,true,[]);
  assert.equal(lanes.forward,3);assert.equal(lanes.backward,0);assert.deepEqual(lanes.widths,{'-1':3.2,'-2':3.5,'-3':3.75});
  assert.equal(laneLayout({highway:'primary','turn:lanes':'left|through|right'},false,true,[]).forward,3);
});
test('crossing geometry without a shared node creates no junction',()=>{
  const split=cross.replace('<way id="12"><nd ref="4"/><nd ref="2"/>','<way id="12"><nd ref="4"/><nd ref="6"/>').replace('</osm>','<node id="6" lon="106.441" lat="29.59"/></osm>');
  const report=convertOsmXml(split,proj4).report;assert.equal(report.connectingRoads,0);assert.equal(report.roadSegments,2);
});
test('only-right-turn prevents other exits even when the same destination way crosses twice',()=>{
  const relation='<relation id="99"><member type="way" ref="10" role="from"/><member type="node" ref="2" role="via"/><member type="way" ref="12" role="to"/><tag k="type" v="restriction"/><tag k="restriction" v="only_right_turn"/></relation>';
  const report=convertOsmXml(cross.replace('</osm>',relation+'</osm>'),proj4).report,moves=report.junctions[0].movements.filter(m=>m.from.startsWith('osm_10_'));
  assert.ok(moves.length>0);assert.ok(moves.every(m=>m.movement==='right'&&m.to.startsWith('osm_12_')));
});
test('four-arm junction supplies straight/left/right lane movements with continuous endpoints',()=>{
  const {xml,report}=convertOsmXml(cross,proj4),root=parseXml(xml),roads=new Map(children(root,'road').map(n=>{const r=parseViewerRoad(n);return [r.id,r];}));
  assert.equal(report.roadSegments,4);assert.equal(report.drivingLaneSegments,16);assert.equal(report.connectingRoads,16);assert.equal(children(root,'junction').length,1);
  const center=(r,end,id)=>{const s=end==='start'?0:r.length;let t=profileValue(r.offsets,s);for(let i=1;i<Math.abs(id);i++)t+=Math.sign(id)*profileValue(r.sections[0].lanes.find(l=>l.id===Math.sign(id)*i).widths,s,'sOffset');t+=Math.sign(id)*profileValue(r.sections[0].lanes.find(l=>l.id===id).widths,s,'sOffset')/2;return pointOnRoad(r,s,t);};
  for(const move of report.junctions[0].movements){
    const r=roads.get(move.id);assert.equal(r.junction,report.junctions[0].id);
    for(const [index,end,id] of [[0,'start',move.fromLane],[1,'end',move.toLane]]){
      const link=r.links[index],other=roads.get(link.elementId),a=center(r,end,-1),b=center(other,link.contactPoint,id);
      assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1e-5,move.id+' '+end);
      assert.equal(r.sections[0].lanes.find(l=>l.id===-1).links[index].id,String(id));
    }
  }
  for(const id of ['osm_10_1','osm_10_2','osm_12_1','osm_12_2'])assert.deepEqual(new Set(report.junctions[0].movements.filter(m=>m.from===id).map(m=>m.movement)),new Set(['straight','left','right']));
  assert.ok([...roads.values()].filter(r=>r.junction==='-1').every(r=>r.sections[0].lanes.some(l=>l.marks.some(m=>m.type==='broken'))));
});
test('no-left-turn restriction blocks left but retains right toward the same crossing way',()=>{
  const relation='<relation id="99"><member type="way" ref="10" role="from"/><member type="node" ref="2" role="via"/><member type="way" ref="12" role="to"/><tag k="type" v="restriction"/><tag k="restriction" v="no_left_turn"/></relation>';
  const {report}=convertOsmXml(cross.replace('</osm>',relation+'</osm>'),proj4),moves=report.junctions[0].movements.filter(m=>m.from.startsWith('osm_10_'));
  assert.ok(!moves.some(m=>m.movement==='left'));assert.ok(moves.some(m=>m.movement==='right'));assert.equal(report.restrictions[0].status,'applied');
});
test('turn lanes restrict lane-specific movements and conditional restrictions remain pending',()=>{
  const source=cross.replace('<tag k="lanes" v="4"/>','<tag k="lanes" v="4"/><tag k="turn:lanes:forward" v="left|through;right"/>');
  const moves=convertOsmXml(source,proj4).report.junctions[0].movements.filter(m=>m.from==='osm_10_1');
  assert.ok(moves.every(m=>m.fromLane===-1?m.movement==='left':m.movement!=='left'));
  const relation='<relation id="99"><member type="way" ref="10" role="from"/><member type="node" ref="2" role="via"/><member type="way" ref="12" role="to"/><tag k="type" v="restriction"/><tag k="restriction:conditional" v="no_left_turn @ (Mo-Fr)"/></relation>';
  const report=convertOsmXml(cross.replace('</osm>',relation+'</osm>'),proj4).report;
  assert.equal(report.connectingRoads,0);assert.ok(report.pendingTopology.length);assert.equal(report.restrictions[0].status,'pending');
});
