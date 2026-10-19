import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveTrafficSign} from '../src/domain/traffic-signs.js';
import {furnitureKind} from '../src/domain/road-furniture.js';
test('speed-limit meaning and value require explicit labels or a country-specific catalog',()=>{
 assert.equal(resolveTrafficSign({name:'SpeedLimit80',country:'CN'}).value,80);
 assert.equal(resolveTrafficSign({name:'限速',value:60,unit:'km/h',country:'CN'}).kind,'speed-limit');
 assert.equal(resolveTrafficSign({type:'274',value:70,country:'DE'}).value,70);
 assert.equal(resolveTrafficSign({type:'R2-1',value:35,country:'US'}).shape,'rectangle');
 assert.equal(resolveTrafficSign({type:'R2-1',value:35,country:'US'}).unit,'mph');
 assert.equal(resolveTrafficSign({type:'1010203800001413',subtype:'100',country:'CN'}).value,100);
 for(const o of [{type:'200',subtype:'205',country:'CN'},{type:'274',country:'CN',value:80},{type:'274',country:'XX'}])assert.equal(resolveTrafficSign(o).kind,'unknown');
 assert.equal(resolveTrafficSign({type:'274',country:'DE',subtype:'30'}).value,null);
 assert.equal(resolveTrafficSign({name:'SpeedLimit',value:-1}).value,null);
});
test('stop, yield and direction signs select distinct shapes while unknown codes remain neutral',()=>{
 assert.equal(resolveTrafficSign({type:'206',country:'DE'}).shape,'octagon');
 assert.equal(resolveTrafficSign({type:'1010200200002012',country:'CN'}).shape,'yield');
 assert.equal(resolveTrafficSign({type:'1010200100001914',country:'CN'}).kind,'stop');
 assert.equal(resolveTrafficSign({name:'TurnRight',country:'CN'}).kind,'turn-right');
 assert.equal(resolveTrafficSign({name:'Warning sharp curve'}).shape,'triangle');
 assert.equal(furnitureKind({name:'SpeedLimit80',kind:'signal',dynamic:'no'}),'sign');
 assert.equal(furnitureKind({name:'TrafficLightPole'}),'pole');
});

test('prohibited turns, cancelled limits and stop lines never become mandatory signs',()=>{
 for(const name of ['NoTurnLeft','EndSpeedLimit60','禁止左转','解除限速60'])assert.equal(resolveTrafficSign({name,country:'CN'}).kind,'unknown');
 assert.equal(furnitureKind({kind:'signal',dynamic:'no',name:'Stop_Line'}),'unknown');
 assert.equal(furnitureKind({kind:'object',name:'停止线'}),'unknown');
 assert.equal(furnitureKind({kind:'object',type:'parkingSpace',name:'Parking',height:0}),'unknown');
});

test('no-stopping and no-parking keep distinct meanings through labels and explicit configuration',()=>{
 for(const name of ['NoStopping','NoStopSign','禁止停车','禁止车辆停放','禁止临时或长时停放','禁止长时或临时停放','禁止一切车辆临时或长时停放','禁停'])assert.equal(resolveTrafficSign({name}).kind,'no-stopping',name);
 for(const name of ['NoParking','禁止长时停车','禁止车辆长时停放','禁止长时间停车'])assert.equal(resolveTrafficSign({name}).kind,'no-parking',name);
 for(const kind of ['no-parking','no-stopping']){
  const sign={kind:'signal',country:'CN',type:'unresolved',name:'Source sign',atlasTrafficKind:'sign',atlasTrafficSign:kind};
  assert.equal(resolveTrafficSign(sign).kind,kind);assert.equal(resolveTrafficSign(sign).shape,'circle');assert.equal(furnitureKind(sign),'sign');
 }
 assert.notEqual(resolveTrafficSign({name:'NoParking'}).key,resolveTrafficSign({name:'NoStopping'}).key);
 assert.equal(resolveTrafficSign({name:'StopSign'}).kind,'stop');
});
