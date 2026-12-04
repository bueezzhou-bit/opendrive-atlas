import {archiveAction,previewArchive} from './scenario-archive-actions.js';
import {buildLibraryMapPreview,libraryPreviewData,loadLibraryReplay,renderLibraryPreview} from './scenario-library-preview.js';

const labels={passed:'通过',failed:'失败',insufficient:'证据不足',stale:'待复核'};
const element=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
const button=(label,onClick)=>{const node=element('button',label);node.type='button';node.onclick=onClick;return node;};
const svgNS='http://www.w3.org/2000/svg';

function footprint({vehicle,bay}){
  const svg=document.createElementNS(svgNS,'svg');
  svg.setAttribute('viewBox','0 0 400 220');
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label','绿色为目标库位，橙色为车辆轮廓');
  const scale=Math.min(150/bay.length,140/bay.width);
  for(const [shape,color] of [[bay,'#61debf'],[vehicle,'#ffc571']]){
    const rect=document.createElementNS(svgNS,'rect'),x=200+(shape.x-bay.x)*scale,y=110-(shape.y-bay.y)*scale;
    for(const [name,value] of Object.entries({x:x-shape.length*scale/2,y:y-shape.width*scale/2,
      width:shape.length*scale,height:shape.width*scale,transform:`rotate(${-shape.heading*180/Math.PI} ${x} ${y})`,
      fill:color,'fill-opacity':.12,stroke:color,'stroke-width':2}))rect.setAttribute(name,value);
    svg.append(rect);
  }
  return svg;
}

async function requestQuality(target,signal){
  const params=new URLSearchParams({id:target.id,scope:target.scope});
  if(target.version)params.set('version',target.version);
  const response=await fetch('/api/scenario/quality?'+params,{signal,cache:'no-store'});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw Object.assign(Error(result.error??'当前后台无法复核，请检查服务版本。'),{status:response.status});
  return result;
}

