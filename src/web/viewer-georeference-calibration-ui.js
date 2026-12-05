import {mountCalibrationPointPicker} from './viewer-georeference-point-picker.js';
import {calibrationBounds,calibrationColors,calibrationDashes,createCalibrationPlot,mountCalibrationZoom,drawCalibrationMarker} from './viewer-calibration-plot.js';
import {drawCalibrationMap} from './viewer-calibration-map-render.js';
import {mountGeoreferenceRefinement} from './viewer-georeference-refinement-ui.js';
import {createCalibrationSession} from './viewer-calibration-session.js';
const meters=value=>Number(value).toFixed(2)+' m';
const percent=value=>(value*100).toFixed(1)+'%';

export function mountGeoreferenceCalibration({after,current}){
 const button=document.createElement('button');button.type='button';button.textContent='校准经纬度';
 const dialog=document.createElement('dialog');dialog.className='project-dialog georeference-calibration-dialog';dialog.setAttribute('aria-labelledby','georeferenceCalibrationTitle');
 dialog.innerHTML=`<header class="atlas-close-heading"><h2 id="georeferenceCalibrationTitle">按车道中心线校准经纬度</h2><button type="button" data-close data-atlas-close aria-label="关闭" title="关闭">×</button></header>
 <p class="note">以 GT 地图为基准。通过重叠行车道中心线求水平平移，反算待校准地图的投影原点。导出的副本仅更新 geoReference。</p>
 <label>参考地图（GT）<input type="file" accept=".xodr,.xml" data-reference></label>
 <p class="note" data-source></p>
 <label>待校准地图<input type="file" accept=".xodr,.xml" data-edited></label>
 <label>东西和南北各自的搜索范围（± m）<input type="number" value="1000" min="20" max="1500" step="any" data-radius></label>
 <div class="project-actions"><button type="button" class="primary" data-run>匹配并预览</button></div>
 <p role="status" data-status></p>
 <section data-result hidden>
 <div class="calibration-view-controls">
 <label>叠图模式<select data-view><option value="pick">选点配对</option><option value="after" selected>校准后</option><option value="before">校准前</option><option value="both">校准前后</option></select></label>
 <label>显示模式<select data-display><option value="network">完整路网</option><option value="reference">道路中心线</option><option value="centers">车道中心线</option></select></label>
 <button type="button" data-focus hidden>定位配准区域</button>
 <div data-point-picker hidden></div></div>
 <div class="calibration-plot-frame" data-result-plot><div class="calibration-legend" data-legend aria-label="叠图图例"></div>
 <canvas class="georeference-calibration-overlay" data-canvas width="1050" height="420" aria-label="GT 与待校准 OpenDRIVE 地图俯视叠图"></canvas></div>
 <p class="note" data-detail-note hidden>远景使用简化线型。放大可查看路面、车道、标线和物体。</p>
 <div data-point-details hidden></div>
 <div data-refinement></div>
 <p data-metrics></p>
 <div data-pair-errors></div>
 <label>校准后的 geoReference<textarea rows="3" readonly data-projection></textarea></label>
 <div class="project-actions"><button type="button" class="primary" data-download>下载校准后 XODR</button></div>
 </section>`;
 document.body.append(dialog);after.after(button);
 const $=key=>dialog.querySelector(`[data-${key}]`),canvas=$('canvas');
 let task=null,initial=null,result=null,output=null,plan=null,initialResult=null;
 const active=()=>Boolean(task);
 const picking=()=>$('view').value==='pick';
 const layerStyle=key=>picking()&&key==='after'?'before':key;
 const selected=()=>({reference:$('reference').files[0]??initial,edited:$('edited').files[0]});
 const session=createCalibrationSession(selected);
 function reset(){
  task=null;result=null;output=null;plan=null;initialResult=null;refinement.reset();pointPicker.reset();session.reset();$('result').hidden=true;
  $('status').textContent='';
  $('run').disabled=!selected().reference||!selected().edited;
  $('source').textContent=selected().reference?.name??'请选择作为真值的参考地图。';
 }
 button.onclick=()=>{initial=current();reset();dialog.showModal();};
 $('close').onclick=()=>dialog.close();
 dialog.addEventListener('close',reset);
 for(const control of ['reference','edited','radius'])$(control).onchange=reset;
 const plot=createCalibrationPlot(canvas,{pick:(point,radius)=>picking()&&pointPicker.pick(point,radius),draw(frame){
  if(!result)return;
  const map=picking()?initialResult.plan:plan;
  const simplified=drawCalibrationMap(frame,visibleLayers().map(key=>{
   const style=layerStyle(key);
   return {roads:map[key],color:calibrationColors[style],dash:calibrationDashes[style],dashOffset:style==='before'&&$('view').value==='both'?-9:0};
  }),$('display').value);
  if($('detail-note').hidden===simplified)$('detail-note').hidden=!simplified;
  if(picking()){pointPicker.draw(frame);return;}
  const {ctx,pixel}=frame;
  for(const key of visibleLayers())result.anchors?.[key]?.forEach((point,index)=>{
   drawCalibrationMarker(ctx,pixel(point),index,calibrationColors[key]);
  });
 }});
 mountCalibrationZoom($('result-plot'),plot);
 function visibleLayers(){
  const view=$('view').value;
  return ['reference',...(view==='both'?['before','after']:[view==='pick'?'after':view])];
 }
 function draw(){
  if(!result)return;
  const local=Boolean(result.pairs||result.pointPairs),labels={reference:'GT',before:local?'精配准前':'校准前',after:local?'精配准后':'校准后'};
  $('point-picker').hidden=$('point-details').hidden=!picking();
  canvas.classList.toggle('is-pickable',picking());
  if(picking())pointPicker.load();
  $('legend').replaceChildren(...visibleLayers().map(key=>{
   const label=document.createElement('span'),swatch=document.createElement('i');
   const style=layerStyle(key);
   swatch.style.color=calibrationColors[style];swatch.dataset.line=style;swatch.setAttribute('aria-hidden','true');
   label.append(swatch,picking()&&key==='after'?'待校准图（初配准）':labels[key]);return label;
  }));
  plot.redraw();
 }
 const errors=stats=>`RMSE ${meters(stats.rmse)}，P95 ${meters(stats.p95)}，1 m 内 ${percent(stats.within1m)}`;
 function render({result:review,file,plan:geometry},local=false,{keepView=false}={}){
  result=review;output=file;plan=local?{reference:initialResult.plan.reference,before:initialResult.plan.after,after:geometry.after}:geometry;
  $('projection').value=review.georeference;$('pair-errors').replaceChildren();
  const compare=(before,after)=>`${percent(before.within10m)} → ${percent(after.within10m)}（10 m 内）`;
  $('metrics').textContent=local?`局部 · ${review.after.samples} 个同批采样点。原始 ${errors(review.before)}；初配准 ${errors(review.coarse)}；精配准 ${errors(review.after)}。第二轮修正 东 ${meters(review.x)}、北 ${meters(review.y)}。`:
   `拟合平移 东 ${meters(review.east)} · 北 ${meters(review.north)}。GT 到待校准图 ${compare(review.before,review.after)}；待校准图到 GT ${compare(review.editedBefore,review.editedAfter)}。复投影与纯平移的最大差异 ${meters(review.maxProjectionDrift)}。`;
  if(review.pairs)for(const [index,pair] of review.pairs.entries()){
   const row=document.createElement('p');row.className='note';
   row.textContent=`对应 ${index+1} · 有效 ${pair.after.samples}/${pair.total} 点 · 初配准 ${meters(pair.coarse.rmse)} → 精配准 ${meters(pair.after.rmse)}（RMSE）`;
   $('pair-errors').append(row);
  }
  if(review.pointPairs)for(const [index,pair] of review.pointPairs.entries()){
   const row=document.createElement('p');row.className='note';
   row.textContent=`参考点 ${index+1} · 初配准 ${meters(pair.coarse)} → 精配准 ${meters(pair.after)}`;
   $('pair-errors').append(row);
  }
  $('status').textContent=local?(review.reliable?'已完成局部复投影，请核对局部叠图后下载。':'局部结果未达到改善条件，请调整对应范围。'):
   review.reliable?'复投影已完成。可在叠图上选点或指定重叠路段继续精配准。':'全图改善证据不足。可在叠图上选点或指定重叠路段继续精配准。';
  $('view').querySelector('[value=before]').textContent=local?'精配准前（初配准）':'校准前';
  $('view').querySelector('[value=after]').textContent=local?'精配准后':'校准后';
  $('download').disabled=!review.reliable;$('focus').hidden=!local;$('result').hidden=false;
  if(!keepView){
   const extents=Object.values(plan).flatMap(roads=>roads.filter(road=>Number.isFinite(road.bounds[0])).map(({bounds:[x0,y0,x1,y1]})=>[[x0,y0],[x1,y1]]));
   $('view').value='after';plot.fit(calibrationBounds(extents));
   $('result-plot').scrollIntoView({block:'start'});
  }
  draw();
 }
 const options={request:session.request,coarse:()=>initialResult?.result,show:data=>render(data,true),
  restore:()=>{if((result?.pairs||result?.pointPairs)&&initialResult)render(initialResult,false,{keepView:picking()});}};
 const refinement=mountGeoreferenceRefinement($('refinement'),options);
 const pointPicker=mountCalibrationPointPicker($('point-picker'),$('point-details'),{...options,redraw:plot.redraw});
 $('view').onchange=draw;
 $('display').onchange=plot.redraw;
 $('focus').onclick=()=>{if(result)plot.focus(calibrationBounds(Object.values(result.overlay)));};
 $('run').onclick=()=>{
  if(active())return;
  const {reference,edited}=selected(),radius=$('radius').valueAsNumber;
  if(!reference||!edited||!$('radius').reportValidity())return;
  for(const file of [reference,edited])if(file.size>128*1024*1024){
   $('status').textContent='单张校准地图超过 128 MiB，请先截取两图重叠区域。';return;
  }
  refinement.reset();pointPicker.reset();initialResult=null;
  const request=Symbol();task=request;
  $('result').hidden=true;$('run').disabled=true;$('status').textContent='正在提取车道中心线、求配准平移并复投影…';
  function done({result:review,file,plan,error}){
   if(request!==task)return;
   task=null;$('run').disabled=false;
   if(error){$('status').textContent='校准失败：'+error;return;}
   initialResult={result:review,file,plan};render(initialResult);
  }
  session.request({radius},done,text=>{if(task===request)$('status').textContent=text;});
 };
 $('download').onclick=()=>{
  if(!output||!result?.reliable)return;
  const link=document.createElement('a'),url=URL.createObjectURL(output);link.href=url;
  link.download=selected().edited.name.replace(/\.(?:xodr|xml)$/i,'')+((result.pairs||result.pointPairs)?'_georeference_refined.xodr':'_georeference_calibrated.xodr');link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
}
