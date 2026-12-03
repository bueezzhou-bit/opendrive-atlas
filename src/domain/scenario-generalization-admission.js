import {brakingReferenceOutcome} from './scenario-braking-comparison.js';
import {inspectVehicleKinematics} from './scenario-vehicle-kinematics.js';

const collisionLevels=new Set(['low','medium','high','unavoidable']);
const fittedVehicleCategories=new Set(['car','van','bus','truck','motorbike','motorcycle']);
const finiteVector=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
const EPS=1e-12;
const escapedCoveragePrefix='以下参与者超出所选路线覆盖，端点附近沿切线延伸：';

function roadMatchWarnings(run,visible){
 const warnings=[],fit=run?.adaptation?.roadFit,actors=items=>[...new Set(items.filter(value=>typeof value==='string'&&value))];
 const warn=(code,message,names=[])=>{const affected=actors(names);warnings.push({code,message,...(affected.length?{actors:affected}:{})});};
 const vehicles=(Array.isArray(run?.entities)?run.entities:[]).filter(entity=>entity&&entity.name!==run.ego&&!entity.referenceOnly&&fittedVehicleCategories.has(entity.category)&&visible.has(entity.name));
 if(run?.adaptation?.mode!=='route'||!fit||!Array.isArray(fit.fitted)||!Array.isArray(fit.unresolved)||fit.skipped)warn('road-match-unverified','参与者道路匹配尚未核实，可在参数编辑中检查；不影响危险或边缘指标评估。',vehicles.map(entity=>entity.name));
 else{
  if(fit.unresolved.length)warn('road-match-unresolved','参与者道路匹配仍有待修正项，可在参数编辑中调整；不影响危险或边缘指标评估。',fit.unresolved.map(item=>item?.actor));
  const fitted=new Set(fit.fitted.filter(item=>typeof item?.actor==='string'&&Number.isFinite(item.samples)&&item.samples>0&&Number.isInteger(item.segments)&&item.segments>0).map(item=>item.actor));
  const unresolved=new Set(fit.unresolved.map(item=>item?.actor)),missing=vehicles.filter(entity=>!fitted.has(entity.name)&&!unresolved.has(entity.name));
  if(missing.length)warn('road-match-unverified','可见目标车辆缺少已完成道路匹配的证据，可在参数编辑中核对。',missing.map(entity=>entity.name));
 }
 // adaptScenario currently emits escaped coverage as this explicit diagnostic.
 // Its absence does not establish geometric road-surface containment.
 const escaped=(Array.isArray(run?.diagnostics)?run.diagnostics:[]).filter(item=>typeof item==='string'&&item.startsWith(escapedCoveragePrefix));
 if(escaped.length)warn('road-coverage-unresolved','参与者轨迹超出所选路线覆盖，已标记待修正；不影响危险或边缘指标评估。',escaped.flatMap(item=>item.slice(escapedCoveragePrefix.length).split('、')));
 const needsRoadCorrection=warnings.some(item=>item.code==='road-match-unresolved'||item.code==='road-coverage-unresolved');
 return {warnings,routeMatched:warnings.length===0,needsRoadCorrection,roadMatchStatus:needsRoadCorrection?'needs-correction':warnings.length?'unverified':'matched'};
}

