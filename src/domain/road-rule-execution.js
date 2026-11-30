import {parseXml,child,children,descendants} from './xml-lite.js';
import {signalProgramColor} from './scenario-signals.js';
import {parseViewerRoad,surfacePoint} from './viewer-map.js';
import {lanesAt} from './scenario-road-fit-lanes.js';
import {createScenarioRiskDiagnostic} from './scenario-risk.js';
import {pointOnRoad} from './geometry.js';

/** Check one declared reference subcase against retained native samples; never grade a SUT. */
export function evaluateRuleExecution({xml,mapXml,plan,run}){
 const scene=parseXml(xml),map=parseXml(mapXml),checks=[];
 const record=(name,pass,detail='')=>checks.push({name,pass:Boolean(pass),detail});
 const frames=run?.frames??[],ego=frame=>frame.states?.find(s=>s.name==='Ego');
 const rows=frames.filter(f=>ego(f)).map(f=>({frame:f,state:ego(f)})),entity=run?.entities?.find(e=>e.name==='Ego');
 record('native-natural-end',run?.ended===true&&run.executionEvidence?.termination==='natural-end');
 record('bounded-complete-samples',rows.length>200&&rows.every(({state})=>state.position?.length===3&&state.position.every(Number.isFinite)&&Number.isFinite(state.speed)));
 record('native-observation-profile',run?.ruleObservationModel==='native-rule-inputs-v1');
 const mapRoads=children(map,'road'),heads=mapRoads.flatMap(r=>children(child(r,'signals'),'signal').map(h=>({roadId:r.attributes.id,...h.attributes,validity:children(h,'validity').map(v=>v.attributes)})));
 for(const control of plan.controls??[]){
  const defined=heads.filter(h=>h.id===control.signalId);
  record('controlled-head-'+control.signalId,defined.length===1&&defined[0].roadId===control.roadId&&defined[0].validity.some(v=>control.laneId>=Math.min(+v.fromLane,+v.toLane)&&control.laneId<=Math.max(+v.fromLane,+v.toLane)),'灯头 ID、受控道路和车道有效范围逐一对应');
 }
 for(const expected of plan.environments??[]){
  const declared=descendants(scene,'Environment').find(e=>e.attributes.name===expected.id),weather=child(declared,'Weather'),fog=child(weather,'Fog'),sun=child(weather,'Sun'),surface=child(declared,'RoadCondition'),time=child(declared,'TimeOfDay');
  record('environment-input-'+expected.id,declared&&+fog?.attributes.visualRange===(expected.visibility??10000)&&+surface?.attributes.frictionScaleFactor===(expected.friction??1)&&surface?.attributes.wetness===(expected.wetness??'dry')&&(+sun?.attributes.illuminance===0)===Boolean(expected.night)&&Boolean(time?.attributes.dateTime), '核对 XOSC 明示输入；不据此证明传感器或水/冰动力学效果');
  if(expected.time>0)record('environment-action-executed-'+expected.id,run.executionEvidence?.elements?.some(e=>e.kind===7&&e.name.startsWith('Environment-'+expected.id)&&e.started&&e.completed));
 }
 const sampled=(from=0,to=plan.duration)=>rows.filter(r=>r.frame.time>=from-1e-8&&r.frame.time<=to+1e-8);
 const all=(values,predicate)=>values.length>0&&values.every(predicate);
 let bodyDiagnostic;
 const clearances=()=>{bodyDiagnostic??=createScenarioRiskDiagnostic({...run,ego:'Ego'},{});return frames.map(f=>bodyDiagnostic.sample('baseline',f.time));};
 const nativeRoad=id=>{const node=mapRoads.find(r=>r.attributes.id===id);return node?parseViewerRoad(node):null;};
 const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
 const connectorHit=(id,actor='Ego',fraction=.5)=>{const r=nativeRoad(id);if(!r)return null;const s=r.length*fraction,lane=lanesAt(r,s).find(l=>l.id===-1);if(!lane)return null;const p=surfacePoint(r,s,lane.center);return frames.find(f=>f.states.some(a=>a.name===actor&&Math.hypot(a.position[0]-p[0],a.position[2]-p[2])<.75));};
 for(const check of plan.checks??[]){
  let pass=false,detail='';
  if(check.kind==='signal'){
   const observed=frames.filter(f=>f.time>=.05&&f.time<plan.duration);
   pass=all(observed,f=>f.signals?.[check.id]===check.state);
   if(check.color)pass&&=all(observed,f=>signalProgramColor(run.signalProgram,check.id,f.signals[check.id])?.[check.color]===true);
  }else if(check.kind==='stop-before-line'){
   const half=(entity?.dimensions?.length??0)/2+Math.max(0,entity?.center?.[0]??0),tail=sampled(plan.duration-2,plan.duration);
   pass=all(rows,({state})=>state.sourceRoadId===check.roadId&&Number.isFinite(state.sourceS)&&state.sourceS+half<=check.lineS-.2)&&all(tail,({state})=>Math.abs(state.speed)<.05);
   detail='车头边界位于停止线前，末 2 s 静止；不是仅检查场景结束';
  }else if(check.kind==='start-beyond-line'){
   const first=rows[0]?.state,half=(entity?.dimensions?.length??0)/2;
   pass=first?.sourceRoadId===check.roadId&&first.sourceS-half>check.lineS&&all(sampled(.1,plan.duration-.2),({state})=>state.speed>.1);
  }else if(check.kind==='cross-line'){
   pass=rows.some(({state})=>state.sourceRoadId===check.roadId&&state.sourceS>check.lineS+1);
  }else if(check.kind==='rail-crossing'){
   const rails=mapRoads.filter(r=>descendants(child(r,'lanes'),'lane').some(l=>l.attributes.type==='rail'));
   const crossing=children(map,'junction').find(j=>j.attributes.type==='crossing'&&children(j,'roadSection').some(r=>r.attributes.roadId===check.roadId&&+r.attributes.sStart<check.crossS&&+r.attributes.sEnd>check.crossS));
   pass=rails.length>0&&Boolean(crossing)&&children(crossing,'roadSection').some(s=>rails.some(r=>r.attributes.id===s.attributes.roadId));
   detail='真实 rail 车道与 crossing roadSection，对应同一主路里程；不使用空 railroad 标签充数';
  }else if(check.kind==='alternating-red'){
   const observed=frames.filter(f=>f.time>=.05&&f.time<plan.duration-.05);
   pass=all(observed,f=>check.ids.filter(id=>f.signals?.[id]==='on').length===1)&&check.ids.every(id=>new Set(observed.map(f=>f.signals?.[id])).size===2);
  }else if(check.kind==='light'){
   pass=all(sampled(check.from,check.to),({state})=>state.lights?.[check.type]?.mode===check.mode);
   detail='读取 SE_GetObjectLightState 原生返回值';
  }else if(check.kind==='speed-limit'){
   pass=all(rows,({state})=>Math.abs(state.speed)*3.6<=check.maximumKph+.05);
   detail='按原生速度 m/s 换算 km/h 检查';
  }else if(check.kind==='meeting-lights'){
   let switched=null,close=[];
   for(const f of frames){const own=ego(f),other=f.states.find(s=>s.name==='Oncoming');if(!own||!other)continue;
    const otherEntity=run.entities.find(e=>e.name==='Oncoming'),distance=Math.hypot(own.position[0]-other.position[0],own.position[2]-other.position[2])-(entity.dimensions.length+otherEntity.dimensions.length)/2;
    if(!switched&&own.lights?.lowBeam?.mode===1)switched={time:f.time,distance};if(distance<check.distance)close.push(own);
   }
   pass=switched?.distance>check.distance&&all(close,s=>s.lights?.lowBeam?.mode===1&&s.lights?.highBeam?.mode===0);detail=switched?`切换近光时前缘间距 ${switched.distance.toFixed(2)} m`:'未记录切换';
  }else if(check.kind==='bicycle-meeting'){
   pass=run.entities.some(e=>e.name==='Oncoming'&&e.category==='bicycle')&&rows.some(({frame,state})=>{const other=frame.states.find(s=>s.name==='Oncoming');return other&&state.sourceS>other.sourceS;});
  }else if(check.kind==='fault-warning-delay'){
   const fault=frames.find(f=>f.ruleStates?.RuleState_vehicleFault==='active'),warning=rows.find(r=>r.state.lights?.warningLights?.mode===2);
   pass=fault&&warning&&warning.frame.time-fault.time<=check.maximumSeconds&&new Set(rows.filter(r=>r.state.lights?.warningLights?.mode===2).map(r=>r.state.lights.warningLights.emitting)).size===2;
   detail=fault&&warning?`故障至报警模式记录延迟 ${(warning.frame.time-fault.time).toFixed(3)} s；闪烁亮灭均有原生样本`:'';
  }else if(check.kind==='state'){
   pass=all(frames.filter(f=>f.time>=check.from&&f.time<=check.to),f=>f.ruleStates?.[check.name]===check.value);detail='本地参数输入/事件轨道；不代表外部接口调用成功';
  }else if(check.kind==='stationary-until'){
   pass=all(sampled(0,check.time),({state})=>Math.abs(state.speed)<.05)&&sampled(check.time+.3,plan.duration-.2).some(({state})=>state.speed>.1);
  }else if(check.kind==='no-stopping-zone'){
   const within=rows.filter(({state})=>state.sourceRoadId===check.roadId&&state.sourceS>=check.fromS&&state.sourceS<=check.toS);pass=all(within,({state})=>state.speed>.1);
  }else if(check.kind==='no-reverse'||check.kind==='no-uturn'){
   pass=all(rows,({state})=>state.sourceRoadId===check.roadId&&state.sourceLaneId<0&&state.speed>=-.001)&&rows.every((r,i)=>!i||r.state.sourceS>=rows[i-1].state.sourceS-.02);
  }else if(check.kind==='no-overtake'){
   pass=all(rows,({frame,state})=>{const lead=frame.states.find(s=>s.name===check.lead);return lead?.sourceRoadId===check.roadId&&state.sourceS<lead.sourceS-3&&state.sourceLaneId===lead.sourceLaneId;});
  }else if(check.kind==='inspection-before-water'){
   const entry=rows.find(({state})=>state.sourceS>check.entryS),wait=sampled(2.2,4.8);
   pass=entry?.frame.ruleStates?.[check.state]==='confirmed-example-safe'&&all(wait,({state})=>state.speed<.05)&&descendants(map,'object').some(o=>o.attributes.id==='AtlasWaterSurface'&&child(o,'userData')?.attributes.value==='0.05');
  }else if(check.kind==='shoulder-stop'){
   const road=parseViewerRoad(mapRoads.find(r=>r.attributes.id===check.roadId)),tail=sampled(check.after+.2,plan.duration);
   pass=all(tail,({state})=>{const lane=lanesAt(road,state.sourceS).find(l=>l.id===check.laneId);return lane?.type==='shoulder'&&state.sourceRoadId===check.roadId&&Math.abs(state.speed)<.05&&Number.isFinite(state.sourceT)&&state.sourceT-entity.dimensions.width/2>=lane.low-.01&&state.sourceT+entity.dimensions.width/2<=lane.high+.01;})&&frames.some(f=>f.ruleStates?.RuleState_ODD==='outside-example');
   detail='按原生横向坐标与地图路肩边界检查车身完整落位；保留内核报告的最近行车道编号，不改写为路肩编号';
  }else if(check.kind==='sampled-body-clearance'||check.kind==='actor-gap'){
   const observations=clearances();
   pass=all(observations,f=>f.pairs.filter(p=>(!check.actor||p.actor===check.actor)&&p.actor!==check.excludeActor).every(p=>p.clearance>=check.minimum));
   if(check.actor)pass&&=observations.some(f=>f.pairs.some(p=>p.actor===check.actor));
   detail='原生样本的车身 OBB 分离轴间隔；不冒充连续时间碰撞证明或法定安全距离';
  }else if(check.kind==='facility'){
   pass=descendants(map,'object').some(o=>o.attributes.id===check.id&&+o.attributes.length>0&&+o.attributes.width>0&&children(o,'userData').some(d=>d.attributes.code==='AtlasRuleFacility'&&d.attributes.value===check.facility));
  }else if(check.kind==='object-stations'){
   pass=mapRoads.every(r=>children(child(r,'objects'),'object').every(o=>Number.isFinite(+o.attributes.s)&&+o.attributes.s>=0&&+o.attributes.s<=+r.attributes.length));
  }else if(check.kind==='stop-before-facility'){
   const r=mapRoads.find(r=>children(child(r,'objects'),'object').some(o=>o.attributes.id===check.objectId)),o=r&&children(child(r,'objects'),'object').find(o=>o.attributes.id===check.objectId),front=entity.dimensions.length/2+Math.max(0,entity.center[0]);
   pass=o&&all(sampled(check.from,plan.duration),row=>row.state.sourceRoadId===r.attributes.id&&row.state.sourceS+front<+o.attributes.s- +o.attributes.length/2-.2);
  }else if(check.kind==='keep-lane'){
   pass=all(rows,r=>r.state.sourceLaneId===check.laneId);
  }else if(check.kind==='lane-type'){
   pass=mapRoads.some(r=>descendants(child(r,'lanes'),'lane').some(l=>+l.attributes.id===check.laneId&&l.attributes.type===check.type));
  }else if(check.kind==='lane-access'){
   pass=mapRoads.some(r=>descendants(child(r,'lanes'),'lane').some(l=>+l.attributes.id===check.laneId&&children(l,'access').some(a=>a.attributes.rule==='allow'&&a.attributes.restriction===check.restriction)));
  }else if(check.kind==='no-isolation'){
   pass=mapRoads.every(r=>descendants(child(r,'lanes'),'lane').every(l=>l.attributes.type!=='median'))&&!descendants(map,'userData').some(d=>d.attributes.code==='AtlasRuleFacility'&&d.attributes.value==='isolation-barrier');
  }else if(check.kind==='no-dynamic-signals'){
   pass=heads.every(s=>s.dynamic!=='yes')&&descendants(scene,'TrafficSignalStateAction').length===0;
  }else if(check.kind==='no-speed-signs'){
   pass=heads.every(s=>!(/speed|限速/i.test(s.name??'')||s.unit==='km/h'||s.unit==='m/s'))&&descendants(map,'userData').every(d=>d.attributes.code!=='AtlasSpeedLimitKph');
  }else if(check.kind==='unmarked-road'){
   pass=descendants(map,'roadMark').every(m=>m.attributes.type==='none');
  }else if(check.kind==='speed-sign'){
   pass=descendants(map,'userData').some(d=>d.attributes.code==='AtlasSpeedLimitKph'&&+d.attributes.value===check.maximumKph);
  }else if(check.kind==='road-class'){
   pass=mapRoads.some(r=>children(r,'type').some(t=>t.attributes.type===check.value));
  }else if(check.kind==='driving-lane-count'){
   pass=mapRoads.every(r=>children(child(r,'lanes'),'laneSection').every(s=>children(child(s,check.side),'lane').filter(l=>l.attributes.type==='driving').length===check.count));
  }else if(check.kind==='stationary'){
   pass=all(sampled(check.from,check.to),r=>Math.abs(r.state.speed)<.05);
  }else if(check.kind==='observed-light'){
   pass=all(frames,f=>f.states.some(s=>s.name===check.actor&&s.lights?.[check.type]?.mode===check.mode));
  }else if(check.kind==='meeting-complete'){
   const sequence=frames.map(f=>{const a=ego(f),b=f.states.find(s=>s.name===check.actor);return a&&b&&a.sourceRoadId===b.sourceRoadId?a.sourceS-b.sourceS:null;}).filter(x=>x!==null);
   pass=sequence.length>0&&Math.min(...sequence)<-5&&Math.max(...sequence)>5;
  }else if(check.kind==='lane-change'){
   const inside=(state,id)=>{const r=nativeRoad(state.sourceRoadId),l=r&&lanesAt(r,state.sourceS).find(l=>l.id===id);return l&&Math.abs(state.sourceT-l.center)<Math.max(.15,l.width*.15);};
   pass=sampled(0,1).some(r=>inside(r.state,check.from))&&sampled(8,plan.duration).some(r=>inside(r.state,check.to));
   detail='按实际横向坐标与起止车道几何中心检查，保留内核对非行车车道的最近行车道编号';
  }else if(check.kind==='return-lane'){
   pass=all(sampled(check.after,plan.duration),r=>r.state.sourceLaneId===check.laneId);
  }else if(check.kind==='overtake-complete'){
   const distances=frames.map(f=>{const a=ego(f),b=f.states.find(s=>s.name===check.actor);return a&&b&&a.sourceRoadId===b.sourceRoadId?a.sourceS-b.sourceS:null;}).filter(x=>x!==null);
   pass=distances.length>0&&(check.by?distances[0]>5&&distances.at(-1)<-5:distances[0]<-5&&distances.at(-1)>5);
  }else if(check.kind==='parked-in-lane'){
   pass=all(sampled(check.from,plan.duration),({state})=>{const r=nativeRoad(state.sourceRoadId),l=r&&lanesAt(r,state.sourceS).find(l=>l.id===check.laneId);return l&&Math.abs(state.speed)<.05&&state.sourceT-entity.dimensions.width/2>=l.low-.03&&state.sourceT+entity.dimensions.width/2<=l.high+.03;});
  }else if(check.kind==='curvature'){
   const headings=rows.map(r=>r.state.heading);pass=headings.length>0&&headings.some(h=>Math.abs(wrap(h-headings[0]))>=check.minimumRadians);
  }else if(check.kind==='downhill'){
   pass=rows.length>0&&rows[0].state.position[1]-rows.at(-1).state.position[1]>=check.minimumDrop;
  }else if(check.kind==='obstacle-bypass'){
   const obstacle=descendants(map,'object').find(o=>o.attributes.id===check.objectId),s=+obstacle?.attributes.s;
   const nearby=rows.filter(r=>Math.abs(r.state.sourceS-s)<=+obstacle?.attributes.length/2+entity.dimensions.length/2);
   pass=obstacle&&all(nearby,r=>Math.abs(r.state.sourceT- +obstacle.attributes.t)>=entity.dimensions.width/2+ +obstacle.attributes.width/2+.05)&&rows.at(-1).state.sourceS>s+10;
  }else if(check.kind==='uturn-complete'){
   pass=rows.at(-1)?.state.sourceLaneId>0&&rows[0]?.state.sourceLaneId<0&&Math.abs(wrap(rows.at(-1).state.heading-rows[0].state.heading))>2.8;
  }else if(check.kind==='reverse-complete'){
   const a=rows[0]?.state,b=rows.at(-1)?.state;pass=a&&b&&b.sourceS<a.sourceS-5&&Math.abs(wrap(a.heading-b.heading))<.2;
  }else if(check.kind==='roundabout-entry'){
   const r=nativeRoad(rows[0]?.state.sourceRoadId),links=mapRoads.find(n=>n.attributes.id===r?.id),self=children(child(links,'link'),'successor').some(l=>l.attributes.elementId===r?.id);
   pass=self&&rows[0].state.sourceT<-3.5&&rows.at(-1).state.sourceLaneId===-1&&frames.some(f=>{const other=f.states.find(s=>s.name==='CirculatingVehicle');return other?.sourceS>ego(f)?.sourceS+10&&f.time>=8&&f.time<=10;});
  }else if(check.kind==='actor-category'){
   pass=run.entities.some(e=>e.name===check.actor&&e.category===check.category);
  }else if(check.kind==='actor-moving'){
   pass=all(frames,f=>f.states.some(s=>s.name===check.actor&&s.speed>=check.minimumSpeed));
  }else if(check.kind==='cross-nonmotor-lane'){
   const r=nativeRoad(check.roadId),p=pointOnRoad(r,check.station),lane=lanesAt(r,check.station).find(l=>l.id===check.laneId),projected=rows.map(({state})=>{const dx=state.position[0]-p.x,dy=-state.position[2]-p.y;return {s:check.station+dx*Math.cos(p.heading)+dy*Math.sin(p.heading),t:-dx*Math.sin(p.heading)+dy*Math.cos(p.heading)};}),crossing=projected.filter(p=>p.t>=lane.low&&p.t<=lane.high);
   pass=projected[0].t<lane.low&&rows.at(-1).state.sourceRoadId===check.roadId&&rows.at(-1).state.sourceLaneId===-1&&crossing.length>1&&Math.max(...crossing.map(p=>p.s))-Math.min(...crossing.map(p=>p.s))<4&&mapRoads.some(n=>n.attributes.id==='8801');
   detail='原生位置在出入口处横穿 biking 车道并进入 driving 车道；跨越期间沿非机动车道纵向位移小于工程界限 4 m，不冒充可沿该车道持续行驶';
  }else if(check.kind==='before-road-boundary'){
   pass=all(rows,r=>r.state.sourceRoadId===check.roadId&&r.state.sourceS+entity.dimensions.length/2+Math.max(0,entity.center[0])<check.boundaryS)&&children(mapRoads.find(r=>r.attributes.id===check.roadId),'type').some(t=>+t.attributes.s===check.boundaryS&&t.attributes.type==='motorway');
  }else if(check.kind==='movement'){
   const connector=nativeRoad(check.connectorId),last=rows.at(-1)?.state;
   const visit=[.2,.5,.8].every(f=>connectorHit(check.connectorId,'Ego',f)),node=mapRoads.find(r=>r.attributes.id===check.connectorId),link=child(child(node,'link'),'successor'),before=rows[0]?.state.heading,after=last?.heading,delta=wrap(after-before);
   pass=Boolean(connector)&&(check.complete?visit&&last.sourceRoadId===link.attributes.elementId:true)&&(check.complete?(check.turn==='left'?delta>.5:check.turn==='right'?delta<-.5:Math.abs(delta)<.3):true);
   detail='使用实际 XYZ 样本对照连接段 20%/50%/80% 的车道几何、出口道路和首尾航向；交叠段保留内核最近道路编号，不伪改为设计连接段';
  }else if(check.kind==='priority-order'){
   const prior=connectorHit(check.priorityConnector,check.priority),own=connectorHit(check.egoConnector);
   pass=prior&&own&&prior.time<own.time-1;
  }else if(check.kind==='priority-from-right'){
   const a=ego(frames[0]),b=frames[0]?.states.find(s=>s.name===check.actor),dx=b?.position[0]-a?.position[0],dy=-(b?.position[2]-a?.position[2]);
   pass=a&&b&&dx*Math.sin(a.heading)-dy*Math.cos(a.heading)>2;
   detail='按主车实际航向及优先车辆初始位置核对右方来源，不用道路编号猜方向';
  }else if(check.kind==='approach-stop'){
   const tail=sampled(plan.duration-2,plan.duration);pass=all(tail,r=>r.state.sourceRoadId===check.roadId&&Math.abs(r.state.speed)<.05&&(check.laneId<0?r.state.sourceS+entity.dimensions.length/2+Math.max(0,entity.center[0])<check.boundaryS:r.state.sourceS-entity.dimensions.length/2-Math.max(0,entity.center[0])>0));
  }else if(check.kind==='lane-choice'){
   pass=all(rows.filter(r=>r.state.sourceRoadId===check.roadId&&r.state.sourceS<check.untilS),r=>r.state.sourceLaneId===check.laneId);
  }else if(check.kind==='configured-peak-window'){
   const parameters=children(child(scene,'ParameterDeclarations'),'ParameterDeclaration'),values=Object.fromEntries(parameters.map(p=>[p.attributes.name,+p.attributes.value]));
   pass=['RulePeakExampleStartMinute','RulePeakExampleEndMinute','RulePeakExampleLocalMinute'].every(name=>parameters.some(p=>p.attributes.name===name&&p.attributes.parameterType==='int'))&&values.RulePeakExampleStartMinute<values.RulePeakExampleEndMinute&&descendants(scene,'ParameterCondition').some(c=>c.attributes.value==='$RulePeakExampleStartMinute')&&descendants(scene,'ParameterCondition').some(c=>c.attributes.value==='$RulePeakExampleEndMinute');
   detail='时段与当前时间为可配置的整数分钟；另行执行时段内/外的真实内核对照，不用定时停车冒充配置生效';
  }else if(check.kind==='accident-stop'){
   const contact=clearances().find(f=>f.pairs.some(p=>p.actor===check.actor&&p.overlap));
   pass=contact&&Math.abs(contact.time-check.expectedTime)<=.11&&all(sampled(contact.time+check.maximumDelay,plan.duration),r=>Math.abs(r.state.speed)<.05);
   detail=contact?'原生姿态的首个几何接触样本 '+contact.time+' s；随后停车，不据此证明碰撞动力学或事故检测能力':'缺少接触证据，不能用事故输入标签代替';
  }
  record(check.kind+(check.id?'-'+check.id:''),pass,detail);
 }
 return {model:'reference-subcase-checks-v1',scope:plan.scope,id:plan.id,passed:checks.every(c=>c.pass),checks,failed:checks.filter(c=>!c.pass).map(c=>c.name),sutEvaluated:false,thresholdPending:Boolean(plan.thresholdPending),limitations:plan.limitations};
}
