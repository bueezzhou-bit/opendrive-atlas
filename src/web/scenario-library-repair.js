import {buildLibraryMapPreview,executeLibrarySource,renderLibraryPreview} from './scenario-library-preview.js';
import {readTemplateForRepair} from './scenario-library-data.js';
import {saveLocalTemplate} from './scenario-library-storage.js';
import {prepareLibraryUpload} from '/domain/scenario-library-upload.js';
import {resolveScenarioDependencies} from '/domain/scenario-dependencies.js';
import {scenarioUploadedEntries} from './viewer-scenario-files.js';
import {prepareScenario} from '/domain/scenario-import.js';
import {createScenarioCompiler} from './viewer-scenario-compile.js';

export function mountLibraryRepair(host,source,{signal,onSaved}={}){
 const make=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 const panel=make('details'),heading=make('summary','模板依赖修复台'),status=make('p','展开后读取模板依赖。'),findings=make('ul'),files=make('ul'),actions=make('div');
 panel.className='library-repair';status.setAttribute('role','status');actions.className='library-repair-actions';panel.append(heading,status,findings,files,actions);host.append(panel);
 const button=(text,fn)=>{const b=make('button',text);b.type='button';b.onclick=()=>work(fn);actions.append(b);return b;};
 const picker=(text,accept,multiple)=>{const label=make('label',text),input=make('input');input.type='file';input.accept=accept;input.multiple=multiple;label.append(input);actions.append(label);return input;};
 const map=picker('补选来源 XODR','.xodr',false),catalogs=picker('补选 Catalog','.xosc',true),preflight=button('预检',check),trial=button('试跑',execute),save=button('另存修复模板',persist);
 const search=button('检索本机示例依赖',searchLocal),folder=make('input'),choose=make('button','选择依赖文件夹');
 folder.type='file';folder.webkitdirectory=true;folder.multiple=true;folder.hidden=true;
 choose.type='button';choose.onclick=()=>folder.click();actions.append(choose,folder);
 const playback=make('section'),canvas=make('canvas'),controls=make('div'),play=make('button','播放'),seek=make('input'),time=make('span');
 playback.className='library-repair-playback';controls.className='replay-controls';play.type='button';seek.type='range';seek.min='0';seek.step='0.01';seek.setAttribute('aria-label','试跑回放时间');controls.append(play,seek,time);playback.append(canvas,controls);playback.hidden=true;panel.append(playback);
 let data,checked,busy=false,trialResult,replay,animation=0;
 function stop(){cancelAnimationFrame(animation);animation=0;play.textContent='播放';}
 signal?.addEventListener('abort',stop,{once:true});
 panel.addEventListener('toggle',()=>{if(!panel.open)stop();else if(replay)paint(Number(seek.value));});
 function paint(t){renderLibraryPreview(canvas,replay,t,{horizontal:true});seek.value=String(t);time.textContent=t.toFixed(2)+' / '+Number(seek.max).toFixed(2)+' s';}
 seek.oninput=()=>{stop();paint(Number(seek.value));};
 play.onclick=()=>{
  if(animation){stop();return;}
  const max=Number(seek.max),start=Number(seek.value)>=max?0:Number(seek.value),began=performance.now();
  play.textContent='暂停';const tick=now=>{const t=Math.min(max,start+(now-began)/1000);paint(t);if(t>=max)stop();else animation=requestAnimationFrame(tick);};
  animation=requestAnimationFrame(tick);
 };
 function clearReplay(){stop();replay=null;playback.hidden=true;}

 function sync(){
  map.disabled=catalogs.disabled=preflight.disabled=search.disabled=choose.disabled=busy||!data;
  trial.disabled=save.disabled=busy||!checked?.entry.importable;
  for(const remove of files.querySelectorAll('button'))remove.disabled=busy;
 }
 async function work(fn){
  if(busy||signal?.aborted)return;busy=true;sync();
  try{await fn();}catch(error){if(!signal?.aborted)status.textContent=error.message;}finally{busy=false;sync();}
 }
 function renderFiles(){
  files.replaceChildren(make('li',data.map?'来源地图：'+data.map.name:source.replayWithoutRoad||source.sceneGraphOnly?'源文件未声明 XODR，仅声明三维背景':'来源地图未选'));
  for(const [i,catalog]of data.catalogs.entries()){
   const row=make('li',catalog.name+' '),remove=make('button','移除');
   remove.type='button';remove.setAttribute('aria-label','移除目录文件 '+catalog.name);
   remove.onclick=()=>work(async()=>{data.catalogs.splice(i,1);await check();});row.append(remove);files.append(row);
  }
 }
 async function check(){
  checked=null;trialResult=null;clearReplay();renderFiles();findings.replaceChildren();status.textContent='正在预检…';
  if(source.replayWithoutRoad&&!data.map){
   status.textContent='此模板按世界坐标执行，可在左侧查看回放。道路适配需要另行准备适用的 XODR。';
   return;
  }
  checked=await prepareLibraryUpload({...data,fileName:source.file},{detailed:true});
  if(checked.entry.importable)try{prepareScenario(data.xml,'preview.xodr',checked.catalogs.map(c=>c.xml));}catch(error){checked.entry.issues.push(error.message);checked.entry.importable=false;}
  for(const issue of checked.entry.issues)findings.append(make('li',issue));
  if(checked.entry.issues.length)for(const issue of data.issues)findings.append(make('li',issue));
  for(const {type,owner}of checked.restrictedActions)findings.append(make('li','受限动作：'+type+(owner?' · '+owner:'')));
  status.textContent=checked.entry.importable?'预检通过。可以试跑或另存修复模板。':'预检发现待处理项。补齐后会重新检查；同名冲突可移除其中一个来源文件。';
 }
 async function applyDependencies(result){
  if(result.conflicts?.length)throw Error(result.conflicts.join('；'));
  const added=result.catalogs.filter(candidate=>!data.catalogs.some(existing=>existing.xml===candidate.xml));
  if(data.catalogs.length+added.length>16)throw Error('合并后超过 16 个 Catalog 文件，请先移除多余的来源文件');
  if(result.map&&!data.map)data.map=result.map;
  data.catalogs.push(...added);
  await check();
  const notes=[result.scenarioPath,result.mapPath,...(result.missing??[]).map(name=>'未找到目录条目：'+name),result.mapWarning,...(result.conflicts??[])].filter(Boolean);
  if(notes.length)findings.append(make('li','路径检索：'+notes.join('；')));
 }
 async function searchLocal(){
  status.textContent='正在按 XOSC 声明检索已配置的本机示例目录…';
  const response=await fetch('/api/scenario/dependencies',{method:'POST',headers:{'content-type':'application/json'},signal,body:JSON.stringify({xml:data.originalXml??data.xml,name:source.file})});
  const result=await response.json();
  if(!response.ok||!result.matched)throw Error(result.error??result.reason??'本机依赖检索失败');
  if(result.map){result.mapPath=result.map.path;result.map=new File([result.map.xml],result.map.name,{type:'application/xml'});}
  await applyDependencies(result);
 }
 folder.onchange=()=>{
  const entries=scenarioUploadedEntries(folder.files);folder.value='';
  if(entries.length)work(async()=>{
   status.textContent='正在按 XOSC 声明检索所选目录…';
   await applyDependencies(await resolveScenarioDependencies(data.originalXml??data.xml,source.file,entries,{collectConflicts:true,inspectOnly:true}));
  });
 };
 async function execute(){
  if(!checked?.entry.importable)return;
  clearReplay();trialResult=null;
  status.textContent='正在本机试跑…';
  const run=await executeLibrarySource(createScenarioCompiler(),source,{map:data.map,catalogs:checked.catalogs},data.xml,{},signal);
  trialResult=run.ended===true;
  const resultText=(trialResult?'试跑自然结束':'试跑到达执行窗口，未自然结束')+' · '+run.frames.length+' 帧';
  status.textContent=resultText;
  if(!run.frames.length)return;
  let preview;
  try{preview=await buildLibraryMapPreview(data.map,{signal});}
  catch(error){if(!signal?.aborted)status.textContent=resultText+'；地图示意生成失败，仍可查看轨迹。';preview={shapes:[],signals:[],points:[]};}
  if(signal?.aborted)return;
  replay={preview,run};seek.max=String(run.frames.at(-1).time);play.disabled=Number(seek.max)<=0;playback.hidden=false;paint(0);
 }
 async function persist(){
  if(!checked?.entry.importable)return;
  const id='local-'+crypto.randomUUID(),entry={...checked.entry,id,title:source.title.slice(0,91)+'（修复副本）',group:source.group,validation:trialResult?'本机试跑自然结束':'待运行验证'};
  await saveLocalTemplate({id,entry,xml:data.xml,map:data.map,catalogs:checked.catalogs,preview:replay?.preview??{},...(trialResult&&replay&&JSON.stringify(replay.run).length<=2_000_000?{run:replay.run}:{}),created:new Date().toISOString()});
  status.textContent='已另存到场景库：'+entry.title;await onSaved?.(entry);
 }
 map.onchange=()=>work(async()=>{const file=map.files[0];if(!file)return;if(file.size>512*1024*1024)throw Error('来源地图超过 512 MiB');data.map=file;await check();});
 catalogs.onchange=()=>work(async()=>{
  const selected=[...catalogs.files];catalogs.value='';
  if(data.catalogs.length+selected.length>16||selected.some(f=>f.size>8*1024*1024))throw Error('最多 16 个 Catalog 文件，单个不超过 8 MiB');
  data.catalogs.push(...await Promise.all(selected.map(async f=>({name:f.name,xml:await f.text()}))));await check();
 });
 panel.addEventListener('toggle',()=>{if(panel.open&&!data)work(async()=>{data=await readTemplateForRepair(source,{signal});await check();});});
 sync();return panel;
}
