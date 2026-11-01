/** Availability describes known import evidence, never simulator certification. */
export function libraryAvailability(entry){
 const issues=entry.issues??[],text=issues.join('；'),states=[];
 if(!entry.map&&!entry.local||/未.*(?:来源|原).*地图|地图.*(?:缺|找不到)/.test(text))states.push('缺来源地图');
 if(/目录.*(?:缺|外部|不存在)|(?:缺|外部).*目录/.test(text))states.push('缺目录依赖');
 if(/控制器|动作.*(?:不支持|无法)|不支持.*动作/.test(text))states.push('动作受限');
 if(entry.previewIssue)states.push('示意不可用');
 if(!states.length&&!entry.importable)states.push('导入需处理');
 if(!states.length)states.push(entry.local?'本机模板 · 待验证':'可导入 · 待验证');
 return {label:states.join(' · '),detail:[text,entry.previewIssue].filter(Boolean).join('；')||'可在详情中检查源文件与依赖；导入可用不代表执行验证通过。',warning:!entry.importable||Boolean(entry.previewIssue)};
}
