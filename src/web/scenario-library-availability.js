/** Availability describes known import evidence, never simulator certification. */
export function libraryAvailability(entry){
 if(entry.templateType==='definition')return {label:'定义模板 · 10例待模型绑定',detail:'已保存条款与参数化用例；尚未绑定专属模型、设施和真实接口，不可直接执行，不计为已执行场景。',warning:true};
 const issues=entry.issues??[],text=issues.join('；'),states=[];
 if(entry.libraryStatus==='reference-input-validated')return {label:'本地输入 · 回放校核通过',detail:'仅校验可解析输入、状态变化及参考轨迹；真实功能接口未验证。'+text,warning:false};
 if(entry.libraryStatus==='draft')return {label:'参考模板 · 待语义验收',detail:text,warning:true};
 if(entry.libraryStatus==='reference-pending')return {label:'工程候选 · 待口径确认',detail:text,warning:true};
 if(entry.libraryStatus==='reference-validated')return {label:'参考子场景 · 执行校核通过',detail:'所选参考子情况已通过执行和可视化核对；不代表被测系统符合性通过。'+text,warning:false};
 if(entry.replayWithoutRoad)states.push('世界坐标 · 可回放');
 else if(entry.parameterDistribution)states.push(entry.distributionBinding?'参数分布 · 可批量运行':'参数分布 · 需配套场景');
 else if(entry.sceneGraphOnly)states.push('仅声明三维背景');
 else if(!entry.map&&!entry.local||/未.*(?:来源|原).*地图|地图.*(?:缺|找不到)/.test(text))states.push('缺来源地图');
 if(/目录(?:缺失|不存在)|缺(?:少)?(?:所需)?目录/.test(text))states.push('缺目录依赖');
 if(entry.controllerRecording)states.push('实录 · 可转轨迹');
 else if(/控制器|外部脚本|自定义动作|动作.*(?:不支持|无法)|不支持.*动作/.test(text))states.push('动作受限');
 if(entry.previewIssue)states.push('示意不可用');
 if(!states.length&&!entry.importable)states.push('导入需处理');
 if(!states.length)states.push(entry.local?'本机模板 · 待验证':'可导入 · 待验证');
 return {label:states.join(' · '),detail:[entry.controllerRecording?'原模板依赖实时控制器，不能直接适配；在详情的“实录转轨迹副本”中选择最多64个参与者另存，再导入固定轨迹。副本不保留实时控制器响应。':'',text,entry.previewIssue].filter(Boolean).join('；')||'可在详情中检查源文件与依赖；导入可用不代表执行验证通过。',warning:(!entry.importable&&!entry.replayWithoutRoad&&!entry.controllerRecording&&!entry.distributionBinding)||Boolean(entry.previewIssue)};
}
