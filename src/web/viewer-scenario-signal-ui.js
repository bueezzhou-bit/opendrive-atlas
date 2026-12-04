import {boundSignalStates} from '/domain/scenario-signal-binding.js';
import {setPreviewTrafficLights,countdownDisplay} from './viewer-traffic-light-state.js';
import {normalizeSignalTiming,signalTimingStates} from '/domain/scenario-signal-timing.js';
import {sourceSignalTimeline,signalTimelineSpans,signalSummaryTimeline} from './viewer-scenario-signal-timeline.js';

function previewSignalClock(run,time){
 const frames=run.frames??[];
 let lo=0,hi=frames.length;
 while(lo<hi){const middle=(lo+hi)>>1;if(frames[middle].time<=time)lo=middle+1;else hi=middle;}
 const frame=lo?frames[lo-1]:null;
 const states=boundSignalStates(run,frame,run.bindings??[],time);
 setPreviewTrafficLights(states,run,time);
 return new Map(states.map(head=>[head.key,head]));
}

const labels={red:'红灯',yellow:'黄灯',green:'绿灯',off:'全灭','red-flash':'红灯闪烁','yellow-flash':'黄灯闪烁','green-flash':'绿灯闪烁'};
const option=(select,value,label)=>select.add(new Option(label,value));
const element=(tag,className,text)=>{const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;};
const button=(text,className)=>{const el=element('button',className,text);el.type='button';return el;};
const initial=()=>({delay:0,phases:[{state:'red',duration:10,period:1},{state:'green',duration:10,period:1},{state:'yellow',duration:3,period:1}]});
const seconds=value=>{const n=Number(value);return Number.isFinite(n)?Number(n.toFixed(2)).toString():'—';};
const shortLabels={red:'红',yellow:'黄',green:'绿',off:'灭',unknown:'?'};

