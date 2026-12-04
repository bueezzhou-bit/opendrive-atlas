import {readMapGeolocation} from '/domain/map-geolocation.js';
import {mapCoordinateFrame,sameCoordinateFrame} from '/domain/viewer-map-registration.js';

/** Resolve a frame mismatch explicitly before changing the existing draft. */
export function setupMapImportPlacement(context){
 const dialog=document.createElement('dialog');dialog.id='mapImportPlacementDialog';dialog.className='project-dialog map-import-dialog';dialog.setAttribute('aria-labelledby','mapImportPlacementTitle');
 dialog.innerHTML='<header class="atlas-close-heading"><h2 id="mapImportPlacementTitle">导入地图 · 定位配准</h2><button id="cancelMapImportPlacement" type="button" data-atlas-close aria-label="关闭地图导入" title="关闭地图导入">×</button></header><p id="mapImportFiles"></p><p>两张地图的定位信息不同，请选择导入方式。当前地图和已有草稿保留。</p><dl><dt>当前地图投影</dt><dd id="mapImportBaseFrame"></dd><dt>导入地图投影</dt><dd id="mapImportSourceFrame"></dd></dl><label>导入定位方式<select id="mapImportPlacement"><option value="geographic">按经纬度配准到首张地图</option><option value="header">按 header.offset 对齐到当前地图</option><option value="nearby">放到当前地图旁边，再手动配准</option><option value="original">保留原始 XYZ，手动核对位置</option></select></label><p id="mapImportPlacementHelp"></p><p class="note">手动配准支持一对点平移、两对点平移＋旋转；不缩放道路，不自动连接路网。原始定位信息保存在导入组中。</p><p id="mapImportPlacementStatus" role="status"></p><div class="project-actions"><button id="confirmMapImportPlacement" type="button">导入到草稿</button></div>';
 document.body.append(dialog);const $=id=>dialog.querySelector('#'+id);let serial=0,pending=null;
 const explain=()=>{$('mapImportPlacementHelp').textContent=({geographic:'先由来源投影换成经纬度，再换到首图投影和 XYZ 坐标。首图保持不动；若换算超出几何误差限值，会保留原地图和草稿。高程假定采用同一垂直基准。',header:'投影定义一致：根据两份 offset 的平移、高程和旋转换算导入道路坐标，保持地理位置；主地图头不变。',nearby:'仅作初始摆放，不视为已完成配准。导入后选择新增地图组，点击“定位配准”拾取两图对应点。不同投影不会在这里自动重投影。',original:'将导入 XYZ 直接解释为当前地图坐标；只有你确认两图坐标本来一致时才使用，不能据此保证地理位置。'})[$('mapImportPlacement').value];};
 function close(){serial++;pending=null;if(dialog.open)dialog.close();}
 $('mapImportPlacement').onchange=explain;$('cancelMapImportPlacement').onclick=close;dialog.addEventListener('cancel',close);
 $('confirmMapImportPlacement').onclick=()=>{if(!pending)return;const request=pending;if(request.base!==context.file()||context.busy()){close();context.message('地图或草稿已变化，请重新导入。');return;}const placement={mode:$('mapImportPlacement').value};close();context.stage(request.file,placement);};
 for(const event of ['map-source-change','road-edit-staged','road-draft-restored'])document.addEventListener(event,close);
 return {async open(file){close();const token=serial,base=context.file();try{
  const [a,b]=await Promise.all([readMapGeolocation(base),readMapGeolocation(file)]);if(token!==serial)return;if(base!==context.file()||context.busy())return context.message('地图或草稿已变化，请重新导入。');
  const target=mapCoordinateFrame(a.metadata),source=mapCoordinateFrame(b.metadata);if(sameCoordinateFrame(target,source)){context.stage(file);return;}
  pending={base,file};$('mapImportFiles').textContent=`${base.name} ← ${file.name}`;
  for(const [id,frame]of [['mapImportBaseFrame',target],['mapImportSourceFrame',source]])$(id).textContent=(frame.projection||'未声明投影（本地坐标）')+'；offset [x, y, z, hdg] = '+frame.offset.join(', ');
  const geographic=Boolean(target.projection&&source.projection),sameProjection=target.projection===source.projection;$('mapImportPlacement').querySelector('[value=geographic]').disabled=!geographic;$('mapImportPlacement').querySelector('[value=header]').disabled=!sameProjection;$('mapImportPlacement').value=geographic?'geographic':sameProjection?'header':'nearby';explain();$('mapImportPlacementStatus').textContent='尚未修改当前地图。';dialog.showModal();
 }catch(error){if(token===serial)context.message('导入定位信息读取失败：'+error.message+'；当前地图和草稿保留。');}},close};
}
