import assert from 'node:assert/strict';
import {test} from 'node:test';
import proj4 from '../vendor/proj4.cjs';
import {calibrationPointNetworks,refineMapFromPoints} from '../src/domain/viewer-georeference-point-fit.js';
import {calibrationMapPlan} from '../src/domain/viewer-calibration-map.js';
import {nearestCalibrationPoint} from '../src/web/viewer-calibration-plot.js';
import {refineMapGeoreference} from '../src/domain/viewer-georeference-refinement.js';
import {calibrateMapGeoreference} from '../src/domain/viewer-georeference-calibration.js';
import {readMapGeolocation,relocateMap} from '../src/domain/map-geolocation.js';
import {child} from '../src/domain/xml-lite.js';

const base='+proj=tmerc +lon_0=121 +lat_0=31 +k_0=1 +x_0=0 +y_0=0 +datum=WGS84 +units=m';
const road=(id,x,y,h,length)=>`<road id="${id}" length="${length}" junction="-1"><planView><geometry s="0" x="${x}" y="${y}" hdg="${h}" length="${length}"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes></road>`;
const network=road('1',0,0,0,160)+road('2',125,-33,Math.PI/2,110)+road('3',22,47,.73,90);
const map=(projection,body=network)=>`<OpenDRIVE><header><geoReference><![CDATA[${projection}]]></geoReference><offset x="12" y="-7" z="5" hdg="0.01"/></header>${body}</OpenDRIVE>`;

test('full comparison projects road surfaces, markings, object outlines and signals, including unmatched roads',()=>{
 const shifted=base.replace('lon_0=121','lon_0=121.000035');
 const detail=road('detail',0,0,0,160).replace('</lane></right>','<roadMark sOffset="0" type="broken" color="white" width="0.15"/></lane><lane id="-2" type="shoulder"><width sOffset="0" a="2" b="0" c="0" d="0"/></lane></right>')
  .replace('</road>','<objects><object id="1" type="building" s="20" t="6"><outline><cornerLocal u="0" v="0"/><cornerLocal u="4" v="0"/><cornerLocal u="0" v="3"/></outline></object></objects><signals><signal id="1" s="50" t="8"/></signals></road>');
 const curve=road('curve',500,100,0,80).replace('<line/>','<arc curvature="0.02"/>');
 const plan=calibrationMapPlan(map(base,detail+curve),map(shifted,detail),{proj4,after:base});
 assert.deepEqual(Object.values(plan).map(layer=>layer.length),[2,1,1]);
 const [matched,curved]=plan.reference;
 assert(matched.positions.length&&matched.white.length&&matched.edges.length&&matched.laneBoundaries.length);
 assert.equal(matched.reference.length,1);
 const lineSize=(matched.reference[0].length-1)*4;
 assert.equal(matched.centers.length,lineSize*2);
 const [x,y]=matched.reference[0][0];
 assert(Math.abs(Math.hypot(matched.centers[0]-x,matched.centers[1]-y)-1.75)<1e-6);
 assert(Math.abs(Math.hypot(matched.centers[lineSize]-x,matched.centers[lineSize+1]-y)-4.5)<1e-6);
 assert.equal(matched.footprints[0].points.length,3);
 assert.equal(matched.signals.length,1);
 assert(curved.bounds[3]-curved.bounds[1]>45);
 assert(plan.after[0].positions.every((value,i)=>Math.abs(value-matched.positions[i])<1e-5));
 assert(Math.abs(plan.before[0].positions[0]-plan.after[0].positions[0])>3);
});

test('lane matching derives a corrected projection and preserves native road bytes and offset',async()=>{
 const edited=map(base.replace('lon_0=121','lon_0=121.0011').replace('lat_0=31','lat_0=30.99915'));
 const result=calibrateMapGeoreference(map(base),edited,{proj4,radius:150});
 assert(result.reliable);
 assert(result.east<-95&&result.north>85);
 assert(result.after.within3m>.95);
 assert(result.editedAfter.within3m>.95);
 assert(result.maxProjectionDrift<.05);
 const original=new File([edited],'source.xodr'),compiled=await relocateMap(original,null,{georeference:result.georeference});
 const [before,after]=await Promise.all([readMapGeolocation(original),readMapGeolocation(compiled)]);
 assert.deepEqual(child(before.node,'offset').attributes,child(after.node,'offset').attributes);
 assert.equal(await original.slice(before.end).text(),await compiled.slice(after.end).text());
 assert.equal(after.metadata.georeference,result.georeference);
});

