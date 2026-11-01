import {buildScenarioAccumulation,SCENARIO_SERIES} from '/domain/scenario-asset-timeline.js';
const series=[['templates','功能场景','#79baff'],['total','具体测试场景','#c4a6ff'],['nominal','标称场景','#78e2a1'],['danger','危险场景','#ff939d'],['edge','边缘场景','#f2d175']];
const format=(time,options={})=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',...options}).format(new Date(time));
const date=time=>format(time,{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const svgNode=(tag,attributes={},text)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v]of Object.entries(attributes))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n;};
// A first inventory observation and its immediate rendering cutoff are one visible sample.
function displayPoints(model){const points=model.points,first=points[0];return first&&points.at(-1).time-first.time<1000&&points.every(p=>SCENARIO_SERIES.every(key=>p[key]===first[key]))?[first]:points;}

export function createScenarioTimelineView(host){
 const heading=node('div');heading.className='asset-trend-heading';const title=node('h2','场景积累趋势'),label=node('label','时间粒度'),interval=node('select');interval.id='assetTimelineInterval';interval.setAttribute('aria-label','场景累计时间粒度');for(const [value,text]of [['event','按记录时间'],['day','按日'],['month','按月']])interval.add(new Option(text,value));label.append(interval);heading.append(title,label);
 const legend=node('div');legend.className='asset-trend-legend';legend.setAttribute('aria-label','累计曲线显示项');const visible=new Set(SCENARIO_SERIES),buttons=new Map();
 const chart=node('div');chart.className='asset-trend-chart';chart.tabIndex=0;chart.setAttribute('role','group');chart.setAttribute('aria-label','场景累计曲线；左右键查看各统计时点');
 const readout=node('output');readout.id='assetTimelineReadout';readout.className='asset-trend-readout';const note=node('p');note.id='assetTimelineNote';note.className='note';host.replaceChildren(heading,legend,chart,readout,note);let inventory=null,model=null,selected=0;
 for(const [id,text,color]of series){const b=node('button');b.type='button';b.dataset.series=id;b.setAttribute('aria-pressed','true');const mark=node('i');mark.style.background=color;b.append(mark,document.createTextNode(text));b.onclick=()=>{if(visible.has(id)){if(visible.size===1)return;visible.delete(id);}else visible.add(id);b.setAttribute('aria-pressed',String(visible.has(id)));draw();};buttons.set(id,b);legend.append(b);}
 function describe(point){readout.replaceChildren();if(!point)return;readout.append(node('time',date(point.time)));for(const [id,text,color]of series)if(visible.has(id)){const span=node('span',text+' '+(point[id]===null?'—':point[id]));span.style.color=color;readout.append(span);}}
 function draw(){
  chart.replaceChildren();if(!model?.points.length){chart.append(node('p','暂无可用于时间累计的记录。'));describe(null);return;}
  const points=displayPoints(model);selected=Math.min(selected,points.length-1);const W=Math.max(320,chart.clientWidth||1000),H=200,L=44,R=20,T=12,B=30,x0=points[0].time,x1=points.at(-1).time,span=Math.max(1,x1-x0);let max=1;for(const p of points)for(const id of visible)if(p[id]!==null)max=Math.max(max,p[id]);const magnitude=10**Math.floor(Math.log10(max/4)),step=Math.max(1,[1,2,5,10].map(v=>v*magnitude).find(v=>v>=max/4)),ceiling=Math.ceil(max/step)*step;
  const x=time=>x1===x0?(L+W-R)/2:L+(time-x0)/span*(W-L-R),y=value=>H-B-value/ceiling*(H-T-B);
  const svg=svgNode('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'五类场景的时间累计数量'});svg.append(svgNode('title',{},'场景积累趋势'),svgNode('desc',{},'横轴为北京时间，纵轴为累计数量；历史时间未知的部分不补零。'));
  for(let value=0;value<=ceiling+step/2;value+=step){svg.append(svgNode('line',{x1:L,x2:W-R,y1:y(value),y2:y(value),class:'trend-grid'}),svgNode('text',{x:L-10,y:y(value)+4,'text-anchor':'end'},String(Math.round(value))));}
  const ticks=W<600?3:5;for(let i=0;i<(x0===x1?1:ticks);i++){const time=x0===x1?x0:x0+span*i/(ticks-1);const caption=model.interval==='month'?format(time,{year:'2-digit',month:'2-digit'}):span>86400000?format(time,{month:'2-digit',day:'2-digit'}):format(time,{hour:'2-digit',minute:'2-digit',second:span<600000?'2-digit':undefined,fractionalSecondDigits:span<1000&&x0!==x1?3:undefined,hour12:false});svg.append(svgNode('text',{x:x(time),y:H-12,'text-anchor':x0===x1?'middle':i===0?'start':i===ticks-1?'end':'middle'},caption));}
  for(const [id,text,color]of series)if(visible.has(id)){let path='',started=false;for(const point of points){if(point[id]===null){started=false;continue;}path+=started?`H${x(point.time)}V${y(point[id])}`:`M${x(point.time)} ${y(point[id])}`;started=true;}const line=svgNode('path',{d:path,fill:'none',stroke:color,'stroke-width':2.5,'data-series':id,'vector-effect':'non-scaling-stroke'});line.append(svgNode('title',{},text));svg.append(line);const last=points.at(-1);if(last[id]!==null)svg.append(svgNode('circle',{cx:x(last.time),cy:y(last[id]),r:3.5,fill:color}));}
  const cursor=svgNode('line',{x1:x(points[selected].time),x2:x(points[selected].time),y1:T,y2:H-B,class:'trend-cursor'});svg.append(cursor);chart.append(svg);describe(points[selected]);
  function select(index){selected=Math.max(0,Math.min(points.length-1,index));cursor.setAttribute('x1',x(points[selected].time));cursor.setAttribute('x2',x(points[selected].time));describe(points[selected]);}
  svg.onpointermove=event=>{const r=svg.getBoundingClientRect(),pixel=(event.clientX-r.left)/r.width*W,time=x0+(pixel-L)/(W-L-R)*span;let low=0,high=points.length-1;while(low<high){const mid=(low+high)>>1;if(points[mid].time<time)low=mid+1;else high=mid;}select(low>0&&Math.abs(points[low-1].time-time)<Math.abs(points[low].time-time)?low-1:low);};
  chart.onkeydown=event=>{const offset={ArrowLeft:-1,ArrowRight:1,Home:-Infinity,End:Infinity}[event.key];if(offset===undefined)return;event.preventDefault();select(offset===-Infinity?0:offset===Infinity?points.length-1:selected+offset);};
 }
 function refresh(){
  if(!inventory)return;const {templates,rows,error}=inventory;if(error){model=null;chart.replaceChildren(node('p','时间曲线暂不可用，数量统计仍可查看。'));readout.replaceChildren();note.textContent='首次统计时间无法保存：'+error;return;}
  try{model=buildScenarioAccumulation(templates,rows,{interval:interval.value});selected=model.points.length-1;draw();const count=model.observed.templates,unknownAssets=model.observed.total;note.textContent='北京时间 · 当前在库累计'+(count||unknownAssets?` · ${count} 个模板、${unknownAssets} 个测试场景从首次统计起计`:'')+(displayPoints(model).length===1?' · 仅有一个统计时点':'');note.title='按当前在库记录的入库 / 生成时间累计，刷新与重新适配不重复计数。这不是历史增删快照。缺少历史日期时，记录首次纳入本机统计的时间，此前曲线留空；不使用源 XOSC 的文件头日期推断入库历史。';}
  catch(reason){model=null;chart.replaceChildren(node('p','时间曲线暂不可用。'));note.textContent=reason.message;}
 }
 let lastWidth=0;const resize=new ResizeObserver(()=>{const width=Math.round(chart.clientWidth);if(width!==lastWidth){lastWidth=width;if(model)draw();}});resize.observe(chart);
 interval.onchange=refresh;
 return {dispose(){resize.disconnect();},update(templates,rows,{error,scoped=false}={}){title.textContent=scoped?'当前模板 · 场景积累趋势':'场景积累趋势';inventory={templates,rows,error};refresh();}};
}
