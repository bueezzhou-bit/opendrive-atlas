import {buildLibraryMapPreview,renderLibraryPreview} from './scenario-library-preview.js';

let dialog;
const element=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});

function createReplayDialog(){
 const dialog=element('dialog'),header=element('header'),heading=element('h2'),close=element('button','×'),status=element('p'),canvas=element('canvas'),controls=element('div'),play=element('button','播放'),seek=element('input'),time=element('output');
 dialog.className='task-replay-dialog';heading.id='taskReplayTitle';dialog.setAttribute('aria-labelledby',heading.id);
 close.type=play.type='button';close.setAttribute('aria-label','关闭历史回放');close.setAttribute('data-atlas-close','');close.onclick=()=>dialog.close();
 status.setAttribute('role','status');canvas.setAttribute('aria-label','历史场景轨迹');controls.className='replay-controls';seek.type='range';seek.min='0';seek.step='any';seek.setAttribute('aria-label','历史回放时间');
 header.append(heading,close);controls.append(play,seek,time);dialog.append(header,status,canvas,controls);document.body.append(dialog);
 return {dialog,heading,status,canvas,play,seek,time};
}

async function readReplay(jobId,itemId,signal){
 const response=await fetch('/api/tasks/'+encodeURIComponent(jobId)+'/items/'+encodeURIComponent(itemId)+'/replay',{signal});
 const payload=await response.json();
 if(!response.ok)throw Error(payload.error??'历史回放读取失败');
 if(!payload.run?.frames?.length||!payload.mapUrl)throw Error('历史回放缺少轨迹或来源地图');
 const url=new URL(payload.mapUrl,location.origin);
 if(url.origin!==location.origin)throw Error('历史回放地图来源无效');
 const map=await fetch(url,{signal});
 if(!map.ok)throw Error('历史回放的来源地图读取失败');
 const preview=await buildLibraryMapPreview(await map.blob(),{signal});
 return {preview,run:payload.run};
}

export async function openDistributionReplay(jobId,itemId,label){
 const view=dialog??=createReplayDialog();
 if(view.dialog.open)return;
 const controller=new AbortController(),signal=controller.signal;
 const {dialog:modal,heading,status,canvas,play,seek,time}=view;
 let frame=0,playing=false,current=0,lastTime=0,lastDraw=0;
 modal.addEventListener('close',()=>{controller.abort();cancelAnimationFrame(frame);play.onclick=seek.oninput=null;},{once:true});
 heading.textContent=label+' · 历史回放';status.textContent='正在读取已保存的轨迹与地图…';time.textContent='';
 play.disabled=seek.disabled=true;canvas.hidden=true;modal.showModal();
 try{
  const data=await readReplay(jobId,itemId,signal);
  if(signal.aborted)return;
  const end=data.run.frames.at(-1).time;
  if(!Number.isFinite(end)||end<0)throw Error('历史回放时长无效');
  seek.max=String(end);canvas.hidden=false;play.disabled=seek.disabled=end===0;
  status.textContent=data.run.ended?'自然结束 · 已保存的执行轨迹':'达到执行上限 · 已保存的执行轨迹';
  const paint=()=>{renderLibraryPreview(canvas,data,current);seek.value=String(current);time.textContent=current.toFixed(2)+' / '+end.toFixed(2)+' s';play.textContent=playing?'暂停':'播放';};
  const tick=now=>{
   current=Math.min(end,current+Math.min(.1,(now-lastTime)/1000));lastTime=now;
   if(current===end)playing=false;
   if(now-lastDraw>=45||!playing){paint();lastDraw=now;}
   if(playing)frame=requestAnimationFrame(tick);
  };
  play.onclick=()=>{cancelAnimationFrame(frame);playing=!playing;if(playing){if(current===end)current=0;lastTime=performance.now();frame=requestAnimationFrame(tick);}paint();};
  seek.oninput=()=>{cancelAnimationFrame(frame);playing=false;current=Number(seek.value);paint();};
  paint();
 }catch(error){if(!signal.aborted)status.textContent=error.message;}
}
