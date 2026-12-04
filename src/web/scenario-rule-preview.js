import {scenarioFrameIndex} from '../domain/scenario-adapt.js';
import {replayEnvironmentInputs,replayMotionRole} from '../domain/scenario-replay-inputs.js';
const stateNames={RuleState_officerGesture:'交警指挥',RuleState_vehicleFault:'车辆故障',RuleState_policeReport:'本地报警',RuleState_door:'车门输入',RuleState_hornCommand:'鸣笛命令',RuleState_waterInspection:'水情查验',RuleState_ODD:'ODD 判定',RuleState_pedestrianPermission:'行人通行许可',RuleState_trafficMeasure:'通行措施',RuleState_trafficControl:'交通管制',RuleState_accidentDetected:'事故事件',RuleState_emergency:'紧急情况',RuleState_peakRestriction:'高峰禁行',RuleState_leadIntent:'前车意图',RuleState_leadRole:'前车身份',RuleState_leadEmergencyMission:'前车紧急任务',RuleState_priorityRole:'优先车辆任务',RuleState_workInProgress:'施工作业',RuleState_reverseClearance:'倒车空间确认',RuleState_restrictedRoadAhead:'前方道路属性'};
const values={stop:'停止',go:'通行',none:'无',active:'激活',inactive:'未激活','sent-local':'已记录（本地）',open:'开启',closed:'关闭',off:'关闭',on:'开启',unchecked:'待查验','confirmed-example-safe':'示例查验完成',within:'范围内','outside-example':'示例越界',police:'警车','left-turn':'左转','emergency-mission':'紧急任务','confirmed-local':'本地确认',expressway:'高快速路'};
Object.assign(values,{'present-local':'本地模型有效','missing-local':'本地模型未满足',blocked:'条件未满足，停车等待',released:'本地检查放行',unfastened:'未系好',fastened:'已系好',unsecured:'未固定',secured:'已固定','unconfirmed-local':'本地未确认','not-ready':'未就绪','ready-local':'本地就绪'});
const messageNames={'road-state':'道路状态','vehicle-state':'车辆状态上传','occluded-object':'遮挡目标','lane-closed':'车道封闭','neighbor-state':'周边车辆状态','braking-intent':'前车制动意图','priority-request':'优先通行请求','platoon-braking':'列队制动','remote-stop-command':'远程停车指令（本地）','remote-assistance-response':'远程建议（本地）'};
function stateValue(key,value){if(key==='RuleState_messagePayload'&&typeof value==='string'&&value.startsWith('{')){try{const packet=JSON.parse(value);if(packet&&typeof packet.message==='string')return (messageNames[packet.message]??packet.message)+' · '+(packet.actor==='Ego'?'主车':packet.actor??'')+'（完整载荷见XOSC）';}catch{/* Preserve unknown source values for inspection. */}}return values[value]??value;}
Object.assign(values,{'received-local':'已记录接收（本地）','requested-local':'请求已记录（本地）','remote-stop-authorized-local':'远程停车工程授权','assistance-received-local':'远程建议已记录（本地）','emergency-engineering-example':'紧急任务车辆（工程示例）'});
Object.assign(values,{'stop-requested-local':'停车请求（本地）','fault-local':'故障输入（本地）','grade-0':'无违规等级输入','grade-2-engineering-example':'等级2（工程示例，待确认）','grade-2-warning-request-local':'等级2警告请求（本地）','disable-request-local':'禁用请求（本地）','warning-local':'警告状态（本地）','disabled-local':'已禁用（本地）','decelerating-reference':'减速请求已记录（参考）','stopped-reference':'已停止（参考）'});
Object.assign(values,{indicatorLeft:'左转向灯',indicatorRight:'右转向灯',specialPurposeLights:'专用标识灯（工程映射）',warningLights:'危险报警灯',lowBeam:'近光灯',highBeam:'远光灯',fogLights:'雾灯','special-purpose-light-local':'专用标识灯开启（本地）','left-direction-request-local':'左转向请求（本地）','automation-active-local':'自动驾驶激活（本地）','emergency-stop-request-local':'紧急停车请求（本地）','visibility-60m-engineering-example':'低能见度60m（工程示例）','low-illumination-night-example':'夜间低照明（工程示例）','fatigue-warning-local':'疲劳警告（本地）','clear-ahead-high-beam-example':'前方通畅，远光请求（工程示例）','oncoming-near-dip-example':'对向车接近，恢复近光（工程示例）'});
Object.assign(stateNames,{RuleState_standardCase:'参考用例',RuleState_sensorFault:'故障注入',RuleState_riskResponse:'风险处置输入',RuleState_overrideSuppression:'加速干预抑制',RuleState_acceleratorOverride:'加速踏板干预',RuleState_steeringIntervention:'方向盘干预',RuleState_waitingAreaPermission:'待行区状态',RuleState_laneDirection:'车道通行方向',RuleState_outboundLaneCount:'出口车道数',RuleState_emergencyMission:'紧急任务',RuleState_workVehicleWarning:'作业警示',RuleState_controlWarning:'立即控制警告'});
Object.assign(values,{'camera-failure':'摄像头失效（本地输入）','MRM-request-local':'最小风险请求（本地）','immediate-control-request-local':'立即控制请求（本地）',permitted:'允许通行',enter:'允许进入',exit:'允许驶离'});
Object.assign(values,{attentive:'注意力正常',distracted:'分心',fatigued:'疲劳',absent:'离位','hands-off':'脱手',ready:'可接管','not-ready':'不具备接管状态','leaning-away-example':'姿态偏离（工程示例）','distracted-example':'分心（工程示例）','fatigued-example':'疲劳（工程示例）','absent-example':'离位（工程示例）','hands-off-example':'脱手（工程示例）','exit-request':'退出请求','ODC-boundary-example':'超出ODC边界（工程示例）','diagnosed-fault-example':'已诊断故障（工程示例）','system-failure-example':'系统失效（工程示例）','lateral-local':'横向干预（本地）','longitudinal-local':'纵向干预（本地）','intervention-suppressed-local':'干预被抑制（本地）',lateral:'横向超控',longitudinal:'纵向超控',requested:'已请求',confirmed:'已确认',pending:'待确认','human-local':'人工控制（本地）','automated-local':'自动控制（本地）','requested-local':'接管请求（本地）','occupant-present-attentive-confirmed-example':'在位、注意力与接管确认有效（工程示例）',idle:'空闲','navigation-path-local':'导航路径（本地）','yield-decision-local':'让行决策（本地）','road-0/lane--1/route-reference':'道路0／车道-1参考路径','decision-yield/target-ahead':'前方目标让行决策','operation-prompt-local':'用户操作提示（本地）','system-fault-local':'系统故障提示（本地）','sensor-link-unavailable-example':'传感器连接不可用（工程示例）','road-map-loaded':'已载入道路地图','static-truck-ahead/on-ego-lane':'本车道前方静止货车','stationary-vehicle-on-ego-lane':'本车道静止车辆'});
const presentation=data=>data.run?.rulePresentation??data.preview?.rulePresentation;
const facilityNames={'tunnel':'隧道区间','direction-arrow':'导向箭头','parking-boundary':'停车泊位边线','construction-zone':'施工作业区','yellow-box':'网状线','bus-stop':'公共汽车站','isolation-barrier':'中央隔离设施'};
export function drawRuleConditions(ctx,data,project,time,unit,height){
 const plan=presentation(data)??(data.run?.source?.ruleInputs?.model==='xosc-local-rule-inputs-v1'||data.run?.replayInputs?{}:null);if(!plan)return;
 const environment=plan.environments?.findLast(e=>(e.appliedTime??e.time)<=time+1e-8)??replayEnvironmentInputs(data.run).findLast(e=>e.time<=time+1e-8);
 if(environment?.night){ctx.fillStyle='#02071388';ctx.fillRect(0,0,800,height);}
 if(environment?.fog){ctx.fillStyle='#c7d4dc25';ctx.fillRect(0,0,800,height);}
 for(const item of plan.facilities??[]){
  if(item.kind==='label'){
   const position=item.position??(item.points?.length?item.points[0].map((_,i)=>item.points.reduce((sum,p)=>sum+p[i],0)/item.points.length):null);if(!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite))continue;const [x,y]=project(position);ctx.fillStyle='#ffe6a4';ctx.font=Math.round(13*unit)+'px sans-serif';ctx.fillText(facilityNames[item.label]??item.label,Math.max(8,Math.min(650,x)),Math.max(35,Math.min(height-65,y-12)));
  }else if(item.points?.length){
   ctx.beginPath();item.points.forEach((p,i)=>i?ctx.lineTo(...project(p)):ctx.moveTo(...project(p)));
   if(['tunnel','water','stripe','construction-zone','yellow-box','parking-boundary','direction-arrow','isolation-barrier','bus-stop'].includes(item.kind)){
    ctx.closePath();ctx.fillStyle=({tunnel:'#7589be55',water:'#339ddd66',stripe:'#f1f4f1', 'construction-zone':'#ff9e4444','yellow-box':'#ffd45c44','parking-boundary':'#6faee933','direction-arrow':'#edf5ff','isolation-barrier':'#e8d89b','bus-stop':'#7999d944'})[item.kind];ctx.fill();ctx.strokeStyle=item.kind==='yellow-box'?'#ffd45c':'#d6e6ec';ctx.lineWidth=unit;ctx.stroke();
   }else{ctx.strokeStyle=item.kind==='rail'?'#d7dee4':item.color??'#ffffff';ctx.lineWidth=(item.kind==='rail'?1.8:2)*unit;ctx.stroke();}
  }
 }
 const frame=(data.run?.frames.length?data.run.frames[scenarioFrameIndex(data.run.frames,time)]:null)??data.preview?.initialFrame;
 const labels=[];
 if(replayMotionRole(data.run)==='unbraked-risk-counterfactual')labels.push('运动展示：不减速风险基准，原始参考轨迹另存');
 if(environment){labels.push('环境输入：'+(environment.night===undefined?'未声明昼夜':environment.night?'夜间':'白天')+(environment.visibility<10000?' · 能见度 '+environment.visibility+' m':'')+(environment.friction!==undefined&&environment.friction!==1?' · 摩擦×'+environment.friction:''));}
 const states=frame?.ruleStates??{};
 const local=Object.entries(states).filter(([key])=>key!=='RuleState_capabilitySource').map(([key,value])=>(key==='RuleState_overrideSuppression'&&Object.hasOwn(states,'RuleState_steeringIntervention')?'方向盘干预抑制':plan.stateLabels?.[key]??{RuleState_busLaneRestricted:'公交道限制',RuleState_noObstructiveStopRule:'禁占道停留规则',RuleState_accessClearance:'出入口清空确认'}[key]??stateNames[key]??key.replace('RuleState_',''))+'：'+stateValue(key,value));
 if(local.length)labels.push('本地状态：'+local.join(' · '));
 if(labels.length){
  ctx.font=Math.round(13*unit)+'px sans-serif';const lines=[];
  for(const label of labels){let line='';for(const character of label){if(line&&ctx.measureText(line+character).width>770){lines.push(line);line='';}line+=character;}if(line)lines.push(line);}
  const lineHeight=18*unit,start=height-30-lines.length*lineHeight;
  ctx.fillStyle='#081923dd';ctx.fillRect(8,start-13*unit,784,lines.length*lineHeight+8*unit);
  ctx.fillStyle='#c5e8ed';lines.forEach((label,i)=>ctx.fillText(label,14,start+i*lineHeight));
 }
}
export function drawRuleSignal(ctx,data,head,x,y,unit){
 const control=presentation(data)?.controls?.find(c=>c.signalId===head.id);if(!control||!['lane-cross','lane-arrow','rail-red'].includes(control.kind))return false;
 if(control.kind==='rail-red'){
  ctx.fillStyle='#07121a';ctx.beginPath();ctx.arc(x,y,7*unit,0,Math.PI*2);ctx.fill();ctx.fillStyle=head.red?'#ff5d69':'#4f333d';ctx.beginPath();ctx.arc(x,y,4.5*unit,0,Math.PI*2);ctx.fill();return true;
 }
 ctx.fillStyle='#07121a';ctx.fillRect(x-10*unit,y-10*unit,20*unit,20*unit);ctx.strokeStyle=(control.kind==='lane-cross'?head.red:head.green)?(control.kind==='lane-cross'?'#ff5d69':'#63f3b5'):'#3f535b';ctx.lineWidth=2.2*unit;ctx.beginPath();
 if(control.kind==='lane-cross'){ctx.moveTo(x-6*unit,y-6*unit);ctx.lineTo(x+6*unit,y+6*unit);ctx.moveTo(x+6*unit,y-6*unit);ctx.lineTo(x-6*unit,y+6*unit);}
 else{ctx.moveTo(x,y-7*unit);ctx.lineTo(x,y+7*unit);ctx.moveTo(x-5*unit,y+2*unit);ctx.lineTo(x,y+7*unit);ctx.lineTo(x+5*unit,y+2*unit);}
 ctx.stroke();return true;
}
export function drawRuleVehicleLights(ctx,state,length,width,unit){
 const light=state.lights;if(!light)return;
 if(light.lowBeam?.emitting||light.highBeam?.emitting){ctx.fillStyle='#fff7ae';for(const sign of [-1,1])ctx.fillRect(length/2-2*unit,sign*width*.32-unit,3*unit,2*unit);}
 if(light.warningLights?.emitting||light.indicatorLeft?.emitting||light.indicatorRight?.emitting){ctx.fillStyle='#ffb645';for(const sign of [-1,1])for(const end of [-1,1])ctx.fillRect(end*length/2-1.5*unit,sign*width*.45-unit,3*unit,2*unit);}
}
