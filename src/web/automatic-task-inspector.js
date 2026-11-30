import {displayUnit,displayValue} from '/domain/scenario-display-units.js';

const names=['模板与功能','参数空间与覆盖','采样与约束过滤','执行、适配与去重','危险性指标','边缘性指标','标称与覆盖累计','持久归档与下一轮'];
const pages=[0,1,1,1,2,2,2,2];
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e;};
const labels={any:'任意已确认档位',red:'红 · 全力制动仍碰撞',orange:'橙 · 全力避碰、3 m/s²仍碰撞',green:'绿 · 两种制动均避碰'};

export function automaticRevisionURL(job,stage=0){
 const query=new URLSearchParams({template:job.templateId,fromTask:job.id,stage:String(Math.max(0,Math.min(7,stage)))});
 return '/automatic-generalization.html?'+query;
}

/** Inspect only the submitted snapshot; editing always starts a separate, unsubmitted draft. */
export function renderAutomaticTaskInspector(host,job,stage){
 const a=job.automatic,p=job.pipeline??{},g=job.progress,dimensions=a.dimensions??[],execution=job.items?.[0]?.configuration?.executionSettings;
 host.hidden=false;host.replaceChildren();host.dataset.stage=stage;
 const title=node('h2',(stage+1)+' '+names[stage]+' · 当前任务快照');title.id='flowInspectorTitle';
 const heading=node('div');heading.className='bar';const close=node('button','×');close.type='button';close.setAttribute('aria-label','关闭阶段详情');close.onclick=()=>{host.hidden=true;document.querySelector('#flow [data-layer="'+stage+'"]')?.focus();};heading.append(title,close);host.append(heading);
 const info=rows=>{const list=node('dl');list.className='automatic-snapshot';for(const [label,value]of rows)list.append(node('dt',label),node('dd',value??'未记录'));host.append(list);};
 const table=(headers,rows)=>{const wrap=node('div'),table=node('table'),head=node('thead'),tr=node('tr'),body=node('tbody');wrap.className='table-wrap';for(const text of headers)tr.append(node('th',text));head.append(tr);for(const values of rows){const row=node('tr');for(const value of values){const cell=node('td',value);cell.title=String(value??'');row.append(cell);}body.append(row);}table.append(head,body);wrap.append(table);host.append(wrap);};
 const number=(v,d)=>Number.isFinite(v)?Number(displayValue(v,d).toFixed(2)):'未记录';
 const label=id=>dimensions.find(d=>d.id===id)?.label??id;
 if(stage===0){info([['功能场景',job.templateTitle??job.sourceName??job.templateId],['驾驶自动化等级',a.functional.automationLevel??'历史任务未指定'],['主功能单元',a.functional.primaryUnitName??a.functional.primaryUnitId],['关注能力',a.functional.capability||'未设置'],['关联功能单元',(a.functional.associatedUnitNames??a.functional.associatedUnitIds).join('、')||'无'],['场景标签',(a.functional.standardTags??[]).map(t=>t.label).join('、')||'未记录']]);}
 if(stage===1||stage===2){
  info([['采样算法',a.policyVersion===3?(({lhs:'LHS',qmc:'QMC（Halton）',hybrid:'混合 LHS + QMC'})[a.samplingMethod??'lhs']+' · 模板预筛与反馈补缺 · 代表性权重 '+(a.representativeWeight??0)):a.policyVersion===2?'标称：未覆盖参数对贪心；危险/边缘：现有参数采样':'历史参数采样（未启用新版定向补缺）'],['随机种子',a.seed],['输入项目版本',job.projectId+' / '+job.versionId],['覆盖口径',a.coverageBins+' 分箱；按最低参数组覆盖，原矩形网格分母']]);
  table(['参数','单位','最小值','最大值','步长（界面单位）','分布'],dimensions.map(d=>[d.label??d.id,displayUnit(d)||'源参数约定',number(d.min,d),number(d.max,d),d.step??'历史任务未设置',({uniform:'均匀',gaussian:'高斯',empirical:'经验'})[d.distribution]??d.distribution]));
  for(const c of a.constraints??[])host.append(node('p',label(c.left)+' '+c.op+' '+(c.right?label(c.right):number(c.value,dimensions.find(d=>d.id===c.left))) ));
  if(!a.constraints?.length)host.append(node('p','未配置参数之间的合理性约束。'));
  if(stage===2&&a.policyVersion===3){const reasons={'rear-overtake-speed-order':'目标从后方超车但速度倍率不大于1','brake-target-above-start-speed':'制动目标高于制动前参考速度','execution-window-invalid':'停止条件超出执行能力',knownDuplicate:'已知重复组合',combination:'用户组合约束',sourceConstraint:'源参数约束',boundary:'未达到参数边界组合'};for(const [code,count]of Object.entries(job.prefilterReasons??{}))host.append(node('p',(reasons[code]??code)+' · '+count+' 次提案'));if(job.lastPlanner)host.append(node('p','最近提案池 '+job.lastPlanner.proposalCount+' 项；保留 '+job.lastPlanner.retained+' 项。触发时间及成本为排序估计，正式结果以实际执行为准。'));}
  if(stage===2)info([['廉价提案 / 预筛 / 约束排除',(p.sampled??0)+' / '+(p.preRejected??0)+' / '+(p.constraintRejected??0)],['仿真派发 / 每轮上限',(p.dispatched??p.executed??0)+' / '+a.candidateLimit],['每轮候选上限 / 时间预算',a.candidateLimit+' 次仿真派发 / '+a.minutes+' 分钟']]);
 }
 if(stage===3){info([['执行 / 评估 / 去重',(p.executed??0)+' / '+(p.assessed??0)+' / '+(p.duplicate??0)],['适配模式',execution?.mode??'未记录'],['缩放至路线全长',execution?execution.fit?'已开启，会同比改变纵向距离与速度':'未开启':'未记录'],['终止策略',execution?.stopPolicy==='xosc-first-v1'?'XOSC全局StopTrigger优先；没有时采用配置上限':'历史任务原策略，不自动升级'],['执行时长',execution?.stopPolicy==='xosc-first-v1'?'有StopTrigger时由原场景决定；无StopTrigger时最多 '+(execution.duration??30)+' 秒':execution?.manualDuration?'手动上限 '+execution.duration+' 秒':a.policyVersion===2?'30秒起步；动作有进展时延长，最多180秒并受本轮预算限制':'动态结束条件默认30秒上限；历史任务不自动升级']]);host.append(node('p','新任务优先使用原XOSC全局StopTrigger；不存在有效条件时才采用配置时长。动态条件未满足而触及180秒执行能力或单轮预算，记录资源中止，不伪造自然结束。历史任务保持原快照策略，修改后需提交新任务。'));}
 if(stage===4)info([['累计危险 / 目标',(g?.danger??0)+' / '+a.targets.danger],['危险等级',a.dangerLevel??'any'],['提前2秒双制动目标',labels[a.brakingClass??'any']],['全力制动减速度',(job.riskOptions?.deceleration??a.riskOptions?.deceleration)+' m/s²'],['反应延迟',(job.riskOptions?.reactionTime??a.riskOptions?.reactionTime)+' 秒'],['分类依据',a.policyVersion===3?'仅双制动红/橙；绿色不归危险，继续复核边缘或标称':'历史口径：不制动基线碰撞；任意档位包括绿色']]);
 if(stage===5)info([['累计边缘 / 目标',(g?.edge??0)+' / '+a.targets.edge],['边界组合维度数',a.complexity],['分箱稀缺性阈值',a.rarity],['当前算法口径','参数边界组合与分布稀缺性；不等于已验证的自动驾驶能力边界']]);
 if(stage===6){info([['累计标称 / 最低数量',(g?.nominal??0)+' / '+(a.targets.nominalCount??'未设置')],['最低参数组覆盖 / 目标',((g?.coverage?.minimumGroupRatio??0)*100).toFixed(1)+'% / '+(a.targets.nominal*100)+'%'],['标称判定',a.policyVersion===3?'完整执行、风险证据充分；绿色或无基线碰撞，且未命中边缘条件。仅为配置域内模型分类':'共同有效性通过、风险评估完成且明确无基线碰撞'],['剩余缺口',((g?.missing?.nominal??0)*100).toFixed(1)+' 个百分点'+(g?.missing?.nominalCount!==undefined?'；数量还差 '+g.missing.nominalCount+' 项':'')]]);if(job.coverageCells?.length)table(['参数组','已覆盖','尝试未计入','待验证'],job.coverageCells.map(c=>[c.ids.map(label).join(' × '),c.covered,c.triedUnqualified,c.untried]));}
 if(stage===7)info([['当前任务归档 / 方案累计',(p.published??0)+' / '+(g?.total??0)],['已完成 / 计划轮数',(job.rounds?.filter(r=>r.finishedAt).length??0)+' / '+job.roundLimit],['单轮预算',a.candidateLimit+' 次候选尝试 / '+a.minutes+' 分钟'],['统计规则','相同语义配置跨批累计，配置改变后分开统计；旧任务与结果保留']]);
 const actions=node('div');actions.className='automatic-inspector-actions';
 const edit=node('a','调整本阶段配置并新建任务 ↗');edit.className='primary';edit.href=automaticRevisionURL(job,stage);edit.target='_blank';edit.rel='noopener';actions.append(edit);
 const records=node('a','查看候选、阶段与执行台账 ↗');records.href='/task-center.html?job='+encodeURIComponent(job.id);records.target='_blank';records.rel='noopener';actions.append(records);
 if(stage===7){const extend=node('button','仅追加轮数，继续原任务');extend.type='button';extend.disabled=document.getElementById('extendPanel')?.hidden!==false;extend.onclick=()=>{document.getElementById('extendPanel').scrollIntoView({block:'start',behavior:'smooth'});document.getElementById('extraRounds').focus({preventScroll:true});};actions.append(extend);}
 host.append(actions,node('p','调试会载入本任务的原始场景、输入环境及配置。修改只保留在新页面，核对并确认提交后才运行；不改写本任务。'));
 return pages[stage];
}

export const automaticStagePage=stage=>pages[stage]??0;
