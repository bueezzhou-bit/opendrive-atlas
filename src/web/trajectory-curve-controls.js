import {sampleScenarioCurve} from '/domain/scenario-curve-preview.js';

export function createTrajectoryCurveControls(getRow){
 const make=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 const section=make('details'),title=make('summary','NURBS / Clothoid 曲线对照'),select=make('select'),fields=make('div'),note=make('p');
 const svg=(tag,attrs)=>{const element=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value]of Object.entries(attrs))element.setAttribute(key,value);return element;};
 const chart=svg('svg',{viewBox:'0 0 360 160',role:'img','aria-label':'原轨迹和调整后轨迹 XY 对照'});
 chart.style.cssText='display:block;width:100%;max-height:230px;background:#0d202b;border-radius:6px';
 select.setAttribute('aria-label','轨迹曲线');fields.className='gen-fields field-grid';note.className='note';
 fields.style.cssText='max-height:210px;overflow:auto';
 section.append(title,select,chart,note,fields);
 let curves=[],controls=[],drag=null,projection;
 function setValues(row,values){
  for(const [i,value]of values)row.inputs[i].value=value;
  row.check.checked=true;row.check.dispatchEvent(new Event('change',{bubbles:true}));
  for(const [i]of values)row.inputs[i].dispatchEvent(new Event('input',{bubbles:true}));
 }
 function draw(){
  const curve=curves[Number(select.value)];chart.replaceChildren();if(!curve)return;
  for(const {row,inputs}of controls)for(const [i,input]of inputs.entries())if(input!==document.activeElement)input.value=row.inputs[i].value;
  const bounds=[{},{}];
  for(const {key,row}of controls)if(row.check.checked)for(const [i,input]of row.inputs.entries())bounds[i][key]=input.value===''?NaN:Number(input.value);
  if(drag)for(const bound of bounds)Object.assign(bound,drag.values);
  const original=sampleScenarioCurve(curve),lines=[original,...bounds.map(b=>Object.keys(b).length?sampleScenarioCurve(curve,b):[])];
  const handles=curve.kind==='NURBS'?curve.points.map(point=>point.slice(0,2).map(field=>bounds[1][field.key]??field.value)):[];
  const points=[...lines.flat(),...handles.filter(p=>p.every(Number.isFinite))];
  if(!original.length){note.textContent='无法绘制原轨迹。请核对世界坐标、节点向量及数值字段；参数表达式和道路相对坐标暂不绘制。';return;}
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const frame=drag?.frame??{x:(x0+x1)/2,y:(y0+y1)/2,scale:Math.min(298/Math.max(.01,x1-x0),100/Math.max(.01,y1-y0))};
  projection=frame;
  const pixel=([x,y])=>[180+(x-frame.x)*frame.scale,74-(y-frame.y)*frame.scale];
  chart.append(svg('path',{d:'M24 16V135H338',stroke:'#416072',fill:'none'}));
  for(const [i,line]of lines.entries())if(line.length){
   const d=line.map(([x,y],j)=>(j?'L':'M')+pixel([x,y]).map(value=>value.toFixed(2)).join(',')).join(' ');
   chart.append(svg('path',{d,stroke:['#92adbb','#ffd16e','#70e0ce'][i],fill:'none','stroke-width':i?2.5:1.8,'stroke-dasharray':i===1?'5 3':''}));
  }
  if(curve.kind==='NURBS'){
   for(const [i,point]of handles.entries()){
    if(!point.every(Number.isFinite))continue;
    const [cx,cy]=pixel(point),editable=curve.points[i].slice(0,2).some(field=>getRow(field.key));
    const handle=svg('circle',{cx,cy,r:5,fill:'#102431',stroke:editable?'#70e0ce':'#92adbb','stroke-width':2,'data-point':i});
    if(editable){handle.style.cursor='grab';handle.style.touchAction='none';}
    const label=svg('title',{});label.textContent='控制点 '+(i+1);handle.append(label);chart.append(handle);
    const index=svg('text',{x:cx+7,y:cy-5,fill:'#bad1dc','font-size':9,'pointer-events':'none'});index.textContent=i+1;chart.append(index);
   }
  }else{
   const line=lines[2].length?lines[2]:original,color=lines[2].length?'#70e0ce':'#bad1dc';
   for(const [point,text,dx,dy]of [[line[0],'起点',-8,13],[line.at(-1),'终点',4,-7]]){
    const [cx,cy]=pixel(point),label=svg('text',{x:cx+dx,y:cy+dy,fill:color,'font-size':10});
    label.textContent=text;chart.append(svg('circle',{cx,cy,r:3,fill:color}),label);
   }
   const middle=Math.floor(line.length/2),[x,y]=pixel(line[middle]),[a,b]=pixel(line[middle-1]);
   const angle=Math.atan2(y-b,x-a)*180/Math.PI;
   chart.append(svg('path',{d:'M-7 -4L0 0L-7 4',transform:'translate('+x+' '+y+') rotate('+angle+')',stroke:color,'stroke-width':2,fill:'none'}));
  }
  for(const [x,y,text]of [[28,14,'Y (m)'],[309,151,'X (m)'],[27,151,x0.toFixed(2)],[216,151,x1.toFixed(2)]]){
   const label=svg('text',{x,y,fill:'#bad1dc','font-size':10});label.textContent=text;chart.append(label);
  }
  note.textContent='灰色：原轨迹 · 黄色虚线：所选下限组合 · 青色：所选上限组合。坐标按同一比例绘制。'+(curve.kind==='NURBS'?' 拖动控制点会将可编辑的 X/Y 上下限设为同一坐标（精确到 0.01 m）。':' 起终点与箭头标注青色曲线，未设置上限时标注原曲线。')+(controls.length?'在此输入会同步勾选并更新下方泛化维度。':'当前曲线没有可预览的数值泛化字段。')+(bounds.some((b,i)=>Object.keys(b).length&&!lines[i+1].length)?' 部分边界超出可绘制范围。':'');
 }
 function selectCurve(){
  const curve=curves[Number(select.value)];controls=[];fields.replaceChildren();
  if(!curve)return;
  const candidates=curve.kind==='NURBS'?curve.points.flat():[curve.curvature,curve.rate,curve.length];
  for(const {key}of candidates){
   const row=getRow(key);if(!row)continue;
   const inputs=row.inputs.map((source,i)=>{
    const label=make('label',row.label+(i?' 上限':' 下限')),input=make('input');input.type='number';input.step=source.step||'any';
    input.oninput=()=>{setValues(row,[[i,input.value]]);draw();};
    label.append(input);fields.append(label);return input;
   });
   controls.push({key,row,inputs});
  }
  draw();
 }
 chart.addEventListener('pointerdown',event=>{
  const handle=event.target.closest('[data-point]'),curve=curves[Number(select.value)];
  if(!handle||!projection||drag||event.button!==0)return;
  const fields=curve.points[Number(handle.dataset.point)].slice(0,2);
  if(!fields.some(field=>getRow(field.key)))return;
  event.preventDefault();
  drag={fields,frame:projection,id:event.pointerId,values:{},x:event.clientX,y:event.clientY,cx:Number(handle.getAttribute('cx')),cy:Number(handle.getAttribute('cy'))};
  chart.setPointerCapture(event.pointerId);
 });
 chart.addEventListener('pointermove',event=>{
  if(drag?.id!==event.pointerId||(!Object.keys(drag.values).length&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<2))return;
  const matrix=chart.getScreenCTM();if(!matrix)return;
  const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
  const initial=new DOMPoint(drag.x,drag.y).matrixTransform(matrix.inverse());
  const {x,y,scale}=drag.frame,position=[x+(drag.cx+point.x-initial.x-180)/scale,y-(drag.cy+point.y-initial.y-74)/scale];
  for(const [i,field]of drag.fields.entries())if(getRow(field.key))drag.values[field.key]=Number(position[i].toFixed(2));
  draw();
 });
 function endDrag(event,commit){
  if(drag?.id!==event.pointerId)return;
  const {values,id}=drag;drag=null;
  if(chart.hasPointerCapture(id))chart.releasePointerCapture(id);
  if(commit)for(const [key,value]of Object.entries(values)){const row=getRow(key);if(row)setValues(row,[[0,value],[1,value]]);}
  draw();
 }
 chart.addEventListener('pointerup',event=>endDrag(event,true));
 chart.addEventListener('pointercancel',event=>endDrag(event,false));
 chart.addEventListener('lostpointercapture',event=>endDrag(event,false));
 select.onchange=selectCurve;section.addEventListener('toggle',()=>{if(section.open)selectCurve();});
 const refresh=items=>{curves=items??[];section.hidden=!curves.length;select.replaceChildren(...curves.map((c,i)=>new Option(c.kind+' · '+c.label,i)));if(section.open)selectCurve();};
 return {section,refresh,draw};
}
