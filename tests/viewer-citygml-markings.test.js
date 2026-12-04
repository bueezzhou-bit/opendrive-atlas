import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseXml} from '../src/domain/xml-lite.js';
import {parseViewerRoad,sampleViewerRoad} from '../src/domain/viewer-map.js';
import {readCityGML} from '../src/domain/citygml.js';

const object=(id,name,children='',type='roadMark')=>`<object id="${id}" name="${name}" type="${type}" s="20" t="-3" hdg="0" zOffset="0" length="8" width="3" height="0">${children}</object>`;
const road=objects=>parseViewerRoad(parseXml(`<road id="1" length="60" junction="-1"><planView><geometry s="0" x="0" y="0" hdg="0" length="60"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><width sOffset="0" a="12" b="0" c="0" d="0"/></lane></right></laneSection></lanes><objects>${objects}</objects></road>`));

test('standard and Atlas legacy bays render identically and keep their source coordinates',()=>{
  const standard=sampleViewerRoad(road(object('1','Bay A','<parkingSpace access="all"/>','parkingSpace')));
  assert.equal(standard.objects[0].parkingSpace.access,'all');
  assert.equal(standard.white.length,4*18);
  assert.deepEqual(sampleViewerRoad(road(object('2','车位-80','','obstacle'))).white,standard.white);
});

test('outline markings use source corner references while named fishbone falls back within its box',()=>{
  const outline='<outlines><outline id="4" closed="false"><cornerRoad id="0" s="8" t="-3" dz="1" height="0"/><cornerRoad id="1" s="12" t="-4" dz="1" height="0"/><markings><marking color="yellow" width=".2"><cornerReference id="0"/><cornerReference id="1"/></marking></markings></outline></outlines>';
  const explicit=sampleViewerRoad(road(object('1','Fishbone',outline)),3,[8,1,0]);
  assert.equal(explicit.white.length,0);
  assert.equal(explicit.yellow.length,18);
  assert(Math.abs(explicit.yellow[1]-.065)<1e-6);
  const local='<outline closed="false"><cornerLocal u="-1" v="-1" z="0" height="0"/><cornerLocal u="1" v="1" z="0" height="0"/></outline>';
  assert.equal(sampleViewerRoad(road(object('2','Local',local))).white.length,18);
  assert(sampleViewerRoad(road(object('3','鱼骨线'))).white.length>18);
});

test('garage proxy is scoped to an explicit Atlas covered parking marker',()=>{
  const tunnel=name=>`<tunnel name="${name}" s="5" length="45"/>`;
  const objects=sampleViewerRoad(road(tunnel('Engineering covered parking'))).objects;
  assert.equal(objects.filter(item=>item.type==='atlasGarageColumn').length,6);
  assert.equal(objects.filter(item=>item.type==='atlasGarageBeam').length,2);
  assert.equal(sampleViewerRoad(road(tunnel('Ordinary tunnel'))).objects.length,0);
});

test('CityGML preserves holes, reads inherited CRS and reports unavailable links',()=>{
  const data=readCityGML(`<c:CityModel xmlns:c="http://www.opengis.net/citygml/3.0" xmlns:g="http://www.opengis.net/gml/3.2" xmlns:x="http://www.w3.org/1999/xlink"><g:boundedBy><g:Envelope srsName="EPSG:25832" srsDimension="3"/></g:boundedBy><g:Polygon g:id="roof"><g:exterior><g:LinearRing><g:posList>0 0 3 5 0 3 5 5 3 0 5 3 0 0 3</g:posList></g:LinearRing></g:exterior><g:interior><g:LinearRing><g:posList>1 1 3 1 2 3 2 2 3 2 1 3 1 1 3</g:posList></g:LinearRing></g:interior></g:Polygon><g:surfaceMember x:href="#roof"/><g:surfaceMember x:href="#missing"/><g:surfaceMember x:href="other.gml#unused"/></c:CityModel>`);
  assert.equal(data.faces.length,1);
  assert.equal(data.faces[0].crs,'EPSG:25832');
  assert.equal(data.faces[0].holes[0].length,4);
  assert.equal(data.externalLinks,1);
  assert.equal(data.missingLinks,1);
  assert.throws(()=>readCityGML('<!DOCTYPE CityModel><CityModel/>'),/DTD/);
});