test('lane matching rejects non-metric frames and withholds an unsupported correction',()=>{
 assert.throws(()=>calibrateMapGeoreference(map(base),map('+proj=longlat +datum=WGS84'),{proj4}),/米制/);
 const result=calibrateMapGeoreference(map(base),map(base.replace('lon_0=121','lon_0=121.1')),{proj4,radius:120});
 assert.equal(result.reliable,false);
});


test('refinement uses only the selected overlapping station ranges and measures the same probes',()=>{
 const shifted=base.replace('lon_0=121','lon_0=121.000035').replace('lat_0=31','lat_0=30.99997');
 const edges=[
  {reference:{roadId:'1',laneId:-1,start:15,end:138},edited:{roadId:'1',laneId:-1,start:30,end:122}},
  {reference:{roadId:'2',start:7,end:100},edited:{roadId:'2',start:20,end:89}}
 ];
 const result=refineMapGeoreference(map(base,network+road('irrelevant',350,320,0,200)),
  map(shifted),{proj4,coarse:shifted,pairs:edges,radius:9});
 assert.equal(result.axisOnly,false);
 assert(result.reliable);
 assert.equal(result.before.samples,result.after.samples);
 assert.equal(result.coarse.samples,result.after.samples);
 assert(result.coarse.rmse>2);
 assert(result.after.rmse<.03);
});

test('one straight road only constrains the lateral component',()=>{
 const shifted=base.replace('lon_0=121','lon_0=121.000035').replace('lat_0=31','lat_0=30.99997');
 const pair={reference:{roadId:'1',start:15,end:145},edited:{roadId:'1',start:20,end:130}};
 const result=refineMapGeoreference(map(base),map(shifted),{proj4,coarse:shifted,pairs:[pair]});
 assert.equal(result.axisOnly,true);
 assert(Math.abs(result.x)<.1);
 assert(result.after.rmse<.03);
 assert.throws(()=>refineMapGeoreference(map(base),map(shifted),{proj4,coarse:shifted,pairs:[{...pair,edited:{roadId:'1',laneId:999}}]}),/缺少车道/);
});


test('visual line picks snap to local station and point pairs refine georeference without changing native XY',async()=>{
 const testProjection=base.replace('lon_0=121','lon_0=121.000035').replace('lat_0=31','lat_0=30.99997');
 const edited=map(testProjection),gt=map(base),net=calibrationPointNetworks(gt,edited,{proj4,coarse:testProjection});
 assert.equal(net.reference.reference.length,3);
 const lane=net.edited.lanes.find(line=>line.roadId==='2'&&line.laneId===-1),sample=lane.points[20];
 const snap=nearestCalibrationPoint([lane],sample,.2);
 assert.equal(snap.station,sample[2]);assert.equal(snap.laneId,-1);
 assert.equal(nearestCalibrationPoint([lane],[1e8,1e8],.2),null);
 const selections=[{roadId:'1',laneId:null,station:35},{roadId:'2',laneId:-1,station:52}];
 const pairs=selections.map(point=>({reference:point,edited:point}));
 const result=refineMapFromPoints(gt,edited,{proj4,coarse:testProjection,pairs});
 assert.equal(result.pointPairs.length,2);
 assert.equal(result.anchors.after.length,2);
 assert(result.coarse.rmse>3&&result.after.rmse<.005);
 assert(result.reliable);
 assert.throws(()=>refineMapFromPoints(gt,edited,{proj4,coarse:testProjection,pairs:[pairs[0],pairs[0]]}),/重复/);
 const original=new File([edited],'source.xodr'),output=await relocateMap(original,null,{georeference:result.georeference});
 const [before,after]=await Promise.all([readMapGeolocation(original),readMapGeolocation(output)]);
 assert.deepEqual(after.metadata.offset,before.metadata.offset);
 assert.equal(await output.slice(after.end).text(),await original.slice(before.end).text());
});
