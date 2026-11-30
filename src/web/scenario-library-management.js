import {BUILT_IN_LIBRARY_CATEGORIES,renameLibraryCategory,deleteLibraryCategory,deleteLibraryTemplate,restoreLibraryTemplate} from './scenario-library-storage.js';
import {libraryCategorySection,libraryCategoryScope,libraryCategoryMatches} from '/domain/scenario-library-categories.js';

const node=(tag,text,className)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;};
const formatDate=value=>Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('zh-CN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Shanghai'}).format(new Date(value)):'未记录';

export function setupLibraryManagement({getInventory,onChanged,isImporting}){
 const manage=document.createElement('dialog');manage.id='categoryManager';manage.className='library-management-dialog';manage.setAttribute('aria-labelledby','categoryManagerTitle');
 manage.innerHTML=`<div class="dialog-heading"><h2 id="categoryManagerTitle">管理模板分类</h2><button type="button" data-close aria-label="关闭" title="关闭" data-atlas-close>×</button></div><div class="management-body"><label>模板分类<select id="categoryManageSection"><option value="custom">自定义</option><option value="functional">功能场景</option><option value="rules">道路通行规定场景</option></select></label><label id="categorySubjectLabel" hidden>适用对象<select id="categoryManageSubject"><option value="motor">机动车</option><option value="delivery">无人配送车</option></select></label><label id="categoryParentLabel" hidden>大类<select id="categoryManageParent"></select></label><label>子类<select id="categoryManageSource"></select></label><p id="categoryManagePath" class="management-note"></p><form id="categoryRenameForm"><label>所选分类名称<input id="categoryManageName" maxlength="30" required></label><button type="submit">保存名称</button></form><div class="category-delete-group"><h3>删除所选分类</h3><label>将模板迁移到同级分类<select id="categoryManageTarget"></select></label><p id="categoryManageImpact" class="management-note"></p><button id="categoryDelete" type="button" class="danger">删除所选分类</button></div><p class="management-status" role="status"></p></div>`;
 const removed=document.createElement('dialog');removed.id='deletedTemplateManager';removed.className='library-management-dialog';removed.setAttribute('aria-labelledby','deletedTemplateTitle');
 removed.innerHTML=`<div class="dialog-heading"><h2 id="deletedTemplateTitle">已删除的模板</h2><button type="button" data-close aria-label="关闭" title="关闭" data-atlas-close>×</button></div><div class="management-body"><p class="management-note">模板源文件、描述及已归档测试场景均保留，可恢复到场景库。</p><div id="deletedTemplateList"></div><p class="management-status" role="status"></p></div>`;
 const deletion=document.createElement('dialog');deletion.id='templateDeleteDialog';deletion.className='library-management-dialog library-delete-dialog';deletion.setAttribute('aria-labelledby','templateDeleteTitle');
 deletion.innerHTML=`<div class="dialog-heading"><h2 id="templateDeleteTitle">删除场景模板</h2><button type="button" data-close aria-label="关闭" title="关闭" data-atlas-close>×</button></div><div class="management-body"><p id="templateDeleteName"></p><p id="templateDeleteImpact" class="management-note"></p><p class="management-status" role="status"></p></div><div class="management-actions"><button type="button" data-close>取消</button><button id="templateDeleteConfirm" type="button" class="danger">删除模板</button></div>`;
 document.body.append(manage,removed,deletion);
 const $=id=>document.getElementById(id),source=$('categoryManageSource'),target=$('categoryManageTarget'),name=$('categoryManageName'),section=$('categoryManageSection'),subject=$('categoryManageSubject'),parent=$('categoryManageParent');let busy=false,deleteId=null,catalog=[],pendingCategory=null;
 const unique=values=>[...new Set(values.filter(Boolean))];
 const currentName=()=>section.value==='rules'&&!source.value?parent.value:source.value;
 const scope=()=>libraryCategoryScope({section:section.value,subject:subject.value,field:source.value?'ruleSubcategory':'ruleCategory',parent:parent.value,unitIds:catalog.filter(u=>u.category===parent.value).map(u=>u.id)});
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
  const inventory=getInventory(),previous=currentName(),oldSource=source.value,entries=inventory.entries.filter(e=>libraryCategorySection(e)===section.value);
  $('categorySubjectLabel').hidden=section.value!=='rules';$('categoryParentLabel').hidden=section.value==='custom';
  const fill=(select,values,preferred)=>{const before=select.value;select.replaceChildren(...values.map(g=>new Option(g,g)));select.value=values.includes(before)?before:values.includes(preferred)?preferred:values[0]??'';};
  if(section.value==='rules')fill(parent,unique(entries.filter(e=>e.ruleSubject===subject.value).map(e=>e.ruleCategory)));
  if(section.value==='functional')fill(parent,unique(catalog.map(u=>u.category)));
  const pending=pendingCategory?.context.section===section.value&&(!pendingCategory.context.subject||pendingCategory.context.subject===subject.value)?pendingCategory:null;
  if(pending?.context.field==='ruleCategory'&&[...parent.options].some(o=>o.value===pending.value))parent.value=pending.value;
  let active;
  if(section.value==='custom')active=inventory.groups.filter(g=>BUILT_IN_LIBRARY_CATEGORIES.includes(g)||entries.some(e=>e.group===g)||!inventory.entries.some(e=>e.group===g));
  else if(section.value==='functional')active=unique(entries.filter(e=>libraryCategoryMatches(e,scope())).map(e=>e.group));
  else active=unique(entries.filter(e=>e.ruleSubject===subject.value&&e.ruleCategory===parent.value).map(e=>e.ruleSubcategory));
  if(section.value==='rules'){
   source.replaceChildren(new Option('管理当前大类：'+(parent.value||'暂无大类'),''),...active.map(g=>new Option(g,g)));
   const preferred=pending?(pending.context.field==='ruleCategory'?'':pending.value):oldSource;source.value=active.includes(preferred)?preferred:'';
  }else fill(source,active,inventory.selectedGroup);
  if(pending&&section.value!=='rules'&&active.includes(pending.value))source.value=pending.value;
  const selected=currentName(),currentScope=scope();
  if(pending&&selected===pending.value)pendingCategory=null;
  if(reset||selected!==previous)name.value=selected;
  if(section.value==='rules'&&!source.value)active=unique(entries.filter(e=>e.ruleSubject===subject.value).map(e=>e.ruleCategory));
  const destination=target.value;target.replaceChildren(...active.filter(g=>g!==selected).map(g=>new Option(g,g)));if([...target.options].some(o=>o.value===destination))target.value=destination;
  const all=inventory.entries.filter(e=>libraryCategoryMatches(e,currentScope)&&e[currentScope.field]===selected),deleted=all.filter(e=>Object.hasOwn(inventory.deleted,e.id)).length;
  $('categoryManagePath').textContent=[section.selectedOptions[0].textContent,...(section.value==='rules'?[subject.selectedOptions[0].textContent]:[]),...(section.value!=='custom'?[parent.value]:[]),...(source.value?[source.value]:[])].filter(Boolean).join(' › ');
  $('categoryManageImpact').textContent=selected?`共 ${all.length} 个模板${deleted?`（含 ${deleted} 个已删除模板）`:''}。仅迁移当前分支；模板、测试项依据和归档场景保留。`+(target.options.length?'':' 暂无同级迁移目标。'):'当前分支暂无模板子类。';
  $('categoryDelete').disabled=busy||!selected||!target.value;$('categoryRenameForm').querySelector('button').disabled=name.disabled=busy||!selected;
 }
 source.onchange=()=>{pendingCategory=null;name.value=currentName();fillCategories();tell(manage,'');};
 for(const control of [section,subject,parent])control.onchange=()=>{pendingCategory=null;source.replaceChildren();if(control!==parent)parent.replaceChildren();fillCategories(true);tell(manage,'');};
 const selection=value=>section.value==='custom'?{group:value}:{categorySelection:section.value==='rules'?{section:'rules',subject:subject.value,group:source.value?parent.value:value,subgroup:source.value?value:''}:{section:'functional',branch:parent.value,group:value}};
 // Database notifications can supersede the explicit reload; retain the desired path until its options arrive.
 function selectSaved(value,context){pendingCategory={value,context};fillCategories(true);}
 $('categoryRenameForm').onsubmit=event=>{event.preventDefault();const oldName=currentName(),newName=name.value.trim(),context=scope();mutate(manage,async()=>{await renameLibraryCategory(oldName,newName,getInventory().entries,context);return selection(newName);},()=>{selectSaved(newName,context);tell(manage,'分类名称已更新。');});};
 $('categoryDelete').onclick=()=>{const oldName=currentName(),destination=target.value,context=scope();mutate(manage,async()=>{await deleteLibraryCategory(oldName,destination,getInventory().entries,context);return selection(destination);},()=>{selectSaved(destination,context);tell(manage,'分类已删除，模板已迁移到同级分类。');});};
 function fillDeleted(){
  const inventory=getInventory(),list=$('deletedTemplateList');list.replaceChildren();
  const entries=inventory.entries.filter(e=>Object.hasOwn(inventory.deleted,e.id));
  if(!entries.length)list.append(node('p','暂无已删除模板。','management-note'));
  for(const entry of entries){const row=node('div',undefined,'deleted-template-row'),info=node('div'),title=node('strong',entry.title),meta=node('small',entry.group+' · '+formatDate(inventory.deleted[entry.id].deletedAt)),restore=node('button','恢复');title.title=entry.title;info.append(title,meta);restore.type='button';restore.setAttribute('aria-label','恢复模板 '+entry.title);restore.onclick=()=>mutate(removed,async()=>{await restoreLibraryTemplate(entry.id);return {};},()=>{fillDeleted();tell(removed,'已恢复：'+entry.title);});row.append(info,restore);list.append(row);}
 }
 $('manageCategories').onclick=()=>{try{assertAvailable();const selected=getInventory().categorySelection;if(selected?.section){section.value=selected.section;if(selected.subject)subject.value=selected.subject;parent.replaceChildren();source.replaceChildren();fillCategories(true);if(selected.section==='rules'&&selected.group)parent.value=selected.group;else if(selected.section==='functional'&&selected.branch)parent.value=selected.branch;fillCategories(true);source.value=selected.subgroup||selected.section!=='rules'&&selected.group||'';}fillCategories(true);tell(manage,'');manage.showModal();}catch(error){document.getElementById('message').textContent=error.message;}};
 fetch('/api/storage/functional-catalogue').then(r=>{if(!r.ok)throw Error('功能目录读取失败');return r.json();}).then(data=>{catalog=data.functional.units;if(manage.open)fillCategories();}).catch(()=>{});
 $('deletedTemplates').onclick=()=>{fillDeleted();tell(removed,'');removed.showModal();};
 $('templateDeleteConfirm').onclick=()=>{const id=deleteId;mutate(deletion,async()=>{await deleteLibraryTemplate(id);return {};},()=>deletion.close());};
 function update(){const inventory=getInventory(),count=inventory.entries.filter(e=>Object.hasOwn(inventory.deleted,e.id)).length;$('deletedTemplates').textContent='已删除（'+count+'）';$('deletedTemplates').hidden=count===0;$('manageCategories').disabled=!inventory.groups.length||busy;if(manage.open&&!busy)fillCategories();if(removed.open&&!busy)fillDeleted();}
 return {update,deleteTemplate(entry){try{assertAvailable();if(busy)return;deleteId=entry.id;$('templateDeleteName').textContent=entry.title;const total=getInventory().counts.get(entry.id)?.total??0;$('templateDeleteImpact').textContent='从本机场景库移除，可在“已删除”中恢复。原始资源和模板内容保留。'+(total?`已有 ${total} 个归档测试场景继续保留，并在看板中显示为历史模板。`:'');tell(deletion,'');deletion.showModal();}catch(error){document.getElementById('message').textContent=error.message;}}};
}
