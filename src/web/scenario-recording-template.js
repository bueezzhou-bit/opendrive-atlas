import {recordingActorChoices,recordingTemplate} from '/domain/scenario-recording-template.js';
import {loadLibraryReplay} from './scenario-library-preview.js';
import {readTemplateForRepair} from './scenario-library-data.js';
import {prepareLibraryUpload} from '/domain/scenario-library-upload.js';
import {saveLocalTemplate} from './scenario-library-storage.js';

export function mountRecordingTemplate(host,source,{signal,onSaved}={}){
 if(!source.controllerRecording||!source.map)return;
 const make=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const panel=make('details'),summary=make('summary','实录转轨迹副本'),note=make('p','原模板依赖实时控制器，不能直接道路适配。可将已录制行为另存为固定轨迹；副本不再生成新交通流，也不会随主车修改重新响应。'),select=make('select'),status=make('p'),save=make('button','另存可导入轨迹副本');
 panel.className='library-recording-template';select.multiple=true;select.size=7;select.setAttribute('aria-label','轨迹副本参与者');save.type='button';save.disabled=select.disabled=true;status.setAttribute('role','status');panel.append(summary,note,select,status,save);host.append(panel);
 let data,busy=false;
 const update=()=>{const n=select.selectedOptions.length;status.textContent=`已选 ${n} / ${select.options.length} 个参与者，最多 64 个，必须保留主车。按住 Ctrl 多选、Shift 连选；未选车辆不进入副本。`;save.disabled=busy||!n||n>64||![...select.selectedOptions].some(o=>o.value===(source.ego??'Ego'));};
 select.onchange=update;
 panel.addEventListener('toggle',async()=>{
  if(!panel.open||data||busy||signal?.aborted)return;busy=true;status.textContent='正在读取实录…';
  try{data=await loadLibraryReplay(source,{signal});if(signal?.aborted)return;const choices=recordingActorChoices(data.run,{ego:source.ego??'Ego'});for(const [i,c]of choices.entries()){const o=new Option(c.name+(Number.isFinite(c.distance)?' · 最近 '+c.distance.toFixed(1)+' m':''),c.name,i<32,i<32);select.add(o);}select.disabled=false;busy=false;update();}
  catch(error){if(!signal?.aborted)status.textContent=error.message;busy=false;}
 });
 save.onclick=async()=>{
  if(busy||save.disabled||signal?.aborted)return;busy=true;save.disabled=select.disabled=true;status.textContent='正在转换并校验轨迹副本…';
  try{
   const files=await readTemplateForRepair(source,{signal});if(signal?.aborted)return;
   const converted=recordingTemplate(data.run,{names:[...select.selectedOptions].map(o=>o.value),ego:source.ego??'Ego',mapName:files.map?.name,sourceId:source.id,recordingFile:source.controllerRecording.file});
   const fileName=source.file.replace(/\.xosc$/i,'-recorded.xosc'),checked=await prepareLibraryUpload({xml:converted.xml,fileName,map:files.map});
   if(!checked.importable)throw Error(checked.issues.join('；'));if(signal?.aborted)return;
   const id='local-'+crypto.randomUUID(),entry={...checked,id,title:source.title+'（实录轨迹副本）',group:source.group,ego:source.ego??'Ego',source:'原控制器实录转换',description:`固定实录 ${converted.run.duration.toFixed(2)} 秒，保留 ${converted.provenance.selectedActors.length}/${converted.provenance.totalActors} 个参与者；不是实时交通流。`,recordingProvenance:converted.provenance};
   await saveLocalTemplate({id,entry,xml:converted.xml,map:files.map,catalogs:[],preview:data.preview,created:new Date().toISOString()});
   status.textContent='已另存 '+entry.title+'；选择此副本后可导入。仍需主页已加载道路并规划路线。';await onSaved?.(entry);
  }catch(error){if(!signal?.aborted)status.textContent='转换失败：'+error.message;}
  finally{busy=false;select.disabled=false;if(!signal?.aborted){const text=status.textContent;update();status.textContent=text;}}
 };
}