export function mountScenarioQuality(dialog){
  const heading=dialog.querySelector('h2'),controls=dialog.querySelector('.quality-controls'),status=dialog.querySelector('[role=status]');
  const results=dialog.querySelector('.quality-results'),visual=dialog.querySelector('.quality-visual');
  let controller,revision=0;
  dialog.addEventListener('close',()=>{controller?.abort();revision++;});
  async function reviewFrame(target,result,check){
    const current=++revision,time=check.frame?.time??check.time;
    visual.replaceChildren(element('h3',`回放定位 · ${time.toFixed(2)} 秒`),element('p','正在核对证据版本…'));
    try{
      const latest=await requestQuality(target);
      if(current!==revision)return;
      if(latest.fingerprint!==result.fingerprint)throw Error('复核所用文件已变化，此帧待复核。请重新运行。');
      visual.replaceChildren(element('h3',`回放定位 · ${time.toFixed(2)} 秒`));
      if(check.frame){visual.append(footprint(check.frame),element('p','绿色为目标库位，橙色为车辆轮廓。'));}
      const replay=element('div');visual.append(replay);
      let data;
      if(target.scope==='archive'){
        const {run,context}=await archiveAction('read',{id:target.id});
        const preview=await buildLibraryMapPreview(context.targetMap??context.sourceMap);
        data={run,preview};
      }else{
        await libraryPreviewData(target.template,{fresh:true});
        data=await loadLibraryReplay(target.template);
      }
      if(current!==revision)return;
      const canvas=element('canvas'),seek=element('input'),output=element('output');
      seek.type='range';seek.min=data.run.frames[0].time;seek.max=data.run.frames.at(-1).time;seek.step='.01';seek.value=time;
      seek.setAttribute('aria-label','复核回放时间');canvas.setAttribute('aria-label','逐帧回放');
      replay.append(canvas,seek,output);
      let playing=false,last=0;
      const play=button('播放',()=>{playing=!playing;play.textContent=playing?'暂停':'播放';last=performance.now();if(playing){if(Number(seek.value)>=Number(seek.max))seek.value=seek.min;requestAnimationFrame(tick);}});
      replay.append(play);
      function paint(){const value=Number(seek.value);renderLibraryPreview(canvas,data,value);output.textContent=value.toFixed(2)+' 秒';}
      function tick(now){
        if(!playing||current!==revision)return;
        seek.value=Math.min(Number(seek.max),Number(seek.value)+(now-last)/1000);last=now;paint();
        if(Number(seek.value)>=Number(seek.max)){playing=false;play.textContent='播放';}
        else requestAnimationFrame(tick);
      }
      seek.oninput=()=>{playing=false;play.textContent='播放';paint();};
      paint();
    }catch(error){
      if(current!==revision)return;
      if(/待复核/.test(error.message)){visual.replaceChildren(element('p',error.message));return;}
      visual.append(element('p',error.message));
    }
  }
  function resultRow(target,result){
    const section=element('details'),summary=element('summary',`${labels[result.status]} · ${target.title}`);
    summary.dataset.quality=result.status;
    section.append(summary,element('p',result.fingerprint?'证据指纹 '+result.fingerprint:''));
    for(const check of result.checks){
      const row=element('div');row.className='quality-check';
      const measured=Number.isFinite(check.measured)?` · ${Number(check.measured.toFixed(3))} ${check.unit}`:'';
      row.append(element('span',`${labels[check.status]} · ${check.message}${measured}`));
      if(Number.isFinite(check.frame?.time??check.time))row.append(button(check.status==='failed'?'查看问题帧':'查看验证帧',()=>reviewFrame(target,result,check)));
      section.append(row);
    }
    if(target.scope==='archive'){
      section.append(button('打开归档场景',()=>previewArchive(target.id)));
    }else if(target.template.qualityRevisionId){
      const link=element('a','打开已验证复核版');link.href='/scenario-library.html?'+new URLSearchParams({template:target.template.qualityRevisionId});
      link.target='_blank';link.rel='noopener';section.append(link);
    }
    return section;
  }
  function download(reports){
    const file=new Blob([JSON.stringify({reports},null,2)],{type:'application/json'}),url=URL.createObjectURL(file),link=element('a');
    link.href=url;link.download='scenario-quality-review.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return function show(groups){
    controller?.abort();revision++;
    heading.textContent='场景质量复核';
    controls.replaceChildren();results.replaceChildren();visual.replaceChildren();
    const scopes=element('select');scopes.setAttribute('aria-label','质量复核范围');
    const option=(key,label)=>{const item=element('option',label);item.value=key;scopes.append(item);};
    option('templates','所选模板的源回放');
    const batches=new Map();
    for(const group of groups)for(const row of [...group.nominal,...group.danger,...group.edge,...group.excluded]){
      const batch=row.analysisRow?.batchId;
      if(!batch)continue;
      if(!batches.has(batch))batches.set(batch,[]);
      batches.get(batch).push({id:row.id,scope:'archive',title:row.label??row.id,version:row.archiveVersion});
    }
    for(const [id,rows] of batches)option(id,`生成批次 ${id}（${rows.length} 例）`);
    const reportDownload=button('下载复核结果',()=>download(reports)),cancel=button('停止复核',()=>controller?.abort());
    reportDownload.disabled=cancel.disabled=true;
    let reports=[];
    const run=button('运行复核',async()=>{
      const batch=scopes.value==='templates'?groups.map(({template})=>({id:template.id,title:template.title,scope:'template',template})):batches.get(scopes.value);
      if(!batch?.length)return;
      controller?.abort();revision++;
      const job=new AbortController();controller=job;
      run.disabled=scopes.disabled=true;cancel.disabled=false;reportDownload.disabled=true;
      reports=[];results.replaceChildren();visual.replaceChildren();
      const counts={passed:0,failed:0,insufficient:0,stale:0};
      for(const [index,target] of batch.entries()){
        if(job.signal.aborted)break;
        status.textContent=`正在复核 ${index+1} / ${batch.length} · ${target.title}`;
        let result;
        try{result=await requestQuality(target,job.signal);}
        catch(error){
          if(job.signal.aborted)break;
          result={id:target.id,scope:target.scope,status:error.status===409?'stale':'insufficient',
            checks:[{status:'insufficient',message:error.message}]};
        }
        reports.push(result);counts[result.status]++;
        results.append(resultRow(target,result));
      }
      if(controller!==job)return;
      status.textContent=(job.signal.aborted?'复核已停止':'复核完成')+' · '+Object.entries(counts).map(([key,value])=>labels[key]+' '+value).join(' · ');
      run.disabled=scopes.disabled=false;cancel.disabled=true;reportDownload.disabled=!reports.length;
    });
    controls.append(scopes,run,cancel,reportDownload);
    status.textContent=`已选 ${groups.length} 个模板，可复核源回放或其中一个归档批次。`;
    if(!dialog.open)dialog.showModal();
  };
}
