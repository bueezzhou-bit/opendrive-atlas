import {decodeProjectValue} from '/domain/atlas-project-codec.js';
import {scenarioPreviewHeading} from '/domain/scenario-preview-frame.js';
import {readTemplate,readTemplateForRepair,libraryURL} from './scenario-library-data.js';
import {getLocalTemplate} from './scenario-library-storage.js';
import {sampleScenario,scenarioFrameIndex} from '/domain/scenario-adapt.js';
import {boundSignalStates} from '/domain/scenario-signal-binding.js';
import {drawRuleConditions,drawRuleSignal,drawRuleVehicleLights} from './scenario-rule-preview.js';

const cache=new Map(),renderCache=new WeakMap();
const mapPreviews=new Map();
const runTracks=new WeakMap();

function visiblePaths(run){
 if(runTracks.has(run))return runTracks.get(run);
 const paths=new Map(run.entities.filter(entity=>!entity.referenceOnly).map(entity=>[entity.name,[]]));
 const lastFrame=new Map();
 for(const [index,frame] of run.frames.entries())for(const state of frame.states){
  const path=paths.get(state.name);
  if(!path||state.visible===false)continue;
  if(path.length&&(state.jump||lastFrame.get(state.name)!==index-1))path.push(null);
  const previous=path.at(-1),point=state.position;
  if(!previous||previous[0]!==point[0]||previous[2]!==point[2])path.push(point);
  lastFrame.set(state.name,index);
 }
 runTracks.set(run,paths);return paths;
}

function strokePaths(ctx,path,project){
 let a=null,b=null;
 function end(){if(b)ctx.lineTo(...b);a=b=null;}
 for(const point of path){
  if(!point){end();continue;}
  const c=project(point);
  if(!a){ctx.moveTo(...c);a=c;continue;}
  if(b){
   const dx=b[0]-a[0],dy=b[1]-a[1],nextX=c[0]-b[0],nextY=c[1]-b[1];
   if(Math.abs(dx*nextY-dy*nextX)>1e-7||dx*nextX+dy*nextY<0){ctx.lineTo(...b);a=b;}
  }
  b=c;
 }
 end();
}

