import {restartAtlasRuntime} from './atlas-runtime-restart.js';
import {queryAtlasRuntime} from './atlas-runtime-info.js';
import {installStoragePanel} from './scenario-storage-panel.js';

const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
let editorRestartSave;
export function registerAtlasRestartSave(save,hasWorkingMap){editorRestartSave={save,hasWorkingMap};}
export function setupAtlasRuntimeStatus(){
 const header=document.querySelector('body>header');if(!header||document.getElementById('atlasRuntimeButton'))return;
 const css=node('link');css.rel='stylesheet';css.href='/atlas-runtime-status.css';document.head.append(css);
 const button=node('button');button.id='atlasRuntimeButton';button.type='button';button.className='atlas-runtime-button';const dot=node('span','●'),text=node('span','检测后台');text.className='runtime-button-text';dot.setAttribute('aria-hidden','true');button.append(dot,text);button.setAttribute('aria-label','查看本机后台状态');
 // The library still uses the legacy brand/local header classes.
 const actions=header.querySelector('.atlas-header-actions');if(actions&&location.pathname!=='/task-center.html'&&!document.querySelector('a[href="/task-center.html"]')){const link=node('a','任务中心 ↗');link.href='/task-center.html';link.className='atlas-header-button';actions.append(link);}for(const label of header.querySelectorAll('.atlas-header-status,.local'))if(/不上传云端/.test(label.textContent))label.remove();const brand=header.querySelector('.atlas-brand,.brand');if(brand)brand.after(button);else header.prepend(button);
 const dialog=node('dialog');dialog.id='atlasRuntimeDialog';dialog.setAttribute('aria-labelledby','atlasRuntimeTitle');const heading=node('div'),title=node('h2','本机后台状态'),close=node('button','×');title.id='atlasRuntimeTitle';heading.className='runtime-dialog-heading';close.type='button';close.setAttribute('aria-label','关闭');close.title='关闭';close.setAttribute('data-atlas-close','');heading.append(title,close);const body=node('div'),status=node('p','正在检测…'),details=node('dl'),note=node('p','保存或导出当前工作后，再更新后台服务。重新检测不会刷新页面；重启会使旧地图令牌失效。'),retry=node('button','重新检测');body.className='runtime-dialog-body';note.className='runtime-note';status.setAttribute('role','status');retry.type='button';body.append(node('p','本地处理 · 不上传云端'),status,details,note,retry);dialog.append(heading,body);document.body.append(dialog);let controller=null,sequence=0,currentRuntime=null,restartBusy=false;const restartController=new AbortController();
 const runtimeCard=node('section');runtimeCard.className='runtime-status-card';runtimeCard.append(...body.childNodes);body.append(runtimeCard);const storageActions=node('div');storageActions.className='runtime-storage-actions';body.append(storageActions);const storagePanel=installStoragePanel(storageActions,{inline:true});dialog.addEventListener('close',()=>storagePanel.stop());
 const restart=node('button','重启后台');restart.id='atlasRuntimeRestart';restart.type='button';restart.disabled=true;
 const runtimeActions=node('div');runtimeActions.className='runtime-actions';runtimeCard.append(runtimeActions);runtimeActions.append(retry,restart);
 restart.onclick=async()=>{
  if(restartBusy||!currentRuntime)return;
  const save=editorRestartSave?.hasWorkingMap()?editorRestartSave.save:null;
  const prompt=save?'保存当前编辑器的项目版本并重启后台？如有其他编辑器标签页，请先保存各自的工作。':'请确认当前地图、场景及结果已保存或导出。重启将保留持久任务检查点，任务可在重启后继续；旧地图副本会失效。现在重启后台？';
  if(!window.confirm(prompt))return;
  restartBusy=true;restart.disabled=true;retry.disabled=true;button.setAttribute('aria-busy','true');
  try{
   if(save){
    status.textContent='正在保存当前项目版本…';
    try{await save();}catch(error){throw Error('项目保存失败，后台未重启：'+error.message);}
   }
   await restartAtlasRuntime({runtime:currentRuntime,signal:restartController.signal,onStatus:message=>status.textContent=message});
   await check();storagePanel.refresh();
   status.textContent=(save?'项目版本已保存，':'')+'后台重启完成。当前编辑器会按需重新上传地图，持久任务可在任务中心继续。';
  }catch(error){
   status.textContent=error.name==='TimeoutError'?'后台重连超时，请检查启动后台的终端，再点击重新检测。':error.message;
  }finally{restartBusy=false;retry.disabled=false;restart.disabled=!currentRuntime?.restartSupported;button.removeAttribute('aria-busy');}
 };
 close.onclick=()=>dialog.close();button.onclick=()=>{dialog.showModal();storagePanel.refresh();};
 async function check(){
  const token=++sequence;controller?.abort();controller=new AbortController();retry.disabled=true;button.setAttribute('aria-busy','true');
  try{const result=await queryAtlasRuntime({signal:controller.signal});if(token!==sequence)return;currentRuntime=result.runtime?{...result.runtime,restartSupported:result.restartSupported}:null;restart.disabled=restartBusy||!result.restartSupported;restart.title=result.restartSupported?'保存检查点并重启本机后台':'当前启动方式未启用页面重启，请通过 npm.cmd start 启动一次';note.textContent=result.restartSupported?'请先保存当前工作。重启会保留持久任务检查点；前台计算需先停止，旧地图副本会失效。':'当前后台尚未启用页面重启。通过 npm.cmd start 启动一次后，可使用此按钮。请先保存当前工作。';button.dataset.state=result.state;text.textContent=result.state==='ready'?'后台就绪':'后台需更新';status.textContent=result.reasons.length?result.reasons.join('；')+'。':'当前构建与运行服务一致。';details.replaceChildren();const r=result.runtime,c=result.capacity;for(const [label,value]of [['版本',result.version],['运行构建',r?.buildId??'未提供'],['磁盘构建',r?.sourceBuildId??'未提供'],['启动时间',r?new Date(r.startedAt).toLocaleString('zh-CN'):'未提供'],['进程',r?.processId??'未提供'],['项目目录',r?.projectDirectory??'未提供'],['Node / 场景内核',r?`${r.nodeVersion} / ${r.engineVersion}`:'未提供'],['并行能力',c?`${c.maxConcurrency} 路 · 当前占用 ${c.active} 路`:'未提供，生成按单路降级']])details.append(node('dt',label),node('dd',String(value)));button.title=status.textContent;}
  catch(error){if(token!==sequence||error.name==='AbortError')return;currentRuntime=null;restart.disabled=true;button.dataset.state='offline';text.textContent='后台不可用';status.textContent=error.message;details.replaceChildren();button.title=error.message;}
  finally{if(token===sequence){retry.disabled=false;button.removeAttribute('aria-busy');}}
 }
 retry.onclick=()=>{if(!restartBusy)check();};window.addEventListener('pagehide',()=>{sequence++;controller?.abort();restartController.abort();},{once:true});check();
}
if(typeof document!=='undefined')setupAtlasRuntimeStatus();
