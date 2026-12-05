import {readLibraryInventory} from './scenario-library-data.js';
const base='/api/storage/deliveries';
const request=async (suffix='',input)=>{
 const response=await fetch(base+suffix,input===undefined?{cache:'no-store'}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)});
 const result=await response.json();if(!response.ok)throw Error(result.error??'交付服务未就绪');return result;
};
const button=document.getElementById('openDelivery'),dialog=document.createElement('dialog');dialog.className='scene-tag-dialog scenario-delivery-dialog';
dialog.innerHTML=`<header class="atlas-close-heading"><h2>版本化交付</h2><button type="button" data-close data-atlas-close aria-label="关闭" title="关闭">×</button></header>
<p role="status" data-status></p><label>基线交付 <select data-baseline><option value="">无基线</option></select></label> <label>登记旧版清单 <input type="file" accept=".json" data-import></label>
<p><label>模板搜索 <input type="search" data-search></label> <button type="button" data-all>勾选筛选结果</button> <button type="button" data-clear>清空范围</button> <output data-selected></output></p>
<div data-templates></div>
<p><label class="scenario-delivery-policy"><input type="checkbox" data-block> 验收有失败项时阻止交付</label></p>
<p><button type="button" data-preview>预览变更</button> <button type="button" data-submit disabled>提交后台导出</button></p>
<div data-delta></div><h3>后台交付任务</h3><button type="button" data-refresh>刷新进度</button><div data-jobs></div>`;
document.body.append(dialog);
const $=name=>dialog.querySelector(`[data-${name}]`),selected=new Set();let templates=[],preview=null,timer=null,busy=false;
const initialDelivery=new URLSearchParams(location.hash.slice(1)).get('delivery');let pendingFocus=initialDelivery;
const taskLink=job=>Object.assign(node('a','在任务中心查看 ↗'),{href:'/task-center.html?delivery='+encodeURIComponent(job.id),target:'_blank',rel:'noopener'});
const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
const acceptanceNames={passed:"通过",failed:"失败",insufficient:"证据不足"};
const names={added:'新增',replaced:'替换',retained:'保留',removed:'移出范围'},states={queued:'排队中',running:'导出中',completed:'已完成',failed:'失败',interrupted:'已中断'};
const matches=()=>templates.filter(t=>[t.title,t.id,t.group].join(' ').toLowerCase().includes($('search').value.trim().toLowerCase()));
function invalidate(){preview=null;$('submit').disabled=true;$('delta').replaceChildren();}
function scopes(){
 $('selected').textContent=`已选 ${selected.size} 个模板`;
 $('templates').replaceChildren(...matches().map(t=>{
  const label=node('label',''),input=document.createElement('input');input.type='checkbox';input.checked=selected.has(t.id);
  input.onchange=()=>{if(input.checked)selected.add(t.id);else selected.delete(t.id);invalidate();$('selected').textContent=`已选 ${selected.size} 个模板`;};
  label.append(input,document.createTextNode(t.title));const row=node('div','');row.append(label);return row;
 }));
}
async function jobs(){
 const {jobs}=await request(),old=$('baseline').value;
 $('baseline').replaceChildren(new Option('无基线',''),...jobs.filter(j=>j.state==='completed').map(j=>new Option(new Date(j.createdAt).toLocaleString()+' · '+j.total+' 例',j.id)));$('baseline').value=old;
 $('jobs').replaceChildren(...jobs.map(j=>{
  const row=node('p',`${new Date(j.createdAt).toLocaleString()} · ${states[j.state]} · ${j.completed}/${j.total} ${j.error??''} `);
  row.id='delivery-'+j.id;if(j.id===initialDelivery)row.className='scenario-delivery-selected';if(!j.baselineOnly)row.append(taskLink(j),document.createTextNode(' '));
  if(j.state==='completed'&&!j.baselineOnly){const link=node('a','下载交付包');link.href=base+'/'+j.id+'/download';row.append(link);}
  if(j.canResume??['failed','interrupted','running','queued'].includes(j.state)){const resume=node('button','断点续作');resume.onclick=()=>act(async()=>{await request('/'+j.id+'/resume',{});await jobs();});row.append(resume);}
  return row;
 }));
 if(pendingFocus){const row=document.getElementById('delivery-'+pendingFocus);row?.scrollIntoView({block:'nearest'});pendingFocus=null;}
}
async function act(work){if(busy)return;busy=true;$('status').textContent='正在处理…';try{await work();$('status').textContent='';}catch(error){$('status').textContent=error.message;}finally{busy=false;}}
button.onclick=()=>act(async()=>{
 if(!dialog.open)dialog.showModal();
 const {entries,management}=await readLibraryInventory();templates=entries.filter(t=>!Object.hasOwn(management.deletedTemplates,t.id));
 const template=new URLSearchParams(location.hash.slice(1)).get('template');if(template&&templates.some(t=>t.id===template)){selected.clear();selected.add(template);invalidate();}
 scopes();await jobs();clearInterval(timer);timer=setInterval(()=>{if(!busy)jobs().catch(()=>{});},2500);
});
dialog.addEventListener('close',()=>clearInterval(timer));$('close').onclick=()=>dialog.close();$('baseline').onchange=$('block').onchange=invalidate;$('search').oninput=scopes;
$('all').onclick=()=>{for(const t of matches())selected.add(t.id);invalidate();scopes();};$('clear').onclick=()=>{selected.clear();invalidate();scopes();};
$('refresh').onclick=()=>act(jobs);
$('import').onchange=()=>act(async()=>{
 const [file]=$('import').files;$('import').value='';if(!file)return;
 if(file.size>128*1024*1024)throw Error('基线清单文件超过 128 MiB');
 const manifest=JSON.parse(await file.text());
 const items=(manifest.items??manifest.scenes??[]).filter(r=>r.active!==false).map(r=>({id:r.id,templateId:r.templateId,templateTitle:r.templateTitle??r.template,title:r.title??r.label,version:r.version,contextVersion:r.contextVersion,archiveVersion:r.archiveVersion}));
 const baseline=await request('/baseline',{items});await jobs();$('baseline').value=baseline.id;invalidate();
});
$('preview').onclick=()=>act(async()=>{
 invalidate();const input={templateIds:[...selected],baselineId:$('baseline').value||null,blockFailed:$('block').checked};const data=await request('/preview',input);
 if(input.blockFailed!==$('block').checked||input.baselineId!==($('baseline').value||null)||JSON.stringify(input.templateIds)!==JSON.stringify([...selected]))throw Error('选择已变化，请重新预览');
 preview={...input,token:data.token};
 const delta=$('delta');delta.append(node('p',Object.entries(data.counts).map(([key,n])=>`${names[key]} ${n}`).join(' · ')+` · 未纳入 ${data.excluded}`));
 if(data.acceptance)delta.append(node('p',Object.entries(data.acceptance).map(([key,n])=>`验收${acceptanceNames[key]} ${n}`).join(' · ')));
 for(const [change,label] of Object.entries(names)){
  const entries=change==='removed'?data.removed:data.items.filter(item=>item.change===change);if(!entries.length)continue;
  const section=node('details','');section.append(node('summary',`${label} ${entries.length} 例`));
  section.ontoggle=()=>{
   if(!section.open||section.children.length>1)return;
   const list=node('div',''),more=node('button','显示更多');list.style.cssText='max-height:18rem;overflow:auto';more.type='button';
   let cursor=0;
   more.onclick=()=>{
    for(const item of entries.slice(cursor,cursor+50)){
     const title=`${item.templateTitle} / ${item.title} · ${item.id}${item.replaces?.length?' → 替换 '+item.replaces.join('、'):''}`;
     if(!item.evidence){list.append(node('p',title));continue;}
     const detail=node('details',''),evidence=item.evidence;
     detail.append(node('summary',`${acceptanceNames[evidence.status]} · ${title}`));
     detail.ontoggle=()=>{if(!detail.open||detail.children.length>1)return;
      detail.append(node('p',`规则版本 ${evidence.rules.join(' / ')}${evidence.fingerprint?' · '+evidence.fingerprint:''}`));
      const checks=node('ul','');
      for(const check of evidence.checks)checks.append(node('li',`${acceptanceNames[check.status]} · ${check.message}${Number.isFinite(check.time)?' · '+check.time+' 秒':''}`));
      detail.append(checks);
     };
     list.append(detail);
    }
    cursor+=50;more.hidden=cursor>=entries.length;
   };
   more.onclick();section.append(list,more);
  };
  delta.append(section);
 }
 $('submit').disabled=!data.items.length||Boolean(input.blockFailed&&data.acceptance?.failed);
 if(input.blockFailed&&data.acceptance?.failed)delta.append(node('p','当前验收策略禁止交付，请处理失败项后重新预览。'));
});
$('submit').onclick=()=>act(async()=>{if(!preview)return;const job=await request('',preview);invalidate();await jobs();$('delta').append(node('p',`交付任务已提交 · ${job.total} 例。关闭页面后仍会继续执行。 `),taskLink(job));});
if(initialDelivery)button.click();
