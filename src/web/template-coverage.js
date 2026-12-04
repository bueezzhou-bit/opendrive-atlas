export const kinds = ['nominal', 'danger', 'edge'];
const labels = {nominal:'标称', danger:'危险', edge:'边缘', excluded:'未计入'};

export function exclusion(row, review) {
  if (row.kind === 'quarantined' || (row.recovery?.motionReview?.passed === false && row.recovery.motionReview.archiveVersion === row.archiveVersion)) return '运动审查隔离';
  if (review && review.status !== 'passed') return review.reason || review.status || '运行待复核';
  if (row.recovery?.status === 'failed' || row.recovery?.qualified === false || (row.needsRecovery && !row.recovery?.qualified)) return '评估待补全或未达标';
  if (row.sourceStale || row.entry?.sourceStale || (row.adaptationStatus ?? row.entry?.adaptationStatus) === 'stale') return '版本失效';
  const status=row.status ?? row.entry?.status;
  if (status !== 'adapted') return status === 'failed' ? '运行失败' : '尚未完成适配';
  return kinds.includes(row.kind) ? '' : '未正式分类';
}

export function coverageGroups(templates, rows, reviewFor = () => null) {
  const groups = new Map(templates.map(template => [template.id, {
    template, nominal:[], danger:[], edge:[], excluded:[],
    targets: template.generationRequirements ? [template.generationRequirements.nominalCount,template.generationRequirements.danger,template.generationRequirements.edge] : template.librarySection === 'functional' ? [30,10,10] : null
  }]));
  const seen = new Set();
  for (const row of rows) {
    const group = groups.get(row.templateId);
    if (!group || !row.id || seen.has(row.id) || row.isSource || row.entry?.isSource || row.deletedAt) continue;
    seen.add(row.id);
    group[exclusion(row,reviewFor(row)) ? 'excluded' : row.kind].push(row);
  }
  return [...groups.values()];
}

