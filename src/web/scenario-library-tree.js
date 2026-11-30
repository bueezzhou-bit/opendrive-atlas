import {AUTOMATION_LEVELS} from '/domain/driving-automation.js';

const titles={custom:'自定义',functional:'功能场景',rules:'道路通行规定场景'};
export function librarySection(entry){
 return Object.hasOwn(titles,entry.librarySection)?entry.librarySection:'custom';
}
export function mountLibraryTree(host,{onChange}){
 const search=document.createElement('input');search.type='search';search.placeholder='搜索分类、功能单元或能力';search.setAttribute('aria-label','搜索分类');
 const nav=document.createElement('div'),filters=document.createElement('div');filters.className='library-tree-filters';host.replaceChildren(search,nav,filters);
 const select=(name,options=[])=>{
  const label=document.createElement('label'),control=document.createElement('select');label.textContent=name;
  label.append(control);filters.append(label);
  control.replaceChildren(new Option('全部',''),...options.map(x=>new Option(x.name,x.id)));return control;
 };
 const level=select('驾驶自动化等级',AUTOMATION_LEVELS.filter(x=>/^L[1-5]$/i.test(x.id)).map(x=>({id:x.id,name:x.id.toUpperCase()})));
 const unit=select('功能单元'),ability=select('应对能力');
 const framework=document.createElement('a');framework.href='/functional-framework.html';framework.textContent='43项功能与产品映射 ↗';filters.append(framework);
 let entries=[],groups=[],catalog=[],rules=[],section='',group='',branch='',subject='',subgroup='';
 const choose=(next,nextGroup='',nextBranch='',nextSubject='',nextSubgroup='')=>{section=next;group=nextGroup;branch=nextBranch;subject=nextSubject;subgroup=nextSubgroup;refreshControls();render();onChange(group);};
 function refreshControls(){
  filters.hidden=section!=='functional';
  const previous=unit.value;
  unit.replaceChildren(new Option('全部',''),...catalog.filter(u=>!branch||u.category===branch).map(u=>new Option((u.legacy?'历史目录 · ':'')+u.name,u.id)));
  if([...unit.options].some(o=>o.value===previous))unit.value=previous;
  refreshAbilities();
 }
 function refreshAbilities(){
  const prior=ability.value,names=[...new Set(catalog.filter(u=>(!unit.value||u.id===unit.value)&&(!branch||u.category===branch)).flatMap(u=>u.capabilities.map(c=>c.name)))];
  ability.replaceChildren(new Option('全部',''),...names.map(n=>new Option(n,n)));
  if(names.includes(prior))ability.value=prior;
 }
 function match(entry){
  if(section&&librarySection(entry)!==section)return false;
  if(section==='custom')return !group||entry.group===group;
  if(section==='rules')return (!subject||entry.ruleSubject===subject)&&(!group||entry.ruleCategory===group)&&(!subgroup||entry.ruleSubcategory===subgroup);
  if(section!=='functional')return true;
  const f=entry.functional??{},config=level.value?(f.levelConfigurations?.[level.value]??(f.automationLevel===level.value?f:null)):f;
  if(!config)return false;
  const ids=[config.primaryUnitId,...(config.associatedUnitIds??[])];
  return (!group||entry.group===group||entry.functionalRelations?.contextFamilies?.includes(group))&&(!branch||catalog.some(u=>u.category===branch&&ids.includes(u.id)))&&(!unit.value||ids.includes(unit.value))&&(!ability.value||config.capability===ability.value);
 }
 function render(){
  const term=search.value.trim().toLowerCase();
  const matches=value=>String(value??'').toLowerCase().includes(term);
  const button=(label,count,active,click)=>{
   const b=document.createElement('button'),n=document.createElement('span');b.type='button';b.textContent=label;n.textContent=String(count);
   b.append(n);b.setAttribute('aria-pressed',String(active));b.onclick=click;return b;
  };
  nav.replaceChildren(button('全部模板',entries.length,!section,()=>choose('')));
  for(const [key,label] of Object.entries(titles)){
   const subset=entries.filter(e=>librarySection(e)===key);
   const customGroups=groups.filter(name=>entries.some(e=>librarySection(e)==='custom'&&e.group===name)||!entries.some(e=>librarySection(e)!=='custom'&&e.group===name));
   const children=key==='custom'?customGroups:key==='functional'?[...new Set(catalog.map(u=>u.category))]:[...new Set([...rules.map(r=>r.category),...subset.map(e=>e.ruleCategory)].filter(Boolean))];
   const rows=children.filter(child=>matches(label)||matches(child)||key==='rules'&&subset.some(e=>e.ruleCategory===child&&[e.title,e.ruleSubcategory,e.ruleSubject==='motor'?'机动车':'无人配送车'].some(matches))||key==='functional'&&(catalog.some(u=>u.category===child&&[u.name,u.family,...u.capabilities.map(c=>c.name)].some(matches))||subset.some(e=>catalog.some(u=>u.category===child&&u.id===e.functional?.primaryUnitId)&&[e.group,e.title].some(matches))));
   if(!rows.length&&!matches(label))continue;
   const details=document.createElement('details'),summary=document.createElement('summary'),nested=document.createElement('div');
   details.open=Boolean(term)||section===key||!section&&key==='custom';summary.textContent=label+' · '+subset.length;details.append(summary,nested);
   nested.append(button('全部'+label,subset.length,section===key&&!group&&!branch&&!subject,()=>choose(key)));
   if(key==='rules'){
    for(const [id,name]of [['motor','机动车'],['delivery','无人配送车']]){
     const scoped=subset.filter(e=>e.ruleSubject===id);
     if(term&&!matches(name)&&!matches(label)&&!scoped.some(e=>[e.title,e.ruleCategory,e.ruleSubcategory].some(matches)))continue;
     const scope=document.createElement('details'),heading=document.createElement('summary'),list=document.createElement('div');
     scope.open=Boolean(term)||section==='rules'&&subject===id;heading.textContent=name+' · '+scoped.length;scope.append(heading,list);
     list.append(button('全部'+name,scoped.length,section==='rules'&&subject===id&&!group,()=>choose('rules','','',id)));
     for(const category of [...new Set(scoped.map(e=>e.ruleCategory))]){
      const members=scoped.filter(e=>e.ruleCategory===category);
      if(term&&!matches(name)&&!matches(label)&&!matches(category)&&!members.some(e=>[e.title,e.ruleSubcategory].some(matches)))continue;
      const categoryNode=document.createElement('details'),categoryTitle=document.createElement('summary'),sublist=document.createElement('div');
      categoryNode.open=Boolean(term)||section==='rules'&&subject===id&&group===category;
      categoryTitle.textContent=category+' · '+members.length;categoryNode.append(categoryTitle,sublist);
      sublist.append(button('全部'+category,members.length,section==='rules'&&subject===id&&group===category&&!subgroup,()=>choose('rules',category,'',id)));
      for(const sub of [...new Set(members.map(e=>e.ruleSubcategory).filter(Boolean))]){
       const count=members.filter(e=>e.ruleSubcategory===sub).length;
       sublist.append(button(sub,count,section==='rules'&&subject===id&&group===category&&subgroup===sub,()=>choose('rules',category,'',id,sub)));
      }
      list.append(categoryNode);
     }
     nested.append(scope);
    }
    nav.append(details);continue;
   }
   if(key==='functional'){
    const note=document.createElement('small');note.textContent='类别含历史模板；新版单元不自动改写旧归属。关联分支不可相加。';nested.append(note);
    const areas=document.createElement('details'),areaTitle=document.createElement('summary'),areaList=document.createElement('div');areaTitle.textContent='按道路区域与应用情境浏览';areaTitle.title='同一模板可涉及多个区域，分支数量不可直接相加';areas.open=Boolean(term)||section==='functional'&&Boolean(group)&&!branch;areas.append(areaTitle,areaList);
    for(const area of [...new Set(subset.flatMap(e=>e.functionalRelations?.contextFamilies??[e.group]).filter(Boolean))]){const members=subset.filter(e=>e.group===area||e.functionalRelations?.contextFamilies?.includes(area));if(term&&!matches(area)&&!members.some(e=>matches(e.title)))continue;areaList.append(button(area,members.length,section==='functional'&&group===area&&!branch,()=>choose('functional',area)));}nested.append(areas);
    for(const category of rows){
     const members=subset.filter(e=>catalog.some(u=>u.category===category&&u.id===e.functional?.primaryUnitId));
     const branchNode=document.createElement('details'),heading=document.createElement('summary'),list=document.createElement('div'),display=['行车类功能单元','行驶类DDT执行功能单元'].includes(category)?'行驶类DDT功能单元':category==='泊车类功能单元'?'泊车类DDT功能单元':category;
     branchNode.open=Boolean(term)||section==='functional'&&branch===category;heading.textContent=display+' · '+members.length;branchNode.append(heading,list);
     list.append(button('全部'+display,members.length,section==='functional'&&branch===category&&!group,()=>choose('functional','',category)));
     const currentUnits=catalog.filter(u=>!u.legacy&&u.category===category);
     for(const family of [...new Set(currentUnits.map(u=>u.family).filter(Boolean))]){
      const scoped=currentUnits.filter(u=>u.family===family);if(term&&!matches(label)&&!matches(category)&&!matches(family)&&!scoped.some(u=>[u.name,...u.capabilities.map(c=>c.name)].some(matches)))continue;
      const familyNode=document.createElement('details'),familyTitle=document.createElement('summary'),unitList=document.createElement('div');familyNode.open=Boolean(term)||scoped.some(u=>u.id===unit.value);familyTitle.textContent=family;familyNode.append(familyTitle,unitList);
      for(const u of scoped){const count=subset.filter(e=>[e.functional?.primaryUnitId,...(e.functional?.associatedUnitIds??[])].includes(u.id)).length;unitList.append(button(u.name,count,section==='functional'&&unit.value===u.id,()=>{unit.value=u.id;choose('functional','',category);}));}list.append(familyNode);
     }
     nested.append(branchNode);
    }
    nav.append(details);continue;
   }
   for(const child of rows){
    const count=subset.filter(e=>key==='custom'?e.group===child:key==='rules'?e.ruleCategory===child:catalog.some(u=>u.category===child&&u.id===e.functional?.primaryUnitId)).length;
    const name=key==='rules'?child+'（'+rules.filter(r=>r.category===child).length+' 项）':child;
    nested.append(button(name,count,section===key&&(group===child||branch===child),()=>choose(key,key==='functional'?'':child,key==='functional'?child:'')));
   if(key==='functional')for(const name of [...new Set(subset.filter(e=>catalog.some(u=>u.category===child&&u.id===e.functional?.primaryUnitId)).map(e=>e.group).filter(Boolean))]){
    const count=subset.filter(e=>e.group===name&&catalog.some(u=>u.category===child&&u.id===e.functional?.primaryUnitId)).length;
    nested.append(button('↳ '+name,count,section===key&&branch===child&&group===name,()=>choose(key,name,child)));
   }
   }
   nav.append(details);
  }
 }
 search.oninput=render;level.onchange=ability.onchange=()=>onChange(group);unit.onchange=()=>{refreshAbilities();onChange(group);};
 Promise.all([fetch('/api/storage/functional-catalogue').then(r=>r.ok?r.json():Promise.reject()),fetch('/assets/functional-framework.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null)]).then(([data,current])=>{const category=name=>({'行驶类DDT执行功能单元':'行车类功能单元','泊车类DDT执行功能单元':'泊车类功能单元'}[name]??name);catalog=[...(current?.units??data.functionalV2?.units??[]),...data.functional.units.map(u=>({...u,category:category(u.category),legacy:true}))];refreshControls();render();onChange(group);}).catch(()=>{});
 fetch('/assets/scenario-library/road-rules-outline.json').then(r=>r.ok?r.json():Promise.reject()).then(data=>{rules=data;render();if(section==='rules')onChange(group);}).catch(()=>{});
 function ruleItems(query){
  if(section!=='rules')return [];
  const term=query.trim().toLowerCase(),verified=new Set(entries.filter(e=>librarySection(e)==='rules').map(e=>e.ruleItemId));
  return rules.filter(r=>(!subject||r.ruleSubject===subject)&&(!group||r.category===group)&&(!subgroup||r.subcategory===subgroup)&&!verified.has(r.id)&&[r.id,r.title,r.reference].some(t=>t.toLowerCase().includes(term)));
 }
 return {match,ruleItems,selection:()=>({section:section||'custom',group,branch,subject,subgroup}),select:({section,group='',branch='',subject='',subgroup=''})=>choose(section,group,branch,subject,subgroup),update(list,categories,selectedGroup){entries=list;groups=categories;if(selectedGroup&&selectedGroup!==group){section='custom';group=selectedGroup;branch='';}if(section==='custom'&&!selectedGroup)group='';refreshControls();render();}};
}
