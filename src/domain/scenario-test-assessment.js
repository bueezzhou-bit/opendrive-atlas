import {summarizeBrakingRisk} from './scenario-risk-presentation.js';

export const TEST_ASSESSMENT_POLICY='scenario-test-assessment-engineering-v1';
const finite=Number.isFinite,round=x=>Math.round(x*100)/100;
const unknown=reason=>({score:null,status:'insufficient_evidence',reason});

/** Draft evaluation only. Never replaces archive kind or authorizes a physical test. */
export function assessScenarioTraits({risk,dimensions=[],values={},reference=null,representativenessBasis='parameter_centrality'}={}){
 const varying=dimensions.filter(d=>finite(d.min)&&finite(d.max)&&d.max>d.min);
 let boundary=unknown('缺少非退化采样范围，不能将缺失数据记为零边缘性。');
 if(varying.length){
  const valid=varying.every(d=>finite(values[d.id])&&values[d.id]>=d.min&&values[d.id]<=d.max);
  if(valid){const distances=varying.map(d=>({id:d.id,distance:Math.min(values[d.id]-d.min,d.max-values[d.id])/(d.max-d.min)}));boundary={score:round(100*Math.max(...distances.map(d=>Math.max(0,1-d.distance/.05)))),status:'engineering_proxy',basis:'configured_parameter_range',dimensions:distances,reason:'距配置采样边界的归一化距离；不是ODD/物理失效边界或真实稀有率。'};}
  else boundary=unknown('参数值缺失或超出声明范围，不能评分。');
 }
 let representativeness=unknown('缺少有出处、独立于生成样本的目标交通分布及联合概率模型。');
 if(representativenessBasis==='parameter_centrality')representativeness=boundary.dimensions?{score:round(200*boundary.dimensions.reduce((sum,d)=>sum+d.distance,0)/boundary.dimensions.length),status:'engineering_proxy',basis:'parameter_midpoint_centrality',reason:'工程参数中心代表性代理：各有效配置区间中心距离的等权归一化平均；不是自然交通发生率。'}:unknown('缺少有效参数范围或取值，工程代表性代理无法计算。');
 // A density ratio must be supplied by a versioned, externally validated reference estimator.
 if(representativenessBasis==='traffic_distribution'&&reference?.validated===true&&typeof reference.id==='string'&&reference.id&&typeof reference.version==='string'&&reference.version&&typeof reference.stratum==='string'&&reference.stratum&&finite(reference.densityRatio)&&reference.densityRatio>=0&&reference.densityRatio<=1){representativeness={score:round(100*reference.densityRatio),status:'reference_distribution',referenceId:reference.id,referenceVersion:reference.version,stratum:reference.stratum,reason:'目标ODD与功能分层内的联合密度/参考峰值密度，不是全库发生概率或模板覆盖率。'};}
 const braking=summarizeBrakingRisk(risk),danger=braking.score===null?unknown(braking.reason):{score:braking.score,status:'engineering_proxy',basis:braking.scoreVersion,baseline:risk?.baseline??null,reason:braking.reason};
 const traits={representativeness,danger,edge:boundary};
 const highTraits=Object.entries(traits).filter(([,v])=>finite(v.score)&&v.score>=80).map(([key])=>key);
 const proposedKinds=[];
 if(highTraits.includes('danger'))proposedKinds.push('danger');
 if(highTraits.includes('edge'))proposedKinds.push('edge');
 if(representativeness.score>=80&&representativeness.score!==null&&danger.score!==null&&danger.score<50&&boundary.score!==null&&boundary.score<80)proposedKinds.push('nominal');
 return {policyVersion:TEST_ASSESSMENT_POLICY,approvalStatus:'approved_engineering_proxy',traits,highTraits,proposedKinds,exclusiveKind:proposedKinds.includes('danger')?'danger':proposedKinds.includes('edge')?'edge':proposedKinds.includes('nominal')?'nominal':null,scope:'No real traffic probability, DUT performance, or physical-test approval inferred'};
}

/** Three-valued capability gates: unknown must not be treated as either pass or fail. */
export function assessTestPlatform(requirements,profile,{purposeId,now=Date.now()}={}){
 if(!purposeId||!Array.isArray(requirements)||!requirements.length)return {status:'unknown',reasons:['缺少测试目的或完整需求清单']};
 if(!profile||profile.validationStatus!=='validated'||!profile.evidenceId||!profile.coveredPurposeIds?.includes(purposeId)||!finite(Date.parse(profile.validUntil))||Date.parse(profile.validUntil)<now)return {status:'unknown',reasons:['缺少有效、覆盖当前测试目的的平台验证档案']};
 const checks=requirements.map(r=>{const value=profile.metrics?.[r.id];if(!value||value.unit!==r.unit||value.evidenceId!==profile.evidenceId)return {id:r.id,status:'unknown'};
  if(r.operator==='contains'&&Array.isArray(value.value)&&Array.isArray(r.value))return {id:r.id,status:r.value.every(v=>value.value.includes(v))?'pass':'fail'};
  if(!finite(value.value)||!finite(r.value)||!['at_least','at_most'].includes(r.operator))return {id:r.id,status:'unknown'};
  return {id:r.id,status:(r.operator==='at_least'?value.value>=r.value:value.value<=r.value)?'pass':'fail'};});
 return {status:checks.some(c=>c.status==='fail')?'fail':checks.some(c=>c.status==='unknown')?'unknown':'pass',checks,evidenceId:profile.evidenceId};
}

export function proposeTestAllocation({simulation,track,physicalSafetyApproved=false,physicalTestRequired=false}={}){
 if(typeof physicalSafetyApproved!=='boolean'||typeof physicalTestRequired!=='boolean')throw TypeError('Safety approval and physical-test requirement must be explicit booleans');
 const sim=simulation?.status??'unknown',real=track?.status??'unknown';
 if(physicalTestRequired)return {recommendation:real==='pass'&&physicalSafetyApproved?'physical_required':'blocked_physical_requirement',tags:['需实车验证'],simulationEligible:sim==='pass',physicalEligible:real==='pass'&&physicalSafetyApproved};
 if(sim==='pass'&&real==='pass'&&physicalSafetyApproved)return {recommendation:'hybrid',tags:['仿真测试','实车测试'],simulationEligible:true,physicalEligible:true};
 if(sim==='pass')return {recommendation:'simulation',tags:['仿真测试'],simulationEligible:true,physicalEligible:false,trackStatus:real};
 if(real==='pass'&&physicalSafetyApproved)return {recommendation:'physical',tags:['实车测试'],simulationEligible:false,physicalEligible:true};
 return {recommendation:sim==='fail'&&real==='fail'?'blocked':'pending_evidence',tags:['待补充评估证据'],simulationEligible:false,physicalEligible:false};
}