async function libraryMapPreview(file){
 if(!mapPreviews.has(file)){
  const pending=fetch(libraryURL(file),{cache:'no-cache'}).then(async response=>{if(!response.ok)throw Error('匹配地图示意读取失败');return response.json();});
  mapPreviews.set(file,pending);pending.catch(()=>mapPreviews.delete(file));
  if(mapPreviews.size>16)mapPreviews.delete(mapPreviews.keys().next().value);
 }
 return mapPreviews.get(file);
}
export async function libraryPreviewData(entry,{fresh=false}={}){
 if(fresh){cache.delete(entry.id);mapPreviews.delete(entry.mapPreview);}
 if(cache.has(entry.id))return cache.get(entry.id);
 let data;if(entry.local){const response=entry.overviewLocal?null:await fetch('/api/storage/template-preview?id='+encodeURIComponent(entry.id));const projected=response?.ok?await response.json():null;if(projected?.preview){data=await decodeProjectValue(projected,async ref=>{const r=await fetch('/api/projects/blob/'+ref.hash);if(!r.ok)throw Error('模板示意资源不可用');return r.blob();});}else{const record=await getLocalTemplate(entry.id);data={preview:record.preview,run:record.run};}}
 else{let preview={shapes:[],points:[],signals:[]};if(entry.preview){const response=await fetch(libraryURL(entry.preview),{cache:'no-cache'});if(response.ok)preview=await response.json();}data={preview};}
 if(entry.mapPreview){const map=await libraryMapPreview(entry.mapPreview);data.preview={...data.preview,shapes:map.shapes,signals:data.preview.signals?.length?data.preview.signals:map.signals};}
 cache.set(entry.id,data);if(cache.size>8)cache.delete(cache.keys().next().value);return data;
}
export function renderLibraryPreview(canvas,data,time=0,{horizontal=false}={}){
 const rect=canvas.getBoundingClientRect(),height=Math.max(160,Math.min(800,Math.round(800*(rect.height||200)/(rect.width||400)))),unit=800/Math.max(200,rect.width)*.7,textSize=Math.round(14*unit);if(canvas.width!==800||canvas.height!==height){canvas.width=800;canvas.height=height;}const ctx=canvas.getContext('2d'),{preview,run}=data;let prepared=renderCache.get(canvas);if(prepared?.data!==data||prepared.height!==height||prepared.unit!==unit||prepared.horizontal!==horizontal){const heading=horizontal?scenarioPreviewHeading(data):0;ctx.fillStyle='#10242d';ctx.fillRect(0,0,800,height);
 const paths=run?visiblePaths(run):new Map((preview.tracks??[]).map(track=>[track.name,track.points]));
 const focus=preview.points??[],rulePlan=run?.rulePresentation??preview.rulePresentation;
 const facilities=[...(rulePlan?.facilities??[]).flatMap(f=>f.points??(f.position?[f.position]:[])),...(rulePlan?.controls??[]).flatMap(c=>c.position?[c.position]:[])].filter(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite));
 const c=Math.cos(heading),s=Math.sin(heading);
 let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
 function include(x,z){
  const px=x*c-z*s,py=-x*s-z*c;
  xmin=Math.min(xmin,px);xmax=Math.max(xmax,px);ymin=Math.min(ymin,py);ymax=Math.max(ymax,py);
 }
 let hasTrack=false;
 for(const path of paths.values())for(const p of path)if(p){include(p[0],p[2]);hasTrack=true;}
 if(!hasTrack)for(const {point} of focus)include(point[0],point[2]);
 if(hasTrack||focus.length)for(const p of facilities)include(p[0],p[2]);
 else for(const {positions} of preview.shapes??[])for(let i=0;i<positions.length;i+=3)include(positions[i],positions[i+2]);
 if(data.viewportPoints?.length){xmin=ymin=Infinity;xmax=ymax=-Infinity;for(const point of data.viewportPoints)include(point[0],point[2]);}
 if(!Number.isFinite(xmin)){ctx.fillStyle='#a9bfcc';ctx.font='18px sans-serif';ctx.textAlign='center';ctx.fillText('暂无可解析的地图或轨迹',400,height/2);canvas.dataset.ready='true';return;}
 const margin=hasTrack||data.viewportPoints?.length?12:focus.length?30:4;xmin-=margin;xmax+=margin;ymin-=margin;ymax+=margin;
 const scale=Math.min(748/Math.max(30,xmax-xmin),(height-40)/Math.max(30,ymax-ymin)),
  centerX=(xmin+xmax)/2,centerY=(ymin+ymax)/2,
  project=p=>[400+(p[0]*c-p[2]*s-centerX)*scale,height/2-(-p[0]*s-p[2]*c-centerY)*scale];
 function mesh(field,color){ctx.fillStyle=color;ctx.beginPath();for(const shape of preview.shapes??[]){const p=shape[field]??[];for(let i=0;i+8<p.length;i+=9){ctx.moveTo(...project(p.slice(i,i+3)));ctx.lineTo(...project(p.slice(i+3,i+6)));ctx.lineTo(...project(p.slice(i+6,i+9)));ctx.closePath();}}ctx.fill();}
 mesh('positions','#415460');mesh('white','#dce5e7');mesh('yellow','#d9c25f');
 const entities=run?.entities??[],names=entities.length?entities.filter(e=>!e.referenceOnly).map(e=>e.name):(preview.points??[]).map(p=>p.name),palette=['#5de0c7','#f596a8','#ffd479','#a5bcff'];
 for(const [i,name] of (run?names:[...paths.keys()]).entries()){
  const path=paths.get(name);
  if(!path?.length)continue;
  ctx.strokeStyle=palette[i%palette.length];ctx.lineWidth=2;ctx.setLineDash([6,4]);ctx.beginPath();
  strokePaths(ctx,path,project);ctx.stroke();ctx.setLineDash([]);
 }
 const background=document.createElement('canvas');background.width=800;background.height=height;background.getContext('2d').drawImage(canvas,0,0);prepared={data,horizontal,heading,background,project,names,palette,entities,scale,height,unit};renderCache.set(canvas,prepared);}
 ctx.drawImage(prepared.background,0,0);const {project,names,palette,entities,scale}=prepared;
 drawRuleConditions(ctx,data,project,time,unit,height);
 const frame=run?.frames[scenarioFrameIndex(run.frames,time)];
 const states=run?sampleScenario(run,time).filter(s=>s.visible!==false&&!entities.find(e=>e.name===s.name)?.referenceOnly):preview.points?.map(p=>({name:p.name,position:p.point,heading:p.heading??0,lights:p.lights}))??[];
 for(const [i,s]of states.entries()){const [x,y]=project(s.position),entity=entities.find(e=>e.name===s.name),length=Math.max(12*unit,Math.min(28*unit,(entity?.dimensions?.length??4.5)*scale)),width=Math.max(7*unit,Math.min(14*unit,(entity?.dimensions?.width??1.8)*scale));ctx.save();ctx.translate(x,y);ctx.rotate(-((s.heading??0)-prepared.heading));ctx.fillStyle=palette[names.indexOf(s.name)%palette.length]??palette[i%palette.length];ctx.strokeStyle='#06151d';ctx.lineWidth=1.4;ctx.beginPath();ctx.roundRect(-length/2,-width/2,length,width,2);ctx.fill();ctx.stroke();ctx.fillStyle='#183442';ctx.fillRect(length*.06,-width*.34,length*.18,width*.68);ctx.strokeStyle='#e4fbff';ctx.beginPath();ctx.moveTo(length/2+3,0);ctx.lineTo(length/2+10,0);ctx.lineTo(length/2+6,-3);ctx.stroke();drawRuleVehicleLights(ctx,s,length,width,unit);if(s.name==='Ego'&&run?.rulePresentation?.cargoPlacard&&frame?.ruleStates?.RuleState_warningLabel==='present-local'){ctx.fillStyle='#ffb13a';ctx.fillRect(-length*.2,-width*.32,length*.4,width*.64);ctx.fillStyle='#17212b';ctx.font=Math.max(7,Math.round(width*.7))+'px sans-serif';ctx.textAlign='center';ctx.fillText('!',0,width*.22);ctx.textAlign='start';}ctx.restore();ctx.fillStyle='#e3f2f5';ctx.font=textSize+'px sans-serif';ctx.fillText(s.name,x+10,y+(i%2?18*unit:-12*unit));}
 const heads=run?.bindings?.length?boundSignalStates(run,frame,run.bindings,time):run?.sourceSignals?.length?boundSignalStates(run,frame,run.sourceSignals.map(s=>({...s,key:JSON.stringify([s.roadId,s.id]),source:'signal:'+s.id})),time):(preview.signals??[]);
 for(const head of heads){const p=head.position??head.p;if(!p)continue;const [x,y]=project(p);if(drawRuleSignal(ctx,data,head,x,y,unit))continue;ctx.fillStyle='#07131b';ctx.fillRect(x-5*unit,y-14*unit,10*unit,28*unit);for(const [i,color]of ['red','yellow','green'].entries()){ctx.beginPath();ctx.arc(x,y+(-9+i*9)*unit,3*unit,0,Math.PI*2);ctx.fillStyle=head[color]?({red:'#ff646c',yellow:'#ffd768',green:'#56e4ae'})[color]:'#46515a';ctx.fill();}}
 if(!canvas.closest('.thumbnail')){ctx.fillStyle='#a7beca';ctx.font='14px sans-serif';ctx.fillText(run?(data.recording?'原控制器实录 · ':'本地执行回放 · ')+time.toFixed(1)+' s':preview.label??'来源地图 · 初始位置 / 朝向示意',14,height-12);if(preview.unresolved?.length)ctx.fillText('部分初始位置待执行解析',535,height-12);}canvas.dataset.ready='true';canvas.dataset.time=String(time);canvas.dataset.heading=String(prepared.heading);
}
export function buildLibraryMapPreview(file,{signal,xml}={}){
 signal?.throwIfAborted();
 const worker=new Worker('/scenario-library-preview-worker.js',{type:'module'});
 return new Promise((resolve,reject)=>{
  const finish=(error,value)=>{signal?.removeEventListener('abort',cancel);worker.terminate();if(error)reject(error);else resolve(value);};
  const cancel=()=>finish(signal.reason);
  signal?.addEventListener('abort',cancel,{once:true});
  worker.onmessage=({data})=>finish(data.error?Error(data.error):null,data.preview);
  worker.onerror=()=>finish(Error('地图示意生成失败'));
  worker.onmessageerror=()=>finish(Error('地图示意读取失败'));
  try{worker.postMessage({file,xml});}catch(error){finish(error);}
 });
}
export async function loadLibraryReplay(entry,{signal,onStatus}={}){
 const cached=await libraryPreviewData(entry);if(cached.run)return cached;
 if(entry.local){const record=await getLocalTemplate(entry.id);if(record?.run?.frames?.length){const data={...cached,run:record.run};cache.set(entry.id,data);return data;}}
 if(entry.controllerRecording||entry.referenceReplay){
  onStatus?.(entry.referenceReplay?'正在加载测试项参考轨迹…':'正在加载原控制器的本机实录…');
  const recordingInfo=entry.controllerRecording??entry.referenceReplay;
  const response=await fetch(libraryURL(recordingInfo.file),{signal,cache:'no-cache'});
  if(!response.ok||!response.body)throw Error('原控制器实录读取失败');
  const recording=new Response(response.body.pipeThrough(new DecompressionStream('gzip')));
  const run=await recording.json();
  if(!run.frames?.length)throw Error('原控制器实录没有可用帧');
  const data={preview:cached.preview,run,recording:entry.controllerRecording,reference:entry.referenceReplay};cache.set(entry.id,data);return data;
 }
 if(entry.replayWithoutRoad){
  onStatus?.('正在执行世界坐标场景…');
  const [{inspectScenario},{scenarioTerminationPlan},{createScenarioCompiler}]=await Promise.all([
   import('/domain/scenario-import.js'),import('/domain/scenario-termination-policy.js'),import('./viewer-scenario-compile.js')
  ]);
  const {xml,catalogs}=await readTemplateForRepair(entry,{signal}),{root}=inspectScenario(xml);
  const {prepareLibraryUpload}=await import('/domain/scenario-library-upload.js');
  const map=new File(['<OpenDRIVE><header revMajor="1" revMinor="4"/></OpenDRIVE>'],'empty-preview.xodr',{type:'application/xml'});
  const checked=await prepareLibraryUpload({xml,fileName:entry.file,map,catalogs},{detailed:true});
  if(!checked.entry.importable)throw Error(checked.entry.issues.join('；'));
  const plan=scenarioTerminationPlan(root);
  const run=await createScenarioCompiler().executeSource(map,{xml,catalogs:checked.catalogs.map(c=>c.xml),duration:plan.duration,terminationPolicy:plan.source},{signal});
  if(!run.frames.length)throw Error('内核未返回有效回放帧');
  const data={preview:cached.preview,run};cache.set(entry.id,data);return data;
 }
 if(!entry.importable)throw Error(entry.issues.join('；')||'源场景含当前不支持的动作，无法执行回放');
 onStatus?.('正在读取来源地图与目录…');const files=await readTemplate(entry);if(signal?.aborted)throw new DOMException('已取消','AbortError');
 const preview=await buildLibraryMapPreview(files.map,{signal});
  onStatus?.('正在后台执行源场景，生成轨迹与信号回放…');
  const [xml,{createScenarioCompiler}]=await Promise.all([files.scenario.text(),import('./viewer-scenario-compile.js')]);
  const run=await executeLibrarySource(createScenarioCompiler(),entry,files,xml,{},signal);
  const data={preview,run};cache.set(entry.id,data);return data;
}
export async function executeLibrarySource(compiler,entry,files,xml,parameters,signal){
 const [{inspectScenario},{LIBRARY_REPLAY_DURATION_CAP,scenarioTerminationPlan}]=await Promise.all([
  import('/domain/scenario-import.js'),import('/domain/scenario-termination-policy.js')
 ]);
 const {root}=inspectScenario(xml),libraryReplay=entry.extendedReplay===true&&!entry.local;
 const plan=scenarioTerminationPlan(root,{parameters,...(libraryReplay?{libraryReplay,maxDuration:LIBRARY_REPLAY_DURATION_CAP}:{})});
 return compiler.executeSource(files.map,{xml,catalogs:files.catalogs.map(c=>c.xml),parameters,duration:plan.duration,terminationPolicy:plan.source,libraryReplay},{signal});
}
