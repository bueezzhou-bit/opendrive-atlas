const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
const label=(text,input)=>{const el=node('label',text);el.append(input);return el;};
const button=text=>{const b=node('button',text);b.type='button';return b;};

export function mountGeoreferenceRefinement(host,{files,coarse,show,restore}){
 const panel=node('details');panel.className='georeference-refinement';
 panel.append(node('summary','按道路和里程配对'));
 const content=node('div'),status=node('p');status.className='note';status.setAttribute('role','status');
 const list=node('div'),add=button('添加对应路段'),run=button('精配准并查看局部叠图'),back=button('查看全图初配准');
 const distance=node('input');distance.type='number';distance.min=1;distance.max=30;distance.value=12;distance.step='any';
 run.className='primary';
 content.append(node('p','按实际重合的区段配对。可匹配道路参考线或具体车道中心线。填写里程可截去不重叠的部分。'),
  list,label('对应线最大距离（m）',distance),add,' ',run,' ',back,status);
 panel.append(content);host.append(panel);
 let selections=null,task=null,rows=[];
 function sync(){
  const busy=Boolean(task);
  add.disabled=busy||!selections||rows.length>=8;
  run.disabled=busy||!rows.length;
  back.disabled=busy;
 }
 function request(input,callback){
  task?.terminate();
  const worker=new Worker('/viewer-georeference-calibration-worker.js',{type:'module'});task=worker;sync();
  const done=data=>{
   if(task!==worker)return;
   task=null;worker.terminate();content.inert=false;sync();
   if(data.error){status.textContent=data.error;return;}
   callback(data);
  };
  worker.onmessage=({data})=>done(data);
  worker.onerror=()=>done({error:'校准工作线程异常'});
  worker.postMessage({...files(),...input});
 }
 function selector(roads,title){
  const root=node('fieldset');root.append(node('legend',title));
  const search=node('input'),road=node('select'),lane=node('select'),start=node('input'),end=node('input');
  search.type='search';search.placeholder='按道路 ID 或名称查找';search.setAttribute('aria-label',title+'道路搜索');
  road.setAttribute('aria-label',title+'道路');lane.setAttribute('aria-label',title+'线路');
  for(const input of [start,end]){input.type='number';input.min='0';input.step='any';input.placeholder='默认整段';}
  start.setAttribute('aria-label',title+'起始里程');end.setAttribute('aria-label',title+'结束里程');
  root.append(search,label('道路',road),label('线路',lane),label('起始里程（m）',start),label('结束里程（m）',end));
  const index=new Map(roads.map(item=>[item.id,item]));
  function showLanes(){
   const item=index.get(road.value);
   lane.replaceChildren(new Option('道路参考线',''),...(item?.lanes??[]).map(id=>new Option('车道 '+id+' 中心线',String(id))));
   start.value=end.value='';
   start.max=end.max=item?.length??'';
   end.placeholder=item?'默认 '+item.length.toFixed(2):'默认整段';
   restore();
  }
  function filter(){
   const query=search.value.trim().toLowerCase(),value=road.value;
   const matches=roads.filter(r=>r.id.toLowerCase().includes(query)||r.name?.toLowerCase().includes(query)).slice(0,120);
   road.replaceChildren(new Option('请选择道路',''),...matches.map(r=>new Option(r.id+(r.name?' · '+r.name:''),r.id)));
   if(matches.some(r=>r.id===value))road.value=value;else showLanes();
  }
  search.oninput=filter;road.onchange=showLanes;lane.onchange=start.onchange=end.onchange=restore;filter();
  return {root,value(){
   if(!road.value||!start.reportValidity()||!end.reportValidity())return null;
   return {roadId:road.value,laneId:lane.value===''?null:Number(lane.value),
    start:start.value===''?undefined:start.valueAsNumber,end:end.value===''?undefined:end.valueAsNumber};
  }};
 }
 function addRow(){
  if(!selections||rows.length>=8)return;
  const root=node('section'),fields=node('div');fields.className='georeference-pair-fields';
  const reference=selector(selections[0],'GT'),edited=selector(selections[1],'待校准图');
  const title=node('strong','对应路段 '+(rows.length+1)),remove=button('移除此对');
  remove.onclick=()=>{rows=rows.filter(r=>r.root!==root);root.remove();rows.forEach((row,i)=>row.title.textContent='对应路段 '+(i+1));restore();sync();};
  fields.append(reference.root,edited.root);root.append(title,' ',remove,fields);list.append(root);
  rows.push({root,title,reference,edited});sync();
 }
 function reset(){
  task?.terminate();task=null;content.inert=false;selections=null;rows=[];list.replaceChildren();panel.open=false;status.textContent='';sync();
 }
 panel.ontoggle=()=>{
  if(!panel.open||selections||task||!coarse())return;
  status.textContent='正在读取两张地图的道路和车道…';
  request({mode:'inventory'},({inventory})=>{selections=inventory;status.textContent='找到对应道路后，可进一步选择车道和里程。';addRow();});
 };
 distance.onchange=restore;
 add.onclick=addRow;back.onclick=restore;
 run.onclick=()=>{
  const initial=coarse();if(!initial||!distance.reportValidity()||task)return;
  const pairs=rows.map(row=>({reference:row.reference.value(),edited:row.edited.value()}));
  if(pairs.some(p=>!p.reference||!p.edited)){status.textContent='请为每一对选择 GT 和待校准道路。';return;}
  if(new Set(pairs.map(pair=>JSON.stringify(pair))).size!==pairs.length){status.textContent='请移除重复的对应路段。';return;}
  status.textContent='正在根据所选重叠线求局部平移…';
  content.inert=true;
  request({mode:'refine',coarse:initial.georeference,pairs,radius:distance.valueAsNumber},data=>{
   status.textContent=data.result.axisOnly?'选段方向接近，只采用有约束的横向修正。':'已根据选段求出东西和南北修正。';
   show(data);
  });

 };
 sync();return {reset};
}
