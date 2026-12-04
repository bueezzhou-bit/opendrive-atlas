import {surfaceSymbols} from '/domain/road-surface-symbols.js';
import {createIndexedMapWorker} from './viewer-indexed-worker.js';

const element=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
const field=(label,input)=>{const row=element('label',label);row.append(input);return row;};

export function mountSurfaceMarks(host,context,{junction=false}={}){
  const panel=element('details'),title=junction?'路口路面标志库':'道路路面标志库';
  panel.className='surface-mark-editor';
  const roadInput=element('select'),objectInput=element('select'),symbolInput=element('select');
  const placement=element('div'),message=element('p'),save=element('button','将路面标志加入草稿');
  save.type='button';save.className='primary';message.className='note';message.setAttribute('role','status');
  const fields=new Map([['s','里程 s（m）'],['t','横移 t（m）'],['hdg','朝向（°）'],['length','纵向尺寸（m）'],['width','横向尺寸（m）']].map(([key,label])=>{
    const input=element('input');input.type='number';input.step='any';input.required=true;placement.append(field(label,input));return [key,input];
  }));
  panel.append(element('summary',title),field('道路',roadInput),field('位置',objectInput),field('标志类型',symbolInput),placement,save,message);
  host.append(panel);
  const floatingPanel=host.closest('.floating-panel');
  const scopePanel=host.parentElement;
  let roads=[],currentFile=null,reader=null,selection=null;
  const visible=()=>!panel.closest('[hidden],[inert],.dock-inactive');
  const active=()=>visible()&&(!junction||panel.open);
  function highlight(){
    const mark=panel.open&&visible()?selection:null;
    context.highlight(panel,mark);
  }
  const readScope=()=>junction?{junctionId:context.junction()||undefined}:{roadId:context.road()?.id};
  function dimensions(){
    const choice=surfaceSymbols.find(item=>item[0]===symbolInput.value);
    if(!choice)return;
    fields.get('length').value=choice[2];fields.get('width').value=choice[3];
  }
  function renderSymbols(){
    const road=roads.find(item=>item.id===roadInput.value),mark=road?.marks.find(item=>item.id===objectInput.value);
    symbolInput.replaceChildren();
    if(mark)symbolInput.add(new Option('自动识别'+(mark.automatic?' · '+surfaceSymbols.find(item=>item[0]===mark.automatic)?.[1]:' · 保留来源轮廓'),''));
    for(const [id,label] of surfaceSymbols)symbolInput.add(new Option(label,id));
    if(mark)symbolInput.value=mark.symbol??'';
    placement.hidden=Boolean(mark);
    if(!mark)dimensions();
    save.disabled=!road;
  }
  function renderObjects(){
    const road=roads.find(item=>item.id===roadInput.value);
    objectInput.replaceChildren(new Option('新增路面标志',''));
    for(const mark of road?.marks??[])objectInput.add(new Option(`${mark.id} · ${mark.name||'未命名'} · s ${mark.s??'—'}`,mark.id));
    if(selection?.roadId===road?.id&&road?.marks.some(mark=>mark.id===selection.objectId)){
      objectInput.value=selection.objectId;
    }else selection=null;
    fields.get('s').value=road?Math.min(10,road.length/2):0;
    fields.get('s').min=0;
    if(road)fields.get('s').max=road.length;
    fields.get('t').value=0;fields.get('hdg').value=0;
    renderSymbols();highlight();
  }
  function load(){
    reader?.terminate();reader=null;currentFile=null;
    const file=context.file(),scope=readScope(),previous=roadInput.value;
    if(!panel.open||!visible()){highlight();return;}
    save.disabled=true;
    if(!file||(!scope.roadId&&!scope.junctionId)){
      roads=[];roadInput.replaceChildren();renderObjects();message.textContent=junction?'请先选择一个现有路口。':'请先选择一条道路。';return;
    }
    if(context.busy()){message.textContent='请等待地图或草稿处理完成。';return;}
    const worker=createIndexedMapWorker('/viewer-connect-worker.js',{type:'module'});reader=worker;
    message.textContent='正在读取路面标志…';
    function done(data){
      if(reader!==worker)return;worker.terminate();reader=null;
      if(file!==context.file()||JSON.stringify(scope)!==JSON.stringify(readScope()))return;
      if(data.error||data.type==='error'){message.textContent='读取失败：'+(data.error??data.message);return;}
      roads=data.roads??[];currentFile=file;
      roadInput.replaceChildren(...roads.map(road=>new Option(road.name?`${road.id} · ${road.name}`:road.id,road.id)));
      const wantedRoad=selection?.roadId??previous;
      if(roads.some(road=>road.id===wantedRoad))roadInput.value=wantedRoad;
      renderObjects();message.textContent=roads.length?'可为已有对象指定样式，或在道路里程和横移处新增。':'当前范围没有可编辑道路。';
      if(revealSelection&&selection){panel.scrollIntoView({block:'nearest'});objectInput.focus({preventScroll:true});}
      revealSelection=false;
    }
    worker.onmessage=({data})=>done(data);
    worker.onerror=()=>done({error:'读取工作线程异常'});
    worker.postMessage({action:'readSurfaceMarks',file,...scope});
  }
  let revealSelection=false;
  roadInput.onchange=()=>{selection=null;renderObjects();};
  objectInput.onchange=()=>{
    selection=objectInput.value?{roadId:roadInput.value,objectId:objectInput.value}:null;
    renderSymbols();highlight();
  };
  panel.addEventListener('toggle',()=>{if(!panel.open)revealSelection=false;});
  function selectFromMap(road,objectId){
    if(!active()||context.busy()||(junction&&!roads.some(item=>item.id===road.id)))return false;
    selection={roadId:road.id,objectId};
    revealSelection=true;
    if(!junction&&context.road()?.id!==road.id)context.selectRoad(road.id);
    panel.open=true;
    if(currentFile===context.file()&&roads.some(item=>item.id===road.id&&item.marks.some(mark=>mark.id===objectId))){
      roadInput.value=road.id;
      renderObjects();panel.scrollIntoView({block:'nearest'});objectInput.focus({preventScroll:true});revealSelection=false;
    }else load();
    return true;
  }
  symbolInput.onchange=()=>{if(!objectInput.value)dimensions();};
  save.onclick=()=>{
    if(context.busy()||!currentFile||currentFile!==context.file())return;
    const values=Object.fromEntries([...fields].map(([key,input])=>[key,input.valueAsNumber]));
    if(!objectInput.value){
      for(const input of fields.values())if(!input.reportValidity())return;
      values.hdg*=Math.PI/180;
    }
    const roadId=roadInput.value,surfaceMark={roadId,junctionId:readScope().junctionId,objectId:objectInput.value,symbol:symbolInput.value,...values};
    save.disabled=true;
    context.stage('configureSurfaceMark',{roadId,surfaceMark},result=>{
      if(result.error){message.textContent='未加入草稿：'+result.error;save.disabled=false;return;}
      queueMicrotask(()=>{load();message.textContent='已加入草稿，可更新地图或撤回。';});
    });
  };
  panel.ontoggle=load;
  for(const type of ['road-selection-change','road-edit-staged','road-draft-restored','editor-mode-sync'])document.addEventListener(type,load);
  document.addEventListener('map-source-change',()=>{selection=null;revealSelection=false;highlight();});
  const observer=new MutationObserver(load);
  observer.observe(floatingPanel,{attributes:true,attributeFilter:['hidden','inert','class']});
  observer.observe(scopePanel,{attributes:true,attributeFilter:['hidden']});
  if(junction)document.getElementById('junctionId').addEventListener('change',load);
  return {active,selectFromMap};
}
