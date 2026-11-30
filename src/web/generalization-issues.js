const node=(tag,className,text)=>{const element=document.createElement(tag);if(className)element.className=className;if(text!==undefined)element.textContent=text;return element;};
const guides={
 'missing-constraints':{title:'旧批次缺少约束快照',steps:['打开对应批次的任务或项目输入快照，核对参数边界与组合约束。','在自动泛化的“环境与参数”中补齐并确认配置，再提交新批次、新建统计组。','旧记录保留；不能根据已生成样本反推出当时完整的可行域。']},
 'missing-dimensions':{title:'旧记录缺少参数范围',steps:['打开对应模板的源文件或保存的输入项目，核对当时实际采用的参数与范围。','确认配置后重新生成并归档，使新批次保留范围快照。','不使用观测最小、最大值冒充原设定范围。']},
 'dimension-limit':{title:'跨组参数较多',steps:['选择原分析组查看该组的完整参数。','需要比较不同组时，先核对来源、单位与取值含义，再分别查看。']},
 'empty-filter':{title:'当前筛选没有结果',steps:['调整上方的场景类型、分析组、批次和适配状态。','归档数据较多时，也可调整页面顶部的载入范围并重新载入。']}
};
function paragraph(host,text){host.append(node('p','issue-copy',text));}
function button(host,label,action){const element=node('button','',label);element.type='button';element.onclick=action;host.append(element);return element;}
function steps(host,values){const list=node('ol','issue-steps');for(const text of values)list.append(node('li','',text));host.append(list);}
function card(host,title,label,tone='note'){
 const article=node('article','analysis-issue issue-'+tone),heading=node('div','issue-heading');heading.append(node('h3','',title),node('span','issue-badge',label));article.append(heading);host.append(article);return article;
}
function groupAction(host,groups,onGroup){
 if(!groups.length)return;
 const actions=node('div','issue-actions'),label=node('label','','原分析组'),select=node('select');select.setAttribute('aria-label','选择要查看的原分析组');
 for(const group of [...groups].sort((a,b)=>b.count-a.count)){const option=new Option(group.label,group.id);option.title=group.label;select.append(option);}
 label.append(select);actions.append(label);button(actions,'按此组分析',()=>onGroup(select.value));host.append(actions);
}
export function renderGeneralizationIssues(host,analysis,{onGroup,onRows,onResetRanges,onBins,libraryURL}={}){
 const issues=analysis.issues??analysis.warnings.map(message=>({code:'legacy',message}));
 host.hidden=!issues.length;if(!issues.length)return;
 if(!host.querySelector('summary')){
  const summary=node('summary','issue-summary');summary.append(node('strong','','分析提示与处理'),node('span','issue-summary-count'));host.append(summary,node('div','issue-body'));
 }
 const body=host.querySelector('.issue-body');body.replaceChildren();
 const conflicts=issues.filter(issue=>issue.code==='parameter-conflict'),others=issues.filter(issue=>issue.code!=='parameter-conflict');
 host.querySelector('.issue-summary-count').textContent=(others.length+(conflicts.length?1:0))+' 类说明'+(conflicts.length?' · '+conflicts.length+' 个参数需核对':'');
 if(conflicts.length){
  const article=card(body,conflicts.length+' 个参数不能跨组混算','已自动隔离 · 需核对','review');
  paragraph(article,'来源指纹、单位或整数类型不一致，已从统一网格排除。不同来源不代表文件损坏；缺少单位时不会按名称猜测。');
  groupAction(article,analysis.groups,onGroup);
  const details=node('details','issue-evidence');details.append(node('summary','','查看参数与来源证据'));
  const scroll=node('div','issue-evidence-scroll'),table=node('table'),head=node('tr');for(const text of ['参数','来源指纹','统计单位','取值类型'])head.append(node('th','',text));const thead=node('thead');thead.append(head);table.append(thead);const tbody=node('tbody');
  for(const issue of conflicts)for(const variant of issue.variants){const row=node('tr'),source=node('td','',variant.source.startsWith('unknown:')?'未记录':variant.source.slice(0,12));source.title=variant.source;const name=node('td','',issue.label);name.title=issue.parameterId;row.append(name,source,node('td','',variant.unit||'未记录（不推断）'),node('td','',variant.integer?'整数':'连续数值'));tbody.append(row);}table.append(tbody);scroll.append(table);details.append(scroll);article.append(details);
  if(conflicts.some(issue=>issue.variantCount>issue.variants.length))paragraph(article,'每个参数最多展示 12 种来源与单位组合；更多记录请按原分析组查看。统计仍包含完整范围。');
  steps(article,['先按原分析组查看；这会调整当前视图，原场景与归档保持不变。','若仍需合并统计，在源 XOSC 中核对参数声明、引用动作及单位；不同来源需逐一确认语义。','确认后在新的泛化配置中保存单位、边界和来源证据，再生成归档；历史记录保留，不直接改写单位或评估结论。']);
 }
 for(const issue of others){
  if(issue.code==='unit-aliases'){
   const article=card(body,'等价单位写法已统一','已自动处理','handled');paragraph(article,issue.message);paragraph(article,issue.aliases.map(item=>item.from+' → '+item.to).join('；'));continue;
  }
  if(issue.code==='invalid-values'){
   const article=card(body,'部分记录缺值或超出分析区间','已单独计数','review');paragraph(article,'共 '+issue.affectedIds.length+' 个场景受影响。不同批次可能未使用同一参数；这些值没有被强行放入边界分箱。');
   const detail=node('div','issue-value-list');for(const parameter of issue.parameters)paragraph(detail,parameter.label+'：缺失 / 无效 '+parameter.missing+'，区间外 '+parameter.outOfRange);article.append(detail);
   const actions=node('div','issue-actions');button(actions,'查看这些场景',()=>onRows(issue.affectedIds));if(issue.customRanges)button(actions,'恢复设定分析区间',onResetRanges);article.append(actions);
   steps(article,['先按原分析组确认该批次是否包含这些参数；可点击场景列表中的记录查看参数和追溯信息。','若是自定义分析区间过窄，可恢复设定区间；若历史参数值确实缺失或无效，核对源模板后生成新批次。','不会自动补值、截断取值或扩大范围来提高覆盖率。']);continue;
  }
  if(issue.code==='sparse-grid'){
   const article=card(body,'样本数少于联合网格数','可调整视图');paragraph(article,issue.message);const actions=node('div','issue-actions');button(actions,'用 3 箱查看',()=>onBins(3));article.append(actions);paragraph(article,'分箱调整仅作用于本页统计；原生成目标、覆盖分母和任务配置保持不变。');continue;
  }
  if(guides[issue.code]){const guide=guides[issue.code],article=card(body,guide.title,'按步骤核对','review');paragraph(article,issue.message);steps(article,guide.steps);if(issue.code==='dimension-limit')groupAction(article,analysis.groups,onGroup);continue;}
  const titles={'cross-group':'跨组统计的含义','feedback-frequency':'反馈搜索的频数限制','rectangular-grid':'联合网格的可行性限制'};
  const article=card(body,titles[issue.code]??'统计说明','说明');paragraph(article,issue.message);
 }
 if(libraryURL){const footer=node('div','issue-footer'),link=node('a','','打开模板场景列表 ↗');link.href=libraryURL;link.target='_blank';link.rel='noopener';footer.append(link,node('span','','待适配或评估未完成的记录，可在场景列表提交持久补算；补算不会补推旧记录缺失的单位或约束。'));body.append(footer);}
}
