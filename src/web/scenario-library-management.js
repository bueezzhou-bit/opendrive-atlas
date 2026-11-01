import {renameLibraryCategory,deleteLibraryCategory,deleteLibraryTemplate,restoreLibraryTemplate} from './scenario-library-storage.js';

const node=(tag,text,className)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;};
const formatDate=value=>Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('zh-CN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Shanghai'}).format(new Date(value)):'未记录';

export function setupLibraryManagement({getInventory,onChanged,isImporting}){
 const manage=document.createElement('dialog');manage.id='categoryManager';manage.className='library-management-dialog';manage.setAttribute('aria-labelledby','categoryManagerTitle');
 manage.innerHTML=`<div class="dialog-heading"><h2 id="categoryManagerTitle">管理模板大类</h2><button type="button" data-close aria-label="关闭" title="关闭" data-atlas-close>×</button></div><div class="management-body"><label>选择大类<select id="categoryManageSource"></select></label><form id="categoryRenameForm"><label>大类名称<input id="categoryManageName" maxlength="30" required></label><button type="submit">保存名称</button></form><div class="category-delete-group"><h3>删除大类</h3><label>将模板迁移到<select id="categoryManageTarget"></select></label><p id="categoryManageImpact" class="management-note"></p><button id="categoryDelete" type="button" class="danger">删除大类</button></div><p class="management-status" role="status"></p></div>`;
 const removed=document.createElement('dialog');removed.id='deletedTemplateManager';removed.className='library-management-dialog';removed.setAttribute('aria-labelledby','deletedTemplateTitle');
 removed.innerHTML=`<div class="dialog-heading"><h2 id="deletedTemplateTitle">已删除的模板</h2><button type="button" data-close aria-label="关闭" title="关闭" data-atlas-close>×</button></div><div class="management-body"><p class="management-note">模板源文件、描述及已归档测试场景均保留，可恢复到场景库。</p><div id="deletedTemplateList"></div><p class="management-status" role="status"></p></div>`;
 const deletion=document.createElement('dialog');deletion.id='templateDeleteDialog';deletion.className='library-management-dialog library-delete-dialog';deletion.setAttribute('aria-labelledby','templateDeleteTitle');
 deletion.innerHTML=`<div class="dialog-heading"><h2 id="templateDeleteTitle">删除场景模板</h2><button type="button" data-close aria-label="关闭" title="关闭" data-atlas-close>×</button></div><div class="management-body"><p id="templateDeleteName"></p><p id="templateDeleteImpact" class="management-note"></p><p class="management-status" role="status"></p></div><div class="management-actions"><button type="button" data-close>取消</button><button id="templateDeleteConfirm" type="button" class="danger">删除模板</button></div>`;
 document.body.append(manage,removed,deletion);
 const $=id=>document.getElementById(id),source=$('categoryManageSource'),target=$('categoryManageTarget'),name=$('categoryManageName');let busy=false,deleteId=null;
 function tell(dialog,text){dialog.querySelector('.management-status').textContent=text;}
 for(const dialog of [manage,removed,deletion]){for(const b of dialog.querySelectorAll('[data-close]'))b.onclick=()=>{if(!busy)dialog.close();};dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});}
 function assertAvailable(){if(isImporting())throw Error('正在导入场景，请完成后再管理模板。');}
 async function mutate(dialog,action,after){
  if(busy)return;busy=true;const controls=[...dialog.querySelectorAll('button,input,select')],disabled=controls.map(e=>e.disabled);controls.forEach(e=>e.disabled=true);tell(dialog,'正在保存…');
  let committed=false;
  try{assertAvailable();const result=await action();committed=true;await onChanged(result);tell(dialog,'已保存');after?.(result);}
  catch(error){tell(dialog,(committed?'更改已保存，但列表刷新失败：':'')+error.message);}
  finally{controls.forEach((e,i)=>{if(e.isConnected)e.disabled=disabled[i];});busy=false;update();}
 }
 function fillCategories(reset=false){
  const inventory=getInventory(),previous=source.value,active=inventory.groups;source.replaceChildren(...active.map(g=>new Option(g,g)));source.value=active.includes(previous)?previous:active.includes(inventory.selectedGroup)?inventory.selectedGroup:active[0]??'';
  if(reset||source.value!==previous)name.value=source.value;
  const destination=target.value;target.replaceChildren(...active.filter(g=>g!==source.value).map(g=>new Option(g,g)));if([...target.options].some(o=>o.value===destination))target.value=destination;
  const all=inventory.entries.filter(e=>e.group===source.value),deleted=all.filter(e=>Object.hasOwn(inventory.deleted,e.id)).length;
  $('categoryManageImpact').textContent=`共 ${all.length} 个模板${deleted?`（含 ${deleted} 个已删除模板）`:''}。删除后迁移到所选大类，模板和归档场景保留。`+(target.options.length?'':' 请先添加一个迁移目标大类。');
  $('categoryDelete').disabled=busy||!source.value||!target.value;$('categoryRenameForm').querySelector('button').disabled=busy||!source.value;
 }
 source.onchange=()=>{name.value=source.value;fillCategories();tell(manage,'');};
 $('categoryRenameForm').onsubmit=event=>{event.preventDefault();const oldName=source.value,newName=name.value.trim();mutate(manage,async()=>{await renameLibraryCategory(oldName,newName,getInventory().entries);return {group:newName};},()=>{fillCategories(true);tell(manage,'大类名称已更新。');});};
 $('categoryDelete').onclick=()=>{const oldName=source.value,destination=target.value;mutate(manage,async()=>{await deleteLibraryCategory(oldName,destination,getInventory().entries);return {group:destination};},()=>{fillCategories(true);tell(manage,'大类已删除，模板已迁移。');});};
 function fillDeleted(){
  const inventory=getInventory(),list=$('deletedTemplateList');list.replaceChildren();
  const entries=inventory.entries.filter(e=>Object.hasOwn(inventory.deleted,e.id));
  if(!entries.length)list.append(node('p','暂无已删除模板。','management-note'));
  for(const entry of entries){const row=node('div',undefined,'deleted-template-row'),info=node('div'),title=node('strong',entry.title),meta=node('small',entry.group+' · '+formatDate(inventory.deleted[entry.id].deletedAt)),restore=node('button','恢复');title.title=entry.title;info.append(title,meta);restore.type='button';restore.setAttribute('aria-label','恢复模板 '+entry.title);restore.onclick=()=>mutate(removed,async()=>{await restoreLibraryTemplate(entry.id);return {};},()=>{fillDeleted();tell(removed,'已恢复：'+entry.title);});row.append(info,restore);list.append(row);}
 }
 $('manageCategories').onclick=()=>{try{assertAvailable();fillCategories(true);tell(manage,'');manage.showModal();}catch(error){document.getElementById('message').textContent=error.message;}};
 $('deletedTemplates').onclick=()=>{fillDeleted();tell(removed,'');removed.showModal();};
 $('templateDeleteConfirm').onclick=()=>{const id=deleteId;mutate(deletion,async()=>{await deleteLibraryTemplate(id);return {};},()=>deletion.close());};
 function update(){const inventory=getInventory(),count=inventory.entries.filter(e=>Object.hasOwn(inventory.deleted,e.id)).length;$('deletedTemplates').textContent='已删除（'+count+'）';$('deletedTemplates').hidden=count===0;$('manageCategories').disabled=!inventory.groups.length||busy;if(manage.open&&!busy)fillCategories();if(removed.open&&!busy)fillDeleted();}
 return {update,deleteTemplate(entry){try{assertAvailable();if(busy)return;deleteId=entry.id;$('templateDeleteName').textContent=entry.title;const total=getInventory().counts.get(entry.id)?.total??0;$('templateDeleteImpact').textContent='从本机场景库移除，可在“已删除”中恢复。原始资源和模板内容保留。'+(total?`已有 ${total} 个归档测试场景继续保留，并在看板中显示为历史模板。`:'');tell(deletion,'');deletion.showModal();}catch(error){document.getElementById('message').textContent=error.message;}}};
}
