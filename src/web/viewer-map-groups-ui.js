import {indexMapGroups} from '/domain/viewer-map-merge.js';

export function setupMapGroups({select,move,exportGroup}){
 const section=document.createElement('details');section.id='mapGroupsPanel';section.className='sidebar-section';section.open=true;section.hidden=true;
 section.innerHTML='<summary>地图分组 <span id="mapGroupCount" class="sidebar-count"></span></summary><div class="sidebar-body"><label>当前分组<select id="mapGroupPicker" aria-label="地图分组"></select></label><div class="map-group-actions"><button id="selectMapGroup" type="button">选择分组</button><button id="moveMapGroup" type="button">整体移动</button><button id="registerMapGroup" type="button">定位配准</button><button id="exportMapGroup" type="button">单独导出 XODR</button></div><p class="note" id="mapGroupStatus" role="status">点击道路仍可单独编辑；整体移动需预览并更新地图。</p></div>';
 document.getElementById('draftHistoryPanel').before(section);const picker=section.querySelector('select'),note=section.querySelector('[role=status]');let groups=new Map(),signature='';
 function chosen(){const group=groups.get(picker.value);if(group)select(group);return group;}
 section.querySelector('#selectMapGroup').onclick=()=>{const group=chosen();if(group)note.textContent=`已选择“${group.name}”的 ${group.roads.length} 条道路；点击单条道路可退出分组选择。`;};
 section.querySelector('#moveMapGroup').onclick=()=>{const group=chosen();if(group){move();note.textContent=`整体移动“${group.name}”；完成调整后预览，再更新地图。`;}};
 section.querySelector('#registerMapGroup').onclick=()=>{const group=chosen();if(group?.kind!=='map'){note.textContent='请先合并另一张地图，再选择要移动的地图组。';return;}move();document.getElementById('mapRegistrationPanel')?.scrollIntoView({block:'nearest'});note.textContent='在右侧地图配准中拾取移动组与参考图的对应点；配准只进入草稿。';};
 section.querySelector('#exportMapGroup').onclick=()=>{const group=groups.get(picker.value);if(group)exportGroup(group);};
 return {render(catalog,{busy=false,name='当前地图'}={}){
  const rows=[...catalog],ungrouped=rows.filter(r=>!r.mapGroupId);groups=indexMapGroups(rows);if(ungrouped.length)groups.set('__ungrouped__',{kind:'selection',id:'__ungrouped__',name,roads:ungrouped,roadIds:ungrouped.map(r=>r.id)});
  const next=JSON.stringify([...groups.values()].map(g=>[g.id,g.name,g.roads.map(r=>r.id)]));section.hidden=!rows.length;if(next!==signature){signature=next;const previous=picker.value;picker.replaceChildren();for(const [i,g]of [...groups.values()].entries()){const option=document.createElement('option');option.value=g.id;option.textContent=`${i+1} · ${g.name} · ${g.roads.length} 条道路`;picker.append(option);}if(groups.has(previous))picker.value=previous;}
  picker.disabled=busy;for(const button of section.querySelectorAll('button'))button.disabled=busy||!groups.size;section.querySelector('#mapGroupCount').textContent=String(groups.size);
 },select(id){if(groups.has(id))picker.value=id;},message(text){note.textContent=text;}};
}
