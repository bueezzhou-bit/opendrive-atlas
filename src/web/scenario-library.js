import {mountTemplateTagDetails,keyTagGroups} from './scenario-labels.js';
import {mountUnitStandardEvidence} from './scenario-unit-standard-evidence.js';
import {mountRuleReferences} from './scenario-rule-presentation.js';
import {drawRuleDefinition,mountRuleDefinitions} from './scenario-rule-definitions.js';
import {mountLibraryTree} from './scenario-library-tree.js';
import {mountRuleEvidence} from './scenario-rule-evidence.js';
import {mountStandardEvidence} from './scenario-standard-evidence.js';
import {setupLibraryManagement} from './scenario-library-management.js';
import {readLibraryInventory,filterLibrary,libraryPage} from './scenario-library-data.js';
import {BUILT_IN_LIBRARY_CATEGORIES,addLibraryCategory,saveLibraryMetadata,libraryMetadataExpectation} from './scenario-library-storage.js';
import {libraryPreviewData,renderLibraryPreview,loadLibraryReplay} from './scenario-library-preview.js';
import {setupLibraryAdd} from './scenario-library-add.js';
import {readTemplateCounts,migrateCachedScenarioCounts} from './scenario-template-counts.js';
import {libraryAvailability} from './scenario-library-availability.js';
import {summarizeScenarioAssets} from '/domain/scenario-asset-summary.js';
const $=id=>document.getElementById(id),token=new URLSearchParams(location.hash.slice(1)).get('session');
const builtInGroups=BUILT_IN_LIBRARY_CATEGORIES,facetLabels={road:'道路环境',participants:'参与者',ego:'主车行为',target:'目标行为',other:'其他要素'};
let filteredCount=0;
let allEntries=[],management={categories:[],hiddenCategories:[],deletedTemplates:{}},entries=[],groups=[],selected=null,group='',page=1,detailEntry=null,importing=false,detailVersion=0,replayAbort=null,animation=null,reloadVersion=0,assetCounts=new Map(),countsPending=false,countsMigration=null,countsError='';
function node(tag,text,className){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;}
const tree=mountLibraryTree($('categories'),{onChange:name=>{group=name;page=1;render();manager.update();}});
const manager=setupLibraryManagement({getInventory:()=>({entries:allEntries,groups,deleted:management.deletedTemplates,selectedGroup:group,categorySelection:tree.selection(),counts:assetCounts}),isImporting:()=>importing,onChanged:async change=>{if(change.categorySelection)tree.select(change.categorySelection);else if(change.group!==undefined)group=change.group;await reload();}});
function choose(entry){selected=entry;$('selection').textContent=entry.title;$('import').disabled=!entry.importable||importing;document.querySelectorAll('.card').forEach(e=>e.classList.toggle('selected',e.dataset.id===entry.id));}
async function draw(canvas,entry){if(!entry)return;if(entry.templateType==='definition'){drawRuleDefinition(canvas);return;}try{const data=await libraryPreviewData(entry);if(canvas.isConnected)renderLibraryPreview(canvas,data);if(!(data.preview?.shapes?.length||data.preview?.points?.length||data.run?.frames?.length))entry.previewIssue='源数据中没有可显示的道路或参与者示意';}catch(error){entry.previewIssue='示意读取失败：'+error.message;canvas.dataset.ready='true';}if(entry.previewIssue&&canvas.isConnected){const state=canvas.closest('.card')?.querySelector('.card-bottom>span'),availability=libraryAvailability(entry);if(state){state.textContent=availability.label;state.title=availability.detail;state.classList.add('warning');}}}
const observer=new IntersectionObserver(items=>{for(const item of items)if(item.isIntersecting){observer.unobserve(item.target);draw(item.target,entries.find(e=>e.id===item.target.dataset.id));}},{rootMargin:'100px'});
function render(){
 $('cardScroll').scrollTop=0;
 const filtered=filterLibrary(entries.filter(tree.match),{query:$('search').value,tag:$('tagSearch').value,status:$('status').value}),view=libraryPage(filtered,page,48);page=view.page;observer.disconnect();$('cards').replaceChildren();
 filteredCount=filtered.length;delete $('count').dataset.listState;updateCountLabel();$('page').textContent=`${view.page} / ${view.pages}`;$('previous').disabled=page===1;$('next').disabled=page===view.pages;$('pagination').hidden=view.pages===1;
 const pendingRules=tree.ruleItems($('search').value);
 if(!view.rows.length&&!pendingRules.length)$('cards').append(node('p','没有匹配的模板，请调整搜索或标签。','empty atlas-list-empty'));
 if(pendingRules.length){
  const panel=node('section',undefined,'rule-outline'),list=node('ol');
  panel.append(node('h2','大纲测试项 · '+pendingRules.length+' 项待校验'),node('p','条目来自用户提供的测试大纲。完成场景文件和可视化校验后才计入模板。'));
  for(const item of pendingRules){
   const row=node('li'),definition=node('details');
   definition.append(node('summary','条文释义'),node('p',item.explanation??item.reference+' · 第 '+item.page+' 页'));
   row.append(node('strong',item.title),node('small',item.id+' · '+item.category+' · 待生成并校验模板'),definition);list.append(row);
  }
  panel.append(list);$('cards').append(panel);
 }
 for(const entry of view.rows){
  const card=node('article',undefined,'card'+(entry.id===selected?.id?' selected':''));card.dataset.id=entry.id;card.setAttribute('aria-label',entry.title);
  const thumbnail=node('button',undefined,'thumbnail');thumbnail.type='button';thumbnail.setAttribute('aria-label','选择 '+entry.title);thumbnail.onclick=()=>choose(entry);const canvas=node('canvas');canvas.dataset.id=entry.id;canvas.setAttribute('aria-label','场景地图、参与者与行为示意');const caption=node('span',entry.title);caption.title=entry.title;thumbnail.append(canvas,caption);
  const body=node('div',undefined,'card-body'),description=node('p',entry.standardDescription??entry.description,'description');description.title=(entry.standardDescription??entry.description)+(entry.standardDescription?"\n原描述："+entry.description:"");
  const chips=node('div',undefined,'chips');for(const group of keyTagGroups(entry.displayTags)){const chip=node('button',group.text,'chip');chip.title='关键标签：'+group.text;chip.onclick=()=>{$('tagSearch').value=group.filterTag;page=1;render();};chips.append(chip);}
  const file=node('div',entry.file,'file');file.title=entry.file+' · '+entry.road;const bottom=node('div',undefined,'card-bottom'),state=node('span',libraryAvailability(entry).label,libraryAvailability(entry).warning?'warning':'');state.title=libraryAvailability(entry).detail;const detail=node('button','查看详情');detail.onclick=()=>showDetails(entry);const assets=node('button',entry.templateType==='definition'?'参数用例 10':'场景 '+(countsPending?'…':assetCounts.get(entry.id)?.total??0));assets.className='library-assets-link';assets.title='查看此模板的具体场景列表与统计';assets.onclick=()=>entry.templateType==='definition'?showDetails(entry):window.open('/scenario-library-dashboard.html#template='+encodeURIComponent(entry.id),'_blank','noopener');bottom.append(state,assets,detail);body.append(description,chips,file,bottom);const remove=node('button','删除','card-delete');remove.type='button';remove.setAttribute('aria-label','删除模板 '+entry.title);remove.onclick=()=>manager.deleteTemplate(entry);card.append(thumbnail,remove,body);$('cards').append(card);observer.observe(canvas);
 }
}
let repairAbort;
function stopDetail(){repairAbort?.abort();repairAbort=null;detailVersion++;replayAbort?.abort();replayAbort=null;cancelAnimationFrame(animation);animation=null;}
function filterByRule(tag){$('details').close();$('search').value='';$('tagSearch').value=tag;page=1;tree.select({section:'rules'});render();}
async function showDetails(entry){
 if(entry.templateType==='definition'){
  stopDetail();choose(entry);detailEntry=entry;$('detailTitle').textContent=entry.title;
  $('detailImport').disabled=true;$('detailDelete').disabled=false;$('detailAssetActions').replaceChildren();
  const automatic=document.getElementById('detailAutomatic');if(automatic)automatic.disabled=true;
  const body=$('detailBody');body.replaceChildren();repairAbort=new AbortController();
  mountRuleReferences(body,entry,{onFilter:filterByRule});
  mountRuleDefinitions(body,entry,{signal:repairAbort.signal});mountTemplateTagDetails(body,entry);$('details').showModal();return;
 }
 stopDetail();const version=detailVersion;
 const tools=await Promise.all([
  import('./scenario-library-repair.js'),import('./scenario-recording-template.js')
 ]).catch(error=>{if(version===detailVersion)$('message').textContent='场景详情工具加载失败：'+error.message;return null;});
 if(!tools||version!==detailVersion)return;
 const [{mountLibraryRepair},{mountRecordingTemplate}]=tools;
 let metadataExpected=libraryMetadataExpectation(entry);detailEntry=entry;choose(entry);$('detailTitle').textContent=entry.title;let auto=document.getElementById('detailAutomatic');if(!auto){auto=node('button','自动泛化','primary');auto.id='detailAutomatic';auto.type='button';$('detailImport').before(auto);}auto.disabled=!entry.importable;auto.onclick=()=>openAutomatic(entry);const body=$('detailBody');body.replaceChildren();const layout=node('div',undefined,'detail-grid'),left=node('section',undefined,'preview-stage'),right=node('section'),canvas=node('canvas');left.append(canvas);if(entry.standardDescription){right.append(node('h3','标准化描述'),node('p',entry.standardDescription));}
 const controls=node('div',undefined,'replay-controls'),play=node('button','暂停'),seek=node('input'),time=node('output','0.0 s');seek.type='range';seek.min='0';seek.step='0.01';seek.value='0';seek.setAttribute('aria-label','回放时间');seek.disabled=play.disabled=true;controls.append(play,seek,time);const status=node('p','正在加载场景示意…','replay-status');left.append(controls,status);const desc=node('p',entry.description);right.append(desc);if(entry.executionNote)right.append(node('p',entry.executionNote));const assetsBar=$('detailAssetActions');assetsBar.replaceChildren();for(const [label,url]of [['具体场景列表（'+(countsPending?'…':assetCounts.get(entry.id)?.total??0)+'）','/scenario-library-dashboard.html#template='],['模板统计看板 ↗','/generalization-results.html#template=']]){const a=node('a',label);a.href=url+encodeURIComponent(entry.id);a.target='_blank';a.rel='noopener';assetsBar.append(a);}
 if(entry.qualityRevisionId){
  const revision=entries.find(item=>item.id===entry.qualityRevisionId);
  if(revision){
   const parking=revision.id.startsWith('parking-review-v1-');
   const button=node('button',parking?'打开泊车复核版':'打开运动复核版');button.type='button';button.onclick=()=>showDetails(revision);
   right.append(node('p',parking?'原始回放的车辆轮廓超出目标车位，复核版已校正轨迹。':'原始回放存在运动异常，可查看重新执行验证的复核版。'),button);
  }
 }
 const facets=node('div',undefined,'detail-facets');for(const group of keyTagGroups(entry.displayTags))facets.append(node('p',group.text));right.append(facets);
 const source=node('details'),summary=node('summary','源文件与依赖'),dl=node('dl');source.append(summary,dl);for(const [label,value]of [['源文件',entry.file],['原始描述',entry.sourceDescription||'—'],['来源',entry.source],['版本','OpenSCENARIO '+entry.version],['道路地图',entry.road],['参与者',entry.actors.map(a=>a.name+'（'+a.type+'）').join('；')],['源参数',entry.parameters+' 项'],['目录依赖',entry.catalogs.map(c=>c.split('/').at(-1)).join('、')||'无']])dl.append(node('dt',label),node('dd',value));right.append(source);repairAbort=new AbortController();const repair=mountLibraryRepair(right,entry,{signal:repairAbort.signal,onSaved:()=>reload()});const availability=libraryAvailability(entry),availabilityButton=node('button',availability.label);availabilityButton.title=availability.detail;availabilityButton.className=availability.warning?'warning':'';availabilityButton.onclick=()=>{if(entry.parameterDistribution){right.querySelector('.library-distribution')?.scrollIntoView({block:'nearest'});return;}repair.open=true;repair.scrollIntoView({block:'nearest'});};if(entry.parameterDistribution)repair.hidden=true;right.prepend(availabilityButton);for(const issue of entry.issues)right.append(node('p',issue,'warning'));
 mountRecordingTemplate(right,entry,{signal:repairAbort.signal,onSaved:async saved=>{await reload();choose(entries.find(e=>e.id===saved.id)??saved);}});
 mountRuleEvidence(right,entry,{signal:repairAbort.signal});
 mountStandardEvidence(right,entry,{signal:repairAbort.signal});
 mountUnitStandardEvidence(right,entry,{signal:repairAbort.signal});
 mountTemplateTagDetails(right,entry);
 mountRuleReferences(right,entry,{onFilter:filterByRule});
 mountRuleDefinitions(right,entry,{signal:repairAbort.signal});
 const metadata=node('details',undefined,'metadata-form');metadata.append(node('summary','编辑描述、标签与大类'));const form=node('form');metadata.append(form);
 function field(label,name,value,tag='input'){const row=node('label',label),input=node(tag);input.name=name;input.value=value;row.append(input);form.append(row);return input;}
 field('模板名称','title',entry.title).required=true;const sectionField=field('模板分类','librarySection','','select');sectionField.add(new Option('自定义','custom'));if(entry.functional?.primaryUnitId||entry.librarySection==='functional')sectionField.add(new Option('功能场景','functional'));if(entry.librarySection==='rules')sectionField.add(new Option('道路通行规定场景','rules'));sectionField.value=entry.librarySection??'custom';const category=field('模板大类','group',entry.group,'select');for(const name of groups)category.add(new Option(name,name));category.value=entry.group;
 const categoryNote=node('p','交规大类与子类请在分类管理中调整，避免只修改显示名称。'),manageCategory=node('button','管理此模板分类');manageCategory.type='button';manageCategory.onclick=()=>{tree.select({section:'rules',subject:entry.ruleSubject,group:entry.ruleCategory,subgroup:entry.ruleSubcategory});$('details').close();$('manageCategories').click();};form.append(categoryNote,manageCategory);
 function refreshCategoryOptions(){
  const previous=category.value,section=sectionField.value;
  const options=section==='rules'?[entry.group]:section==='functional'?[...new Set([entry.group,...entries.filter(e=>e.librarySection==='functional').map(e=>e.group)])]:groups.filter(g=>builtInGroups.includes(g)||entries.some(e=>(e.librarySection??'custom')==='custom'&&e.group===g)||!allEntries.some(e=>e.group===g));
  category.replaceChildren(...options.map(g=>new Option(g,g)));category.value=options.includes(previous)?previous:options[0]??'';category.disabled=section==='rules';categoryNote.hidden=manageCategory.hidden=section!=='rules';
 }
 sectionField.onchange=refreshCategoryOptions;refreshCategoryOptions();field('场景描述','description',entry.description,'textarea').rows=3;
 for(const [key,label]of Object.entries(facetLabels))field(label+'（逗号分隔）',key,(entry.facets?.[key]??[]).join('，'));
 const save=node('button','保存描述与标签');save.type='submit';const note=node('p');note.setAttribute('role','status');note.setAttribute('aria-live','polite');const reportMetadata=text=>{note.textContent=text;if(version===detailVersion&&$('details').open)note.scrollIntoView({block:'nearest'});};form.append(save,note);form.onsubmit=async event=>{event.preventDefault();save.disabled=true;try{const facets=Object.fromEntries(Object.keys(facetLabels).map(key=>[key,form.elements[key].value.split(/[,，]/).map(s=>s.trim()).filter(Boolean)]));metadataExpected=await saveLibraryMetadata(entry.id,{title:form.elements.title.value.trim(),librarySection:form.elements.librarySection.value,description:form.elements.description.value.trim(),group:form.elements.group.value,facets,tags:[...new Set([...(entry.tags??[]).filter(tag=>!Object.values(entry.facets??{}).flat().includes(tag)),...Object.values(facets).flat()])]},{baseEntry:entry,expected:metadataExpected});reportMetadata('已保存到本机场景库；源文件未修改。');await reload();}catch(error){if(error.localCommitted&&error.templateExpectation)metadataExpected=error.templateExpectation;reportMetadata(error.message);}finally{save.disabled=false;}};right.append(metadata);layout.append(left,right);body.append(layout);$('detailImport').disabled=!entry.importable||importing;$('details').showModal();
 let data;try{data=await libraryPreviewData(entry);if(version!==detailVersion)return;renderLibraryPreview(canvas,data);}catch(error){if(version!==detailVersion)return;status.textContent=error.message;}
 if(version!==detailVersion)return;
 replayAbort=new AbortController();const signal=replayAbort.signal;
 function attachReplay(data,text){
  cancelAnimationFrame(animation);let playing=true,current=0,last=performance.now(),lastDraw=0;
  seek.max=String(data.run.frames.at(-1).time);seek.disabled=play.disabled=false;status.textContent=text;play.textContent='暂停';
  const paint=()=>{renderLibraryPreview(canvas,data,current);seek.value=String(current);time.textContent=current.toFixed(1)+' / '+Number(seek.max).toFixed(1)+' s';};
  play.onclick=()=>{playing=!playing;play.textContent=playing?'暂停':'播放';paint();};
  seek.oninput=()=>{current=Number(seek.value);playing=false;play.textContent='播放';paint();};
  const loop=now=>{if(signal.aborted)return;const dt=Math.min(.1,(now-last)/1000);last=now;if(playing)current=current+dt>Number(seek.max)?0:current+dt;if(now-lastDraw>50){paint();lastDraw=now;}animation=requestAnimationFrame(loop);};
  paint();animation=requestAnimationFrame(loop);
 }
 if(entry.parameterDistribution){
  status.textContent='配套模板示意。批量运行的历史回放在任务中心查看。';
  const {mountLibraryDistribution}=await import('./scenario-library-distribution.js');
  if(!signal.aborted)await mountLibraryDistribution(right,entry,entries,{signal});return;
 }
 try{
  data=await loadLibraryReplay(entry,{signal,onStatus:text=>{if(!signal.aborted)status.textContent=text;}});if(signal.aborted)return;
  const result=data.run.ended?'自然结束':'达到执行上限';
  const text=data.reference?'测试项参考轨迹 · '+result+' · '+data.run.duration.toFixed(2)+' 秒':data.recording?'原控制器实录 · '+(data.run.ended?result:'录制窗口 '+data.run.duration+' 秒')+(data.recording.interactive?' · 无人工驾驶输入':''):entry.replayWithoutRoad?'世界坐标执行回放；未加载原三维背景。':entry.local&&entry.templateType!=='source'?'当前已保存的适配轨迹与信号回放。':'源场景本地执行回放 · '+result+' · '+data.run.duration.toFixed(2)+' 秒';
  attachReplay(data,text);
 }catch(error){if(!signal.aborted&&error.name!=='AbortError')status.textContent='动态回放不可用：'+error.message+'。保留来源示意，请核对源动作与依赖。';}
}
function sendImport(){
 if(!selected?.importable||importing)return;if(!window.opener||window.opener.closed||!token){$('message').textContent='请从编辑器的“场景库”按钮打开，以导入到原编辑器。';return;}
 importing=true;$('import').disabled=$('detailImport').disabled=true;$('message').textContent='正在导入到原编辑器…';window.opener.postMessage({type:'atlas-library-import',session:token,id:selected.id},location.origin);
}
window.addEventListener('message',event=>{if(event.origin!==location.origin||event.source!==window.opener||event.data?.type!=='atlas-library-result'||event.data.session!==token)return;importing=false;$('import').disabled=!selected?.importable;$('detailImport').disabled=!detailEntry?.importable;$('message').textContent=event.data.message;if(!event.data.ok&&event.data.code==='target-required')window.alert(event.data.message);if(event.data.ok&&$('details').open)$('details').close();});
for(const id of ['search','tagSearch','status'])$(id).addEventListener(id==='status'?'change':'input',()=>{page=1;render();});
function redrawCards(){for(const canvas of $('cards').querySelectorAll('canvas')){const rect=canvas.getBoundingClientRect();if(rect.bottom>0&&rect.top<innerHeight)draw(canvas,entries.find(e=>e.id===canvas.dataset.id));}}
$('size').onchange=()=>{document.body.dataset.size=$('size').value;requestAnimationFrame(redrawCards);};let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(redrawCards,120);});document.body.dataset.size=$('size').value;
$('previous').onclick=()=>{page--;render();};$('next').onclick=()=>{page++;render();};$('import').onclick=sendImport;$('detailImport').onclick=sendImport;$('detailDelete').onclick=()=>{if(detailEntry)manager.deleteTemplate(detailEntry);};$('close').onclick=()=>$('details').close();$('details').addEventListener('close',()=>{stopDetail();redrawCards();});
$('back').onclick=()=>{
 let editor;
 try{
  const opener=window.opener;
  if(opener&&!opener.closed&&opener.location.origin===location.origin&&['/','/viewer.html'].includes(opener.location.pathname))editor=opener;
 }catch{/* The opening tab may have navigated to another origin. */}
 if(!editor){location.assign('/');return;}
 editor.focus();
 // Browsers can ignore focus requests. Closing the library reveals the existing editor.
 window.close();
 setTimeout(()=>{if(!window.closed)location.assign('/');},150);
};
$('addCategory').onclick=()=>{$('categoryForm').hidden=!$('categoryForm').hidden;if(!$('categoryForm').hidden)$('categoryName').focus();};$('categoryForm').onsubmit=async event=>{event.preventDefault();try{const name=await addLibraryCategory($('categoryName').value,allEntries);group=name;$('categoryForm').hidden=true;$('categoryName').value='';await reload();}catch(error){$('message').textContent=error.message;}};
function updateCountLabel(){
 $('count').textContent=`${filteredCount} 个筛选结果 / 共 ${entries.length} 个模板${countsError?' · 数量暂不可用':countsPending?' · 历史归档后台同步中':''}`;
 $('count').title=countsError;
}
async function reload(){const version=++reloadVersion;try{countsPending=true;countsError='';
 const counts=readTemplateCounts().catch(error=>({groups:[],pending:true,error:error.message}));
 const inventory=await readLibraryInventory();if(version!==reloadVersion)return;const {entries:list,management:state}=inventory;allEntries=list;management=state;entries=list.filter(e=>!Object.hasOwn(state.deletedTemplates,e.id));const hidden=new Set(state.hiddenCategories);groups=[...new Set([...builtInGroups,...state.categories,...entries.map(e=>e.group)])].filter(name=>!hidden.has(name));if(group&&!groups.includes(group))group='';selected=selected?entries.find(e=>e.id===selected.id)??null:null;if(detailEntry&&!entries.some(e=>e.id===detailEntry.id)){$('details').close();detailEntry=null;$('detailImport').disabled=$('detailDelete').disabled=true;}else if(detailEntry){detailEntry=entries.find(e=>e.id===detailEntry.id);const category=$('details').querySelector('.metadata-form select[name=group]');if(category){const previous=category.value;category.replaceChildren(...groups.map(name=>new Option(name,name)));category.value=groups.includes(previous)?previous:detailEntry.group;}}$('total').textContent=`本地模板 · ${entries.length} 个`;tree.update(entries,groups,group);const tags=[...new Set(entries.flatMap(e=>e.tags??[]))].sort();$('tagOptions').replaceChildren(...tags.map(t=>new Option(t,t)));if(selected)choose(selected);else{$('selection').textContent='尚未选择模板';$('import').disabled=true;}render();manager.update();
 void counts.then(assets=>applyTemplateCounts(assets,version));
 }catch(error){$('count').dataset.listState='error';$('count').textContent='场景库加载失败：'+error.message;$('cards').replaceChildren(node('p','场景库暂时无法读取。','empty atlas-list-empty'));throw error;}}

