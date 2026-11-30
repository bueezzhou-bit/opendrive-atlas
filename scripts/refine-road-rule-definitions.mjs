import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const base='src/web/assets/scenario-library',folder='road-rule-standard-20261123',root='D:/Atlas-runtime/road-rules-20261123';
const json=async p=>JSON.parse(await readFile(p,'utf8')),save=(p,v)=>writeFile(p,JSON.stringify(v,null,2)+'\n');
const index=await json(base+'/'+folder+'/index.json');let refined=0;
for(const annotation of [...index.entries,...Object.values(index.annotations)]){
 const definition=await json(base+'/'+annotation.standardDefinitionFile);let changed=false;
 for(let i=0;i<definition.cases.length;i++){
  const ref=definition.cases[i];if(ref.scenario)continue;
  const data=await json(base+'/'+ref.file),text=definition.title;
  const p={initialSpeedKmh:10+i*2,observationSeconds:20+i,triggerDelaySeconds:Number((1+i*.2).toFixed(1))},bindings=['被测 ADS 与车辆动力学','条款专属环境、触发条件和人工复核判据'];
  if(/载质|载重|载物|载货|装载|行李架|超限/.test(text))Object.assign(p,{engineeringRatedLoadKg:1000,actualLoadKg:500+i*100});
  if(/载人|载客|乘员|作业人员|安全带/.test(text))Object.assign(p,{engineeringRatedOccupants:5,actualOccupants:1+i,seatbeltFastened:i%2===0});
  if(/雨|雪|雾|能见度|沙尘|冰|滑/.test(text)){Object.assign(p,{visibilityM:[20,35,49,70,99,150,199,250,350,500][i],engineeringFrictionCoefficient:Number((.25+i*.05).toFixed(2))});bindings.push('气象、路面附着与传感器可见性模型');}
  if(/停止|停车|停放|让行|禁止驶入|不得驶入/.test(text)){Object.assign(p,{initialDistanceToDecisionPointM:20+i*8,engineeringDecisionObservationSeconds:5+i});bindings.push('条款指定的停车、让行或禁止驶入边界及豁免条件');}
  if(/行人|非机动车|自行车|儿童|行走/.test(text)){Object.assign(p,{engineeringActorSpeedMps:Number((.5+i*.25).toFixed(2)),actorStartDelaySeconds:Number((.5+i*.5).toFixed(2)),engineeringActorDistanceToConflictM:3+i*2});bindings.push('行人或非机动车行为及冲突点');}
  if(/转弯|弯道|掉头|坡|窄|隧道|桥梁|路口|铁路/.test(text)){Object.assign(p,{engineeringLaneWidthM:Number((2.8+i*.1).toFixed(2)),engineeringApproachDistanceM:40+i*10});bindings.push('条款专属道路几何与交通设施');}
  if(/车距|跟车|超车|会车|并道|变更车道|高速/.test(text)){Object.assign(p,{engineeringLeadGapM:20+i*12,engineeringRelativeSpeedKmh:-9+i*2});bindings.push('前车、相邻车辆和道路通行条件');}
  if(/信号|红灯|绿灯|黄灯|交通警察/.test(text)){Object.assign(p,{engineeringSignalChangeDelaySeconds:1+i,engineeringApproachSpeedKmh:10+i*3});bindings.push('实际信号状态、控制器或警察指挥输入');}
  if(/标志|标线|车道|路肩|应急/.test(text)){Object.assign(p,{engineeringRestrictionBoundaryDistanceM:15+i*10});bindings.push('指定标志标线、车道用途及适用范围');}
  if(/许可|登记|号牌|检验|通行证|报警|警示|报案|证件/.test(text)){Object.assign(p,{engineeringAuthorizationPresent:i%2===0,engineeringStatusChangeDelaySeconds:1+i});bindings.push('受信许可或车辆状态接口，禁止以本地标志冒充真实授权');}
  if(/载质|载重|载物|载货|装载|行李架|超限/.test(definition.title))bindings.push('真实核定载质量、载荷分布和尺寸限制');
  if(/载人|载客|乘员|作业人员|安全带/.test(definition.title))bindings.push('真实核定人数、乘员位置和安全带状态');
  data.parameters=p;data.requiredBindings=[...new Set(bindings)];
  data.expectedBehavior=definition.title+'；必须同时核对附件原条款的前提、例外及适用范围，不能由单一布尔参数直接判定符合性。';
  data.parameterBasis='可复现的工程示例采样；本文件数值不是法规阈值、真实车型核定值或已标定分布。启用前应按附件条文、真实模型和 ODC 审核范围。';
  ref.parameters=p;await save(base+'/'+ref.file,data);refined++;changed=true;
 }
 if(changed)await save(base+'/'+annotation.standardDefinitionFile,definition);
}
const proofs=await json(root+'/execution-results.json'),latest=new Map(proofs.filter(p=>p.passed).map(p=>[p.id,p]));
await save(base+'/'+folder+'/native-validation.json',{scope:'reference-input-execution-only',sutEvaluated:false,requiredRepeats:3,tested:latest.size,passed:latest.size,cases:Object.fromEntries([...latest].map(([id,p])=>[id,{passed:p.passed,repeats:p.attempts.length,repeatable:p.repeatable,sceneSha256:p.sceneSha256,mapSha256:p.mapSha256}]))});
for(const ref of index.files){const b=await readFile(base+'/'+ref.file);ref.bytes=b.length;ref.sha256=createHash('sha256').update(b).digest('hex');}
await save(base+'/'+folder+'/index.json',index);console.log(JSON.stringify({refinedPendingCases:refined,validatedReferenceCases:latest.size}));
