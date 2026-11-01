import {saveLocalTemplate,getLibraryCategories} from './scenario-library-storage.js';
import {describeLibraryScenario} from '/domain/scenario-library-metadata.js';

export function setupLibrarySave({host,snapshot}){
 const button=document.createElement('button');button.id='scenarioSaveTemplate';button.textContent='存为场景模板';host.append(button);
 const dialog=document.createElement('dialog');dialog.className='scenario-template-save';dialog.setAttribute('aria-labelledby','templateSaveTitle');dialog.innerHTML='<form><h2 id="templateSaveTitle">保存到场景库</h2><label>模板名称<input name="title" required maxlength="100"></label><label>模板大类<input name="group" list="templateSaveGroups" required maxlength="30"><datalist id="templateSaveGroups"></datalist></label><label>场景描述<textarea name="description" rows="3" maxlength="2000"></textarea></label><p>保存当前已应用的轨迹、信号时序与关联地图，作为独立模板，保存在当前浏览器的本站点数据中；原文件保持不变。</p><p role="status"></p><div><button type="button" data-cancel>取消</button><button class="primary" type="submit">保存模板</button></div></form>';document.body.append(dialog);
 const form=dialog.querySelector('form'),status=dialog.querySelector('[role=status]'),save=form.querySelector('[type=submit]'),cancel=form.querySelector('[data-cancel]');let captured=null,worker=null,saving=false;
 button.onclick=async()=>{const state=snapshot();if(!state.run||state.blocked)return;captured=state;form.elements.title.value=(state.name??'适配场景').replace(/\.xosc$/i,'')+' · 适配模板';form.elements.group.value='我的适配场景';form.elements.description.value='';status.textContent='';const groups=['我的适配场景',...await getLibraryCategories().catch(()=>[])];form.querySelector('datalist').replaceChildren(...groups.map(name=>new Option(name,name)));dialog.showModal();};
 cancel.onclick=()=>{if(!saving)dialog.close();};dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
 form.onsubmit=async event=>{event.preventDefault();if(saving)return;const now=snapshot();if(now.run!==captured?.run||now.file!==captured?.file||now.blocked){status.textContent='场景已变化，请关闭后重新保存。';return;}saving=true;save.disabled=cancel.disabled=true;status.textContent='正在后台生成模板与地图示意…';
  try{
   worker=new Worker('/scenario-library-preview-worker.js',{type:'module'});const result=await new Promise((resolve,reject)=>{worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data);worker.onerror=()=>reject(Error('模板生成失败'));worker.postMessage({file:captured.file,run:captured.run});});
   const id='local-'+crypto.randomUUID(),actors=captured.run.entities.filter(e=>!e.referenceOnly).map(e=>({name:e.name,type:e.category==='pedestrian'?'行人':e.category==='obstacle'?'地物':'车辆',category:e.category}));
   const entry={id,title:form.elements.title.value.trim(),group:form.elements.group.value.trim(),file:id+'.xosc',local:true,source:'本机适配场景',road:captured.file.name,environment:'当前关联道路',version:'1.2',actors,actions:['定时轨迹回放'],catalogs:[],parameters:0,issues:[],importable:true,validation:'已保存适配回放'};
   Object.assign(entry,describeLibraryScenario(result.xml,entry,captured.run));if(form.elements.description.value.trim())entry.description=form.elements.description.value.trim();
   // Store an independent replay for the small preview; XML retains the dense exported samples.
   const stride=Math.max(1,Math.ceil(captured.run.frames.length/500)),frames=captured.run.frames.filter((f,i,a)=>i%stride===0||i===a.length-1||f.states.some(s=>s.jump)||i>0&&(JSON.stringify(f.signals)!==JSON.stringify(a[i-1].signals)||f.states.map(s=>s.name+':'+s.visible).join('|')!==a[i-1].states.map(s=>s.name+':'+s.visible).join('|')));
   const replay={...captured.run,frames};
   await saveLocalTemplate({id,entry,xml:result.xml,map:captured.file,run:replay,preview:result.preview,created:new Date().toISOString()});status.textContent='已保存到本机场景库：'+entry.title;save.textContent='已保存';captured=null;
  }catch(error){status.textContent='保存失败：'+error.message;}finally{worker?.terminate();worker=null;saving=false;cancel.disabled=false;cancel.textContent='×';cancel.setAttribute('aria-label','关闭');cancel.title='关闭';cancel.setAttribute('data-atlas-close','');save.disabled=!captured;}
 };
 dialog.addEventListener('close',()=>{save.textContent='保存模板';save.disabled=false;cancel.textContent='取消';});
 return {refresh(){button.disabled=!snapshot().run||snapshot().blocked;}};
}
