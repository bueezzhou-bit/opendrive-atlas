import test from 'node:test';
import assert from 'node:assert/strict';
import proj4 from '../vendor/proj4.cjs';
import {readMapGeolocation,mapGeolocation,relocateMap,normalizeGeoreference} from '../src/domain/map-geolocation.js';
const projection='+proj=tmerc +lat_0=30 +lon_0=114 +k=1 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs';
const tail='<road name="测试" id="r" junction="-1"><link/><planView/></road></OpenDRIVE>';
const fixture=(offset='',bom='')=>new File([bom+'<?xml version="1.0"?><OpenDRIVE><header name="定位"><geoReference><![CDATA['+projection+']]></geoReference><!-- retain -->'+offset+'<userData code="保留" value="原值"/></header>'+tail],'map.xodr');
test('anchor relocation reaches WGS84 target with existing heading while retaining local geometry and height',async()=>{
 const file=fixture('<offset x="300" y="400" z="9" hdg="0.7"/>'),header=await readMapGeolocation(file),anchor=[100,200],target=[114.02,30.01],r=mapGeolocation(header.metadata,anchor,proj4,target);
 const output=await relocateMap(file,r.offset),m=(await readMapGeolocation(output)).metadata,actual=mapGeolocation(m,anchor,proj4).current;
 assert.ok(Math.abs(actual[0]-target[0])<1e-7);assert.ok(Math.abs(actual[1]-target[1])<1e-7);assert.equal(m.offset.z,'9');assert.equal(m.offset.hdg,'0.7');
 assert.ok((await output.text()).endsWith(tail));assert.ok((await output.text()).includes('<!-- retain -->'));assert.equal((await file.text()).includes('x="300"'),true);
});
test('header-only insertion preserves UTF8 BOM, Chinese data and byte-identical road suffix across repeated moves',async()=>{
 const file=fixture('','\uFEFF'),header=await readMapGeolocation(file),r=mapGeolocation(header.metadata,[0,0],proj4,[114.01,30.02]),first=await relocateMap(file,r.offset),second=await relocateMap(first,{...r.offset,x:r.offset.x+20});
 assert.deepEqual([...new Uint8Array(await second.slice(0,3).arrayBuffer())],[239,187,191]);assert.ok((await second.text()).endsWith(tail));assert.equal(((await second.text()).match(/<offset /g)??[]).length,1);assert.ok((await second.text()).includes('value="原值"'));
});
test('missing references and invalid coordinates never produce an edited file',async()=>{
 assert.throws(()=>mapGeolocation({georeference:''},[0,0],proj4,[1,2]),/geoReference/);
 assert.throws(()=>mapGeolocation({georeference:projection},[0,0],proj4,[NaN,30]),/经纬度/);
 assert.throws(()=>mapGeolocation({georeference:projection,offset:{hdg:'bad'}},[0,0],proj4),/offset/);
 assert.throws(()=>mapGeolocation({georeference:'+proj=longlat +datum=WGS84'},[0,0],proj4,[1,2]),/平面投影/);
 await assert.rejects(relocateMap(fixture(),{x:1,y:2,z:0,hdg:NaN}),/偏移/);
});
test('pasted complete geoReference replaces the definition while preserving existing offset and road data',async()=>{
 const file=fixture('<offset x="300" y="400" z="9" hdg="0.7"/>'),definition=projection.replace('lon_0=114','lon_0=115'),paste='<geoReference><![CDATA['+definition+']]></geoReference>';
 assert.equal(normalizeGeoreference(paste),definition);
 const result=await relocateMap(file,null,{georeference:paste}),header=await readMapGeolocation(result);
 assert.equal(header.metadata.georeference,definition);assert.deepEqual(header.metadata.offset,{x:'300',y:'400',z:'9',hdg:'0.7'});assert.ok((await result.text()).endsWith(tail));
 assert.throws(()=>normalizeGeoreference('<header/>'),/geoReference/);assert.throws(()=>normalizeGeoreference('<geoReference><offset/></geoReference>'),/geoReference/);
});
test('missing reference can be explicitly inserted into an empty header with correct element order',async()=>{
 const file=new File(['<OpenDRIVE><header name="quoted > marker"/>'+tail],'empty.xodr'),result=await relocateMap(file,{x:1,y:2,z:3,hdg:0},{georeference:projection}),header=await readMapGeolocation(result),xml=await result.text();
 assert.equal(header.metadata.georeference,projection);assert.equal(header.metadata.offset.x,'1');assert.ok(xml.indexOf('<geoReference>')<xml.indexOf('<offset '));assert.ok(xml.endsWith(tail));
});
