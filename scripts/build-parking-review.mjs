import assert from 'node:assert/strict';
import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
import {buildFunctionalReferences,functionalMatrixCases} from './build-functional-scenario-matrix.mjs';
import {configureCrossFloor} from './capability-crossfloor.mjs';
import {parkingManeuver} from '../src/domain/parking-maneuver.js';
import {children,parseXml} from '../src/domain/xml-lite.js';
import {parseViewerRoad,sampleViewerRoad} from '../src/domain/viewer-map.js';
import {inspectVehicleKinematics} from '../src/domain/scenario-vehicle-kinematics.js';

const destination=process.argv[2];
if(!destination)throw Error('Pass a fresh staging directory');
const collection='parking-review-v1';
function replaceState(context,key,label,initial,changes){
  const name='RuleState_'+key;
  for(const list of [context.parameters,context.events]){
    for(let i=list.length-1;i>=0;i--)if(list[i].attributes?.name===name||list[i].name==='Input-'+key)list.splice(i,1);
  }
  context.state(key,label,initial,changes);
}
function configureManeuver(context,{depart=false,pedestrian=false}={}){
  const {plan,setEgo,actors,state}=context;
  const motion=parkingManeuver(plan.targetParkingBay,{depart,wait:pedestrian?12:0});
  assert(motion.duration<=100);
  setEgo(motion.at);
  if(depart){
    state('gear','参考挡位','reverse',[[motion.switchTime,'drive']]);
    plan.parkingGearSwitch=motion.switchTime;
    const changes=[[motion.clearedBayAt,pedestrian?'yielding-for-pedestrian':'vacated']];
    if(pedestrian){
      const actor=actors.find(actor=>actor.name==='ParkingPedestrian');
      const crossAt=motion.clearedBayAt+2;
      actor.fn=time=>({x:plan.targetParkingBay.x+7,y:-21+18*ease(Math.max(0,Math.min(1,(time-crossAt)/9))),z:0,h:Math.PI/2});
      changes.push([motion.switchTime,'vacated']);
      plan.parkingPedestrianHold={start:motion.clearedBayAt,end:motion.switchTime,crossAt};
    }
    replaceState(context,'parkingBay','车位状态','occupied-by-ego',changes);
  }else{
    replaceState(context,'parkingBay','车位状态','searching',[[8,'bay-80-free'],[motion.duration,'occupied-by-ego']]);
    if(plan.localStates.RuleState_routeMemory)replaceState(context,'routeMemory','记忆路径参考','loaded-local',[[4,'replaying-local'],[motion.duration,'reference-ended']]);
  }
  plan.parkingDirection=depart?'out':'in';
}
const variants=[
  {key:'parallel',label:'平行',environment:'路侧停车位',heading:0},
  {key:'perpendicular',label:'垂直',environment:'地下停车场',heading:Math.PI/2},
  {key:'diagonal',label:'斜列',environment:'露天停车场',heading:Math.PI/4}
];
const cases=variants.flatMap(type=>[false,true].map(depart=>({
  id:type.key+'-'+(depart?'out':'in'),unit:depart?20:19,group:type.environment,environment:type.environment,
  mode:depart?'park-out':'park-in',parkingHeading:type.heading,parkingRevision:true,duration:100,
  title:type.environment+' · '+type.label+(depart?'泊出':'泊入')+'（复核版）',
  original:type.key==='diagonal'&&!depart?77:type.key==='perpendicular'?(depart?86:84):null,
  patch(context){configureManeuver(context,{depart});}
})));
const ease=u=>u*u*u*(10+u*(-15+6*u));
const matrix=functionalMatrixCases();
for(const number of [68,69,70,71,73,76,78,79,81,85,87,89,128,130]){
  const original=matrix[number-1];
  assert(original.mode.startsWith('park-'));
  cases.push({...original,id:'fm-'+number,original:number,parkingRevision:true,duration:100,
    title:(original.environment?original.environment+' · ':'')+original.title+'（复核版）',
    patch(context){configureManeuver(context,{depart:original.mode.startsWith('park-out'),pedestrian:original.mode==='park-out-wait'});}
  });
}
cases.push({
  id:'cross-floor-in',unit:21,group:'地下停车场',environment:'地下停车场',mode:'park-in',parkingRevision:true,duration:160,
  title:'地下停车场 · 跨楼层驶入上层垂直车位（复核版）',
  patch(context){
    const {actors,plan,setEgo,state}=context;
    actors.length=0;plan.facilities.length=0;
    configureCrossFloor(context);
    const motion=parkingManeuver(plan.targetParkingBay,{startX:140});
    assert(motion.duration<=95);
    setEgo(time=>{
      if(time<=25)return {x:20+40*ease(time/25),y:-12,z:0,h:0};
      if(time<=65){const d=80*ease((time-25)/40);return {x:60+d,y:-12,z:d*.0375,h:0};}
      return motion.at(time-65);
    });
    plan.parkingDirection='in';
    const levels=[{time:0,value:'L0'},{time:25,value:'ramp-L0-to-L1'},{time:65,value:'L1'},{time:65+motion.duration,value:'L1-bay-260-occupied'}];
    for(const key of ['parkingLevel','parkingResource','parkingBay']){
      const name='RuleState_'+key;
      delete plan.localStates[name];
      for(const list of [context.parameters,context.events]){
        for(let i=list.length-1;i>=0;i--)if(list[i].attributes?.name===name||list[i].name==='Input-'+key)list.splice(i,1);
      }
    }
    state('parkingLevel','停车场楼层',levels[0].value,levels.slice(1).map(({time,value})=>[time,value]));
    state('parkingResource','上层车位','bay-260-free-engineering',[[65+motion.duration,'bay-260-occupied-by-ego']]);
  }
});
const {entries}=await buildFunctionalReferences(cases,destination,{collection});
const library=path.resolve('vendor/scenario/esmini-3.9.0/esmini/bin',process.platform==='win32'?'esminiLib.dll':'libesminiLib.so');
const evidence=[];
for(const entry of entries){
  const dir=path.join(destination,entry.standardCaseId),job=path.join(dir,'native');
  await mkdir(job);
  for(const file of ['map.xodr','FunctionalActors.xosc'])await copyFile(path.join(dir,file),path.join(job,file));
  await copyFile(path.join(dir,'scene.xosc'),path.join(job,'scenario.xosc'));
  const plan=JSON.parse(await readFile(path.join(dir,'execution-plan.json'),'utf8')),bay=plan.targetParkingBay;
  await writeFile(path.join(job,'config.json'),JSON.stringify({library,duration:plan.duration+1,preserveTrajectoryVertices:true}));
  const processResult=spawnSync(process.env.ATLAS_PYTHON??'python',['scripts/scenario-runtime/run-scenario.py',job],{encoding:'utf8',timeout:120000});
  assert.equal(processResult.status,0,processResult.stderr||processResult.error?.message);
  const run=JSON.parse(await readFile(path.join(job,'result.json'),'utf8'));
  Object.assign(run,{ego:'Ego',rulePresentation:plan});
  assert(run.ended&&run.frames.length>10,entry.id+' native replay incomplete');
  const states=run.frames.map(frame=>frame.states.find(state=>state.name==='Ego'));
  assert(states.every(state=>state?.position.every(Number.isFinite)&&Number.isFinite(state.heading)));
  const parked=plan.parkingDirection==='out'?states[0]:states.at(-1),delta=parked.heading-bay.heading,distance=Math.hypot(parked.position[0]-bay.x,parked.position[2]+bay.y);
  assert(distance<.03,entry.id+' bay centre mismatch');
  assert(Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))<.03,entry.id+' bay orientation mismatch');
  assert(Math.abs(parked.position[1]-(bay.z??0))<.03);
  const vehicle=run.entities.find(entity=>entity.name==='Ego');
  const {length,width}=vehicle.dimensions;
  const dx=parked.position[0]-bay.x,dy=-parked.position[2]-bay.y,c=Math.cos(bay.heading),s=Math.sin(bay.heading);
  const margin=Math.min(
    bay.length/2-Math.abs(c*dx+s*dy)-(Math.abs(Math.cos(delta))*length+Math.abs(Math.sin(delta))*width)/2,
    bay.width/2-Math.abs(-s*dx+c*dy)-(Math.abs(Math.sin(delta))*length+Math.abs(Math.cos(delta))*width)/2
  );
  assert(margin>0,entry.id+' vehicle footprint crosses the bay line');
  assert(states.every(state=>Math.abs(state.speed)<=4.2));
  if(plan.parkingDirection==='out'){
    assert(states.at(-1).position[0]>bay.x+30&&Math.abs(states.at(-1).position[2]-12)<.03);
    const switchFrame=run.frames.findIndex(frame=>frame.time>=plan.parkingGearSwitch);
    assert(Math.abs(states[switchFrame].speed)<.03,entry.id+' moving at gear switch');
  }
  if(plan.parkingPedestrianHold){
    const {crossAt,end}=plan.parkingPedestrianHold;
    const held=run.frames.filter(frame=>frame.time>=crossAt&&frame.time<end);
    assert(held.every(frame=>Math.abs(frame.states.find(state=>state.name==='Ego').speed)<.03));
    const last=held.at(-1).states.find(state=>state.name==='ParkingPedestrian');
    assert(last.position[2]<5,entry.id+' pedestrian has not cleared the aisle');
  }
  if(plan.crossFloor)for(const state of states){
    const x=state.position[0],expected=Math.max(0,Math.min(3,(x-60)*.0375));
    assert(Math.abs(state.position[1]-expected)<.03,entry.id+' ramp elevation mismatch');
  }
  const motion=inspectVehicleKinematics(run);
  assert(motion.passed,entry.id+' '+JSON.stringify(motion.issues??motion));
  const xml=await readFile(path.join(dir,'map.xodr'),'utf8');
  const maps=children(parseXml(xml),'road').map(node=>sampleViewerRoad(parseViewerRoad(node)));
  assert(maps.some(road=>road.objects.some(object=>object.parkingSpace&&Math.hypot(object.p[0]-bay.x,object.p[2]+bay.y)<.01&&Math.abs(object.p[1]-(bay.z??0))<.01&&Math.abs(object.heading-bay.heading)<.01)),entry.id+' XODR bay mismatch');
  const shapes=maps.map(({positions,white,yellow})=>{
    return {positions:[...positions],white:[...white],yellow:[...yellow]};
  });
  await writeFile(path.join(dir,'map-preview.json'),JSON.stringify({shapes,signals:[]}));
  const preview={points:run.frames[0].states.map(state=>({name:state.name,point:state.position,heading:state.heading})),signals:[],rulePresentation:plan};
  await writeFile(path.join(dir,'preview.json'),JSON.stringify(preview));
  await writeFile(path.join(dir,'replay.bin'),gzipSync(JSON.stringify(run)));
  Object.assign(entry,{importable:true,executionValidated:true,libraryStatus:'reference-validated',validationScope:'parking-reference-native-replay',validation:'esmini 完整回放及车位、挡位与楼层匹配校核。工程参考场景。',source:'泊车轨迹复核 v1'});
  const original=cases.find(item=>item.id===entry.standardCaseId).original;
  if(original)entry.parkingReview={originalTemplateId:'functional-matrix-fm-'+String(original).padStart(3,'0')};
  delete entry.semanticRevision;
  evidence.push({id:entry.id,frames:run.frames.length,duration:run.duration,bayErrorMetres:distance,minBayClearanceMetres:margin});
}
await writeFile(path.join(destination,'index.json'),JSON.stringify({version:1,entries},null,2)+'\n');
await writeFile(path.join(destination,'verification.json'),JSON.stringify({passed:true,entries:evidence},null,2)+'\n');
console.log(JSON.stringify(evidence));
