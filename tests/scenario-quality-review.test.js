import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {gunzipSync} from 'node:zlib';
import {reviewParking} from '../src/domain/parking-quality-review.js';
import {reviewScenarioQuality} from '../src/domain/scenario-quality-review.js';
import {createAtlasServer} from '../src/server.js';
import {createProjectStore} from '../src/server/atlas-project-store.js';

const root=new URL('../src/web/assets/scenario-library/',import.meta.url);
const read=(file)=>readFile(new URL(file,root),'utf8');
async function example(folder){
  const [mapXml,run,plan]=await Promise.all([read(folder+'/map.xodr'),
    readFile(new URL(folder+'/replay.bin',root)).then(bytes=>JSON.parse(gunzipSync(bytes))),
    read(folder+'/execution-plan.json').then(JSON.parse)]);
  return {mapXml,run,plan};
}
test('original marked bay failure and reviewed bay success are distinguished',async()=>{
  const old=reviewParking(await example('functional-matrix/FM-068'));
  assert.equal(old.status,'failed');
  assert.equal(old.checks[0].frame.time,40);
  assert(old.checks[0].measured<0);
  const corrected=reviewParking(await example('parking-review-v1/perpendicular-in'));
  assert.equal(corrected.status,'passed');
  assert.equal(corrected.checks[0].measured,.7);
});
test('an incorrect elevation or a moving gear change gets a precise frame',async()=>{
  const level=await example('parking-review-v1/cross-floor-in');
  const ramp=level.run.frames.find(frame=>frame.time===45);
  ramp.states.find(state=>state.name==='Ego').position[1]+=.5;
  const elevation=reviewParking(level).checks.find(check=>check.code==='floor-elevation');
  assert.equal(elevation.status,'failed');
  assert.equal(elevation.frame.time,45);
  const departure=await example('parking-review-v1/parallel-out');
  const before=departure.run.frames.findIndex(frame=>frame.time>=departure.plan.parkingGearSwitch)-1;
  departure.run.frames[before].states.find(state=>state.name==='Ego').position[0]-=.1;
  const gear=reviewParking(departure).checks.find(check=>check.code==='gear-stop');
  assert.equal(gear.status,'failed');
  assert(gear.frame.time>=departure.plan.parkingGearSwitch);
});
test('general checks distinguish mismatched maps, missing dependencies and invalid frames',()=>{
  const xml='<OpenSCENARIO><RoadNetwork><LogicFile filepath="road.xodr"/></RoadNetwork><CatalogReference catalogName="Cars" entryName="Sedan"/></OpenSCENARIO>';
  const result=reviewScenarioQuality({xml,mapXml:'<OpenDRIVE/>',mapName:'wrong.xodr',
    run:{ended:true,frames:[{time:0,states:[]},{time:0,states:[]}]}});
  assert.equal(result.status,'failed');
  assert(result.checks.some(check=>check.code==='catalog-links'&&check.status==='insufficient'));
  assert(result.checks.some(check=>check.code==='replay'&&check.status==='failed'));
});
test('server binds quality evidence to rule and file versions without writing library records',async()=>{
  const app=createAtlasServer();
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+app.address().port;
  try{
    const review=async id=>(await fetch(base+'/api/scenario/quality?'+new URLSearchParams({id,scope:'template'}))).json();
    const entry=await review('parking-review-v1-diagonal-out');
    assert.equal(entry.status,'passed');
    assert.equal(entry.fingerprint,(await review(entry.id)).fingerprint);
    for(const name of ['xosc','xodr','replay'])assert.match(entry.resources[name],/^[a-f0-9]{64}$/);
    const missing=await review('esmini-parking_lot');
    assert.equal(missing.status,'insufficient');
    assert.equal(missing.resources.xodr,null);
    const wrong=await fetch(base+'/api/scenario/quality?scope=template&id=missing-item');
    assert.equal(wrong.status,404);
  }finally{
    app.closeAllConnections();
    await new Promise(resolve=>app.close(resolve));
    await app.cleanup;
  }
});

test('batch archive review reads the selected immutable version and rejects a stale selection',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'atlas-quality-archive-test-'));
  const store=createProjectStore(directory);
  await store.ready();
  try{
    const source='parking-review-v1/parallel-in',id='quality-batch-case',version='review-version';
    const context=await store.encode({id:'quality-context',targetMap:new File([await read(source+'/map.xodr')],'map.xodr'),
      catalogs:[{xml:await read(source+'/FunctionalActors.xosc')}]});
    const value=await store.encode({id,templateId:'parking-review-v1-parallel-in',contextId:'quality-context',
      label:'Test',kind:'nominal',archiveVersion:version,entry:{adaptedXml:await read(source+'/scene.xosc')},
      packet:{blob:new Blob([await readFile(new URL(source+'/replay.bin',root))])}});
    store.database.commit([{bucket:'contexts',id:'quality-context',stamp:'context',value:context},
      {bucket:'assets',id,stamp:'archive',value}]);
  }finally{store.database.close();}
  const app=createAtlasServer({dataDirectory:directory});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+app.address().port+'/api/scenario/quality?scope=archive&id=quality-batch-case&version=';
  try{
    const current=await fetch(base+'review-version');
    assert.equal(current.status,200);
    const result=await current.json();
    assert.equal(result.archiveVersion,'review-version');
    assert.equal(result.status,'passed');
    assert.equal((await fetch(base+'old-version')).status,409);
  }finally{
    app.closeAllConnections();
    await new Promise(resolve=>app.close(resolve));
    await app.cleanup;
  }
});