function applyTemplateCounts(assets,version){
 if(version!==reloadVersion)return;
 assetCounts=new Map(assets.groups.map(group=>[group.id,group]));countsPending=assets.pending;countsError=assets.error??'';
 updateCountLabel();
 const templates=new Map(entries.map(entry=>[entry.id,entry]));
 for(const card of $('cards').querySelectorAll('.card')){
  const entry=templates.get(card.dataset.id);
  if(entry&&entry.templateType!=='definition')card.querySelector('.library-assets-link').textContent='场景 '+(countsPending?'…':assetCounts.get(entry.id)?.total??0);
 }
 manager.update();
 if(countsPending&&!countsError&&!countsMigration){countsMigration=migrateCachedScenarioCounts().then(()=>reload()).catch(error=>{countsError='历史归档同步未完成：'+error.message;render();}).finally(()=>{countsMigration=null;});}}

const updates=new BroadcastChannel('atlas-scenario-library');updates.onmessage=()=>reload().catch(()=>{});const assetUpdates=new BroadcastChannel('atlas-scenario-assets');assetUpdates.onmessage=()=>reload().catch(()=>{});window.addEventListener('pagehide',()=>{stopDetail();updates.close();assetUpdates.close();});$('count').dataset.listState='loading';$('count').textContent='正在读取模板目录…';$('cards').replaceChildren();await reload().then(()=>{const id=new URLSearchParams(location.search).get('template');const entry=entries.find(item=>item.id===id);if(entry)showDetails(entry);}).catch(()=>{});
setupLibraryAdd({button:$('addTemplate'),getGroups:()=>groups,onSaved:async entry=>{group='';page=1;$('search').value=$('tagSearch').value=$('status').value='';await reload();choose(entries.find(e=>e.id===entry.id)??entry);$('message').textContent='已添加到场景库：'+entry.title;}});

