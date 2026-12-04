import {createIndexedMapWorker} from './viewer-indexed-worker.js';
import {manualTrafficLightState,setTrafficLightOverride} from './viewer-traffic-light-state.js';
import {canFocusSelection} from '/domain/viewer-inspection.js';

const signKinds=[['unknown','未明确 · 蓝底矩形'],['speed-limit','最高限速'],['minimum-speed','最低限速'],['no-entry','禁止驶入'],['prohibited','禁止通行'],['no-stopping','禁止临时或长时停车'],['no-parking','禁止长时停车'],['stop','停车让行'],['yield','减速让行'],['parking','停车场'],['turn-left','向左转弯'],['turn-right','向右转弯'],['straight','直行'],['warning','警告']];
const faces=[['round','圆灯'],['left','左转箭头'],['straight','直行箭头'],['right','右转箭头'],['uturn','掉头箭头'],['countdown','倒计时显示屏']];
const names={light:'交通信号灯',sign:'交通标志',unknown:'未识别信号'};

/** Read and edit the current draft, never a cached inventory from another map. */
export function setupJunctionTraffic(context){
 const $=id=>document.getElementById(id),root=document.createElement('details');root.id='junctionTraffic';
 const summary=document.createElement('summary'),summaryLabel=document.createElement('span');summaryLabel.textContent='交通信号与标志';summary.append(summaryLabel);
 const note=document.createElement('p');note.className='note';note.dataset.help='';note.textContent='选中项在地图中高亮，按 F 定位。读取路口及接入端点 80 米内的信号和显式引用。灯色仅控制显示；类型、灯面及 object 型限速保存为 Atlas 扩展，外部仿真器需确认支持。';
 const picker=document.createElement('select');picker.id='junctionTrafficPick';picker.setAttribute('aria-label','当前路口交通信号');
 const meta=document.createElement('p');meta.className='note junction-traffic-meta';
 const form=document.createElement('div');form.className='junction-traffic-form';
 const state=document.createElement('p');state.id='junctionTrafficStatus';state.className='note';state.setAttribute('role','status');
 const refresh=document.createElement('button');refresh.type='button';refresh.textContent='读取当前路口';refresh.onclick=()=>read();
 root.append(summary,note,picker,meta,form,refresh,state);$('junctionTools').querySelector('.road-edit-tabs').before(root);
 let reader=null,serial=0,items=[],selectedKey='',loadedFile=null,loadedId='',queued=false;
 const itemKey=item=>JSON.stringify([item.roadId,item.element,item.id]);
 function stop(){reader?.terminate();reader=null;serial++;}
 function clear(message){context.scene()?.clearTrafficSelection();items=[];loadedFile=null;loadedId='';picker.replaceChildren();picker.disabled=true;form.replaceChildren();meta.textContent='';state.textContent=message;summaryLabel.textContent='交通信号与标志';}
 function active(){return root.open&&!root.closest('[hidden],[inert],.dock-inactive')&&$('connectionPanel').dataset.workflow==='junction'&&loadedFile===context.file()&&loadedId===$('junctionId').value.trim();}
 function highlight(){if(!active()){context.scene()?.clearTrafficSelection();return false;}return context.scene()?.selectTraffic(items[Number(picker.value)]);}
 function focus(){if(!active()||!highlight())return false;return context.scene().focusTraffic();}
 function field(label,element){const row=document.createElement('label');row.append(document.createTextNode(label),element);return row;}
 function select(options,value,label){const input=document.createElement('select');input.setAttribute('aria-label',label);for(const [id,text]of options)input.add(new Option(text,id));input.value=value;return input;}
 function render(){
  form.replaceChildren();const item=items[Number(picker.value)];if(!item)return;
  selectedKey=itemKey(item);const attrs=item.attributes??{};
  highlight();
  meta.textContent=`${item.element} ${item.id} · 道路 ${item.roadId} · ${names[item.kind]??names.unknown} · type ${attrs.type??'—'} / subtype ${attrs.subtype??attrs.subType??'—'}`;meta.title=meta.textContent;
  const kind=select(Object.entries(names),item.kind,'信号类型');form.append(field('信号类型',kind));
  const options=document.createElement('div');options.className='junction-traffic-options';form.append(options);
  let face,sign,value,unit,countdownTarget;
  function controls(){
   options.replaceChildren();
   if(kind.value==='light'){
    face=select(faces,item.face??'round','信号灯灯面');options.append(field('灯面',face));
    const colors=document.createElement('div');colors.className='traffic-light-colors';const signal={...attrs,roadId:item.roadId,id:item.id},manual=manualTrafficLightState(signal);
    for(const [color,text]of [['red','红灯'],['yellow','黄灯'],['green','绿灯']]){const input=document.createElement('input');input.type='checkbox';input.checked=manual[color];input.dataset.light=color;input.onchange=()=>{manual[color]=input.checked;setTrafficLightOverride(signal,manual);};const label=document.createElement('label');label.append(input,document.createTextNode(text));colors.append(label);}options.append(colors);
    const bindingKey=light=>JSON.stringify([light.roadId,light.id]);
    const candidates=items.filter(light=>light.kind==='light'&&!light.ambiguous&&light.face!=='countdown'&&light!==item);
    countdownTarget=select([['','使用本信号的场景时序'],...candidates.map(light=>[bindingKey(light),light.id+' · '+light.roadId])],attrs.atlasCountdownTarget??'','倒计时时序来源');
    if(countdownTarget.selectedIndex<0)countdownTarget.value='';
    const timing=field('时序来源',countdownTarget),hint=document.createElement('p');
    hint.className='note';hint.textContent='在场景编辑中配置所选信号的时序。缺少可核对的相位结束记录时显示 --。';
    const sync=()=>{const timer=face.value==='countdown';colors.hidden=timer;timing.hidden=hint.hidden=!timer;};
    face.onchange=sync;options.append(timing,hint);sync();
   }else if(kind.value==='sign'){
    const source=item.sign??{};const choices=signKinds.some(([id])=>id===source.kind)?signKinds:[...signKinds,[source.kind,'已识别 · '+source.kind]];
    sign=select(choices,source.kind??'unknown','交通标志类型');value=document.createElement('input');value.type='number';value.min='0.001';value.max='300';value.step='any';value.value=source.value??'';value.setAttribute('aria-label','限速值');
    unit=select([['km/h','km/h'],['mph','mph'],['m/s','m/s']],source.unit||'km/h','限速单位');
    const speed=document.createElement('div');speed.className='junction-traffic-speed';speed.append(field('速度',value),unit);const sync=()=>{speed.hidden=!['speed-limit','minimum-speed'].includes(sign.value);};sign.onchange=sync;sync();options.append(field('标志类型',sign),speed);
   }
  }
  kind.onchange=controls;controls();
  const save=document.createElement('button');save.type='button';save.className='primary';save.textContent='将信号配置加入草稿';form.append(save);
  save.disabled=Boolean(item.ambiguous);
  if(item.ambiguous)save.title='信号编号不唯一，请先修正源文件中的重复编号';
  save.onclick=()=>{
   if(context.busy()||loadedFile!==context.file()||loadedId!==$('junctionId').value.trim()){state.textContent='地图或路口已变化，请重新读取。';return;}
   const patch={roadId:item.roadId,id:item.id,element:item.element,kind:kind.value};
   if(kind.value==='unknown'){state.textContent='请先明确配置为交通信号灯或交通标志。';return;}
   if(kind.value==='light'){patch.face=face.value;if(face.value==='countdown')patch.countdownTarget=countdownTarget.value;}
   if(kind.value==='sign'){patch.signKind=sign.value;if(['speed-limit','minimum-speed'].includes(sign.value)){if(!value.checkValidity()||!value.value){state.textContent='请输入大于 0 的有效速度，换算后不超过 300 km/h。';value.reportValidity();return;}patch.value=Number(value.value);patch.unit=unit.value;}}
   state.textContent='正在写入信号配置草稿…';save.disabled=true;
   context.stage('configureJunctionTraffic',{traffic:patch},result=>{
    if(result.error){state.textContent='未加入草稿：'+result.error;save.disabled=false;return;}
    if(kind.value==='light')setTrafficLightOverride({...attrs,roadId:item.roadId,id:item.id},{...manualTrafficLightState({...attrs,roadId:item.roadId,id:item.id}),shape:'auto'});
    queueMicrotask(()=>{state.textContent='已加入草稿，更新地图后生效；可撤回。';read();});
   });
  };
 }
 picker.onchange=render;
 picker.addEventListener('keydown',event=>{if(canFocusSelection({key:event.key,repeat:event.repeat,ctrlKey:event.ctrlKey,metaKey:event.metaKey,altKey:event.altKey,isComposing:event.isComposing})&&focus()){event.preventDefault();event.stopPropagation();}});
 $('furnitureGround').addEventListener('change',highlight);
 function read(){
  stop();context.scene()?.clearTrafficSelection();const file=context.file(),id=$('junctionId').value.trim();
  if(!file||!id){clear('选择已有路口后读取交通信号。');return;}
  if(context.busy()){state.textContent='编辑处理中，请稍后读取。';return;}
  const token=serial;state.textContent='正在读取交通信号…';reader=createIndexedMapWorker('/viewer-connect-worker.js',{type:'module'});
  reader.onmessage=({data})=>{
   if(token!==serial||file!==context.file()||id!==$('junctionId').value.trim())return;
   stop();if(data.type==='error'){clear('读取失败：'+data.message);return;}
   items=data.items??[];loadedFile=file;loadedId=id;picker.replaceChildren();
   for(const kind of ['light','sign','unknown']){const group=document.createElement('optgroup');group.label=names[kind];for(const [index,item]of items.entries())if(item.kind===kind)group.append(new Option(`${item.id} · ${item.roadId}`,String(index)));if(group.children.length)picker.append(group);}
   picker.disabled=!items.length;if(items.some(item=>itemKey(item)===selectedKey))picker.value=String(items.findIndex(item=>itemKey(item)===selectedKey));
   summaryLabel.textContent=`交通信号与标志 · ${items.length}`;render();
   if(!items.length){form.replaceChildren();meta.textContent='';}
   state.textContent=items.length?`已读取 ${items.length} 个信号。${(data.warnings??[]).join('；')}`:'当前路口范围内未发现交通信号；不自动生成。';
  };
  reader.onerror=()=>{stop();clear('读取处理器异常，请重试。');};reader.postMessage({action:'junctionTraffic',file,junctionId:id,origin:context.origin()});
 }
 function schedule(){if(queued)return;queued=true;queueMicrotask(()=>{queued=false;if(root.open)read();else{stop();clear('展开后读取当前路口交通信号。');}});}
 root.addEventListener('toggle',()=>{if(root.open)read();else{stop();context.scene()?.clearTrafficSelection();}});
 new MutationObserver(()=>{if(active())highlight();else context.scene()?.clearTrafficSelection();}).observe($('connectionPanel'),{attributes:true,attributeFilter:['hidden','data-workflow','class','inert']});
 $('junctionId').addEventListener('input',()=>{stop();clear('路口 ID 已变化，请重新读取。');});$('junctionId').addEventListener('change',schedule);$('useSelectedJunction').addEventListener('click',schedule);
 for(const event of ['road-edit-staged','road-draft-restored','road-selection-change','editor-mode-sync'])document.addEventListener(event,schedule);
 document.addEventListener('map-source-change',()=>{stop();clear('地图已变化，请重新读取当前路口。');if(root.open)setTimeout(schedule,0);});
 clear('展开后读取当前路口交通信号。');
 return {focus};
}
