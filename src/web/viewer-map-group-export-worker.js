import '/vendor/proj4.js';
import {exportViewerMapGroup} from '/domain/viewer-map-group-export.js';
import {normalizeGeoreference} from '/domain/map-geolocation.js';
import {prettyXmlChunks} from '/domain/xml-format.js';

self.onmessage=async({data:{file,group,georeference,name}})=>{try{
 const projection=normalizeGeoreference(georeference);let crs;try{crs=new globalThis.proj4.Proj(projection);}catch{throw Error('无法解析 geoReference，请填写配准后参考地图的有效投影定义');}
 if(crs.projName==='longlat'||crs.to_meter&&crs.to_meter!==1)throw Error('分组道路坐标以米为单位，请使用米制平面投影');
 const result=exportViewerMapGroup(await file.text(),group,{georeference:projection}),output=new File([...prettyXmlChunks(result.xml)],name,{type:'application/xml'});if(output.size>512*1024*1024)throw Error('导出文件超过 512 MiB，请先分区');
 self.postMessage({file:output,report:result.report,roadCount:result.roadCount,junctionCount:result.junctionCount,cleaned:result.cleaned});
}catch(error){self.postMessage({error:error.message});}};
