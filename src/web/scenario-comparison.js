import {buildLibraryMapPreview,renderLibraryPreview} from './scenario-library-preview.js';

const element=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
const result=(text,tag='p')=>element(tag,text);
const score=(side,key)=>side.assessment?.evaluation.traits[key]?.score??'—';

export function compareArchivedScenarios(original,revision,version){
 const dialog=element('dialog');dialog.className='scene-tag-dialog scenario-comparison';dialog.setAttribute('aria-label','原始场景与修复版对比');
 dialog.innerHTML=`<header class="atlas-close-heading"><h2>原始场景与修复版对比</h2><button type="button" data-atlas-close aria-label="关闭场景对比">×</button></header>
 <p role="status" data-status>正在读取两份归档…</p><div class="comparison-controls"><button type="button" data-play disabled>播放</button>
 <input type="range" aria-label="对比回放时间" min="0" step="0.01" value="0" data-seek disabled><output data-time></output>
 <button type="button" data-jump hidden>定位最大采样差异</button></div><div class="comparison-grid" data-panes></div><div data-changes></div>`;
 document.body.append(dialog);dialog.showModal();
 const $=name=>dialog.querySelector(`[data-${name}]`),task=new Worker('/scenario-comparison-worker.js',{type:'module'}),stop=new AbortController();
 let raf,playing=false,time=0,last=0,panes=[];
 const play=$('play'),seek=$('seek'),max=()=>Number(seek.max);
 $('atlas-close').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{stop.abort();task.terminate();cancelAnimationFrame(raf);dialog.remove();},{once:true});
 function toggle(value){playing=value;play.textContent=value?'暂停':'播放';cancelAnimationFrame(raf);if(value){last=performance.now();raf=requestAnimationFrame(tick);}}
 function paint(){
  seek.value=time;$('time').textContent=`${time.toFixed(2)} / ${max().toFixed(2)} s`;
  for(const {canvas,data,note} of panes){
   if(!data)continue;
   if(data.run){const end=data.run.frames.at(-1).time,start=data.run.frames[0].time;note.textContent=time<start||time>end?'超出该版本记录时段，显示最近一帧。':'';}
   renderLibraryPreview(canvas,data,time);
  }
 }
 function tick(now){time=Math.min(max(),time+Math.max(0,now-last)/1000);last=now;paint();if(time>=max())toggle(false);else raf=requestAnimationFrame(tick);}
 play.onclick=()=>{if(time>=max())time=0;toggle(!playing);};seek.oninput=()=>{toggle(false);time=Number(seek.value);paint();};
 async function present({sides,matching,largest,viewportPoints}){
  $('status').textContent=matching?'地图文件一致，使用统一视野和场景时间。':'使用共同时间轴。地图未确认一致，分别显示各自坐标。';
  panes=sides.map((side,i)=>{
   const pane=element('section'),canvas=element('canvas'),note=element('p',side.error??side.warning);
   canvas.setAttribute('aria-label',i?'修复版地图与轨迹':'原始场景地图与轨迹');canvas.hidden=Boolean(side.error);
   pane.append(element('h3',i?'修复版':'原始场景'),canvas,note);
   if(!side.error){
    const identity=result(`${side.label??side.id} · 归档 ${side.id} · 版本 ${side.version??'历史未记录'}`);
    const metrics=result(`代表性 ${score(side,'representativeness')} · 危险性 ${score(side,'danger')} · 边缘性 ${score(side,'edge')}`);
    const evidence=element('details');evidence.append(element('summary','验证证据'),...((side.evidence.length?side.evidence:['暂无关联的逐例判定说明']).map(item=>result(item))));
    const link=element('a','打开归档 ↗');link.href='/?archive='+encodeURIComponent(side.id);link.target='_blank';link.rel='noopener';
    pane.append(identity,metrics,evidence,link);
   }
   $('panes').append(pane);return {canvas,note,data:side.error?null:{run:side.run,preview:{shapes:[]},viewportPoints}};
  });
  const ends=sides.map(side=>side.run?.frames.at(-1).time??0);seek.max=Math.max(0,...ends);play.disabled=seek.disabled=max()<=0;
  if(largest){const jump=$('jump');jump.hidden=false;jump.title=`${largest.actor} · ${largest.distance.toFixed(2)} m`;
   jump.onclick=()=>{toggle(false);time=largest.time;paint();};
   $('status').append(document.createTextNode(` 最大采样差异 ${largest.actor} · ${largest.distance.toFixed(2)} m · ${largest.time.toFixed(2)} s。`));}
  const [before,after]=sides.map(side=>side.parameters??{}),changes=element('details');changes.append(element('summary','参数差异'));
  const keys=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(key=>JSON.stringify(before[key])!==JSON.stringify(after[key]));
  for(const key of keys)changes.append(result(`${key}：${JSON.stringify(before[key])??'—'} → ${JSON.stringify(after[key])??'—'}`));
  if(!keys.length)changes.append(result('无可显示的参数差异。'));$('changes').append(changes);
  paint();
  await Promise.all(sides.map(async(side,i)=>{if(!side.map&&!side.xml)return;
   try{const preview=await buildLibraryMapPreview(side.map,{signal:stop.signal,xml:side.xml});if(stop.signal.aborted)return;panes[i].data={...panes[i].data,preview};paint();}
   catch(error){if(!stop.signal.aborted)panes[i].note.textContent='地图示意读取失败：'+error.message;}
  }));
 }
 task.onmessage=({data})=>{task.terminate();if(!stop.signal.aborted)present(data).catch(error=>{$('status').textContent=error.message;});};
 task.onerror=()=>{task.terminate();$('status').textContent='归档对比读取失败。';};
 task.postMessage({original,revision,version});
}
