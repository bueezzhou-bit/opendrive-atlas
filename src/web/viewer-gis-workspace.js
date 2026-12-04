/** Reparent existing controls so GIS event contracts and layer state remain intact. */
export function setupGISWorkspace(){
 const $=id=>document.getElementById(id),body=$('gisPanel').querySelector('.floating-body'),raster=$('rasterKind').closest('section');
 const cityGml=$('cityGmlPanel');cityGml.remove();
 const buildings=document.createElement('div');for(const node of [...body.children])if(node!==raster)buildings.append(node);body.append(buildings);
 const acquisition=document.createElement('section'),display=document.createElement('section'),models=document.createElement('section');
 acquisition.id='gisAcquirePage';display.id='gisDisplayPage';models.id='gisModelsPage';body.append(acquisition,display,models);
 const remaining=[...raster.children];let modelPart=false;
 for(const node of remaining){if(node.id==='geoLayerStatus'||node.id==='rasterCancel'||node.id==='rasterFit'||node.id==='rasterRetry')continue;if(node.id==='datasetSearch'){node.open=true;acquisition.append(node);continue;}if(node.id==='geoAlignment'){node.open=true;display.append(node);continue;}if(node.tagName==='H3')modelPart=true;if(node.querySelector?.('#tileTemplate')){acquisition.append(node);continue;}if(modelPart){models.append(node);continue;}if(node.tagName==='H2')continue;const isDisplay=['roadTerrain','imageryVisible','imageryOpacity','terrainVisible','rasterClear'].some(id=>node.id===id||node.querySelector?.('#'+id));(isDisplay?display:acquisition).append(node);}
 const manual=document.createElement('details');manual.id='gisManualImport';manual.innerHTML='<summary>本地文件 / GeoTIFF 地址</summary>';for(const node of [...acquisition.children])if(node.id!=='datasetSearch'&&!node.querySelector('#tileTemplate'))manual.append(node);acquisition.insertBefore(manual,acquisition.children[1]??null);
 const region=document.createElement('div');region.className='gis-region';for(const id of ['gisCenter','gisExtent'])region.append($(id).closest('label'));region.append($('gisPreview'));acquisition.prepend(region);
 const buildingDetails=document.createElement('details');buildingDetails.innerHTML='<summary>OSM 建筑与轮廓</summary>';buildingDetails.append(buildings);models.prepend(buildingDetails,cityGml);
 const tabs=document.createElement('nav');tabs.className='gis-tabs';tabs.setAttribute('aria-label','GIS 功能');tabs.setAttribute('role','tablist');
 const pages=[['acquire','获取数据',acquisition],['display','显示与配准',display],['models','建筑与模型',models]];
 function show(key){for(const [id,,page]of pages){page.hidden=id!==key;const b=$('gisTab-'+id);b.setAttribute('aria-selected',String(id===key));b.tabIndex=id===key?0:-1;}scroll.scrollTop=0;}
 for(const [id,label,page]of pages){const button=document.createElement('button');button.id='gisTab-'+id;button.textContent=label;button.setAttribute('role','tab');button.setAttribute('aria-controls',page.id);page.setAttribute('role','tabpanel');page.setAttribute('aria-labelledby',button.id);button.onclick=()=>show(id);button.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const index=pages.findIndex(p=>p[0]===id),next=e.key==='Home'?0:e.key==='End'?2:(index+(e.key==='ArrowRight'?1:2))%3;show(pages[next][0]);$('gisTab-'+pages[next][0]).focus();};tabs.append(button);}
 const feedback=document.createElement('div');feedback.className='gis-feedback';const actions=document.createElement('div');actions.className='gis-actions';actions.append($('rasterFit'),$('rasterRetry'),$('rasterCancel'));feedback.append($('geoLayerStatus'),actions);
 const auto=document.createElement('label');auto.innerHTML='<input id="rasterAutoFit" type="checkbox" checked>加载完成后定位数据';feedback.append(auto);
 const scroll=document.createElement('div');scroll.className='gis-workspace-scroll';scroll.append(acquisition,display,models);
 body.replaceChildren(tabs,feedback,scroll);raster.remove();$('geoLayerStatus').textContent='选择数据集搜索，或导入本地 GeoTIFF。读取进度会显示在这里。';$('rasterCancel').disabled=true;$('rasterFit').disabled=true;
 // Keep visibility and alignment adjacent; controls must not be hidden below long results.
 const visibility=document.createElement('details');visibility.id='gisVisibility';visibility.innerHTML='<summary>图层开关与透明度</summary>';for(const node of [...display.children])if(node.id!=='geoAlignment')visibility.append(node);display.prepend(visibility);show('acquire');
 const legacy=$('gisOffsetX').closest('details');legacy.hidden=true;const rotation=document.createElement('input');rotation.id='gisOffsetAngle';rotation.type='hidden';rotation.value='0';legacy.append(rotation);const shortcut=document.createElement('button');shortcut.id='alignBuildings';shortcut.textContent='调整建筑位置 / 自动配准';shortcut.onclick=()=>{show('display');$('alignLayer').value='buildings';$('alignLayer').dispatchEvent(new Event('change'));};$('gisStyle').closest('label').before(shortcut);
 return {show};
}
