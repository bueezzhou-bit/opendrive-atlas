import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeGISRegions,gisRegionKey} from '../src/domain/gis-regions.js';
test('overlapping regions deduplicate OSM identities, replace latest, and preserve other sources',()=>{
 const a={source:'osm',result:{buildings:[{id:'way/1',height:10}]}},b={source:'osm',result:{buildings:[{id:'way/1',height:20},{id:'way/2',height:30}]}};
 assert.deepEqual(mergeGISRegions([a,b]).map(b=>b.height),[20,30]);
 assert.equal(mergeGISRegions([a,{...b,source:'geojson'}]).length,3);
 assert.deepEqual(mergeGISRegions([a]),a.result.buildings);
 assert.throws(()=>mergeGISRegions([a,b],1),/建筑总数/);
 assert.equal(gisRegionKey('osm',[1.1,2,3],800),gisRegionKey('osm',[1.2,2,3],800));
});
