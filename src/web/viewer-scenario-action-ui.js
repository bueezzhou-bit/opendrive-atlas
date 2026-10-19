import {inspectScenarioActions,applyScenarioActionEdit} from '/domain/scenario-action-edit.js';

/** Source Action fields are separate from the adapted timed-trajectory editor. */
export function setupScenarioActionUI({host,commit,changed=()=>{}}){
 const section=document.createElement('details');section.id='scenarioActionEdit';section.className='route-section scenario-action-section';section.hidden=true;
 section.innerHTML=`<summary>源动作 Action 编辑<span id="scenarioActionCount"></span></summary><div class="scenario-body">
 <p class="note" data-help>列出 Init 与 Story 中的动作。仅修改已支持的内联字段；目录定义和其他动作只读。应用后原适配结果失效，需重新适配，再预览或导出轨迹。</p>
 <label class="scenario-field"><span>选择动作</span><select id="scenarioActionPick" aria-label="选择源动作"></select></label>
 <p id="scenarioActionPath" class="note"></p><p id="scenarioActionTrigger" class="note"></p>
 <p id="scenarioActionReadonly" class="note"></p><div id="scenarioActionFields"></div>
 <div class="scenario-actions"><button id="scenarioActionApply" class="primary" disabled>应用动作修改</button><button id="scenarioActionCancel" disabled>取消修改</button></div>
 <p id="scenarioActionStatus" class="note" role="status" aria-live="polite"></p></div>`;host.append(section);
 const $=id=>section.querySelector('#'+id),inputs=new Map();let state={xml:'',catalogs:[],parameters:{},busy:false},inspected=null,selectedId='',dirty=false,committing=false,error='';
 const action=()=>inspected?.actions.find(item=>item.id===selectedId),say=text=>{$('scenarioActionStatus').textContent=text;};
 function buttons(){const locked=state.busy||committing;$('scenarioActionPick').disabled=locked||dirty||!inspected?.actions.length;for(const input of inputs.values())input.disabled=locked;$('scenarioActionApply').disabled=locked||!dirty||!action()?.fields.length;$('scenarioActionCancel').disabled=locked||!dirty;}
 function currentValues(){return Object.fromEntries([...inputs].map(([key,input])=>[key,input.value]));}
 function edited(){dirty=Boolean(action()?.fields.some(field=>inputs.get(field.key)?.value!==field.value));buttons();say(dirty?'动作字段尚未应用；请应用或取消后切换动作。':'');changed();}
 function render(){
  inputs.clear();$('scenarioActionFields').replaceChildren();const selected=action();dirty=false;
  $('scenarioActionPath').textContent=selected?`${selected.source} · ${selected.path}`:'';$('scenarioActionTrigger').textContent=selected?`${selected.actor} · ${selected.type} · ${selected.trigger}`:'';$('scenarioActionReadonly').textContent=selected?.readonlyReason??'';$('scenarioActionReadonly').hidden=!selected?.readonlyReason;
  if(selected)for(const [index,field]of selected.fields.entries()){
   const label=document.createElement('label'),caption=document.createElement('span');label.className='scenario-field';caption.textContent=field.label+(field.unit?'（'+field.unit+'）':'');caption.title=caption.textContent;
   let input;if(field.kind==='enum'){input=document.createElement('select');const choices=[...new Set([...(field.optional?['']:[]),...(field.options??[]),...selected.parameterNames.map(name=>'$'+name),field.value])];for(const value of choices)input.add(new Option(value||'使用原缺省值',value));}else{input=document.createElement('input');input.type='text';if(field.kind==='number')input.inputMode=field.integer?'numeric':'decimal';input.placeholder=field.optional?'缺省（可留空）':field.kind==='number'?'数值或已声明的 $参数':'';}
   input.id='scenarioActionField'+index;input.dataset.field=field.key;input.value=field.value;input.setAttribute('aria-label',caption.textContent);input.oninput=edited;input.onchange=edited;label.append(caption,input);$('scenarioActionFields').append(label);inputs.set(field.key,input);
  }
  buttons();
 }
 function refresh({xml='',catalogs=[],busy=false,parameters={}}={}){
  const previous=state,hadDirty=dirty;state={xml,catalogs,busy:Boolean(busy),parameters};section.hidden=!xml;
  if(!xml){inspected=null;selectedId='';error='';render();say('');$('scenarioActionCount').textContent='';return;}
  if(inspected&&previous.xml===xml&&previous.catalogs===catalogs){buttons();return;}
  try{
   const next=inspectScenarioActions(xml,{catalogs,parameters});if(inspected?.revision===next.revision){inspected=next;buttons();return;}
   const retained=hadDirty&&previous.xml===xml?currentValues():null;
   inspected=next;error='';if(!next.actions.some(item=>item.id===selectedId))selectedId=next.actions[0]?.id??'';
   $('scenarioActionPick').replaceChildren();for(const item of next.actions){const kind=item.sourceKind==='catalog'?'目录':item.initial?'Init':'Story';$('scenarioActionPick').add(new Option(`${kind} · ${item.actor} · ${item.name} · ${item.typeLabel}${item.readonlyReason?'（只读）':''}`,item.id));}
   $('scenarioActionPick').value=selectedId;$('scenarioActionCount').textContent=` · ${next.actions.length}`;render();if(retained){for(const [key,value]of Object.entries(retained))if(inputs.has(key))inputs.get(key).value=value;dirty=Boolean(action()?.fields.some(field=>inputs.get(field.key)?.value!==field.value));buttons();}say(hadDirty?(retained?'目录依赖已更新，保留未应用的内联动作字段。':'源场景已变化，未应用的字段已清除。'):next.actions.length?'':'当前源文件中没有可列出的 Init／Story Action；请检查目录依赖。');
  }catch(cause){inspected=null;selectedId='';error=cause.message;$('scenarioActionPick').replaceChildren();$('scenarioActionCount').textContent='';render();say('源动作读取失败：'+error);}
 }
 $('scenarioActionPick').onchange=()=>{if(dirty){$('scenarioActionPick').value=selectedId;return say('请先应用或取消当前动作修改。');}selectedId=$('scenarioActionPick').value;render();say('');};
 $('scenarioActionCancel').onclick=()=>{if(state.busy||committing)return;render();say('已取消未应用的动作字段修改。');changed();};
 $('scenarioActionApply').onclick=async()=>{
  if(!dirty||state.busy||committing||!action())return;const selected=action(),baseRevision=inspected.revision;committing=true;buttons();
  try{
   const configured=applyScenarioActionEdit(state.xml,selected,{catalogs:state.catalogs,parameters:state.parameters,values:currentValues()}),configuredRevision=inspectScenarioActions(configured.xml,{catalogs:configured.catalogs,parameters:state.parameters}).revision;await commit(configured);
   if(!inspected||![baseRevision,configuredRevision].includes(inspected.revision))say('动作提交已结束；当前源场景或目录已切换，保留当前内容。');
   else{refresh({...state,...configured});say('源动作修改已应用；请重新适配动态场景。');}
  }catch(cause){say('动作修改未应用：'+cause.message);}finally{committing=false;buttons();changed();}
 };
 return {refresh,pending:()=>dirty||committing,clear(){refresh();},inspect:()=>({count:inspected?.actions.length??0,actions:inspected?.actions??[],selectedId,dirty,busy:state.busy||committing,error,values:currentValues()})};
}