/** Admission is deliberately separate from the sampler and does not certify physical feasibility. */
export function evaluateGeneralizationAdmission(entry,{run,risk=entry?.risk,target=entry?.target}={}){
 const kind=entry?.kind,reasons=[],warnings=[],metrics={complexity:null,rarity:null,level:risk?.level??null,routeMatched:false,needsRoadCorrection:false,roadMatchStatus:'unverified'},visible=new Set(),reject=(code,message)=>{if(!reasons.some(reason=>reason.code===code))reasons.push({code,message});};
 const result=()=>({model:'generalization-admission-v4',kind:kind??null,accepted:reasons.length===0,reasons,warnings,metrics});
 if(Array.isArray(run?.frames)&&Array.isArray(run?.entities)){
  const motion=inspectVehicleKinematics(run);metrics.kinematics={policy:motion.policy,passed:motion.passed,violations:motion.violations};
  if(!motion.passed)reject('vehicle-kinematics-invalid','参考车辆存在持续横滑或过大的位置加速度，未通过运动一致性检查，不能计入有效测试场景：'+[...new Set(motion.violations.map(v=>v.actor))].join('、'));
 }
 if(kind==='nominal'){if(run&&run.ended!==true)reject('execution-incomplete','标称场景的参考执行未自然结束，不能计为运行达标。');if(run&&(!Array.isArray(run.frames)||run.frames.length<2))reject('execution-evidence-missing','缺少完整参考轨迹。');if(Array.isArray(run?.frames)){const names=new Set(run.frames.flatMap(frame=>(Array.isArray(frame?.states)?frame.states:[]).filter(state=>state?.visible).map(state=>state.name))),road=roadMatchWarnings(run,names);warnings.push(...road.warnings);for(const key of ['routeMatched','needsRoadCorrection','roadMatchStatus'])metrics[key]=road[key];}return result();}
 if(!['danger','edge'].includes(kind)){reject('unsupported-kind','未知泛化类型，不能加入最终结果。');return result();}

 const provenance=entry?.provenance,distributions=provenance?.distributions,values=entry?.values;
 if(provenance?.model!=='parameter-sampling-v1'||typeof provenance.sourceFingerprint!=='string'||!provenance.sourceFingerprint||!Array.isArray(distributions)||!distributions.length||!values||typeof values!=='object')reject('sampling-evidence-missing','缺少参数采样及约束通过的来源记录，请重新生成。');
 else{
  const ids=new Set();let complexity=0;
  for(const dimension of distributions){
   const value=values[dimension?.id];
   if(typeof dimension?.id!=='string'||ids.has(dimension.id)||!Number.isFinite(dimension.min)||!Number.isFinite(dimension.max)||dimension.min>dimension.max||!Number.isFinite(value)||value<dimension.min||value>dimension.max||!['uniform','gaussian','empirical'].includes(dimension.distribution)){reject('sampling-values-invalid','采样值、范围或分布证据不完整。');continue;}
   ids.add(dimension.id);
   if(dimension.distribution==='empirical'&&(!Array.isArray(dimension.values)||!dimension.values.some(item=>item?.value===value&&Number.isFinite(item.weight)&&item.weight>0)))reject('sampling-values-invalid','经验分布样本不在配置的有效取值中。');
   if(dimension.min!==dimension.max&&(value===dimension.min||value===dimension.max))complexity++;
  }
  metrics.complexity=complexity;
 }
 if(kind==='edge'){
  const complexity=target?.complexity,rarity=target?.rarity,estimate=provenance?.rarityEstimate;
  if(!Number.isInteger(complexity)||complexity<1||!Number.isFinite(rarity)||rarity<0||rarity>1)reject('edge-target-invalid','边缘场景的复杂度或稀缺性目标缺失。');
  if(!Number.isInteger(provenance?.complexity)||provenance.complexity!==metrics.complexity)reject('edge-complexity-evidence','边界组合维度记录与实际采样值不一致。');
  if(Number.isInteger(complexity)&&metrics.complexity<complexity)reject('edge-complexity-unmet','边界组合维度数未达到目标。');
  if(!Number.isFinite(estimate?.score)||estimate.score<0||estimate.score>1||!Number.isFinite(estimate?.binMass)||estimate.binMass<0||estimate.binMass>1||Math.abs(estimate.score-(1-estimate.binMass))>EPS)reject('edge-rarity-evidence','缺少有效的分布稀缺性估计。');
  else{metrics.rarity=estimate.score;if(Number.isFinite(rarity)&&estimate.score+EPS<rarity)reject('edge-rarity-unmet','分布稀缺性未达到目标。');}
 }

 if((entry?.adaptationStatus??entry?.status)!=='adapted')reject('adaptation-not-ready','场景尚未成功适配当前道路。');
 if(!Array.isArray(run?.entities)||run.entities.length>64||!Array.isArray(run?.frames)||run.frames.length<2||run.frames.length>4000||typeof run.ego!=='string'){
  reject('execution-evidence-missing','缺少完整的实际执行轨迹，不能确认场景达标。');
 }else{
  if(run.ended!==true)reject('execution-incomplete','场景未自然结束，不能计入达标结果。');
  const names=new Set(),references=new Set(run.entities.filter(entity=>entity?.referenceOnly||entity?.category==='landmark').map(entity=>entity.name)),observed=new Set(),egoVisible=new Set();let previousTime=-Infinity,largestGap=0;
  for(const entity of run.entities){if(typeof entity?.name!=='string'||!entity.name||names.has(entity.name))reject('execution-evidence-invalid','执行轨迹含重复或无效参与者标识。');else names.add(entity.name);}
  if(!names.has(run.ego))reject('execution-evidence-invalid','执行轨迹缺少主车标识。');
  for(const frame of run.frames){
   if(!Number.isFinite(frame?.time)||frame.time<0||frame.time<=previousTime||!Array.isArray(frame.states)){reject('execution-evidence-invalid','执行轨迹的时间或状态结构无效。');continue;}
   if(Number.isFinite(previousTime))largestGap=Math.max(largestGap,frame.time-previousTime);previousTime=frame.time;const seen=new Set();
   for(const state of frame.states){
    if(!state||!names.has(state.name)||seen.has(state.name)||!finiteVector(state.position)||!Number.isFinite(state.heading)||!Number.isFinite(state.speed)||typeof state.visible!=='boolean'||['pitch','roll','distance'].some(key=>state[key]!==undefined&&!Number.isFinite(state[key]))){reject('execution-evidence-invalid','执行轨迹含缺失或非有限运动状态。');continue;}
    seen.add(state.name);observed.add(state.name);if(state.visible){visible.add(state.name);if(state.name===run.ego)egoVisible.add(frame.time);if(state.jump&&!references.has(state.name))reject('execution-discontinuous','可见轨迹存在跳变，尚不能确认该组合合理。');}
   }
  }
  if(egoVisible.size<2)reject('execution-evidence-missing','主车的可见执行轨迹不足。');
  if(run.entities.some(entity=>entity&&!entity.referenceOnly&&entity.category!=='landmark'&&!observed.has(entity.name)))reject('execution-evidence-missing','参与者缺少执行轨迹，不能确认该组合合理。');
  if(!Number.isFinite(run.duration)||run.duration<=0||!Number.isFinite(previousTime)||previousTime-run.duration>1e-6||run.duration-previousTime>largestGap+1e-6)reject('execution-incomplete','执行时长与末帧覆盖不一致。');
 }
 const road=roadMatchWarnings(run,visible);warnings.push(...road.warnings);for(const key of ['routeMatched','needsRoadCorrection','roadMatchStatus'])metrics[key]=road[key];
 if(target?.riskOptions?.baselineModel==='low-speed-signed-motion-v1'&&(risk?.baseline?.model!=='low-speed-signed-motion-v1'||risk.baseline.status!=='recorded'))reject('low-speed-baseline-unconfirmed','缺少独立低速带方向运动基准，请重新评估。');
 if(kind==='danger'){
  if(target?.riskOptions?.baselineModel==='unbraked-route-v1'&&(risk?.baseline?.model!=='unbraked-route-v1'||!['prepared','unchanged'].includes(risk.baseline.status)))reject('danger-unbraked-baseline-unconfirmed','缺少主车不减速沿路线行驶的同源基准，请重新评估。');
  const level=target?.level??entry?.targetLevel??'any';
  if(level!=='any'&&!collisionLevels.has(level))reject('danger-target-invalid','危险等级目标无效。');
  if(risk?.status!=='evaluated')reject('danger-inconclusive','制动评估证据不足或未完成，不能计为危险场景达标。');
  else if(risk.baselineCollision!==true)reject('danger-no-collision','未确认基线碰撞，未达到危险场景目标。');
  else if(!collisionLevels.has(risk.level))reject('danger-level-unconfirmed','未确认支持的危险等级。');
  else if(level!=='any'&&risk.level!==level)reject('danger-level-unmet','已确认的危险等级与目标不一致。');
  if(target?.brakingClass!==undefined){
   const requested=target.brakingClass,outcome=brakingReferenceOutcome(risk,2);metrics.brakingClass=outcome.state;metrics.brakingReferenceLead=2;
   if(!['any','red','orange','green'].includes(requested))reject('danger-braking-target-invalid','双制动目标结果无效。');
   if(!['red','orange','green'].includes(outcome.state))reject('danger-braking-inconclusive','提前 2 秒的全力与 3 m/s² 双制动证据不足，请重新评估。');
   else if(requested!=='any'&&requested!==outcome.state)reject('danger-braking-class-unmet','提前 2 秒的双制动结果与目标红、橙、绿档不一致。');
  }
 }
 return result();
}
