import {mapGeolocation,normalizeGeoreference} from '/domain/map-geolocation.js';
export function setupMapGeolocation(context,host){
 const panel=document.createElement('section');panel.className='map-geolocation';
 panel.innerHTML='<h3>整张地图地理定位</h3><p class="note">读取或替换 geoReference；也可按目标经纬度修改 header.offset。道路形状与连接保留。</p><button type="button" data-read>读取当前定位</button><label>geoReference<textarea data-projection rows="3" aria-label="geoReference 投影定义" placeholder="PROJ 定义或完整 geoReference 元素"></textarea></label><button type="button" id="replaceMapGeoreference" data-replace disabled>替换投影加入草稿</button><p class="note">仅替换投影保留现有 offset；按目标定位则自动计算 offset。</p><p class="note" data-anchor></p><div class="design-grid"><label>目标经度（°）<input data-longitude type="number" min="-180" max="180" step="0.000001"></label><label>目标纬度（°）<input data-latitude type="number" min="-85" max="85" step="0.000001"></label></div><button type="button" id="stageMapGeolocation" data-stage disabled>按目标定位加入草稿</button><p class="note" data-status role="status">请先载入地图，再读取定位。</p>';
 host.prepend(panel);
 const $=s=>panel.querySelector(s),status=t=>$('[data-status]').textContent=t;let source,metadata,anchor,task;
 function reset(){task?.terminate();task=null;source=null;$('[data-stage]').disabled=$('[data-replace]').disabled=true;}
 function definition(){const value=normalizeGeoreference($('[data-projection]').value);try{new globalThis.proj4.Proj(value);}catch{throw Error('无法解析投影定义，请检查粘贴的 geoReference');}return value;}
 function ready(){if(!source||source!==context.file()){reset();throw Error('地图或草稿已变化，请重新读取定位');}if(context.busy())throw Error('请先完成当前地图处理或控制点编辑');}
 function stage(extra,message){context.stage('geolocateMap',extra,data=>{reset();queueMicrotask(()=>status(data.error??message));});}
 $('[data-read]').onclick=()=>{
  reset();const file=context.file(),origin=context.origin();if(!file||!origin)return status('请先载入地图');if(context.busy())return status('请先完成当前地图处理或控制点编辑');
  task=new Worker('/viewer-geolocation-worker.js',{type:'module'});status('正在读取地图定位…');
  task.onmessage=({data})=>{
   task?.terminate();task=null;if(context.file()!==file)return;if(data.type==='error')return status(data.message);
   source=file;metadata=data.metadata;anchor=[origin[0],-origin[2]];$('[data-projection]').value=metadata.georeference;$('[data-replace]').disabled=false;
   try{const result=mapGeolocation(metadata,anchor,globalThis.proj4);$('[data-longitude]').value=result.current[0].toFixed(8);$('[data-latitude]').value=result.current[1].toFixed(8);$('[data-anchor]').textContent=`局部参考点 X ${anchor[0].toFixed(2)} / Y ${anchor[1].toFixed(2)} m · 当前 ${result.current[0].toFixed(6)}°, ${result.current[1].toFixed(6)}°`;$('[data-stage]').disabled=false;status('可替换投影，或填写目标经纬度；加入草稿后点击“更新地图”。');}
   catch(error){$('[data-longitude]').value=$('[data-latitude]').value='';status(error.message+'；可粘贴投影定义后使用“替换投影加入草稿”。');}
  };
  task.onerror=()=>{reset();status('读取地图定位失败');};task.postMessage({action:'read',file});
 };
 $('[data-projection]').addEventListener('input',()=>{if(source===context.file()&&source)$('[data-stage]').disabled=false;});
 $('[data-replace]').onclick=()=>{try{ready();stage({georeference:definition()},'geoReference 已替换并加入草稿；点击“更新地图”同步到 XODR，之后可重新读取定位。');}catch(error){status(error.message);}};
 $('[data-stage]').onclick=()=>{
  try{ready();const fields=[$('[data-longitude]'),$('[data-latitude]')];if(fields.some(i=>!i.value.trim()||!i.validity.valid))throw Error('请填写有效的目标经纬度');
   const georeference=definition(),result=mapGeolocation({...metadata,georeference},anchor,globalThis.proj4,fields.map(i=>Number(i.value)));
   stage({offset:result.offset,georeference},`地理定位已加入草稿：投影 X ${result.delta[0].toFixed(2)} m / Y ${result.delta[1].toFixed(2)} m。点击“更新地图”同步到 XODR；三维局部路网外形不变。`);
  }catch(error){status(error.message);}
 };
 for(const event of ['map-source-change','map-applied','road-edit-staged','road-draft-restored'])document.addEventListener(event,()=>{reset();$('[data-anchor]').textContent='';status('地图已变化，请重新读取定位。');});
}
