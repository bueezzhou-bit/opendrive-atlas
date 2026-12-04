import {resolveTrafficLight} from '/domain/traffic-lights.js';
import {signalPhaseRemaining} from '/domain/scenario-signal-timing.js';
import {scenarioFrameIndex} from '/domain/scenario-adapt.js';
let global={red:false,yellow:false,green:false,shape:'auto'},overrides={},mapKey='',revision=0;const preview=new Map();
const nativeEdges=new WeakMap();
let playbackRun=null,playbackTime=0;
try{const saved=JSON.parse(localStorage.getItem('atlas-traffic-lights')||'null');if(saved)global=clean(saved);}catch{/* Invalid saved display settings use defaults. */}
function clean(value){return {red:value?.red===true,yellow:value?.yellow===true,green:value?.green===true,shape:['auto','round','left','right','straight','uturn'].includes(value?.shape)?value.shape:'auto'};}
const key=o=>JSON.stringify([o.roadId,o.id]);
export const trafficLightRevision=()=>revision;
export function manualTrafficLightState(o){return {...overrides[key(o)]??global};}
export function trafficLightState(o){
 const id=key(o),state=overrides[id]??global,active=preview.get(id);
 const colors=active?{red:active.red,yellow:active.yellow,green:active.green}:null;
 return {...state,...colors,shape:state.shape==='auto'?resolveTrafficLight(o):state.shape};
}
export function setTrafficLightOverride(o,value){overrides[key(o)]=clean(value);try{localStorage.setItem('atlas-traffic-lights:'+mapKey,JSON.stringify(overrides));}catch{/* Display controls remain usable when storage is unavailable. */}changed();}
export function setPreviewTrafficLights(items=[],run=null,time=0){
 preview.clear();playbackRun=run;playbackTime=time;
 for(const item of items)preview.set(key(item),{red:item.red===true,yellow:item.yellow===true,green:item.green===true,source:item.source});
}
export function countdownDisplay(object){
 const target=object.atlasCountdownTarget||key(object),state=preview.get(target),run=playbackRun;
 if(!run||!state||!state.source||!state.red&&!state.yellow&&!state.green)return {text:'--',color:'#839394'};
 let remaining=null;
 if(state.source==='timing'&&run.signalTimings?.[target])remaining=signalPhaseRemaining(run.signalTimings[target],playbackTime);
 if(state.source.startsWith('signal:')){
  const id=state.source.slice(7);
  if(!nativeEdges.has(run))nativeEdges.set(run,new Map());
  const signals=nativeEdges.get(run);
  if(!signals.has(id)){
   const edges=[];let last;
   for(const frame of run.frames){
    const current=frame.signals?.[id];
    if(current!==last){edges.push({time:frame.time});last=current;}
   }
   signals.set(id,edges);
  }
  const edges=signals.get(id),next=edges[scenarioFrameIndex(edges,playbackTime)+1];
  if(next&&next.time>playbackTime)remaining=next.time-playbackTime;
 }
 if(!Number.isFinite(remaining))return {text:'--',color:'#839394'};
 return {text:String(Math.max(1,Math.ceil(remaining-1e-8))),color:state.red?'#ff6969':state.yellow?'#ffd575':'#6affad'};
}
export function setTrafficLightMap(value){mapKey=value;try{const saved=JSON.parse(localStorage.getItem('atlas-traffic-lights:'+mapKey)||'{}');overrides=Object.fromEntries(Object.entries(saved??{}).filter(([,value])=>value&&typeof value==='object').map(([key,value])=>[key,clean(value)]));}catch{overrides={};}revision++;}
function changed(){revision++;document.dispatchEvent(new Event('traffic-lights-change'));}
function form(state,onChange){const root=document.createElement('div');root.className='traffic-light-controls';const colors=document.createElement('div');colors.className='traffic-light-colors';
 for(const [color,label]of [['red','红灯'],['yellow','黄灯'],['green','绿灯']]){const item=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=state[color];input.dataset.light=color;input.onchange=()=>{state[color]=input.checked;onChange(state);};item.append(input,document.createTextNode(label));colors.append(item);}
 const label=document.createElement('label');label.className='selectlabel';label.textContent='灯面';const select=document.createElement('select');select.setAttribute('aria-label','信号灯灯面');for(const [value,text]of [['auto','自动识别 · 默认圆灯'],['round','圆灯'],['left','左转箭头'],['straight','直行箭头'],['right','右转箭头'],['uturn','掉头箭头']])select.add(new Option(text,value));select.value=state.shape;select.onchange=()=>{state.shape=select.value;onChange(state);};label.append(select);root.append(colors,label);return root;
}
export function appendTrafficLightControl(o,parent){const root=document.createElement('details'),summary=document.createElement('summary');summary.textContent='灯光配置 · '+o.id;root.append(summary);root.append(form({...overrides[key(o)]??global},state=>{overrides[key(o)]=clean(state);localStorage.setItem('atlas-traffic-lights:'+mapKey,JSON.stringify(overrides));changed();}));const reset=document.createElement('button');reset.textContent='恢复默认灯光';reset.onclick=()=>{delete overrides[key(o)];localStorage.setItem('atlas-traffic-lights:'+mapKey,JSON.stringify(overrides));changed();root.remove();appendTrafficLightControl(o,parent);};root.append(reset);parent.append(root);}
