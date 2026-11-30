import {AUTOMATION_LEVELS,automationLevelLabel} from '/domain/driving-automation.js';
import {projectRequest} from './viewer-project-ui.js';
const $=id=>document.getElementById(id),node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e;};let catalog,statistics;for(const level of AUTOMATION_LEVELS)$('level').append(new Option(automationLevelLabel(level.id),level.id));$('level').append(new Option('未指定等级','unspecified'));$('level').value=new URLSearchParams(location.hash.slice(1)).get('level')??'';
function detail(unit){$('detail').hidden=false;$('detailTitle').textContent=unit.name;$('description').textContent=[unit.category,unit.subcategory,unit.family].filter(Boolean).join(' / ');$('capabilities').replaceChildren(...unit.capabilities.map(c=>node('li',c.name+(c.note?'（'+c.note+'）':''))));$('scenes').href='/scenario-library-dashboard.html#unit='+encodeURIComponent(unit.id)+($('level').value?'&level='+encodeURIComponent($('level').value):'');$('detail').scrollIntoView({behavior:'smooth'});}
function render(){if(!catalog||!statistics)return;const levelHost=$('levelSummary');levelHost.replaceChildren();if(statistics.levelCounts){for(const level of [...AUTOMATION_LEVELS.map(l=>l.id),'']){const count=statistics.levelCounts.find(c=>c.level===level)?.total??0,button=node('button',(level||'未指定')+' · '+count);button.type='button';button.title=automationLevelLabel(level)+'：独立具体场景数量';button.setAttribute('aria-pressed',String($('level').value===(level||'unspecified')));button.onclick=()=>{$('level').value=level||'unspecified';refresh();};levelHost.append(button);}}else levelHost.textContent='更新后台后提供分等级统计。';const query=$('search').value.trim(),units=catalog.units.filter(u=>(!$('category').value||u.category===$('category').value)&&(!query||[u.name,...u.capabilities.map(c=>c.name)].join(' ').includes(query))),groups=new Map(statistics.groups.map(g=>[g.id,g]));$('count').textContent=`${units.length} / ${catalog.units.length} 项功能单元`;$('rows').replaceChildren();for(const unit of [...units,{id:'',name:'未关联功能单元'}]){if(unit.id===''&&($('category').value||query))continue;const count=groups.get(unit.id)??{},row=node('tr'),name=node('td');if(unit.id){const button=node('button',unit.name);button.title=unit.name;button.onclick=()=>detail(unit);name.append(button);}else name.textContent=unit.name;row.append(name,...['templates','total','nominal','danger','edge','adapted'].map(k=>node('td',count[k]??0)));$('rows').append(row);}}
let refreshSequence = 0;
async function refresh() {
 const sequence = ++refreshSequence;
 const level = $('level').value;
 const associated = $('mode').value;
 const button = $('refresh');
 button.disabled = true;
 try {
  const data = await projectRequest('/api/storage/functional-catalogue');
  if (sequence !== refreshSequence) return;
  catalog = $('catalogVersion').value==='legacy'?data.functional:(data.functionalV2??await fetch('/assets/functional-framework.json',{cache:'no-cache'}).then(r=>r.json()));
  const previousCategory=$('category').value;$('category').replaceChildren(new Option('全部大类',''));
  if ($('category').options.length === 1) {
   for (const group of new Set(catalog.units.map(unit => unit.category))) $('category').append(new Option(group, group));
  }
  if([...$('category').options].some(o=>o.value===previousCategory))$('category').value=previousCategory;
  const result = await projectRequest('/api/storage/functional-stats?associated=' + associated + '&level=' + encodeURIComponent(level));
  if (sequence !== refreshSequence) return;
  if (level && result.level !== level) {
   statistics = null;
   $('rows').replaceChildren();
   throw Error('当前后台尚未加载等级统计');
  }
  statistics = result;
  render();
  $('status').textContent = '已读取本机功能单元索引。目录版本 ' + catalog.version;
 } catch (error) {
  if (sequence === refreshSequence) $('status').textContent = '读取失败：' + error.message;
 } finally {
  if (sequence === refreshSequence) button.disabled = false;
 }
}

$('catalogVersion').onchange=refresh;$('mode').onchange=refresh;$('level').onchange=refresh;$('category').onchange=render;$('search').oninput=render;$('refresh').onclick=refresh;$('close').onclick=()=>$('detail').hidden=true;await refresh();
