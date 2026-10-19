import test from 'node:test';
import assert from 'node:assert/strict';
import proj4 from '../vendor/proj4.cjs';
import {convertOsmXml} from '../src/domain/osm-import.js';
const osm=(a,b)=>`<osm version="0.6"><node id="1" lon="${a}" lat="36"/><node id="2" lon="${b}" lat="36"/><way id="1"><nd ref="1"/><nd ref="2"/><tag k="highway" v="motorway"/><tag k="lanes" v="2"/></way></osm>`;
test('regional OSM above 50 km retains coordinates and lane data',()=>{
 const {xml,report}=convertOsmXml(osm(117.7,119.3),proj4);
 assert.ok(report.spatialExtent.maxRadiusMeters>50000);
 assert.deepEqual(report.spatialExtent.centerWgs84,[118.5,36]);
 assert.equal(report.drivingLaneSegments,2);
 const projection=proj4('EPSG:4326',report.projection);
 const match=xml.match(/<geometry s="0" x="([^"]+)" y="([^"]+)"/);
 const restored=projection.inverse([Number(match[1]),Number(match[2])]);
 assert.ok(Math.abs(restored[0]-117.7)<1e-7);
 assert.ok(Math.abs(restored[1]-36)<1e-7);
});
test('continent-scale inputs retain a projection safety limit',()=>{
 assert.throws(()=>convertOsmXml(osm(100,130),proj4),/500 公里/);
});

test('bridge portals sharing source nodes connect across layer changes',()=>{
 const source='<osm version="0.6"><node id="1" lon="118" lat="36"/><node id="2" lon="118.001" lat="36"/><node id="3" lon="118.002" lat="36"/><way id="1"><nd ref="1"/><nd ref="2"/><tag k="highway" v="motorway"/><tag k="layer" v="1"/><tag k="bridge" v="yes"/></way><way id="2"><nd ref="2"/><nd ref="3"/><tag k="highway" v="motorway"/></way></osm>';
 const {report}=convertOsmXml(source,proj4);
 assert.equal(report.pendingTopology.length,0);
 assert.ok(report.connectingRoads>0);
});
