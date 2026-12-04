import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {children,parseXml} from '../src/domain/xml-lite.js';
import {parseViewerRoad,sampleViewerRoad} from '../src/domain/viewer-map.js';
import {patchSurfaceMark,readSurfaceMarkEditor} from '../src/domain/viewer-surface-mark-edit.js';
import {resolveTrafficLight} from '../src/domain/traffic-lights.js';
import {patchJunctionTraffic,readJunctionTraffic} from '../src/domain/junction-traffic.js';
import {signalPhaseRemaining} from '../src/domain/scenario-signal-timing.js';

const template=new URL('../src/web/templates/source-j239332.json',import.meta.url);
const source=async()=>JSON.parse(await readFile(template,'utf8')).xml;
const road=(xml,id)=>parseViewerRoad(children(parseXml(xml),'road').find(item=>item.attributes.id===id));

test('the selected source contains typed arrow, stop-line, crosswalk and countdown objects',async()=>{
  const xml=await source();
  const entries=readSurfaceMarkEditor(xml,{junctionId:'239332'}).flatMap(row=>row.marks);
  for(const [id,expected] of [['373528','straight'],['373531','stop-line'],['443601','crosswalk']]){
    assert.equal(entries.find(entry=>entry.id===id)?.automatic,expected);
  }
  const heads=road(xml,'255411').signals;
  assert.equal(resolveTrafficLight(heads.find(head=>head.id==='373565')),'countdown');
  assert.notEqual(resolveTrafficLight({country:'CN',type:'1000020'}),'countdown');
});

test('surface marking edits preserve the original objects and only change the chosen road',async()=>{
  const xml=await source(),original=road(xml,'255407'),before=sampleViewerRoad(original);
  const result=patchSurfaceMark(xml,{junctionId:'239332',roadId:'255407',objectId:'373528',symbol:'straight-right'});
  assert.deepEqual(road(result.xml,'255411'),road(xml,'255411'));
  assert.deepEqual(road(result.xml,'255407').objects,original.objects);
  assert.notDeepEqual(sampleViewerRoad(road(result.xml,'255407')).white,before.white);
  const added=patchSurfaceMark(result.xml,{roadId:'255407',symbol:'crosswalk',s:8,t:0,hdg:0,length:3,width:7});
  assert(readSurfaceMarkEditor(added.xml,{roadId:'255407'})[0].marks.some(mark=>mark.id.startsWith('atlas-mark-')&&mark.symbol==='crosswalk'));
  assert.throws(()=>patchSurfaceMark(xml,{roadId:'255407',symbol:'crosswalk',s:-1,t:0,hdg:0,length:3,width:7}),/里程/);
});

test('countdown binding persists a unique lamp and samples the current cycle',async()=>{
  const xml=await source(),key=JSON.stringify(['255411','373564']);
  const result=patchJunctionTraffic(xml,'239332',{roadId:'255411',id:'373565',element:'signal',kind:'light',face:'countdown',countdownTarget:key});
  const timer=readJunctionTraffic(result.xml,'239332').items.find(item=>item.id==='373565');
  assert.equal(timer.attributes.atlasCountdownTarget,key);
  assert.throws(()=>patchJunctionTraffic(xml,'239332',{roadId:'255411',id:'373565',element:'signal',kind:'light',face:'countdown',countdownTarget:'["255411","373563"]'}),/有效的交通灯/);
  const timing={delay:2,phases:[{duration:10,state:'red'},{duration:3,state:'off'},{duration:5,state:'green'}]};
  assert.deepEqual([1,2,7,12,15,20].map(time=>signalPhaseRemaining(timing,time)),[null,10,5,null,5,10]);
});
