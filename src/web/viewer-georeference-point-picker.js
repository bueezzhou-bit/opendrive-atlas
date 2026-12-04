import {calibrationBounds,calibrationColors,createCalibrationPlot,mountCalibrationZoom,drawCalibrationMarker,nearestCalibrationPoint} from './viewer-calibration-plot.js';
const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
const sides=['reference','edited'];
const descriptions={reference:'GT 参考图',edited:'待校准图'};
const colors={reference:calibrationColors.reference,edited:calibrationColors.before};

export function mountCalibrationPointPicker(host,{files,coarse,show,restore}){
 const panel=node('details');panel.className='georeference-refinement calibration-point-picker';
 panel.append(node('summary','第二轮 · 双视图选点配对'));
 const description=node('p','在左图和右图各点一个对应位置，形成一对。滚轮缩放，按住拖动平移。');
 const plots=node('div');plots.className='calibration-point-plots';
 const list=node('ol'),status=node('p'),actions=node('div');list.className='calibration-point-pairs';
 status.className='note';status.setAttribute('role','status');actions.className='project-actions';
 const run=node('button','按对应点精配准'),clear=node('button','清空选点');
 run.type=clear.type='button';run.className='primary';actions.append(run,clear);
 panel.append(description,plots,list,actions,status);host.append(panel);
 let networks=null,worker=null,pending=null,pairs=[];
 const charts={};
 function sync(){
  run.disabled=!pairs.length||Boolean(pending)||Boolean(worker);
  clear.disabled=Boolean(worker)||(!pending&&!pairs.length);
  for(const chart of Object.values(charts))chart.plot.redraw();
  list.replaceChildren();
  for(const [index,pair] of pairs.entries()){
   const row=node('li'),text=node('span'),remove=node('button','移除');
   text.textContent=`第 ${index+1} 对 · GT ${format(pair.reference)} ↔ 待校准图 ${format(pair.edited)}`;
   remove.type='button';remove.disabled=Boolean(worker);remove.setAttribute('aria-label',`移除第 ${index+1} 对参考点`);
   remove.onclick=()=>{pairs.splice(index,1);restore();sync();};
   row.append(text,remove);list.append(row);
  }
  if(pending){
   const side=pending.side==='reference'?'edited':'reference';
   const row=node('li',`第 ${pairs.length+1} 对 · 请在${descriptions[side]}选择对应点`);
   const cancel=node('button','取消本对');cancel.type='button';
   cancel.onclick=()=>{pending=null;sync();};row.append(cancel);list.append(row);
  }
 }
 function format(point){
  return `道路 ${point.roadId} · ${point.laneId===null?'参考线':`车道 ${point.laneId}`} · s ${point.station.toFixed(2)} m`;
 }
 function choose(side,point,radius){
  if(!networks||worker)return;
  if(pairs.length>=20){status.textContent='最多支持 20 对参考点。';return;}
  const match=nearestCalibrationPoint(networks[side][charts[side].mode.value],point,radius);
  if(!match){status.textContent='请点击参考线或车道中心线附近。';return;}
  if(pairs.some(p=>Math.hypot(p[side].point[0]-match.point[0],p[side].point[1]-match.point[1])<.05)){
   status.textContent='该位置已选。';return;
  }
  restore();
  if(pending&&pending.side!==side){pairs.push({[pending.side]:pending.point,[side]:match});pending=null;}
  else pending={side,point:match};
  status.textContent=pending?`已选 ${descriptions[side]}的第 ${pairs.length+1} 个点。`:`已形成 ${pairs.length} 对参考点。`;
  sync();
 }
 for(const side of sides){
  const section=node('section'),heading=node('header'),title=node('h3',descriptions[side]),mode=node('select');
  mode.setAttribute('aria-label',descriptions[side]+'可选线路');
  mode.add(new Option('道路参考线','reference'));mode.add(new Option('车道中心线','lanes'));
  heading.append(title,mode);
  const map=node('div'),canvas=node('canvas');map.className='calibration-plot-frame';
  canvas.className='georeference-calibration-overlay is-pickable';canvas.width=560;canvas.height=340;
  canvas.setAttribute('aria-label',descriptions[side]+'选点图');map.append(canvas);
  const plot=createCalibrationPlot(canvas,{pick:(p,r)=>choose(side,p,r),draw({ctx,pixel}){
   const lines=networks?.[side]?.[mode.value]??[];
   ctx.strokeStyle=colors[side];ctx.lineWidth=1.4;ctx.beginPath();
   for(const line of lines)line.points.forEach((point,index)=>{
    const p=pixel(point);if(index)ctx.lineTo(...p);else ctx.moveTo(...p);
   });
   ctx.stroke();
   pairs.forEach((pair,index)=>drawCalibrationMarker(ctx,pixel(pair[side].point),index,colors[side]));
   if(pending?.side===side)drawCalibrationMarker(ctx,pixel(pending.point.point),pairs.length,'#fff4b5');
  }});
  mountCalibrationZoom(map,plot);mode.onchange=plot.redraw;
  charts[side]={plot,mode};section.append(heading,map);plots.append(section);
 }
 function request(payload,done){
  const task=new Worker('/viewer-georeference-calibration-worker.js',{type:'module'});worker=task;sync();
  const finish=data=>{
   if(task!==worker)return;
   task.terminate();worker=null;sync();
   if(data.error){status.textContent=data.error;return;}
   done(data);
  };
  task.onmessage=({data})=>finish(data);
  task.onerror=()=>finish({error:'配准工作线程异常'});
  task.postMessage({...files(),coarse:coarse().georeference,...payload});
 }
 panel.ontoggle=()=>{
  if(!panel.open||networks||worker||!coarse())return;
  status.textContent='正在生成两张可选点地图…';
  request({mode:'point-inventory'},data=>{
   networks=data.networks;
   const bounds=calibrationBounds(sides.flatMap(side=>networks[side].reference.map(line=>line.points)));
   for(const chart of Object.values(charts))chart.plot.fit(bounds);
   status.textContent='请在两图选择同一个位置。';
  });
 };
 run.onclick=()=>{
  if(worker||pending||!pairs.length||!coarse())return;
  status.textContent='正在计算配准点的平移和残差…';
  request({mode:'point-refine',pairs},data=>{
   status.textContent=`已计算 ${data.result.after.samples} 对参考点的误差。`;
   show(data);
  });
 };
 clear.onclick=()=>{pairs=[];pending=null;restore();sync();status.textContent='已清空选点。';};
 sync();
 return {reset(){
  worker?.terminate();worker=null;networks=null;pending=null;pairs=[];panel.open=false;
  for(const chart of Object.values(charts))chart.mode.value='reference';
  status.textContent='';sync();
 }};
}
