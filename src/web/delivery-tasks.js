import {projectRequest} from './viewer-project-ui.js';

const base='/api/storage/deliveries';
export const deliveryPhase=job=>({prepare:'准备输入',package:'打包场景',assemble:'汇总交付包',completed:'完成'})[job.phase]??'旧版本未记录';
export async function listDeliveryTasks(){
 const {jobs}=await projectRequest(base);
 return jobs.filter(job=>!job.baselineOnly).map(job=>({...job,type:'delivery',templateTitle:'版本化交付',status:job.state}));
}
export const readDeliveryTask=id=>projectRequest(base+'/'+encodeURIComponent(id));

export function mountDeliveryTasks({node,button,link,time,names,open,refresh}){
 function actions(job){
  const host=node('div',undefined,'task-actions');
  if(job.canResume??['failed','interrupted'].includes(job.state))host.append(button('断点续作',async()=>{await projectRequest(base+'/'+encodeURIComponent(job.id)+'/resume',{});await refresh();}));
  if(job.state==='completed'&&!job.baselineOnly)host.append(link('下载交付包',base+'/'+encodeURIComponent(job.id)+'/download'));
  host.append(link('交付入口 ↗','/scenario-library-dashboard.html#delivery='+encodeURIComponent(job.id)));
  return host;
 }
 function metadata(values){
  const list=node('dl',undefined,'task-meta');
  for(const [title,value] of values)list.append(node('dt',title),node('dd',value));
  return list;
 }
 return {card(job,selected){
  const card=node('article',undefined,'task-card');card.dataset.jobId=job.id;card.dataset.state=job.state;card.setAttribute('aria-current',String(selected));
  const heading=node('div',undefined,'task-card-heading');heading.append(node('h2','版本化交付'),node('span',names[job.state]??job.state,'task-state'));
  const progress=node('progress');progress.max=Math.max(1,job.total);progress.value=job.completed;progress.setAttribute('aria-label',`已打包 ${job.completed} / ${job.total} 例`);
  const identity=node('p',`${job.id.slice(0,8)} · ${job.inputToken?'输入 '+job.inputToken.slice(0,8):'输入未记录'}`,'task-subtitle');
  if(job.inputToken)identity.title='输入快照 '+job.inputToken;
  card.append(heading,identity,progress,node('p',`${deliveryPhase(job)} · 已打包 ${job.completed} / ${job.total} 例`,'task-progress-label'),
   metadata([['创建时间',time(job.createdAt)],['最近活动',time(job.updatedAt)]]));
  if(job.error)card.append(node('p',job.error,'task-error'));
  const tools=actions(job);tools.prepend(button('查看明细',()=>open(job.id)));card.append(tools);return card;
 },detail(host,job){
  const counts=job.counts??{},evidence=job.acceptance;
  const values=[['交付编号',job.id],['输入快照',job.inputToken??'旧版本未记录'],['基线版本',job.baselineId??'无基线'],
   ['模板范围',job.templateIds?.join('、')??'旧版本未记录'],['当前阶段',deliveryPhase(job)],['检查点',`${job.completed} / ${job.total} 例`]];
  if(Number.isInteger(counts.added))values.push(['交付变化',`新增 ${counts.added} · 替换 ${counts.replaced} · 保留 ${counts.retained} · 移出 ${counts.removed}`]);
  if(evidence)values.push(['逐例验收',`通过 ${evidence.passed} · 失败 ${evidence.failed} · 证据不足 ${evidence.insufficient}`]);
  if(job.sha256)values.push(['交付包 SHA-256',job.sha256]);
  host.replaceChildren(metadata(values));
  if(job.error)host.append(node('p',job.error,'task-error'));
  host.append(actions(job));
 }};
}
