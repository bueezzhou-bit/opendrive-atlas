import {calibrationColors,drawCalibrationLines,drawCalibrationMarker,nearestCalibrationPoint} from './viewer-calibration-plot.js';
const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
const sides=['reference','edited'];
const descriptions={reference:'GT 参考图',edited:'待校准图'};
const colors={reference:calibrationColors.reference,edited:calibrationColors.before};
const other=side=>side==='reference'?'edited':'reference';

export function mountCalibrationPointPicker(host,details,{files,coarse,show,restore,redraw}){
 const controls=node('div');controls.className='calibration-point-controls';
 const buttons={},modes={};
 for(const side of sides){
  const group=node('div'),button=node('button',descriptions[side]),mode=node('select');
  button.type='button';button.onclick=()=>{activeSide=side;sync();};
  mode.setAttribute('aria-label',descriptions[side]+'可选线路');
  mode.add(new Option('道路参考线','reference'));mode.add(new Option('车道中心线','lanes'));
  mode.onchange=redraw;
  buttons[side]=button;modes[side]=mode;group.append(button,mode);controls.append(group);
 }
 const list=node('ol'),status=node('p'),actions=node('div');list.className='calibration-point-pairs';
 status.className='note';status.setAttribute('role','status');actions.className='project-actions';
 const run=node('button','按对应点精配准'),clear=node('button','清空选点');
 run.type=clear.type='button';run.className='primary';actions.append(run,clear);
 host.append(controls);details.append(actions,status,list);
 let networks=null,worker=null,pending=null,pairs=[],activeSide='reference';
 function sync(){
  run.disabled=!pairs.length||Boolean(pending)||Boolean(worker);
  clear.disabled=Boolean(worker)||(!pending&&!pairs.length);
  for(const side of sides)buttons[side].setAttribute('aria-pressed',String(side===activeSide));
  redraw();list.replaceChildren();
  for(const [index,pair] of pairs.entries()){
   const row=node('li'),text=node('span'),remove=node('button','移除');
   text.textContent=`第 ${index+1} 对 · GT ${format(pair.reference)} ↔ 待校准图 ${format(pair.edited)}`;
   remove.type='button';remove.disabled=Boolean(worker);remove.setAttribute('aria-label',`移除第 ${index+1} 对参考点`);
   remove.onclick=()=>{pairs.splice(index,1);restore();sync();};
   row.append(text,remove);list.append(row);
  }
  if(pending){
   const row=node('li',`第 ${pairs.length+1} 对 · 请选${descriptions[other(pending.side)]}的对应点`);
   const cancel=node('button','取消本对');cancel.type='button';
   cancel.onclick=()=>{activeSide=pending.side;pending=null;status.textContent=`请点选${descriptions[activeSide]}。`;sync();};row.append(cancel);list.append(row);
  }
 }
 function format(point){
  return `道路 ${point.roadId} · ${point.laneId===null?'参考线':`车道 ${point.laneId}`} · s ${point.station.toFixed(2)} m`;
 }
 function choose(point,radius){
  if(!networks||worker)return;
  const side=activeSide;
  if(pairs.length>=20){status.textContent='最多支持 20 对参考点。';return;}
  const match=nearestCalibrationPoint(networks[side][modes[side].value],point,radius);
  if(!match){status.textContent=`请点击${descriptions[side]}的参考线或车道中心线附近。`;return;}
  if(pairs.some(p=>Math.hypot(p[side].point[0]-match.point[0],p[side].point[1]-match.point[1])<.05)){
   status.textContent='该位置已选。';return;
  }
  restore();
  if(pending&&pending.side!==side){pairs.push({[pending.side]:pending.point,[side]:match});pending=null;activeSide='reference';}
  else{pending={side,point:match};activeSide=other(side);}
  status.textContent=pending?`已选${descriptions[side]}的第 ${pairs.length+1} 个点。请选${descriptions[activeSide]}的对应点。`:`已形成 ${pairs.length} 对参考点。可继续点选 GT。`;
  sync();
 }
 function draw({ctx,pixel}){
  if(!networks)return false;
  for(const side of sides){
   ctx.globalAlpha=side===activeSide?1:.72;
   drawCalibrationLines(ctx,pixel,networks[side][modes[side].value].map(line=>line.points),colors[side],side==='edited'?[5,3]:[]);
  }
  ctx.globalAlpha=1;
  for(const side of sides)pairs.forEach((pair,index)=>drawCalibrationMarker(ctx,pixel(pair[side].point),index,colors[side]));
  if(pending)drawCalibrationMarker(ctx,pixel(pending.point.point),pairs.length,'#fff4b5');
  return true;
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
 function load(){
  if(networks||worker||!coarse())return;
  status.textContent='正在生成可选点线路…';
  request({mode:'point-inventory'},data=>{
   networks=data.networks;status.textContent='在叠图上依次选择 GT 和待校准图上的对应位置。';sync();
  });
 }
 run.onclick=()=>{
  if(worker||pending||!pairs.length||!coarse())return;
  status.textContent='正在计算配准点的平移和残差…';
  request({mode:'point-refine',pairs},data=>{
   status.textContent=`已计算 ${data.result.after.samples} 对参考点的误差。`;
   show(data);
  });
 };
 clear.onclick=()=>{pairs=[];pending=null;activeSide='reference';restore();sync();status.textContent='已清空选点。';};
 sync();
 return {load,draw,pick:choose,reset(){
  worker?.terminate();worker=null;networks=null;pending=null;pairs=[];activeSide='reference';
  for(const mode of Object.values(modes))mode.value='reference';
  status.textContent='';sync();
 }};
}
