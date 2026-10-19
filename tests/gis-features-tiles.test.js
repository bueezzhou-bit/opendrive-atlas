import test from 'node:test';
import assert from 'node:assert/strict';
import {projectFeatureCollection,featurePlacements} from '../src/domain/gis-features.js';
import {tileCoordinate,tileLonLat,tileCoverage,tileURL} from '../src/domain/gis-tiles.js';
const projection={toLocal:p=>[p[0]*100,p[1]*100]};
test('generic features validate coordinates, IDs and explicit height convention',()=>{
 const f={type:'FeatureCollection',features:[{id:'pole',geometry:{type:'Point',coordinates:[1,2,50]}},{id:'rail',geometry:{type:'LineString',coordinates:[[0,0],[1,0]]}}]};
 assert.equal(projectFeatureCollection(f,projection,{base:3}).features[0].points[0][1],3);
 assert.equal(projectFeatureCollection(f,projection,{useElevation:true,originY:10,offsetZ:2}).features[0].points[0][1],38);
 const line=projectFeatureCollection(f,projection).features[1];assert.equal(featurePlacements(line,25).length,5);assert.equal(featurePlacements(line,0)[0].p[0],50);assert.throws(()=>featurePlacements(line,.01),/超过/);
 assert.throws(()=>projectFeatureCollection({...f,features:[f.features[0],f.features[0]]},projection),/重复/);
 assert.throws(()=>projectFeatureCollection({type:'FeatureCollection',features:[{geometry:{type:'Point',coordinates:[181,0]}}]},projection),/坐标/);
});
test('tile geography round trips and request bounds/URL semantics are deterministic',()=>{
 const p=[106.441,29.59],xy=tileCoordinate(...p,16),back=tileLonLat(...xy,16);assert.ok(Math.abs(back[0]-p[0])<1e-10&&Math.abs(back[1]-p[1])<1e-10);
 assert.equal(tileURL('https://example.org/{z}/{x}/{y}.png',{z:2,x:1,y:0},true),'https://example.org/2/1/3.png');
 assert.throws(()=>tileURL('file:///{z}/{x}/{y}',{z:2,x:1,y:0}),/HTTP/);
 assert.throws(()=>tileCoverage([[-170,-80],[170,80]],10),/64/);
 assert.equal(tileCoverage([[0,0],[0,0]],1).length,1);
 assert.throws(()=>tileCoordinate(0,90,2),/无效/);
});

test('imported resources dispose shared buffers and all texture channels once',async()=>{
 const {disposeImported}=await import('../src/web/viewer-resource.js');let g=0,m=0,t=0,closed=0;const geometry={dispose:()=>g++},texture={isTexture:true,dispose:()=>t++,source:{data:{close:()=>closed++}}},material={map:texture,normalMap:texture,dispose:()=>m++};
 disposeImported({traverse:fn=>{fn({geometry,material});fn({geometry,material:[material]});}});assert.deepEqual([g,m,t,closed],[1,1,1,1]);
});
