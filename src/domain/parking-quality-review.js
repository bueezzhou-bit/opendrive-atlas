import {child,children,parseXml} from './xml-lite.js';
import {parseViewerRoad,profileValue} from './viewer-map.js';
import {pointOnRoad} from './geometry.js';

export const PARKING_QUALITY_RULES='parking-quality-v1';
const bayTolerance=.02,gradeTolerance=.08,stationarySpeed=.15;
const round=value=>Math.round(value*1000)/1000;
const wrap=value=>Math.atan2(Math.sin(value),Math.cos(value));

function parkingBays(roads){
  return roads.flatMap(road=>road.objects.flatMap((object,index)=>{
    if(!road.objectMarkings[index]?.parking&&object.type!=='parkingSpace'&&
      !/^车位[-\s]/u.test(object.name??'')&&object.id!=='upper-bay-260')return [];
    const [s,t,length,width]=[object.s,object.t,object.length,object.width].map(Number);
    if(![s,t,length,width].every(Number.isFinite)||length<=0||width<=0)return [];
    const p=pointOnRoad(road,s,t),angle=p.heading+Number(object.hdg??0);
    return [{id:object.id,x:p.x,y:p.y,z:profileValue(road.elevation,s)+Number(object.zOffset??0),heading:angle,length,width}];
  }));
}

function frameEvidence(time,pose,vehicle,bay){
  return {time,vehicle:{x:pose.position[0],y:-pose.position[2],z:pose.position[1],heading:pose.heading,
    length:vehicle.length,width:vehicle.width},bay};
}

