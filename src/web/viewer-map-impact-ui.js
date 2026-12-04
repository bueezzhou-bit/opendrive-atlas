import {mapImpactOnRoute} from '/domain/viewer-map-impact.js';
import {createIndexedMapWorker} from './viewer-indexed-worker.js';

const kinds={added:'新增',removed:'删除',geometry:'平面或高程',lanes:'车道或车道连接',topology:'路网连接',signals:'信号或引用',attributes:'基本属性',other:'设施或其他属性'};
export function mountMapImpact({apply,files,references,locate,commit}){
 const button=document.createElement('button');button.type='button';button.className='map-impact-button';button.textContent='预览变更影响';
 const dialog=document.createElement('dialog');dialog.className='project-dialog';dialog.setAttribute('aria-labelledby','mapImpactTitle');
 dialog.innerHTML='<header class="atlas-close-heading"><h2 id="mapImpactTitle">地图变更影响</h2><button data-close type="button" data-atlas-close aria-label="关闭地图变更影响" title="关闭地图变更影响">×</button></header><p role="status"></p><div data-changes></div><div class="project-actions"><button type="button" class="primary" data-apply disabled>确认更新地图</button></div>';
 apply.after(button);document.body.append(dialog);
 const status=dialog.querySelector('[role=status]'),list=dialog.querySelector('[data-changes]'),confirm=dialog.querySelector('[data-apply]');
 list.style.cssText='max-height:45vh;overflow:auto';
 let worker=null;
 function reset(){worker?.terminate();worker=null;confirm.disabled=true;}
 dialog.addEventListener('close',reset);
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();
 function sync(){button.disabled=apply.disabled;}
 new MutationObserver(sync).observe(apply,{attributes:true,attributeFilter:['disabled']});sync();
 button.onclick=()=>{
  const {base,draft}=files();if(!base||!draft||apply.disabled)return;
  reset();list.replaceChildren();status.textContent='正在比较工作地图与草稿…';dialog.showModal();
  const task=createIndexedMapWorker('/viewer-connect-worker.js',{type:'module'});worker=task;
  function ready(data){
   if(task!==worker)return;
   reset();const current=files();
   if(current.base!==base||current.draft!==draft)return status.textContent='草稿已变化，请重新检查。';
   if(data.type!=='impact')return status.textContent=data.message??'无法读取草稿变更。';
   const {route,scenario}=references(),effect=mapImpactOnRoute(data,route);
   const routeNote={affected:'当前路线或其参考坐标受影响，应用后请重新校核。',absent:'当前没有路线。',unknown:'当前路线缺少完整道路关联，影响待核对。','no-reference-change':'未在当前路线引用中发现变化。'}[effect.status];
   const signalEffect=scenario?mapImpactOnRoute(data,scenario):null;
   const scenarioNote=!scenario?'':effect.status==='affected'||signalEffect?.status==='affected'?
    ' 当前动态场景引用受影响，更新后请重新适配。':' 当前动态场景仅核对了能追溯的道路和信号引用。';
   status.textContent=`${data.changes.length} 处变化 · ${data.geoChanged?'参考坐标已变化。':''}${routeNote}${scenarioNote} 历史归档保留绑定版本。`;
   for(const change of data.changes.slice(0,200)){
    const row=document.createElement('p');
    const label={road:'道路',junction:'路口',controller:'控制器'}[change.entity];
    row.textContent=`${label} ${change.id} · ${change.kinds.map(key=>kinds[key]).join('、')}`;
    if(change.entity==='road'&&!change.kinds.includes('added')){
     const focus=document.createElement('button');focus.type='button';focus.textContent='定位';focus.onclick=()=>{dialog.close();locate(change.id);};row.append(' ',focus);
    }
    list.append(row);
   }
   if(data.changes.length>200){const note=document.createElement('p');note.textContent='列表显示前 200 处变化。';list.append(note);}
   confirm.disabled=apply.disabled;
   confirm.onclick=()=>{const latest=files();if(latest.base!==base||latest.draft!==draft||apply.disabled)return;
    dialog.close();commit();};
  }
  task.onmessage=({data})=>ready(data);task.onerror=()=>ready({message:'比较工作线程异常。'});
  task.postMessage({action:'mapDraftImpact',file:base,importedFile:draft});
 };
}
