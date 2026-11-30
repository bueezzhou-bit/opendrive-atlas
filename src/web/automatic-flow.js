const stages=[
 ['模板与功能','关联主/相关功能单元，保留标签证据。'],
 ['参数空间与覆盖','固定范围、约束和评估模型，查找累计覆盖缺口。'],
 ['采样与约束过滤','按未覆盖分箱定向选样，优先补最低覆盖组；记录量化后约束的拒绝原因。'],
 ['执行、适配与去重','复用执行与适配检查点；重复输入不重复计数。未启用完整驾驶人模型。'],
 ['危险性指标','双制动评估与所选危险指标命中后优先归类为危险；证据不足不计达标。'],
 ['边缘性指标','按边界组合维度与分箱稀缺性判定；危险优先归类后，其余满足边缘指标的场景计入边缘。'],
 ['标称与覆盖累计','通过共同有效性检查、明确无基线碰撞的标称结果计入组合分箱；危险与边缘优先归类后，符合标称条件的场景计入覆盖。'],
 ['持久归档与下一轮','正式结果先持久保存，再累计目标。未达标候选、无效与失败记录分开保留。后台空闲时续跑，达到目标提前停止。']
];
export function renderAutomaticFlow(host,job=null,{onSelect}={}){
 const selected=Number(host.dataset.stage??0);
 host.classList.add('automatic-flow-host');host.replaceChildren();const title=document.createElement('h2');title.textContent='逐层生成、过滤与覆盖';const flow=document.createElement('div'),explanation=document.createElement('p');flow.className='automatic-flow';explanation.className='automatic-explanation';explanation.setAttribute('role','status');
 const p=job?.pipeline,g=job?.progress,v3=job?.automatic?.policyVersion===3,counts=['功能关联与标签','组合分箱 · 矩形网格',p&&v3?`廉价提案 ${p.sampled} · 预筛排除 ${p.preRejected??0}`:p?`尝试 ${p.sampled} · 约束拒绝 ${p.rejected} · 已覆盖跳过 ${p.coverageSkipped??0}`:'采样 → 约束过滤',p&&v3?`仿真派发 ${p.dispatched??0} · 已评估 ${p.assessed}`:p?`已评估 ${p.assessed} · 去重 ${p.duplicate}`:'执行 → 适配 → 证据检查',g?`累计危险 ${g.danger}`:'危险命中 / 未达标',g?`累计边缘 ${g.edge}`:'边缘命中 / 未达标',g?job.automatic.targets.nominal||job.automatic.targets.nominalCount?`标称 ${g.nominal}${job.automatic.targets.nominalCount?' / '+job.automatic.targets.nominalCount+' 项':''} · 最低组覆盖 ${(g.coverage.minimumGroupRatio*100).toFixed(1)}%`:'本次未启用标称目标':'按缺口补齐标称覆盖',g?`本任务已归档 ${p?.published??0} · 方案累计 ${g.total}`:'归档 → 目标检查 → 续轮'];
 stages.forEach(([name,original],i)=>{const description=v3?({2:'固定种子提案 → 约束与模板语义预筛 → 反馈与未覆盖参数对选样；廉价提案不占仿真名额。',4:'只将实际双制动红/橙且满足目标的结果归为危险；绿色继续核对边缘或标称。',6:'完整执行、评估证据充分、无基线碰撞或双制动绿色，并排除已命中边缘指标的结果，才计入配置域标称覆盖。'}[i]??original):original;const b=document.createElement('button'),label=document.createElement('b'),count=document.createElement('small');b.type='button';b.dataset.layer=i;b.setAttribute('aria-pressed',String(i===selected));if(onSelect)b.setAttribute('aria-controls','flowInspector');label.textContent=(i+1)+' '+name;count.textContent=counts[i];b.append(label,count);b.onclick=()=>{host.dataset.stage=i;flow.querySelectorAll('button').forEach(e=>e.setAttribute('aria-pressed',String(e===b)));explanation.textContent=description;if(onSelect)onSelect(i);else if(job)location.href='/automatic-generalization.html?task='+encodeURIComponent(job.id)+'&stage='+i;};flow.append(b);if(i===selected)explanation.textContent=description;});
 const outcomes=document.createElement('div');outcomes.className='automatic-outcomes';for(const [kind,label]of [['danger','危险场景'],['edge','边缘场景'],['nominal','标称场景'],['candidate','候选 / 失败记录']]){const e=document.createElement('span');e.className=kind;e.textContent=label+(g?' '+(kind==='candidate'?`${p.candidate} / ${job.counts.failed}`:g[kind]):'');outcomes.append(e);}
 const loop=document.createElement('p');loop.className='automatic-loop';loop.textContent=['no-progress','proposal-limit'].includes(job?.stopReason)?'搜索已暂停 → 保留当前覆盖与检查点 → 查看阻塞原因 → 调整方案后提交新任务或人工继续':job?.progress?.reached?'✓ 累计目标达成 → 提前结束，取消剩余轮次':job?.stopReason==='retry-completed'?'失败项重试结束 → 保留累计覆盖 → 如需新增候选，请设置追加轮数':job?.stopReason==='round-limit'?'轮数用尽 → 显示剩余缺口 → 设置追加轮数 → 继续同一任务':'归档结果 → 检查累计目标 → 未达标且仍有轮数 → 等待后台空闲 → 返回采样，优先补缺口';host.append(title,flow,explanation,outcomes,loop);
}
