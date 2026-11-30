import {trajectorySegmentDimension} from '/domain/scenario-generalization.js';

export function createTrajectorySegmentControls(getDimensions,addDimension,getBounds){
 const section=document.createElement('details'),heading=document.createElement('summary'),body=document.createElement('div'),notice=document.createElement('p');
 heading.textContent='添加连续轨迹段';body.className='gen-fields field-grid';notice.className='note';notice.setAttribute('role','status');
 const control=(text,tag)=>{const label=document.createElement('label'),field=document.createElement(tag);label.append(text,field);body.append(label);return field;};
 const action=control('轨迹动作','select'),start=control('起始点','input'),end=control('结束点','input'),axis=control('统一偏移','select');
 for(const input of [start,end]){input.type='number';input.min='1';input.step='1';}
 const names={x:'世界坐标 X（m）',y:'世界坐标 Y（m）',z:'世界坐标 Z（m）',s:'道路 s（m）',offset:'车道偏移（m）',time:'点时间（秒）'};
 const graph=document.createElement('figure'),legend=document.createElement('figcaption');
 const svg=(name,attributes)=>{const element=document.createElementNS('http://www.w3.org/2000/svg',name);for(const [key,value]of Object.entries(attributes))element.setAttribute(key,value);return element;};
 const chart=svg('svg',{viewBox:'0 0 360 170',role:'img','aria-label':'轨迹段坐标预览'});
 graph.style.margin='8px 0';chart.style.cssText='display:block;width:100%;max-height:230px;background:#0d202b;border-radius:6px';legend.className='note';
 graph.append(chart,legend);
 function draw(){
  const list=points(),world=list.some(d=>d.trajectoryAxis==='x'&&d.trajectoryPoint===Number(start.value));
  const axes=world?['x','y']:['s','offset'],first=Number(start.value),last=Number(end.value),data=new Map();
  for(const d of list){if(!data.has(d.trajectoryPoint))data.set(d.trajectoryPoint,{});const point=data.get(d.trajectoryPoint);point[d.trajectoryAxis]=d.value;if(d.trajectoryRoad!==undefined)point.road=d.trajectoryRoad;}
  const ordered=[...data.entries()].sort(([a],[b])=>a-b),rows=ordered.filter(([,p])=>axes.every(key=>Number.isFinite(p[key])));
  chart.replaceChildren();chart.hidden=rows.length<2;legend.textContent='';
  if(rows.length<2){legend.textContent='可用坐标不足，无法绘制轨迹曲线。';return;}
  const current=['segment',action.value,start.value,end.value,axis.value].join(':'),bounds=getBounds(current);
  const offsetAxis=axes.indexOf(axis.value),selected=rows.filter(([i])=>i>=first&&i<=last);
  const previews=offsetAxis<0?[]:bounds.filter(Number.isFinite).map(delta=>rows.filter(([i])=>i>=first-1&&i<=last+1).map(([i,p])=>i<first||i>last?[i,p]:[i,{...p,[axis.value]:p[axis.value]+delta}]));
  const values=[...rows,...previews.flat()];let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
  for(const [,p]of values){xmin=Math.min(xmin,p[axes[0]]);xmax=Math.max(xmax,p[axes[0]]);ymin=Math.min(ymin,p[axes[1]]);ymax=Math.max(ymax,p[axes[1]]);}
  const scale=Math.min(296/Math.max(.1,xmax-xmin),112/Math.max(.1,ymax-ymin));
  const pixel=p=>[182+(p[axes[0]]-(xmin+xmax)/2)*scale,75-(p[axes[1]]-(ymin+ymax)/2)*scale];
  const path=(data,color,width,dash='')=>{let previous=-Infinity,road;const d=data.map(([index,p])=>{const xy=pixel(p),command=index===previous+1&&(world||p.road===road)?'L':'M';previous=index;road=p.road;return command+xy.map(v=>v.toFixed(2)).join(',');}).join(' ');if(d)chart.append(svg('path',{d,fill:'none',stroke:color,'stroke-width':width,'stroke-dasharray':dash,'stroke-linejoin':'round','stroke-linecap':'round'}));};
  const text=(x,y,label,anchor='start')=>{const node=svg('text',{x,y,fill:'#a9c7d8','font-size':'10','text-anchor':anchor});node.textContent=label;chart.append(node);};
  chart.append(svg('path',{d:'M25 16V138H335',stroke:'#395a6a',fill:'none'}));
  const axisLabels=world?['X（m）','Y（m）']:['道路 s（m）','车道偏移（m）'];
  text(333,160,axisLabels[0],'end');text(29,15,axisLabels[1]);
  text(27,151,xmin.toFixed(2));text(330,151,xmax.toFixed(2),'end');
  path(rows,'#91aebd',1.5);path(selected,'#5bddc5',3);previews.forEach((line,i)=>path(line,i?'#b7a0ff':'#ffd16e',2,'5 4'));
  for(const [index,p]of [selected[0],selected.at(-1)].filter(Boolean)){const [x,y]=pixel(p);chart.append(svg('circle',{cx:x,cy:y,r:3,fill:'#5bddc5'}));text(x+5,y-5,String(index));}
  legend.textContent=(world?'世界坐标 · ':'道路局部坐标 · 跨路断开 · ')+'灰色为原轨迹，青色为选段'+(previews.length?'，黄／紫虚线为所填下限／上限的选段位置。':'。');
  if(axis.value==='time'){const a=data.get(first)?.time,b=data.get(last)?.time;if(Number.isFinite(a)&&Number.isFinite(b)){const interval=delta=>[a+delta,b+delta].map(t=>t.toFixed(2)).join('–')+' s';legend.textContent+=' 原时间 '+interval(0)+(bounds.length?'，调整后 '+bounds.filter(Number.isFinite).map(interval).join(' / '):'')+'。';}else legend.textContent+=' 部分时间值由参数引用，曲线仅显示位置。';}
  if(axis.value==='z')legend.textContent+=' 俯视曲线保持原平面位置，高程偏移 '+(bounds.length?bounds.filter(Number.isFinite).map(v=>v.toFixed(2)+' m').join(' / '):'待设置')+'。';
 }
 const add=document.createElement('button');add.type='button';add.textContent='加入泛化维度';
 const points=()=>getDimensions().filter(d=>d.actionId===action.value&&d.trajectoryAxis);
 action.onchange=()=>{const current=points();start.value=String(current[0]?.trajectoryPoint??1);end.value=String(current.reduce((max,d)=>Math.max(max,d.trajectoryPoint),1));const axes=[...new Set(current.map(d=>d.trajectoryAxis))];axis.replaceChildren(...axes.map(key=>new Option(names[key],key)));axis.value=axes.includes('x')?'x':axes.includes('s')?'s':axes[0]??'';notice.textContent='连续段内所有点增加同一个偏移量。请选择已有且可编辑的连续字段。';draw();};
 for(const input of [start,end,axis])input.addEventListener('input',draw);
 add.onclick=()=>{const id=['segment',action.value,start.value,end.value,axis.value].join(':'),dimensions=getDimensions();
  if(dimensions.some(d=>d.id===id)){notice.textContent='此轨迹段维度已存在。';return;}
  if(dimensions.filter(d=>d.segmentFields).length>=12){notice.textContent='最多添加 12 个轨迹段维度。';return;}
  const dimension=trajectorySegmentDimension(dimensions,id);
  if(!dimension){notice.textContent='至少选择两个连续点，且所选字段均需为源文件中的数值。';return;}
  addDimension(dimension);draw();notice.textContent='已添加 '+dimension.label;
 };
 body.append(add);section.append(heading,body,notice,graph);
 section.addEventListener('toggle',()=>{if(section.open)draw();});
 const refresh=()=>{const choices=new Map();for(const d of getDimensions()){if(d.trajectoryAxis)choices.set(d.actionId,d.usage[0].actor+' · '+d.usage[0].action);}
  section.hidden=!choices.size;action.replaceChildren(...[...choices].map(([id,label])=>new Option(label,id)));action.onchange();
 };
 return {section,refresh,draw};
}
