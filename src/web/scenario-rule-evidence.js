import {libraryURL} from './scenario-library-data.js';

let cataloguePromise;
async function catalogue(){
 if(!cataloguePromise)cataloguePromise=fetch(libraryURL('road-rules/reference-catalogue.json'),{cache:'no-cache'}).then(async r=>{if(!r.ok)throw Error('参考资料索引读取失败');return r.json();}).catch(error=>{cataloguePromise=null;throw error;});
 return cataloguePromise;
}
function node(tag,text,className){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;}
function field(host,label,value){if(!value)return;const row=node('p');row.append(node('strong',label+'：'),document.createTextNode(value));host.append(row);}
function officialLink(url){
 const value=new URL(url);
 if(value.protocol!=='https:'||!['jtgl.beijing.gov.cn','xzfg.moj.gov.cn'].includes(value.hostname))throw Error('法规来源地址未经许可');
 const a=node('a','查看官方原文 ↗');a.href=value.href;a.target='_blank';a.rel='noopener';return a;
}
export function mountRuleEvidence(host,entry,{signal}={}){
 if(!entry.ruleEvidence)return;
 const panel=node('section',undefined,'rule-evidence'),status=node('p','正在读取测试项依据…');
 panel.append(node('h3','测试项与法规依据'),status);host.append(panel);
 Promise.all([fetch(libraryURL(entry.ruleEvidence),{signal,cache:'no-cache'}).then(async r=>{if(!r.ok)throw Error('测试项依据读取失败');return r.json();}),catalogue()]).then(([item,data])=>{
  if(signal?.aborted||!panel.isConnected)return;
  const execution=item.packageAudit?.executionReview,validated=execution?.acceptance==='selected-case-validated';
  status.textContent=item.legalStatus==='article-linked'?(validated?'法条原文已关联 · 所选参考子情况执行与可视化核对通过':'法条原文已关联 · 模板设施与行为仍待语义验收'):'试点适用城市、发布机构和文件版本待确认';
  status.className=item.legalStatus==='article-linked'?'rule-evidence-note':'warning';
  field(panel,'测试项',item.id);field(panel,'分类',[item.subject==='motor'?'机动车':'无人配送车',item.category,item.subcategory].join(' / '));
  field(panel,'条款定位',item.clauseHint);
  field(panel,'适用范围处理',item.scopeDecision);
  const tags=node('div',undefined,'rule-required-tags');for(const tag of item.requiredTags)tags.append(node('span',tag,'chip'));
  panel.append(node('p','测试要求标签（不表示执行文件已全部实现）','rule-evidence-note'),tags);
  if(item.correction)field(panel,'措辞修订',item.correction);
  if(execution){
   const detail=node('details'),content=node('div',undefined,'rule-source-content');
   detail.append(node('summary',validated?'运行条件与所选子情况验收':execution.semanticPending?'工程候选运行检查 · 口径待确认':'原生执行已通过，等待可视化核对'));
   field(content,'已验收子情况',execution.selectedCase);
   field(content,'验收边界','模板输入和预编排参考动作；未接入被测系统，不代表法规符合性通过。');
   for(const limitation of execution.limitations)content.append(node('p',limitation,'warning'));
   for(const assumption of execution.assumptions)field(content,'工程假设',assumption);
   for(const pending of execution.pendingConfirmations??[])field(content,'待确认',pending);
   if(execution.interfaceUnverified)content.append(node('p','本地状态与事件已记录和回放，真实车辆接口未验证。','warning'));
   for(const state of execution.ruleInputs?.definitions??[])field(content,'XOSC 字段',state.name+' = '+state.initialValue);
   for(const change of execution.ruleInputs?.changes??[])field(content,'XOSC 状态变更',change.name+' → '+change.value+'（'+(change.time===null?'按场景条件':change.time+' s')+'）');
   detail.append(content);panel.append(detail);
  }
  if(item.packageAudit?.findings.length){
   const audit=node('details',undefined,'rule-audit-findings'),list=node('ul');audit.open=true;
   audit.append(node('summary','执行文件对照缺口 · '+item.packageAudit.findings.length));
   for(const finding of item.packageAudit.findings)list.append(node('li',finding.message));audit.append(list);panel.append(audit);
  }
  for(const id of item.lawIds){
   const article=data.articles.find(a=>a.id===id);if(!article)throw Error('缺少对应法规原文：'+id);
   const detail=node('details'),content=node('div',undefined,'rule-source-content');
   detail.append(node('summary',article.title+' · '+article.article));
   field(content,'版本',article.version);content.append(node('p',article.text,'rule-law-text'),officialLink(article.url));detail.append(content);panel.append(detail);
  }
  for(const [source,matches]of Object.entries(item.references)){
   const sourceInfo=data.sources.find(s=>s.id===source),references=node('details');references.append(node('summary',(source==='book-1'?'中国汽研场景参考':'X6 无人配送车参考')+' · '+matches.length+' 条相关记录'));
   references.append(node('p','按条号、主题检索的相关参考，并非等同用例。步骤与阈值属于参考测试设计，不能冒充法条规定。','rule-evidence-note'));
   if(!matches.length)references.append(node('p','未找到可靠的相关记录；保留原测试项，不强行配对。'));
   for(const match of matches){
    const record=data.references.find(r=>r.key===match.key);if(!record)throw Error('缺少参考表原行');
    const detail=node('details'),content=node('div',undefined,'rule-source-content');detail.append(node('summary',record.title+' · '+record.sourceId));
    field(content,'原表位置',sourceInfo.name+' / '+record.sheet+' / 第 '+record.row+' 行');
    field(content,'描述',record.description);field(content,'六层要素',record.layers?.filter(Boolean).join('\n'));
    field(content,'主车速度',record.egoSpeed);field(content,'测试步骤',record.steps);field(content,'参考判定',record.criteria);
    field(content,'原表修订备注',record.amendment);field(content,'适用范围',record.applicability);
    field(content,'原表核对提醒',record.sourceWarning);
    field(content,'用户确认解释',record.sourceClarification);
    detail.append(content);references.append(detail);
   }
   panel.append(references);
  }
  const review=node('details'),list=node('ul');review.append(node('summary','实现边界与待确认事项'));
  for(const itemText of item.confirmationItems)list.append(node('li',itemText));review.append(list);panel.append(review);
 }).catch(error=>{if(!signal?.aborted)status.textContent='依据读取失败：'+error.message;});
}
