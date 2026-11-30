import {flushLocalDatabase} from './local-database.js';
let popup,lastSyncError='';
export function installDatabaseSettings(host){
 const button=document.createElement('button');button.type='button';button.textContent='数据库设置';host.append(button);button.onclick=()=>openDatabaseSettings();return button;
}
const size=bytes=>(bytes/1024**3).toFixed(2)+' GiB';
async function loadStorageState(dialog){
 const response=await fetch('/api/storage/status',{cache:'no-store'});
 if(!response.ok)throw Error('当前后台未启用数据库接口，需要更新后台服务');
 const state=await response.json(),$=s=>dialog.querySelector(s);
 $('[data-directory]').textContent=state.directory;
 $('[data-config]').textContent=state.configurationFile?'路径配置：'+state.configurationFile+'（另有 .bak 备份）。已配置目录不可用时会报错，不会回退新建数据库。':'';
 $('[data-info]').textContent='SQLite：'+state.database+' · '+state.records+' 条归档记录 · 当前磁盘可用 '+size(state.availableBytes);
 $('[data-pending]').hidden=!state.restartRequired;
 $('[data-pending]').textContent=state.restartRequired?'重启后切换到：'+state.configuredPath+'。请重启后台以启用新目录；切换前已暂停数据库写入。':'';
 $('[data-path]').value=state.configuredPath??state.directory;
 $('[data-apply]').disabled=Boolean(state.restartRequired);
 $('[data-sync]').disabled=Boolean(state.restartRequired);
 $('[data-browse]').disabled=Boolean(state.restartRequired)||!state.capabilities?.storageDirectoryPicker;
 $('[data-browse]').title=state.restartRequired?'重启后台后可选择新的目录':state.capabilities?.storageDirectoryPicker?'打开本机文件夹选择窗口':'当前后台未支持目录选择，请重启更新后台或直接输入路径';
 return state;
}
export async function openDatabaseSettings(host){
 let dialog=host?host.querySelector('.atlas-storage-dialog'):popup;
 if(!dialog){
  dialog=document.createElement(host?'section':'dialog');dialog.className='atlas-storage-dialog project-dialog';
  dialog.innerHTML='<div class="dialog-heading"><h2>本地数据库与存储路径</h2><button data-close data-atlas-close type="button" aria-label="关闭" title="关闭">×</button></div>'
   +'<p class="storage-current-label">当前生效目录</p><code data-directory class="storage-directory"></code><p data-info></p><p data-sync-error class="storage-pending" role="alert" hidden></p>'
   +'<p data-pending class="storage-pending" role="status" hidden></p>'
   +'<div class="storage-path-row"><label class="storage-path-label">新存储目录<input data-path spellcheck="false" autocomplete="off" placeholder="例如：D:\\OpenDRIVE-Atlas\\data" aria-describedby="storagePathHelp"></label><button data-browse type="button" aria-label="选择本地数据库存储文件夹" disabled>选择文件夹</button></div>'
   +'<p id="storagePathHelp">可自行填写后台所在电脑的绝对路径。SQLite 数据库、场景文件、项目版本与任务检查点一起迁移，数据库文件名保持 atlas.sqlite。</p><p data-config style="overflow-wrap:anywhere"></p>'
   +'<p>请选择空目录。迁移会检查空间、复制并校验数据，保留原目录；重启后台后生效。请先保存工作并暂停后台任务。</p>'
   +'<div class="storage-actions"><button data-sync type="button">同步浏览器历史归档</button><button data-apply type="button">迁移到此目录</button></div>'
   +'<fieldset><legend>云端扩展</legend><p>已预留存储适配接口，当前仅使用本地 SQLite 与文件存储。云端未启用，不上传任何数据。</p></fieldset><p data-status role="status"></p>';
  (host??document.body).append(dialog);if(!host)popup=dialog;
  const $=s=>dialog.querySelector(s);
  let directoryController=null;
  const closeHost=host?.closest('dialog')??dialog;
  closeHost.addEventListener('close',()=>directoryController?.abort());
  window.addEventListener('pagehide',()=>directoryController?.abort(),{once:true});
  $('[data-browse]').onclick=async()=>{
   if(directoryController)return;
   const controller=new AbortController();directoryController=controller;
   const previousDisabled=$('[data-apply]').disabled;
   $('[data-browse]').disabled=true;$('[data-apply]').disabled=true;$('[data-path]').readOnly=true;$('[data-browse]').setAttribute('aria-busy','true');
   $('[data-status]').textContent='请选择本机文件夹；如窗口在后台，可切换到目录选择窗口。';
   try{
    const response=await fetch('/api/storage/select-directory',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({initialPath:$('[data-path]').value.trim()}),signal:controller.signal}),result=await response.json();
    if(!response.ok)throw Error(result.error??'无法打开目录窗口');
    if(result.cancelled)$('[data-status]').textContent='已取消选择，原路径保留。';
    else{if(typeof result.directory!=='string'||!result.directory)throw Error('目录窗口未返回有效路径');$('[data-path]').value=result.directory;$('[data-status]').textContent='已填入所选目录。点击“迁移到此目录”并确认后才会复制或切换数据。';}
   }catch(error){$('[data-status]').textContent=error.name==='AbortError'?'已取消选择，原路径保留。':error.message;}
   finally{directoryController=null;$('[data-browse]').disabled=false;$('[data-apply]').disabled=previousDisabled;$('[data-path]').readOnly=false;$('[data-browse]').removeAttribute('aria-busy');}
  };
  if(host)$('[data-close]').remove();else $('[data-close]').onclick=()=>dialog.close();
  $('[data-sync]').onclick=async()=>{
   const button=$('[data-sync]');button.disabled=true;$('[data-status]').textContent='正在同步历史模板、场景、地图和评估数据，请勿关闭本页…';
   try{const result=await flushLocalDatabase();if(!result.enabled)throw Error('当前后台未启用本地数据库接口，请保存工作后更新后台');await loadStorageState(dialog);$('[data-status]').textContent='同步完成，本次更新 '+result.saved+' 条记录。浏览器副本保留。';}
   catch(error){$('[data-status]').textContent=error.message;button.disabled=false;}
  };
  $('[data-apply]').onclick=async()=>{
   const localPath=$('[data-path]').value.trim();
   if(!localPath){$('[data-status]').textContent='请填写新的存储目录，例如 D:\\OpenDRIVE-Atlas\\data';$('[data-path]').focus();return;}
   if(!confirm('将数据库、项目、场景文件和任务检查点迁移到：\n'+localPath+'\n\n原目录保留，重启后生效。请确认工作已保存、后台任务已暂停。'))return;
   $('[data-apply]').disabled=true;$('[data-sync]').disabled=true;
   try{
    await flushLocalDatabase();$('[data-status]').textContent='正在复制并校验存储。大目录可能需要数分钟，请勿关闭本页…';
    const response=await fetch('/api/storage/settings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({localPath})}),data=await response.json();
    if(!response.ok)throw Error(data.error??'迁移失败');
    await loadStorageState(dialog);
    $('[data-status]').textContent=data.verification?'迁移校验通过：'+data.verification.files+' 个文件 · '+size(data.verification.bytes)+' · SHA-256 / SQLite 完整性检查通过。原目录保留，请重启后台。':data.message??'目录未变化';
   }catch(error){$('[data-status]').textContent=error.message;try{await loadStorageState(dialog);}catch{ $('[data-apply]').disabled=false;$('[data-sync]').disabled=false;}}
  };
 }
 if(!host&&!dialog.open)dialog.showModal();
 dialog.querySelector('[data-sync-error]').hidden=!lastSyncError;
 dialog.querySelector('[data-sync-error]').textContent=lastSyncError?'最近同步失败原因：'+lastSyncError:'';
 try{await loadStorageState(dialog);}catch(error){dialog.querySelector('[data-info]').textContent=error.message;}
}
if(typeof document!=='undefined')document.addEventListener('atlas-database-error',event=>{
 lastSyncError=String(event.detail??'数据库同步失败');
 let note=document.getElementById('databaseSyncError');
 if(!note){note=document.createElement('button');note.id='databaseSyncError';note.type='button';note.textContent='数据库未同步 · 查看原因';note.style.cssText='position:fixed;bottom:32px;left:16px;z-index:1000;background:#633b27;color:#fff';note.onclick=()=>openDatabaseSettings();document.body.append(note);}note.title=event.detail;
});
if(typeof document!=='undefined')document.addEventListener('atlas-database-synced',()=>{
 lastSyncError='';document.getElementById('databaseSyncError')?.remove();
 for(const note of document.querySelectorAll('[data-sync-error]')){note.hidden=true;note.textContent='';}
});
