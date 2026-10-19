export const datasets=[
 {id:'sentinel-2-l2a',title:'Sentinel-2 真彩色影像 · 10 m',kind:'image',asset:'visual',license:'https://sentinel.esa.int/documents/247904/690755/Sentinel_Data_Legal_Notice'},
 {id:'cop-dem-glo-30',title:'Copernicus DSM · 30 m',kind:'height',asset:'data',license:'https://spacedata.copernicus.eu/documents/20126/0/CSCDA_ESA_Mission-specific+Annex.pdf'},
 {id:'cop-dem-glo-90',title:'Copernicus DSM · 90 m',kind:'height',asset:'data',license:'https://spacedata.copernicus.eu/documents/20126/0/CSCDA_ESA_Mission-specific+Annex.pdf'}];
export const catalogEndpoint='https://earth-search.aws.element84.com/v1/search';
export function catalogQuery({collection,bbox,start='',end='',cloud=30}){
 const dataset=datasets.find(d=>d.id===collection);if(!dataset)throw Error('不支持的数据集');
 if(!Array.isArray(bbox)||bbox.length!==4||!bbox.every(Number.isFinite)||bbox[0]>=bbox[2]||bbox[1]>=bbox[3]||bbox[0]<-180||bbox[2]>180||bbox[1]<-85||bbox[3]>85)throw Error('搜索区域无效');
 if(!Number.isFinite(cloud)||cloud<0||cloud>100)throw Error('云量须为 0–100');
 for(const date of [start,end])if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))throw Error('日期无效');
 if(start&&end&&start>end)throw Error('开始日期不能晚于结束日期');
 const url=new URL(catalogEndpoint);url.searchParams.set('collections',collection);url.searchParams.set('bbox',bbox.join(','));url.searchParams.set('limit','20');
 if(dataset.kind==='image'){url.searchParams.set('sortby','-properties.datetime');url.searchParams.set('query',JSON.stringify({'eo:cloud_cover':{lte:cloud}}));if(start||end)url.searchParams.set('datetime',(start?start+'T00:00:00Z':'..')+'/'+(end?end+'T23:59:59Z':'..'));}return url.href;
}
export function assetURL(href){if(typeof href!=='string')throw Error('缺少数据地址');if(href.startsWith('s3://copernicus-dem-30m/')||href.startsWith('s3://copernicus-dem-90m/')){const [bucket,...parts]=href.slice(5).split('/');return `https://${bucket}.s3.amazonaws.com/${parts.join('/')}`;}const u=new URL(href);if(u.protocol!=='https:'||u.username||u.password)throw Error('数据地址不是公开 HTTPS 资源');return u.href;}
export function catalogItems(data,dataset){if(!Array.isArray(data.features))throw Error('目录响应无效');return data.features.slice(0,20).flatMap(f=>{const a=f.assets?.[dataset.asset];if(!a)return [];try{return [{id:String(f.id),date:f.properties?.datetime??'未标明日期',cloud:f.properties?.['eo:cloud_cover'],url:assetURL(a.href),bbox:f.bbox,kind:dataset.kind,license:dataset.license}];}catch{return [];}});}
