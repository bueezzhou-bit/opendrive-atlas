import {readMapGeolocation,normalizeGeoreference} from '/domain/map-geolocation.js';

export function setupMapGroupExport(context){
 const dialog=document.createElement('dialog');dialog.id='mapGroupExportDialog';dialog.className='project-dialog map-import-dialog';dialog.setAttribute('aria-labelledby','mapGroupExportTitle');
 dialog.innerHTML='<header class="atlas-close-heading"><h2 id="mapGroupExportTitle">单独导出地图分组</h2><button id="cancelMapGroupExport" type="button" data-atlas-close aria-label="关闭分组导出" title="关闭分组导出">×</button></header><p id="mapGroupExportSummary"></p><label>配准后的 geoReference<textarea id="mapGroupExportProjection" rows="4" placeholder="配准后参考地图的 PROJ 定义或完整 geoReference 元素" required></textarea></label><p id="mapGroupExportOffset"></p><p class="note">默认采用当前参考地图的投影和 offset，保留配准后的道路坐标，不重复移动。修改此定义只影响导出副本，不执行重投影；必须与当前坐标对应。</p><p class="note">仅导出所选组，组外道路连接会断开；原始导入定位保留为溯源信息。没有地理定义时请填写已知参考投影，工具不会猜测。</p><p id="mapGroupExportStatus" role="status"></p><div class="project-actions"><button id="downloadMapGroup" type="button">导出分组 XODR</button></div>';
 document.body.append(dialog);const $=id=>dialog.querySelector('#'+id);let serial=0,pending=null,task=null;
 function close(){serial++;task?.terminate();task=null;pending=null;$('mapGroupExportProjection').disabled=false;if(dialog.open)dialog.close();}
 $('cancelMapGroupExport').onclick=close;dialog.addEventListener('cancel',close);for(const event of ['map-source-change','map-applied','road-edit-staged','road-draft-restored'])document.addEventListener(event,close);
 $('downloadMapGroup').onclick=()=>{if(!pending||task)return;if(pending.file!==context.file()||context.busy()){close();context.message('地图或草稿已变化，请重新选择分组导出。');return;}
  let projection;try{projection=normalizeGeoreference($('mapGroupExportProjection').value);try{new globalThis.proj4.Proj(projection);}catch{throw Error('无法解析 geoReference，请填写有效的参考投影定义');}}catch(error){$('mapGroupExportStatus').textContent=error.message;return;}
  const request=pending,token=serial,worker=new Worker('/viewer-map-group-export-worker.js',{type:'module'});task=worker;$('downloadMapGroup').disabled=true;$('mapGroupExportProjection').disabled=true;$('mapGroupExportStatus').textContent='正在整理分组路网和定位信息…';
  worker.onmessage=({data})=>{worker.terminate();if(task===worker)task=null;if(token!==serial)return;$('downloadMapGroup').disabled=false;$('mapGroupExportProjection').disabled=false;if(data.error){$('mapGroupExportStatus').textContent='导出失败：'+data.error;return;}if(request.file!==context.file()||context.busy()){close();context.message('地图或草稿已变化，旧导出结果已丢弃。');return;}
   const url=URL.createObjectURL(data.file),a=document.createElement('a');a.href=url;a.download=data.file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);close();context.message(data.report+' 原地图和草稿保留，请查看下载记录。');
  };worker.onerror=()=>{worker.terminate();if(task===worker)task=null;if(token===serial){$('downloadMapGroup').disabled=false;$('mapGroupExportProjection').disabled=false;$('mapGroupExportStatus').textContent='导出处理器异常，请重试。';}};
  const stem=request.name.replace(/\.xodr$/i,'').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').replace(/[. ]+$/,'').slice(0,100)||'map-group';worker.postMessage({file:request.file,group:request.group,georeference:projection,name:stem+'_registered.xodr'});
 };
 $('mapGroupExportProjection').oninput=()=>{$('mapGroupExportStatus').textContent='定位定义已修改，仅用于导出副本；请核对后导出。';};
 return {async open(group){close();const token=serial,file=context.file();if(!file||context.busy())return context.message('请先完成当前地图处理或控制点调整，再导出。');try{
  const {metadata}=await readMapGeolocation(file);if(token!==serial||file!==context.file()||context.busy())return;
  pending={file,name:group.name,group:group.kind==='map'?{kind:'map',id:group.id}:{kind:'selection',id:group.id,roadIds:group.roads.map(r=>r.id)}};
  $('mapGroupExportSummary').textContent=`${group.name} · ${group.roads.length} 条道路 · ${context.hasDraft()?'当前草稿快照（含未更新修改）':'已更新地图'}`;
  $('mapGroupExportProjection').value=metadata.georeference;$('mapGroupExportOffset').textContent='当前 offset [x, y, z, hdg]：'+['x','y','z','hdg'].map(k=>metadata.offset[k]??0).join(', ');
  $('downloadMapGroup').disabled=false;$('mapGroupExportStatus').textContent=metadata.georeference?'确认参考投影后即可导出。':'当前参考图缺少 geoReference，请补充真实的配准后参考投影定义。';dialog.showModal();
 }catch(error){if(token===serial)context.message('无法导出分组：'+error.message);}},close};
}