export function reviewParking({mapXml,run,plan=run?.rulePresentation}){
  const checks=[];
  const add=(code,status,message,details={})=>checks.push({code,status,message,...details});
  const finish=()=>({rules:PARKING_QUALITY_RULES,status:checks.some(c=>c.status==='failed')?'failed':
    checks.length&&checks.every(c=>c.status==='passed')?'passed':'insufficient',checks});
  const missing=message=>{add('inputs','insufficient',message);return finish();};
  if(!mapXml)return missing('缺少匹配的 XODR，无法核验库位和楼层。');
  if(!run?.ended||run.frames?.length<2||!Array.isArray(run.frames))return missing('缺少完整的保留回放。');
  const target=plan?.targetParkingBay,mode=plan?.matrixCase?.mode??'';
  if(!target)return missing('该版本未声明可定位的目标库位。');
  if((['park-search','park-cruise'].includes(mode)||['occupied','unavailable-local'].includes(plan.matrixCase?.state?.changed))&&!plan.parkingDirection)return missing('该模板验证搜位、等待或巡航，没有泊入或泊出端点判据。');
  const direction=plan.parkingDirection??(mode.startsWith('park-out')?'out':mode.startsWith('park-')||plan.crossFloor?'in':null);
  if(!['in','out'].includes(direction))return missing('缺少可验证的泊入／泊出行为声明。');
  const root=parseXml(mapXml);
  if(root.name!=='OpenDRIVE'||!child(root,'header'))return missing('匹配地图无法识别为 OpenDRIVE。');
  const roads=children(root,'road').map(parseViewerRoad);
  const bays=parkingBays(roads).filter(bay=>Math.hypot(bay.x-target.x,bay.y-target.y,bay.z-(target.z??0))<.15);
  if(bays.length!==1)return missing(bays.length?'目标位置匹配多个库位，无法唯一定位。':'回放声明的目标库位与匹配地图不一致。');
  const [bay]=bays,ego=run.ego??'Ego',dimensions=run.entities?.find(entity=>entity.name===ego)?.dimensions;
  if(!dimensions||![dimensions.length,dimensions.width].every(x=>Number.isFinite(x)&&x>0))return missing('回放缺少主车的车长或车宽。');
  const states=run.frames.map(frame=>({time:frame.time,pose:frame.states.find(state=>state.name===ego)}));
  if(states.some(({time,pose},i)=>!Number.isFinite(time)||i&&time<=states[i-1].time||pose?.visible===false||
    !pose?.position?.every(Number.isFinite)||pose.position.length!==3||!Number.isFinite(pose.heading)))return missing('主车回放存在缺帧或无效位姿。');
  const parked=direction==='in'?states.at(-1):states[0],p=parked.pose,delta=wrap(p.heading-bay.heading);
  const dx=p.position[0]-bay.x,dy=-p.position[2]-bay.y,c=Math.cos(bay.heading),s=Math.sin(bay.heading);
  const margin=Math.min(bay.length/2-Math.abs(c*dx+s*dy)-(Math.abs(Math.cos(delta))*dimensions.length+Math.abs(Math.sin(delta))*dimensions.width)/2,
    bay.width/2-Math.abs(-s*dx+c*dy)-(Math.abs(Math.sin(delta))*dimensions.length+Math.abs(Math.cos(delta))*dimensions.width)/2);
  const inBay=margin>=-bayTolerance;
  add('bay-footprint',inBay?'passed':'failed',inBay?'主车轮廓在目标库位内。':'主车轮廓超出库位边线。',
    {measured:round(margin),unit:'m',limit:-bayTolerance,frame:frameEvidence(parked.time,p,dimensions,bay)});
  const switchAt=plan.parkingGearSwitch??plan.localStates?.RuleState_gear?.find((row,i,rows)=>i&&row.value!==rows[i-1].value)?.time;
  if(direction==='out'){
    if(!Number.isFinite(switchAt))add('gear-stop','insufficient','回放未记录可核对的换挡时间。');
    else {
      const near=states.findIndex(row=>row.time>=switchAt);
      const row=states[near],before=states[near-1];
      if(!before||!row||row.time-switchAt>.08||row.time-before.time>.12)add('gear-stop','insufficient','换挡时刻附近缺少连续采样。');
      else{
        const measured=Math.hypot(row.pose.position[0]-before.pose.position[0],row.pose.position[2]-before.pose.position[2])/(row.time-before.time);
        add('gear-stop',measured<=stationarySpeed?'passed':'failed',measured<=stationarySpeed?'换挡前已停稳。':'换挡时车辆仍在移动。',
          {measured:round(measured),unit:'m/s',limit:stationarySpeed,frame:frameEvidence(row.time,row.pose,dimensions,bay)});
      }
    }
  }
  if(plan.crossFloor){
    const levels=['parking-lower','parking-ramp','parking-upper'].map(id=>roads.find(road=>road.id===id));
    if(levels.some(road=>road?.geometrySegments?.length!==1||road.geometrySegments[0].type!=='line'||Math.abs(wrap(road.geometrySegments[0].hdg))>.001)){
      add('floor-elevation','insufficient','未取得可匹配的下层、坡道和上层参考线。');
    }else{
      let maximum=null;
      for(const row of states){
        const x=row.pose.position[0];
        const road=levels.findLast(road=>road.geometrySegments[0].x<=x+1e-6);
        if(!road||x>road.geometrySegments[0].x+road.length+.02)continue;
        const expected=profileValue(road.elevation,x-road.geometrySegments[0].x),error=Math.abs(row.pose.position[1]-expected);
        if(!maximum||error>maximum.error)maximum={row,error};
      }
      const start=states[0].pose.position[0],end=states.at(-1).pose.position[0],upper=levels[2].geometrySegments[0].x;
      if(!maximum||start>=levels[1].geometrySegments[0].x||end<=upper)add('floor-elevation','insufficient','轨迹未覆盖下层、坡道和上层。');
      else{
        const {row,error}=maximum;
        add('floor-elevation',error<=gradeTolerance?'passed':'failed',error<=gradeTolerance?'车辆高程与跨层道路一致。':'车辆高程偏离坡道或楼层。',
          {measured:round(error),unit:'m',limit:gradeTolerance,frame:frameEvidence(row.time,row.pose,dimensions,bay)});
      }
    }
  }
  return finish();
}
