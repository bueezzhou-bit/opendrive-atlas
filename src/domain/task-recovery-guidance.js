/** Explain existing recovery controls without changing task state or qualification. */
export function taskRecoveryGuidance(job){
 if(job.resultPublishing)return '后台正在保存结果，请等待完成后再操作。';
 if(job.status==='interrupted')return '后台曾中断。点击“继续”可复用已保存阶段；不会自动重跑全部条目。';
 if(!job.error&&!job.counts?.failed)return '';
 if(job.type==='distribution')return '打开“阶段明细”查看失败参数组；本轮处理结束后，可使用“重试本组”。历史轨迹保留。';
 if(job.type==='replay')return '诊断复跑保留在任务中心；查看阶段明细和执行台账，不将诊断结果自动收录为正式场景。';
 if(job.error&&job.checkpoints?.assess)return '已有评估检查点。“仅重试结果发布”复用计算结果；“重试失败项”处理失败条目。请先查看错误与台账，选择对应操作。';
 return '打开“阶段明细”定位失败阶段；“重试失败项”保留已成功阶段，不会用新随机样本替代失败集合。';
}