export function setupScenarioSignalUI({host,commit,changed,onSelect=()=>{},onFocus=()=>{},mapSignals=()=>[],stopPlayback=()=>{}}){
 let run=null,busy=false,draft=null,bindings=null,timings=null,active=false,activeKey=null,lastKey=null,selectedPhase=0;
 const pending=()=>Boolean(draft);
 function select(head){
  const next=active?head?.key??null:null;if(next===activeKey)return;activeKey=next;if(next)lastKey=next;
  for(const card of host.querySelectorAll('[data-signal-key]'))card.classList.toggle('is-active',card.dataset.signalKey===next);
  onSelect(next?head:null);
 }
 let ownPreview=false;
 function stopSignalPreview(){if(ownPreview){ownPreview=false;setPreviewTrafficLights();}}
 function clearSelection(){select(null);stopSignalPreview();}
 // The parent section may collapse while the timing draft remains pending.
 const outer=host.closest('details');outer?.addEventListener('toggle',()=>{if(!outer.open)clearSelection();else restoreSelection();});
 function restoreSelection(){
  if(!active||outer&&!outer.open||host.closest('[hidden],[inert],.dock-inactive'))return;
  const cards=[...host.querySelectorAll('details[open][data-signal-key]')],key=cards.find(card=>card.dataset.signalKey===(draft?.key??lastKey))?.dataset.signalKey??cards.at(-1)?.dataset.signalKey;
  const head=run?.bindings?.find(item=>item.key===key);if(head)select(head);
 }
 function combinedTimeline(){
  const heads=run.bindings??[];
  if(!heads.length)return;
  const signals=mapSignals(),groups=Map.groupBy(heads,head=>head.source.startsWith('signal:')?head.source:head.key);
  const groupNames=new Map();
  for(const [key,items] of groups)groupNames.set(key,key.startsWith('signal:')?`源灯组 ${key.slice(7)}`:`灯组 ${items[0].id}`);
  const panel=element('details','scenario-signal-editor');
  panel.append(element('summary',null,'灯组联合预演'));
  panel.addEventListener('toggle',()=>{if(!panel.open)stopSignalPreview();});
  const label=element('label',null,'预演时间（秒）'),scrubber=element('input');
  scrubber.type='range';scrubber.min='0';scrubber.step='.01';scrubber.max=String(Math.max(1,Number(run.duration)||0,...Object.values(run.signalTimings??{}).map(v=>v.delay+v.phases.reduce((n,p)=>n+p.duration,0))));
  scrubber.value='0';label.append(scrubber);panel.append(label);
  const reset=button('结束预演'),result=element('p','note');result.setAttribute('role','status');
  result.textContent='拖动时间轴可在同一时刻查看各灯组及倒计时。';
  const rows=[];
  for(const [key,members] of groups){
   const section=element('details'),summary=element('summary',null,groupNames.get(key));
   section.append(summary);section.open=groups.size<=4;
   for(const head of members){
    const lamp=signals.find(s=>s.roadId===head.roadId&&s.id===head.id),laneRanges=lamp?.validity??[];
    const laneLabel=laneRanges.map(lane=>`${lane.fromLane} 至 ${lane.toLane}`).join('、')||'未声明车道范围';
    const screens=signals.filter(s=>s.atlasCountdownDevice||s.atlasTrafficFace==='countdown'||s.atlasCountdownTarget).filter(s=>s.atlasCountdownTarget===head.key||s.roadId===head.roadId&&s.id===head.id);
    const row=element('p','note');
    const name=`${head.id} · 道路 ${head.roadId} · ${laneLabel}`;
    row.textContent=name;section.append(row);rows.push({head,roadId:head.roadId,lanes:laneRanges,screens,row,name});
   }
   panel.append(section);
  }
  const unbound=signals.filter(s=>s.atlasCountdownDevice&&!s.atlasCountdownTarget&&heads.some(h=>h.roadId===s.roadId));
  if(unbound.length)panel.append(element('p','note',`未绑定时序的独立倒计时屏：${unbound.map(s=>s.id).join('、')}`));
  const duplicate=heads.filter((head,index)=>heads.findIndex(item=>item.key===head.key)!==index);
  if(duplicate.length)panel.append(element('p','note',`灯头重复绑定，请核对：${duplicate.map(head=>head.id).join('、')}`));
  function draw(){
   const time=scrubber.valueAsNumber;
   if(!ownPreview){stopPlayback();ownPreview=true;}
   const states=previewSignalClock(run,time);
   for(const {head,screens,row,name} of rows){
    const state=states.get(head.key),colors=state?['red','yellow','green'].filter(color=>state[color]).map(color=>labels[color]):[];
    row.textContent=name+' · '+(state?(colors.join(' / ')||'全灭或暂无源状态'):'使用地图手动灯光')+
     screens.map(screen=>` · 倒计时 ${screen.id} ${countdownDisplay(screen).text}`).join('');
   }
   const overlaps=(a,b)=>a.some(x=>b.some(y=>Math.max(+x.fromLane,+y.fromLane)<=Math.min(+x.toLane,+y.toLane)));
   const conflict=rows.some((a,i)=>rows.slice(i+1).some(b=>a.roadId===b.roadId&&overlaps(a.lanes,b.lanes)&&
      ((states.get(a.head.key)?.green&&states.get(b.head.key)?.red)||(states.get(b.head.key)?.green&&states.get(a.head.key)?.red))));
   result.textContent=`${seconds(time)} s${conflict?' · 同路同车道范围同时出现红绿灯，请核对转向与相位。':''}`;
  }
  scrubber.oninput=draw;reset.onclick=()=>{stopSignalPreview();result.textContent='已结束信号预演。';};
  panel.append(reset,result);host.append(panel);
 }
 function render(){
  stopSignalPreview();const openKeys=new Set([...host.querySelectorAll('details[open][data-signal-key]')].map(el=>el.dataset.signalKey));host.replaceChildren();if(!run)return;
  const note=element('p','note');note.dataset.help='';note.textContent='逐灯关联源 XOSC 灯态；自动关联只接受相同 signal ID，其他灯需手动确认。展开的当前信号在地图中标记。周期横条从左到右按时长比例排列；灰色为全灭，条纹为闪烁。点击色块编辑，箭头调整顺序。延迟前全灭；闪烁周期一半亮、一半灭。源记录仅展示已执行灯态；未指定闪烁周期时按 1 秒显示。停止恢复地图灯光；导出将闪烁展开为定时亮灭动作，外部引擎状态字符串兼容性需核对。';host.append(note);
  combinedTimeline();
  const list=element('div','scenario-signal-list');host.append(list);
  for(const head of run.bindings??[]){
   const details=element('details','scenario-signal-editor'),title=element('summary'),body=element('div','scenario-signal-editor-body');
   updateSummary(title,head);details.dataset.signalKey=head.key;details.open=openKeys.has(head.key);details.classList.toggle('is-active',activeKey===head.key);
   details.append(title,body);list.append(details);
   let renderedOpen=details.open;
   details.addEventListener('toggle',()=>{if(!details.isConnected)return;if(renderedOpen){renderedOpen=false;if(details.open)return;}if(details.open)select(head);else if(activeKey===head.key)clearSelection();});
   body.addEventListener('focusin',()=>select(head));body.addEventListener('pointerdown',()=>select(head));
   const meta=element('p','note',`道路 ${head.roadId} · 路线 ${Number(head.distance??0).toFixed(1)} m · ${head.automatic==='exact-id'?'同 ID 关联':'需确认关联'}`);body.append(meta);
   const choice=element('select');choice.setAttribute('aria-label',`信号 ${head.id} 时序来源`);option(choice,'manual','未关联 · 地图手动灯光');option(choice,'green','固定绿灯');option(choice,'off','固定全灭');
   for(const s of run.signalProgram?.signals?.filter(s=>s.controlled)??[])option(choice,'signal:'+s.id,'源信号 '+s.id);
   if(run.signalTimings?.[head.key])option(choice,'timing','自定义周期相位');choice.value=head.source;choice.disabled=busy||Boolean(draft);choice.onchange=()=>{select(head);commit({key:head.key,source:choice.value});};body.append(choice);
   if(draft?.key===head.key){form(body,head,title);continue;}
   if(head.source.startsWith('signal:')){
    const phases=sourceSignalTimeline(run,head.source.slice(7));body.append(element('p','note','源执行记录 · 只读'));
    if(phases.length&&phases.some(p=>!p.unknown)){
     body.append(timeline(phases,{source:true}));body.append(element('p','note',`共 ${phases.length} 段 · ${seconds(run.duration)} s；条纹表示源闪烁记录。`));
    }else body.append(element('p','note','源信号无可识别的已执行灯态，请核对原场景。'));
   }else if(head.source==='timing'){
    const timing=run.signalTimings?.[head.key];if(timing){body.append(element('p','note',`延迟 ${seconds(timing.delay)} s · 周期 ${seconds(timing.phases.reduce((sum,p)=>sum+p.duration,0))} s`));body.append(timeline(timing.phases));}
   }else body.append(element('p','note',head.source==='manual'?'未关联此灯，可配置周期相位。':'使用固定灯态。'));
   const edit=button(head.source==='timing'?'编辑周期相位':'配置周期相位'),locate=button('定位信号'),tools=element('div','scenario-actions');edit.disabled=busy||Boolean(draft);edit.onclick=()=>{draft={key:head.key,value:structuredClone(run.signalTimings?.[head.key]??initial())};selectedPhase=0;select(head);render();changed();};locate.onclick=()=>{select(head);onFocus(head);};tools.append(edit,locate);body.append(tools);
  }
  const selected=run.bindings?.find(head=>head.key===activeKey);if(!selected)clearSelection();
 }
 function updateSummary(title,head){
  const model=signalSummaryTimeline(run,head,draft?.key===head.key?draft.value:null),name=element('span','scenario-signal-summary-name',head.id),kind=element('small','scenario-signal-summary-kind',model.label),preview=model.phases.length?timeline(model.phases,{source:model.source,mini:true}):element('span','scenario-signal-mini is-unbound','?');
  title.dataset.timingKind=model.kind;preview.setAttribute('aria-hidden','true');preview.title=model.phases.length?[...preview.children].map(block=>block.title).join('\n'):'未关联场景时序，使用地图手动灯光';
  const description=`signal ${head.id} · road ${head.roadId} · ${model.label}\n${preview.title}`;title.title=description;title.setAttribute('aria-label',description.replaceAll('\n','；'));title.replaceChildren(name,kind,preview);
 }
 function timeline(phases,{source=false,editable=false,mini=false,onPhase=()=>{}}={}){
  const strip=element(mini?'span':'div',mini?'scenario-signal-mini':'scenario-signal-timeline');strip.setAttribute('aria-label',source?'源信号执行时序（只读）':'信号周期相位');if(editable)strip.setAttribute('role','group');
  const spans=signalTimelineSpans(phases),sourceColors={red:'#a23745',yellow:'#8d752b',green:'#1f755b'};
  let ordinal=0;phases.forEach((phase,index)=>{
   const color=source?(phase.colors.length?phase.colors[0]:phase.unknown?'unknown':'off'):phase.state.split('-')[0],flashing=source?phase.flashing.length>0:phase.state.endsWith('-flash'),label=source?phase.label:labels[phase.state];
   const block=editable?button():element(mini?'span':'div');block.className=mini?'scenario-signal-mini-phase':'scenario-signal-phase-block';block.dataset.state=source?String(phase.state??'unknown'):phase.state;block.dataset.phase=String(index);block.dataset.color=color;block.style.flexGrow=String(spans[index].fraction);block.style.flexBasis='0';block.classList.toggle('is-flashing',flashing);block.classList.toggle('is-delay',Boolean(phase.delay));block.classList.toggle('is-selected',editable&&index===selectedPhase);if(editable)block.setAttribute('aria-pressed',String(index===selectedPhase));
   if(source&&phase.colors.length>1)block.style.backgroundImage=(flashing?'repeating-linear-gradient(135deg,transparent 0,transparent 6px,#ffffff21 6px,#ffffff21 10px),':'')+`linear-gradient(90deg,${phase.colors.map((key,i)=>`${sourceColors[key]} ${i/phase.colors.length*100}%, ${sourceColors[key]} ${(i+1)/phase.colors.length*100}%`).join(',')})`;
   if(!phase.delay)ordinal++;const text=`${phase.delay?'起始延迟':ordinal+'.'} ${label} ${seconds(phase.duration)} s${flashing?` · 闪 ${seconds(phase.period)} s`:''}`,start=source?phase.start:spans[index].start;block.title=`${text}\n${seconds(start)}–${seconds(start+spans[index].duration)} s`;block.setAttribute('aria-label',block.title.replace('\n','；'));
   if(!mini){const short=source?(phase.colors.length?phase.colors.map(key=>shortLabels[key]).join('+'):shortLabels[color]):shortLabels[color];block.append(element('span','scenario-signal-block-state',`${index+1} ${short}`),element('span','scenario-signal-block-duration',`${seconds(phase.duration)}s`));if(flashing)block.append(element('span','scenario-signal-block-flash','↯'));}
   if(editable)block.onclick=()=>onPhase(index);strip.append(block);
  });return strip;
 }
 function form(parent,head,title){
  const root=element('div','scenario-signal-form');root.inert=busy;
  const delayLabel=element('label','scenario-field'),delayTitle=element('span',null,'起始延迟（秒）'),delay=element('input');delay.type='number';delay.min='0';delay.max='180';delay.step='any';delay.value=draft.value.delay;delay.setAttribute('aria-label','信号起始延迟');delay.oninput=()=>{select(head);draft.value.delay=delay.value;updateSummary(title,head);};delayLabel.append(delayTitle,delay);root.append(delayLabel);
  const stripHost=element('div','scenario-signal-timeline-host'),editor=element('div','scenario-signal-phase-controls'),status=element('p','note');status.setAttribute('role','status');let add=null;
  const updateStrip=()=>{stripHost.replaceChildren(timeline(draft.value.phases,{editable:true,onPhase:index=>{selectedPhase=index;select(head);updateEditor();updateStrip();stripHost.querySelector(`[data-phase="${index}"]`)?.focus({preventScroll:true});}}));updateSummary(title,head);};
  function updateEditor(){
   editor.replaceChildren();selectedPhase=Math.min(selectedPhase,draft.value.phases.length-1);const p=draft.value.phases[selectedPhase],index=selectedPhase;if(add)add.disabled=draft.value.phases.length>=32;
   const heading=element('div','scenario-signal-phase-tools'),caption=element('strong',null,`相位 ${index+1} / ${draft.value.phases.length}`),locate=button('定位'),left=button('←'),right=button('→'),remove=button('删除','danger');
   locate.setAttribute('aria-label','定位信号');locate.onclick=()=>{select(head);onFocus(head);};
   left.setAttribute('aria-label','相位向前移动');right.setAttribute('aria-label','相位向后移动');remove.setAttribute('aria-label',`删除相位 ${index+1}`);left.disabled=index===0;right.disabled=index===draft.value.phases.length-1;remove.disabled=draft.value.phases.length<=1;
   const move=offset=>{const target=index+offset;[draft.value.phases[index],draft.value.phases[target]]=[draft.value.phases[target],draft.value.phases[index]];selectedPhase=target;updateEditor();updateStrip();};left.onclick=()=>move(-1);right.onclick=()=>move(1);remove.onclick=()=>{draft.value.phases.splice(index,1);updateEditor();updateStrip();};heading.append(caption,locate,left,right,remove);editor.append(heading);
   const fields=element('div','scenario-signal-phase-fields'),state=element('select'),duration=element('input'),period=element('input');
   for(const value of signalTimingStates)option(state,value,labels[value]);state.value=p.state;state.setAttribute('aria-label',`相位 ${index+1} 灯态`);state.onchange=()=>{p.state=state.value;period.disabled=!p.state.endsWith('-flash');updateStrip();};
   const wrap=(title,input)=>{const label=element('label');label.append(element('span',null,title),input);return label;};fields.append(wrap('灯态',state));
   for(const [input,name,title,min,max] of [[duration,'duration','时长（秒）',.05,180],[period,'period','闪烁周期（秒）',.1,60]]){input.type='number';input.step='any';input.min=String(min);input.max=String(max);input.value=p[name];input.setAttribute('aria-label',`相位 ${index+1} ${name==='duration'?'时长':'闪烁周期'}`);input.oninput=()=>{p[name]=input.value;updateStrip();};fields.append(wrap(title,input));}period.disabled=!p.state.endsWith('-flash');editor.append(fields);
  }
  root.append(stripHost,editor);updateEditor();updateStrip();
  add=button('＋ 添加相位');add.disabled=draft.value.phases.length>=32;add.onclick=()=>{draft.value.phases.push({state:'off',duration:1,period:1});selectedPhase=draft.value.phases.length-1;render();};root.append(add);
  const actions=element('div','scenario-actions'),apply=button('应用信号时序','primary'),cancel=button('取消修改');
  apply.onclick=()=>{const saved=draft;try{const value=normalizeSignalTiming(draft.value);draft=null;commit({key:head.key,source:'timing',timing:value});render();changed();}catch(error){draft=saved;status.textContent=error.message;}};
  cancel.onclick=()=>{draft=null;render();changed();};actions.append(apply,cancel);root.append(actions,status);parent.append(root);
 }
 return {pending,stopSignalPreview,setActive(value){const before=active;active=Boolean(value);if(!active)clearSelection();else if(!before)restoreSelection();},clear(){run=null;draft=null;bindings=timings=null;lastKey=null;clearSelection();host.replaceChildren();},refresh(next,disabled=false){
  const busyChanged=busy!==disabled;run=next;busy=disabled;if(!run){draft=null;bindings=timings=null;lastKey=null;clearSelection();host.replaceChildren();return;}
  if(bindings!==run.bindings||timings!==run.signalTimings||busyChanged){bindings=run.bindings;timings=run.signalTimings;render();}
 },inspect:()=>({pending:pending(),bindings:run?.bindings??[],timings:run?.signalTimings??{},activeKey,selectedPhase,draft:draft?structuredClone(draft):null})};
}