const automaticWindows=new Map(),environmentRequests=new Map();
function openAutomatic(entry){const session=crypto.randomUUID(),child=window.open('/automatic-generalization.html?template='+encodeURIComponent(entry.id)+'&bridge='+session,'_blank');if(child)automaticWindows.set(child,session);}
window.addEventListener('message',event=>{
 if(event.origin!==location.origin)return;
 if(event.data?.type==='atlas-auto-environment'){
  const session=automaticWindows.get(event.source),requestId=event.data.requestId;if(!session||event.data.session!==session||typeof requestId!=='string'||requestId.length>80)return;
  if(!token||!window.opener||window.opener.closed){event.source.postMessage({type:'atlas-auto-environment-result',session,requestId,error:'请从主页打开场景库以获取当前环境，或选择已保存项目环境'},location.origin);return;}
  const relayId=crypto.randomUUID();environmentRequests.set(relayId,{child:event.source,session,requestId});setTimeout(()=>environmentRequests.delete(relayId),20000);window.opener.postMessage({type:'atlas-library-environment',session:token,requestId:relayId},location.origin);
 }else if(event.source===window.opener&&event.data?.type==='atlas-library-environment-result'&&event.data.session===token){const request=environmentRequests.get(event.data.requestId);if(!request)return;environmentRequests.delete(event.data.requestId);request.child.postMessage({type:'atlas-auto-environment-result',session:request.session,requestId:request.requestId,error:event.data.error,environment:event.data.environment},location.origin);}
});
