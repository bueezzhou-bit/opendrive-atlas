import {normalizeSignalTiming,signalTimingStates} from '/domain/scenario-signal-timing.js';
const labels={red:'红灯',yellow:'黄灯',green:'绿灯',off:'全灭','red-flash':'红灯闪烁','yellow-flash':'黄灯闪烁','green-flash':'绿灯闪烁'};
const option=(select,value,label)=>select.add(new Option(label,value));
const element=(tag,className,text)=>{const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;};
const initial=()=>({delay:0,phases:[{state:'red',duration:10,period:1},{state:'green',duration:10,period:1},{state:'yellow',duration:3,period:1}]});
const colorLabel=(program,state)=>{const color=program?.colors?.[state];return color?['red','yellow','green'].filter(k=>color[k]).map(k=>labels[k]+(color.flashing?.includes(k)?'闪烁':'')).join(' + ')||'全灭':String(state);};
export function setupScenarioSignalUI({host,commit,changed}){
 let run=null,busy=false,draft=null,bindings=null,timings=null;
 const pending=()=>Boolean(draft);
 function render(){const openKeys=new Set([...host.querySelectorAll('details[open][data-signal-key]')].map(el=>el.dataset.signalKey));host.replaceChildren();if(!run)return;
  const note=element('p','note');note.dataset.help='';note.textContent='逐灯关联源 XOSC 灯态；自动关联只接受相同 signal ID，其他灯需手动确认。未关联时保持地图手动灯光。周期相位按场景时间循环，延迟前全灭；闪烁周期一半亮、一半灭。源 flashing 未指定周期时按 1 秒显示。停止恢复地图灯光；导出将闪烁展开为定时亮灭动作，外部引擎状态字符串兼容性需核对。';host.append(note);
  const list=element('div','scenario-signal-list');host.append(list);
  for(const head of run.bindings??[]){
   const details=element('details','scenario-signal-editor'),title=element('summary',null,head.id),meta=element('p','note',`道路 ${head.roadId} · 路线 ${head.distance.toFixed(1)} m · ${head.automatic==='exact-id'?'同 ID 关联':'需确认关联'}`);title.title=`signal ${head.id} · road ${head.roadId}`;details.dataset.signalKey=head.key;details.open=openKeys.has(head.key);details.append(title,meta);
   const choice=element('select');choice.setAttribute('aria-label',`信号 ${head.id} 时序来源`);option(choice,'manual','未关联 · 地图手动灯光');option(choice,'green','固定绿灯');option(choice,'off','固定全灭');for(const s of run.signalProgram?.signals?.filter(s=>s.controlled)??[])option(choice,'signal:'+s.id,'源信号 '+s.id);if(run.signalTimings?.[head.key])option(choice,'timing','自定义周期相位');choice.value=head.source;
   choice.disabled=busy||Boolean(draft);choice.onchange=()=>{commit({key:head.key,source:choice.value});};details.append(choice);
   const summary=element('p','note');if(head.source.startsWith('signal:')){const id=head.source.slice(7),changes=[];let previous;for(const f of run.frames){const state=f.signals?.[id];if(state!==undefined&&state!==previous){changes.push(`${f.time.toFixed(2)} s：${colorLabel(run.signalProgram,state)}`);previous=state;}}summary.textContent=changes.length?`已识别 ${changes.length} 次灯态记录：${changes.slice(0,8).join(' → ')}${changes.length>8?'…':''}`:'源信号无已执行灯态，请核对原场景。';}
   else if(head.source==='timing'){const timing=run.signalTimings[head.key];summary.textContent=`延迟 ${timing.delay} s · 循环 ${timing.phases.map(p=>`${labels[p.state]} ${p.duration} s`).join(' → ')}`;}
   else summary.textContent=head.source==='manual'?'XOSC 未关联此灯，可在下方创建周期相位。':'使用固定灯态。';details.append(summary);
   const edit=element('button',null,head.source==='timing'?'编辑周期相位':'配置周期相位');edit.disabled=busy||Boolean(draft);edit.onclick=()=>{draft={key:head.key,value:structuredClone(run.signalTimings?.[head.key]??initial())};render();changed();};details.append(edit);
   if(draft?.key===head.key){details.open=true;form(details,head);}
   list.append(details);
  }
 }
 function form(parent,head){
  const root=element('div','scenario-signal-form'),delayLabel=element('label','scenario-field'),delayTitle=element('span',null,'起始延迟（秒）'),delay=element('input');root.inert=busy;delay.type='number';delay.min='0';delay.max='180';delay.step='any';delay.value=draft.value.delay;delay.setAttribute('aria-label','信号起始延迟');delay.oninput=()=>{draft.value.delay=delay.value;};delayLabel.append(delayTitle,delay);root.append(delayLabel);
  const columns=element('div','scenario-signal-phase-head');for(const text of ['灯态','时长 s','闪烁周期 s',''])columns.append(element('span',null,text));root.append(columns);
  for(const [index,p] of draft.value.phases.entries()){
   const row=element('div','scenario-signal-phase'),state=element('select'),duration=element('input'),period=element('input'),remove=element('button',null,'×');for(const value of signalTimingStates)option(state,value,labels[value]);state.value=p.state;state.setAttribute('aria-label',`相位 ${index+1} 灯态`);state.onchange=()=>{p.state=state.value;period.disabled=!p.state.endsWith('-flash');};
   for(const [input,name,min,max] of [[duration,'duration',.05,180],[period,'period',.1,60]]){input.type='number';input.step='any';input.min=min;input.max=max;input.value=p[name];input.setAttribute('aria-label',`相位 ${index+1} ${name==='duration'?'时长':'闪烁周期'}`);input.oninput=()=>{p[name]=input.value;};}period.disabled=!p.state.endsWith('-flash');remove.setAttribute('aria-label',`删除相位 ${index+1}`);remove.disabled=draft.value.phases.length<=1;remove.onclick=()=>{draft.value.phases.splice(index,1);render();};row.append(state,duration,period,remove);root.append(row);
  }
  const add=element('button',null,'添加相位');add.disabled=draft.value.phases.length>=32;add.onclick=()=>{draft.value.phases.push({state:'off',duration:1,period:1});render();};root.append(add);
  const actions=element('div','scenario-actions'),apply=element('button','primary','应用信号时序'),cancel=element('button',null,'取消修改'),status=element('p','note');status.setAttribute('role','status');apply.onclick=()=>{try{const value=normalizeSignalTiming(draft.value);commit({key:head.key,source:'timing',timing:value});draft=null;render();changed();}catch(error){status.textContent=error.message;}};cancel.onclick=()=>{draft=null;render();changed();};actions.append(apply,cancel);root.append(actions,status);parent.append(root);
 }
 return {pending,clear(){run=null;draft=null;bindings=timings=null;host.replaceChildren();},refresh(next,disabled=false){const busyChanged=busy!==disabled;run=next;busy=disabled;if(!run){draft=null;bindings=timings=null;host.replaceChildren();return;}if(bindings!==run.bindings||timings!==run.signalTimings||busyChanged){bindings=run.bindings;timings=run.signalTimings;render();}},inspect:()=>({pending:pending(),bindings:run?.bindings??[],timings:run?.signalTimings??{}})};
}