export function mountCoverageMatrix(api) {
  const $ = id => document.getElementById(id);
  const el = (name,text) => {const item=document.createElement(name);item.textContent=text??'';return item;};
  const panel=$('coverageMatrix'), body=$('coverageBody'), dialog=$('coverageCases');
  const showQuality=api.showQuality,selected=new Set(),reviewButton=$('coverageReviewSelected');
  const pageSize=60,pagination=document.createElement('nav'),pageLabel=el('span');
  pagination.className='coverage-pagination';
  pagination.setAttribute('aria-label','覆盖矩阵分页');
  const previous=el('button','上一页'),next=el('button','下一页');
  previous.type=next.type='button';
  pagination.append(previous,pageLabel,next);panel.append(pagination);
  let groups=[], reviewFor=()=>null,page=0;
  previous.onclick=()=>{page--;render();};
  next.onclick=()=>{page++;render();};
  const syncReviewButton=()=>{reviewButton.disabled=!selected.size;reviewButton.textContent=`复核所选模板（${selected.size}）`;};
  reviewButton.onclick=()=>showQuality(groups.filter(group=>selected.has(group.template.id)));
  function showCases(group, kind, page=0) {
    const cases=group[kind], list=dialog.querySelector('section');
    dialog.querySelector('h2').textContent=`${group.template.title} · ${labels[kind]} ${cases.length} 例`;
    list.replaceChildren();
    for(const row of cases.slice(page*30,(page+1)*30)) {
      const detail=el('details'), heading=el('summary',row.label || row.id), evidence=el('div');
      detail.append(heading,el('p',`${row.id} · ${exclusion(row,reviewFor(row))||'已适配且已正式分类'}`),evidence);
      detail.ontoggle=async()=>{
        if(!detail.open||detail.dataset.loaded)return;
        detail.dataset.loaded='1'; evidence.textContent='正在读取该版本证据…';
        try {
          const asset=await api.getScenarioAsset(row.id);
          if(!asset || asset.archiveVersion!==row.archiveVersion)throw Error('归档版本已变化，请刷新看板');
          const tags=await api.readArchiveSceneTags(asset), review=api.matchingRuntimeReview(await api.readRuntimeReviews().catch(()=>null),asset);
          evidence.replaceChildren(el('p','归档版本：'+(asset.archiveVersion??'未记录')),el('p','原生执行：'+((tags?.scenario?.execution_verified || asset.execution?.complete===true)?'有匹配执行记录':'无匹配完成证据')),el('p','运行复核：'+(review?.reason??review?.status??'未记录')));
          const replacements=asset.entry?.motionReview?.replacementIds??asset.recovery?.motionReview?.replacementIds??(review?.replacementId?[review.replacementId]:[]);
          if(asset.execution)evidence.append(el('p','动作与终止证据：'+[asset.execution.stage,asset.execution.termination].filter(Boolean).join(' / ')));
          evidence.append(el('p','可视化验证请以该版本留存的验证材料为准。'));
          if(replacements.length)evidence.append(el('p','替换场景：'+replacements.join('、')));
          const behavior=tags?.observations?.behavior;
          if(behavior){const pre=el('pre',JSON.stringify({源动作声明:behavior.commands,参考运动观测:behavior.reference_motion},null,2));pre.style.whiteSpace='pre-wrap';evidence.append(pre);}
        } catch(error) {evidence.textContent=error.message;delete detail.dataset.loaded;}
      }; list.append(detail);
    }
    for(const [label,destination] of [['上一页',page-1],['下一页',page+1]]) {
      const button=el('button',label);button.disabled=destination<0||destination*30>=cases.length;
      button.onclick=()=>showCases(group,kind,destination);list.append(button);
    }
    if(!dialog.open)dialog.showModal();
  }
  function render() {
    if(!panel.open)return;
    const fragment=document.createDocumentFragment(),query=$('coverageSearch').value.trim().toLowerCase();
    const missingOnly=$('coverageMissing').checked;
    const filtered=groups.filter(group=>[group.template.title,group.template.id].join(' ').toLowerCase().includes(query)&&
      (!missingOnly||group.targets?.some((goal,index)=>goal>group[kinds[index]].length)));
    const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
    page=Math.max(0,Math.min(page,pages-1));
    previous.disabled=page===0;next.disabled=page+1===pages;
    pageLabel.textContent=`第 ${page+1} / ${pages} 页 · ${filtered.length} 个模板`;
    pagination.hidden=pages===1;
    for(const group of filtered.slice(page*pageSize,(page+1)*pageSize)){
      const t=group.template,gap=group.targets?.map((goal,i)=>Math.max(0,goal-group[kinds[i]].length));
      const tr=el('tr');const name=el('td',t.title);if(t.standardCaseDefinitions)name.append(el('small',' · 标准定义用例 '+t.standardCaseDefinitions+' 例'));tr.append(name);
      for(const [i,kind] of [...kinds,'excluded'].entries()){
        const count=group[kind].length,cell=el('td');const button=el('button',kind==='excluded'?count:gap?`${count} / ${group.targets[i]}（缺 ${gap[i]}）`:`${count} / 未设分类目标`);
        button.onclick=()=>showCases(group,kind);cell.append(button);tr.append(cell);
      }
      const action=el('td');if(gap?.some(Boolean)){
        const link=el('a','配置补生成任务');link.href='/automatic-generalization.html?'+new URLSearchParams({template:t.id,coverageGap:gap.join(',')});action.append(link);
      } else action.textContent=gap?'已达标':'—';tr.append(action);
      const quality=el('td'),select=el('input'),review=el('button','质量复核');
      select.type='checkbox';select.checked=selected.has(t.id);select.setAttribute('aria-label','选择复核 '+t.title);
      select.onchange=()=>{if(select.checked)selected.add(t.id);else selected.delete(t.id);syncReviewButton();};
      review.type='button';review.onclick=()=>showQuality([group]);
      quality.append(select,review);tr.append(quality);fragment.append(tr);
    }
    body.replaceChildren(fragment);
  }
  function filter(){page=0;render();}
  panel.ontoggle=render;$('coverageSearch').oninput=filter;$('coverageMissing').onchange=filter;
  return {update(templates,rows,lookup){reviewFor=lookup;if(dialog.open)dialog.close();groups=coverageGroups(templates,rows,lookup);
    const ids=new Set(templates.map(template=>template.id));
    for(const id of selected)if(!ids.has(id))selected.delete(id);
    syncReviewButton();render();}};
}
