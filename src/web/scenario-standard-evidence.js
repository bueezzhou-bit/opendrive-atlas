import {libraryURL} from './scenario-library-data.js';
const node=(tag,text,className)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(className)e.className=className;return e;};
function details(host,label){const panel=node('details');panel.append(node('summary',label));const content=node('div',undefined,'standard-source-content');panel.append(content);host.append(panel);return content;}
function table(host,headers,rows){const element=node('table'),head=node('tr');for(const h of headers)head.append(node('th',h));element.append(head);for(const row of rows){const tr=node('tr');for(const value of row)tr.append(node('td',value??''));element.append(tr);}host.append(element);}
export function mountStandardEvidence(host,entry,{signal}={}){
 if(entry.referenceSources){
  const evidence=node('section',undefined,'rule-evidence');evidence.append(node('h3','参考来源与工程边界'));
  for(const item of entry.referenceSources){const p=node('p',item.name+' · '+item.scope);if(item.url&&/^https:\/\//.test(item.url)){const a=node('a','查看公开资料 ↗');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';p.append(' ',a);}evidence.append(p);}
  host.append(evidence);
 }
 if(!entry.standardEvidence)return;
 const panel=node('section',undefined,'rule-evidence standard-evidence'),status=node('p','正在读取送审稿场景定义…');panel.append(node('h3','场景定义、参数域与来源核对'),status);host.append(panel);
 fetch(libraryURL(entry.standardEvidence),{signal,cache:'no-cache'}).then(async response=>{if(!response.ok)throw Error('场景定义读取失败');return response.json();}).then(spec=>{
  if(signal?.aborted||!panel.isConnected)return;
  status.textContent=spec.source.name+' · '+spec.clause+' · '+spec.id+'（送审稿，非已发布标准）';
  panel.append(node('p','正文参数优先；附录冲突不自动派发。参考执行和被测系统功能验收分开记录。','rule-evidence-note'));
  const source=details(panel,'来源与原始场景示意');source.append(node('p','来源 SHA-256：'+spec.source.sha256),node('p','源文档段落/表格块：'+spec.sourceBlocks.join('–')));
  for(const file of spec.sourceImages){const image=node('img');image.src=libraryURL('functional-standards/'+file);image.alt=spec.title+' · 附件原图';image.loading='lazy';source.append(image);}
  const parameters=details(panel,'正文参数域 · '+spec.parameters.length+' 项');
  parameters.classList.add('standard-parameters');
  table(parameters,['参数','正文取值（保留原文）','单位','基准取值 / 绑定'],spec.parameters.map(p=>{const bound=spec.execution.parameters.find(e=>e.id===p.id);return [p.name,p.raw,p.unit??'原文未指定',String(bound?.selected??'待配置')+'\n'+(bound?.bindingScope==='trajectory-timing'?bound.binding+' · 轨迹时标':'定义已保留；变更后需重新搭建')];}));
  const requirements=details(panel,'结束条件与分级通过要求（来源原文）');for(const s of [...spec.termination,...spec.requirements])requirements.append(node('p',s));
  const baseline=details(panel,'已校验参考组合与实现边界');baseline.append(node('p','地图来源：'+spec.execution.source.file),node('p','主车初始速度：'+spec.execution.egoSpeedKmh+' km/h；原生观测窗口：'+spec.execution.duration+' s'));
  for(const message of [...spec.execution.assumptions,...spec.execution.limitations])baseline.append(node('p',message));
  const appendix=details(panel,'附录参考组合 · '+spec.appendixTables.reduce((n,t)=>n+t.rows.length-1,0)+' 行（原分类不作为自动评估结论）');for(const t of spec.appendixTables)table(appendix,t.rows[0],t.rows.slice(1));
  const pending=details(panel,'参数冲突与待确认事项 · '+spec.pending.length);
  if(!spec.pending.length)pending.append(node('p','未发现本轮规则能够确定的数值越界；这不等于原稿没有其他问题。'));
  for(const p of spec.pending)pending.append(node('p',p.message??(p.code==='appendix-outside-main-range'?'附录第 '+p.row+' 行：'+p.name+' = '+p.value+'，超出正文 '+p.mainRange.join('～'):'附录表格结构需核对：'+JSON.stringify(p)),'warning'));
  if(spec.comments.length){const comments=details(panel,'相关批注 · '+spec.comments.length+' 条（未作为定稿要求）');for(const c of spec.comments)comments.append(node('p',c.text||'空批注'));}
 }).catch(error=>{if(!signal?.aborted)status.textContent=error.message;});
}
