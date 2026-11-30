import {installDatabaseSettings,openDatabaseSettings} from './database-settings-ui.js';
const bytes=value=>`${(value/1024/1024).toFixed(1)} MiB`;
export function installStoragePanel(host,{inline=false}={}){
 const button=document.createElement('button');button.id='scenarioStorageManage';button.type='button';button.textContent='本机空间';if(!inline)host.append(button);
 const dialog=document.createElement(inline?'section':'dialog');dialog.className='atlas-storage-dialog'+(inline?' runtime-storage-panel':'');dialog.setAttribute('aria-label','本机保存与空间');
 dialog.innerHTML='<div class="dialog-heading"><h2>本机保存与空间</h2><button type="button" data-close aria-label="关闭" title="关闭" data-atlas-close>×</button></div><p data-estimate></p><p data-summary role="status">检查归档引用，不读取地图内容。</p><p>回收仅移除未被任何场景引用的地图上下文。模板、具体场景及保存的检查点均保留。</p><label data-confirm hidden><input type="checkbox">确认回收本次检查发现的未引用上下文</label><div class="storage-actions"><button type="button" data-inspect>重新检查</button><button type="button" data-reclaim disabled>回收未引用资源</button></div>';
 (inline?host:document.body).append(dialog);if(inline){dialog.querySelector('[data-close]').remove();const databaseHost=document.createElement('div');databaseHost.className='runtime-database-panel';host.append(databaseHost);openDatabaseSettings(databaseHost);}else installDatabaseSettings(dialog.querySelector('.storage-actions'));let worker=null,review=null,serial=0;const $=selector=>dialog.querySelector(selector);
 const stop=()=>{serial++;worker?.terminate();worker=null;};
 function state(busy){$('[data-inspect]').disabled=busy;$('[data-reclaim]').disabled=busy||!review?.orphans.length||!$('[data-confirm] input').checked;}
 async function run(action){stop();const version=serial;review=action==='inspect'?null:review;$('[data-confirm] input').checked=false;state(true);
  $('[data-summary]').textContent=action==='inspect'?'正在后台检查归档与引用…':'正在重新核验引用并回收…';
  if(action==='inspect')try{const estimate=await navigator.storage?.estimate?.();if(version!==serial)return;$('[data-estimate]').textContent=estimate?`本站存储估算 ${bytes(estimate.usage??0)} / 可用配额 ${bytes(estimate.quota??0)}`:'浏览器未提供本站存储估算';}catch{$('[data-estimate]').textContent='浏览器存储估算暂不可用';}
  try{worker=new Worker('/scenario-storage-worker.js',{type:'module'});worker.onmessage=({data})=>{
   if(version!==serial)return;if(data.type==='progress'){$('[data-summary]').textContent=`已检查 ${data.scanned} 条记录…`;return;}
   worker.terminate();worker=null;
   if(data.type==='error'){review=null;$('[data-summary]').textContent=data.message;}else{review=action==='inspect'?data.result:null;const r=data.result;$('[data-summary]').textContent=action==='reclaim'?`已回收 ${r.reclaimed} 个上下文，地图及目录逻辑大小 ${bytes(r.reclaimedBytes)}。可重新检查空间。`:`${r.assets} 个归档 · ${r.contexts} 个上下文 · 地图及目录逻辑大小 ${bytes(r.blobBytes)}；可回收 ${r.orphans.length} 个 / ${bytes(r.orphans.reduce((sum,row)=>sum+row.bytes,0))}。`;}
   $('[data-confirm]').hidden=!review?.orphans.length;state(false);
  };worker.onerror=()=>{if(version!==serial)return;stop();review=null;$('[data-summary]').textContent='后台空间检查失败，可重新检查。';state(false);};worker.postMessage({action,ids:review?.orphans.map(row=>row.id)??[]});}
  catch(error){stop();review=null;$('[data-summary]').textContent=error.message;state(false);}
 }
 button.onclick=()=>{dialog.showModal();run('inspect');};$('[data-inspect]').onclick=()=>run('inspect');$('[data-reclaim]').onclick=()=>{if(review?.orphans.length&&$('[data-confirm] input').checked)run('reclaim');};$('[data-confirm] input').onchange=()=>state(Boolean(worker));if(!inline)$('[data-close]').onclick=()=>dialog.close();dialog.addEventListener('close',stop);window.addEventListener('pagehide',stop);
 if(inline){dialog.refresh=()=>run('inspect');dialog.stop=stop;}return dialog;
}
