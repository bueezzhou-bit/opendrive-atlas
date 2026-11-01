import {readTemplate,libraryURL} from './scenario-library-data.js';
import {getLocalTemplate} from './scenario-library-storage.js';
import {inspectScenario,inferScenarioDuration} from '/domain/scenario-import.js';
import {sampleScenario} from '/domain/scenario-adapt.js';
import {boundSignalStates} from '/domain/scenario-signal-binding.js';

const cache=new Map(),renderCache=new WeakMap();
export async function libraryPreviewData(entry){
 if(cache.has(entry.id))return cache.get(entry.id);
 let data;if(entry.local){const record=await getLocalTemplate(entry.id);data={preview:record.preview,run:record.run};}
 else{let preview={shapes:[],points:[],signals:[]};if(entry.preview){const response=await fetch(libraryURL(entry.preview),{cache:'no-cache'});if(response.ok)preview=await response.json();}data={preview};}
 cache.set(entry.id,data);if(cache.size>8)cache.delete(cache.keys().next().value);return data;
}
export function renderLibraryPreview(canvas,data,time=0){
 const rect=canvas.getBoundingClientRect(),height=Math.max(160,Math.min(800,Math.round(800*(rect.height||200)/(rect.width||400)))),unit=800/Math.max(200,rect.width)*.7,textSize=Math.round(14*unit);if(canvas.width!==800||canvas.height!==height){canvas.width=800;canvas.height=height;}const ctx=canvas.getContext('2d'),{preview,run}=data;let prepared=renderCache.get(canvas);if(prepared?.data!==data||prepared.height!==height||prepared.unit!==unit){ctx.fillStyle='#10242d';ctx.fillRect(0,0,800,height);
 const world=[];for(const shape of preview.shapes??[])for(let i=0;i<shape.positions.length;i+=3)world.push([shape.positions[i],-shape.positions[i+2]]);
 const track=run?.frames.flatMap(f=>f.states.filter(s=>s.visible!==false&&!run.entities.find(e=>e.name===s.name)?.referenceOnly).map(s=>[s.position[0],-s.position[2]]))??(preview.tracks??[]).flatMap(t=>t.points.map(p=>[p[0],-p[2]]));
 const focus=track.length?track:(preview.points??[]).map(p=>[p.point[0],-p.point[2]]),bounds=focus.length?focus:world;
 if(!bounds.length){ctx.fillStyle='#a9bfcc';ctx.font='18px sans-serif';ctx.textAlign='center';ctx.fillText('暂无可解析的地图或轨迹',400,height/2);canvas.dataset.ready='true';return;}
 let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;for(const [x,y]of bounds){xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);}const margin=track.length?12:focus.length?30:4;xmin-=margin;xmax+=margin;ymin-=margin;ymax+=margin;
 const scale=Math.min(748/Math.max(30,xmax-xmin),(height-40)/Math.max(30,ymax-ymin)),project=p=>[400+(p[0]-(xmin+xmax)/2)*scale,height/2-(-p[2]-(ymin+ymax)/2)*scale];
 function mesh(field,color){ctx.fillStyle=color;ctx.beginPath();for(const shape of preview.shapes??[]){const p=shape[field]??[];for(let i=0;i+8<p.length;i+=9){ctx.moveTo(...project(p.slice(i,i+3)));ctx.lineTo(...project(p.slice(i+3,i+6)));ctx.lineTo(...project(p.slice(i+6,i+9)));ctx.closePath();}}ctx.fill();}
 mesh('positions','#415460');mesh('white','#dce5e7');mesh('yellow','#d9c25f');
 const entities=run?.entities??[],names=entities.length?entities.filter(e=>!e.referenceOnly).map(e=>e.name):(preview.points??[]).map(p=>p.name),palette=['#5de0c7','#f596a8','#ffd479','#a5bcff'];
 if(run)for(const [i,name]of names.entries()){
  ctx.strokeStyle=palette[i%palette.length];ctx.lineWidth=2;ctx.setLineDash([6,4]);ctx.beginPath();let started=false;
  for(const frame of run.frames){const s=frame.states.find(s=>s.name===name);if(!s||s.visible===false){started=false;continue;}const p=project(s.position);if(!started||s.jump)ctx.moveTo(...p);else ctx.lineTo(...p);started=true;}ctx.stroke();ctx.setLineDash([]);
 }
 if(!run)for(const [i,track]of (preview.tracks??[]).entries()){ctx.strokeStyle=palette[i%palette.length];ctx.lineWidth=2;ctx.setLineDash([6,4]);ctx.beginPath();track.points.forEach((p,j)=>j?ctx.lineTo(...project(p)):ctx.moveTo(...project(p)));ctx.stroke();ctx.setLineDash([]);}
 const background=document.createElement('canvas');background.width=800;background.height=height;background.getContext('2d').drawImage(canvas,0,0);prepared={data,background,project,names,palette,entities,scale,height,unit};renderCache.set(canvas,prepared);}
 ctx.drawImage(prepared.background,0,0);const {project,names,palette,entities,scale}=prepared;
 const states=run?sampleScenario(run,time).filter(s=>s.visible!==false&&!entities.find(e=>e.name===s.name)?.referenceOnly):preview.points?.map(p=>({name:p.name,position:p.point,heading:p.heading??0}))??[];
 for(const [i,s]of states.entries()){const [x,y]=project(s.position),entity=entities.find(e=>e.name===s.name),length=Math.max(12*unit,Math.min(28*unit,(entity?.dimensions?.length??4.5)*scale)),width=Math.max(7*unit,Math.min(14*unit,(entity?.dimensions?.width??1.8)*scale));ctx.save();ctx.translate(x,y);ctx.rotate(-(s.heading??0));ctx.fillStyle=palette[names.indexOf(s.name)%palette.length]??palette[i%palette.length];ctx.strokeStyle='#06151d';ctx.lineWidth=1.4;ctx.beginPath();ctx.roundRect(-length/2,-width/2,length,width,2);ctx.fill();ctx.stroke();ctx.fillStyle='#183442';ctx.fillRect(length*.06,-width*.34,length*.18,width*.68);ctx.strokeStyle='#e4fbff';ctx.beginPath();ctx.moveTo(length/2+3,0);ctx.lineTo(length/2+10,0);ctx.lineTo(length/2+6,-3);ctx.stroke();ctx.restore();ctx.fillStyle='#e3f2f5';ctx.font=textSize+'px sans-serif';ctx.fillText(s.name,x+10,y+(i%2?18*unit:-12*unit));}
 const frame=run?.frames.findLast(f=>f.time<=time)??run?.frames[0];
 const heads=run?.bindings?.length?boundSignalStates(run,frame,run.bindings,time):run?.sourceSignals?.length?boundSignalStates(run,frame,run.sourceSignals.map(s=>({...s,key:JSON.stringify([s.roadId,s.id]),source:'signal:'+s.id})),time):(preview.signals??[]);
 for(const head of heads){const p=head.position??head.p;if(!p)continue;const [x,y]=project(p);ctx.fillStyle='#07131b';ctx.fillRect(x-5*unit,y-14*unit,10*unit,28*unit);for(const [i,color]of ['red','yellow','green'].entries()){ctx.beginPath();ctx.arc(x,y+(-9+i*9)*unit,3*unit,0,Math.PI*2);ctx.fillStyle=head[color]?({red:'#ff646c',yellow:'#ffd768',green:'#56e4ae'})[color]:'#46515a';ctx.fill();}}
 if(!canvas.closest('.thumbnail')){ctx.fillStyle='#a7beca';ctx.font='14px sans-serif';ctx.fillText(run?'本地执行回放 · '+time.toFixed(1)+' s':'来源地图 · 初始位置 / 朝向示意',14,height-12);if(preview.unresolved?.length)ctx.fillText('部分初始位置待执行解析',535,height-12);}canvas.dataset.ready='true';canvas.dataset.time=String(time);
}
export async function loadLibraryReplay(entry,{signal,onStatus}={}){
 const cached=await libraryPreviewData(entry);if(cached.run)return cached;
 if(!entry.importable)throw Error(entry.issues.join('；')||'源场景含当前不支持的动作，无法执行回放');
 onStatus?.('正在读取来源地图与目录…');const files=await readTemplate(entry);if(signal?.aborted)throw new DOMException('已取消','AbortError');
 const worker=new Worker('/scenario-library-preview-worker.js',{type:'module'});let rejectMap;const cancel=()=>{worker.terminate();rejectMap?.(new DOMException('已取消','AbortError'));};signal?.addEventListener('abort',cancel,{once:true});
 try{
  const preview=await new Promise((resolve,reject)=>{rejectMap=reject;worker.onmessage=({data})=>{rejectMap=null;data.error?reject(Error(data.error)):resolve(data.preview);};worker.onerror=()=>reject(Error('地图示意生成失败'));worker.postMessage({file:files.map});});
  onStatus?.('正在后台执行源场景，生成轨迹与信号回放…');const upload=await fetch('/api/scenario/map',{method:'POST',body:files.map,signal}),map=await upload.json();if(!upload.ok)throw Error(map.error??'来源地图读取失败');
  const xml=await files.scenario.text(),info=inspectScenario(xml),duration=Math.min(180,inferScenarioDuration(info.root)??30);
  const response=await fetch('/api/scenario/compile',{method:'POST',headers:{'content-type':'application/json'},signal,body:JSON.stringify({xml,mapToken:map.token,catalogs:files.catalogs.map(c=>c.xml),duration})}),run=await response.json();if(!response.ok)throw Error(run.error??'源场景执行失败');
  const data={preview,run};cache.set(entry.id,data);return data;
 }finally{worker.terminate();signal?.removeEventListener('abort',cancel);}
}
