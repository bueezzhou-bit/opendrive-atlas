import {pointDisplacement,scenePointToMap} from '/domain/point-displacement.js';

export function setupPointMeasurementUI(context,panel,{clearHandles,refreshMove}){
 const section=document.createElement('section');section.className='move-point-measurement';section.innerHTML='<h4>两点位移 · A → B</h4><p class="note">依次点击路面或显示模型表面的 A、B 点，计算 B − A。坐标按 X / Y / Z（m）显示；正方向为东、北、上。</p><div class="measurement-actions"><button id="startMoveMeasure" type="button">拾取 A → B</button><button id="cancelMoveMeasure" type="button" disabled>取消拾取</button><button id="clearMoveMeasure" type="button">清除打点</button></div><dl class="measurement-coordinates"><dt>A</dt><dd id="moveMeasureA">未拾取</dd><dt>B</dt><dd id="moveMeasureB">未拾取</dd></dl><p id="moveMeasureResult" class="note" hidden></p><button id="applyMoveMeasure" type="button" disabled>带入 XYZ 位移</button><p id="moveMeasureStatus" class="note" role="status">高程取命中表面；地面和程序模型可能为示意。拾取不会修改地图。</p>';
 panel.querySelector(':scope > .design-grid').before(section);const $=id=>section.querySelector('#'+id);let points=[],result=null,active=false,source=null,origin=null;
 const format=value=>(Math.abs(value)<.0005?0:value).toFixed(3),coordinate=p=>scenePointToMap(p.point,origin).map(format).join(' / ')+' m · '+p.surface;
 function buttons(){const exceeds=result&&[result.x,result.y,result.z].some(v=>Math.abs(v)>10000);$('cancelMoveMeasure').disabled=!active;$('applyMoveMeasure').disabled=!result||exceeds;return exceeds;}
 function cancel(message='已取消拾取；已有打点保留，位移输入未修改。'){active=false;context.scene().pointMeasurement.stop(false);buttons();$('moveMeasureStatus').textContent=message;}
 function clear(){cancel();points=[];result=null;source=null;origin=null;context.scene().pointMeasurement.show();$('moveMeasureA').textContent=$('moveMeasureB').textContent='未拾取';$('moveMeasureResult').hidden=true;$('moveMeasureResult').textContent='';buttons();$('moveMeasureStatus').textContent='高程取命中表面；地面和程序模型可能为示意。拾取不会修改地图。';}
 $('startMoveMeasure').onclick=()=>{
  if(!context.file()||!context.origin())return $('moveMeasureStatus').textContent='请先载入地图。';
  if(context.busy()||context.scene().routeEditor.inspect()?.enabled||context.scene().scenarioTrajectory.inspect()?.enabled)return $('moveMeasureStatus').textContent='请先完成当前地图、路线或轨迹控制点编辑。';
  clear();clearHandles();source=context.file();origin=[...context.origin()];active=true;buttons();$('moveMeasureStatus').textContent='请在三维视口点击 A 点；拖动可调整视角，Esc 取消。';
  context.scene().pointMeasurement.begin(hit=>{
   if(source!==context.file()||context.busy()){clear();$('moveMeasureStatus').textContent='地图或草稿已变化，请重新拾取。';return;}
   if(!hit){$('moveMeasureStatus').textContent=`没有命中可见表面，请重新点击 ${points.length?'B':'A'} 点。`;return;}
   points.push(hit);context.scene().pointMeasurement.show(points);$(points.length===1?'moveMeasureA':'moveMeasureB').textContent=coordinate(hit);
   if(points.length===1){$('moveMeasureStatus').textContent='A 点已记录，请点击 B 点。';return;}
   result=pointDisplacement(points[0].point,points[1].point,origin);active=false;context.scene().pointMeasurement.stop(false);const exceeds=buttons();
   const direction=(value,positive,negative)=>`${value<0?negative:positive} ${format(Math.abs(value))} m`;
   $('moveMeasureResult').textContent=`东西：${direction(result.x,'向东','向西')}；南北：${direction(result.y,'向北','向南')}；高程：${direction(result.z,'升高','降低')}。水平 ${format(result.horizontal)} m，直线 ${format(result.distance)} m。`;$('moveMeasureResult').hidden=false;
   $('moveMeasureStatus').textContent=exceeds?'测量已完成；位移超出现有 ±10000 m 移动范围，不能直接带入。':'测量已完成，可带入 XYZ 位移；地图尚未修改。';
  },()=>{active=false;buttons();$('moveMeasureStatus').textContent='拾取已结束；已有打点保留。';});
 };
 $('cancelMoveMeasure').onclick=()=>cancel();$('clearMoveMeasure').onclick=clear;
 $('applyMoveMeasure').onclick=()=>{if(!result)return;if(context.busy())return $('moveMeasureStatus').textContent='请等待当前地图处理完成。';if(source!==context.file()){clear();$('moveMeasureStatus').textContent='地图或草稿已变化，请重新拾取。';return;}for(const key of ['X','Y','Z']){const input=document.getElementById('move'+key);input.value=format(result[key.toLowerCase()]);input.dispatchEvent(new Event('input',{bubbles:true}));}refreshMove();$('moveMeasureStatus').textContent='已带入 XYZ，旋转保留当前值；请加入草稿并检查预览。';};
 document.addEventListener('keydown',event=>{if(active&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();cancel();}},true);
 for(const event of ['map-source-change','map-applied','road-edit-staged','road-draft-restored'])document.addEventListener(event,clear);
 return {clear};
}
