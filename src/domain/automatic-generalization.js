import {cumulativeGeneralizationCoverage} from './scenario-generalization.js';
import {validateAutomationLevel} from './driving-automation.js';
export const AUTOMATIC_MODEL='automatic-generalization-v1';
export const AUTOMATIC_PRIORITY=['danger','edge','nominal'];
export const exclusiveAutomaticKind=kinds=>AUTOMATIC_PRIORITY.find(kind=>kinds.includes(kind));
const integer=(v,min,max,label)=>{if(!Number.isInteger(v)||v<min||v>max)throw Error(label+'超出范围');return v;};
export function validateAutomaticSettings(input){
 if(input.targetBasis!==undefined&&(input.targetBasis!=='additional'||input.policyVersion!==3||input.targets?.nominal!==0))throw Error('补生成只支持新版按数量目标');
 if(input.policyVersion!==undefined&&![2,3].includes(input.policyVersion))throw Error('自动泛化算法版本不受支持');
 if(input.policyVersion===3){integer(input.proposalLimit??Math.min(100000,input.candidateLimit*64),64,100000,'单轮廉价提案上限');integer(input.stagnationLimit??80,1,1000,'无增量暂停阈值');if(!['any','red','orange'].includes(input.brakingClass??'any'))throw Error('新危险分类仅允许红/橙，绿色需重新评定标称或边缘');if(input.dimensions?.some(d=>d.distribution!=='uniform'||!Number.isFinite(d.step)||d.step<.05))throw Error('分层采样需要均匀分布及不小于0.05的界面步长');}
 if(input.samplingMethod!==undefined&&(input.policyVersion!==3||!['lhs','qmc','hybrid'].includes(input.samplingMethod)))throw Error('采样方法无效');
 if(input.representativeWeight!==undefined&&(input.policyVersion!==3||!Number.isFinite(input.representativeWeight)||input.representativeWeight<0||input.representativeWeight>2))throw Error('代表性权重须在 0–2 之间');
 const f=input.functional;if(!f||typeof f.primaryUnitId!=='string'||!Array.isArray(f.associatedUnitIds)||f.associatedUnitIds.length>40||new Set(f.associatedUnitIds).size!==f.associatedUnitIds.length||f.associatedUnitIds.includes(f.primaryUnitId))throw Error('功能单元关联无效');
 validateAutomationLevel(f.automationLevel);
 integer(input.roundLimit,1,999,'自动轮数');integer(input.candidateLimit,1,10000,'单轮候选上限');if(!Number.isFinite(input.minutes)||input.minutes<.01||input.minutes>1440)throw Error('单轮时间预算无效');
 const targets=input.targets;if(!targets||!['nominal','nominalCount','danger','edge'].some(k=>targets[k]>0)||!Number.isFinite(targets.nominal)||targets.nominal<0||targets.nominal>1)throw Error('三类累计目标无效');for(const k of ['danger','edge'])integer(targets[k],0,10000,'累计达标数量');if(targets.nominalCount!==undefined)integer(targets.nominalCount,0,10000,'标称最低数量');
 if(!Array.isArray(input.dimensions)||input.dimensions.length<1||input.dimensions.length>12||input.dimensions.some(d=>typeof d.id!=='string'||!Number.isFinite(d.min)||!Number.isFinite(d.max)||d.min>d.max))throw Error('泛化参数范围无效');
 integer(input.coverageBins,2,12,'覆盖分箱');if(!Number.isInteger(input.complexity)||input.complexity<1||input.complexity>input.dimensions.length||!Number.isFinite(input.rarity)||input.rarity<0||input.rarity>1)throw Error('边缘指标无效');
 if(typeof input.seed!=='string'||!input.seed||input.seed.length>128)throw Error('随机种子无效');return input;
}
export function automaticProgress(settings,samples){
 const byKey=new Map();
 for(const sample of samples){const key=sample.key??stableAutomaticJSON(sample.values),old=byKey.get(key);byKey.set(key,old?{...sample,kinds:[...new Set([...old.kinds,...sample.kinds])]}:sample);}
 const unique=[...byKey.values()];
 const nominal=unique.filter(s=>exclusiveAutomaticKind(s.kinds)==='nominal'),coverage=cumulativeGeneralizationCoverage(settings.dimensions,nominal.map(s=>s.values),{bins:settings.coverageBins,target:settings.targets.nominal||1,criticalDimensions:settings.criticalDimensions??[]}),danger=unique.filter(s=>exclusiveAutomaticKind(s.kinds)==='danger').length,edge=unique.filter(s=>exclusiveAutomaticKind(s.kinds)==='edge').length;
 const missing={...(settings.targets.nominalCount!==undefined?{nominalCount:Math.max(0,settings.targets.nominalCount-nominal.length)}:{}),nominal:settings.targets.nominal?Math.max(0,settings.targets.nominal-coverage.minimumGroupRatio):0,danger:Math.max(0,settings.targets.danger-danger),edge:Math.max(0,settings.targets.edge-edge)};
 return {model:AUTOMATIC_MODEL,total:unique.length,nominal:nominal.length,danger,edge,coverage,missing,reached:missing.nominal<=1e-12&&!missing.nominalCount&&!missing.danger&&!missing.edge};
}
export function automaticSamplingKind(progress,index){const kinds=['nominal','danger','edge'].filter(k=>progress.missing[k]>1e-12||k==='nominal'&&progress.missing.nominalCount>0);return kinds.length?kinds[index%kinds.length]:null;}
export function automaticSemanticConfiguration(settings,environment){
 return {model:AUTOMATIC_MODEL,...(settings.policyVersion?{policyVersion:settings.policyVersion}:{}),environment,functional:{...(settings.functional.automationLevel?{automationLevel:settings.functional.automationLevel}:{}),primaryUnitId:settings.functional.primaryUnitId,associatedUnitIds:[...settings.functional.associatedUnitIds].sort(),capability:settings.functional.capability},enabledTargets:Object.fromEntries(['nominal','danger','edge'].map(k=>[k,(settings.targets[k]>0||k==='nominal'&&settings.targets.nominalCount>0)])),dimensions:settings.dimensions,constraints:settings.constraints??[],riskOptions:settings.riskOptions,coverageBins:settings.coverageBins,criticalDimensions:settings.criticalDimensions??[],complexity:settings.complexity,rarity:settings.rarity,dangerLevel:settings.dangerLevel??'any',brakingClass:settings.brakingClass??'any'};
}
export function stableAutomaticJSON(value){if(Array.isArray(value))return '['+value.map(stableAutomaticJSON).join(',')+']';if(value&&typeof value==='object')return '{'+Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stableAutomaticJSON(value[k])).join(',')+'}';return JSON.stringify(value);}
