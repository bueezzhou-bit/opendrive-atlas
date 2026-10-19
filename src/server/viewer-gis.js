import proj4 from '../../vendor/proj4.cjs';
import { createMapProjection, osmToGeoJSON, projectBuildings } from '../domain/gis.js';

const endpoint='https://overpass-api.de/api/interpreter';
const cache=new Map();let active=false,lastRequest=0;
export async function resolveViewerGIS(body){
  const {metadata,origin,anchor,source}=body;
  const extentMeters=body.extentMeters??800;
  if(!Number.isFinite(extentMeters)||extentMeters<100||extentMeters>4000)throw new Error('GIS 区域边长必须为 100–4000 米');
  if(!Array.isArray(anchor)||anchor.length!==3||!anchor.every(Number.isFinite))throw new Error('Select a road before requesting GIS');
  const projection=createMapProjection(metadata,origin,proj4),location=projection.toGeographic(anchor);
  let collection,attribution,sourceUrl,retrievedAt=new Date().toISOString();
  if(source==='geojson'){
    collection=body.geojson;attribution=typeof collection?.attribution==='string'?collection.attribution.slice(0,250):'Local GeoJSON · user-provided source';sourceUrl=null;
    if(typeof collection?.sourceUrl==='string'){try{const u=new URL(collection.sourceUrl);if(u.protocol==='https:'&&!u.username&&!u.password)sourceUrl=u.href;}catch{}}
  }else if(source==='osm'){
    const half=extentMeters/2,corners=[[-half,-half],[-half,half],[half,-half],[half,half]].map(([x,z])=>projection.toGeographic([anchor[0]+x,anchor[1],anchor[2]+z]));
    const bbox=[Math.min(...corners.map(p=>p[1])),Math.min(...corners.map(p=>p[0])),Math.max(...corners.map(p=>p[1])),Math.max(...corners.map(p=>p[0]))].map(v=>v.toFixed(6));
    const key=bbox.join(',');const cached=cache.get(key);
    if(cached&&Date.now()-cached.time<3600000){collection=cached.collection;retrievedAt=cached.retrievedAt;}
    else {
      if(active||Date.now()-lastRequest<30000)throw Object.assign(new Error('GIS 服务限流：请间隔 30 秒查询，或导入本地 GeoJSON'),{statusCode:429});
      active=true;lastRequest=Date.now();
      try{
        const query=`[out:json][timeout:25];(way[building](${key});relation[building][type=multipolygon](${key}););out geom;`;
        const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'OpenDRIVE-Atlas-Local/1.0'},body:new URLSearchParams({data:query}),signal:AbortSignal.timeout(40000),redirect:'error'});
        if(!response.ok)throw new Error(`OSM 服务返回 ${response.status}，请稍后重试或导入 GeoJSON`);
        let text='',bytes=0;const decoder=new TextDecoder();
        for await(const chunk of response.body){bytes+=chunk.byteLength;if(bytes>16*1024*1024)throw new Error('GIS response exceeds 16 MiB limit');text+=decoder.decode(chunk,{stream:true});}text+=decoder.decode();
        collection=osmToGeoJSON(JSON.parse(text));cache.set(key,{collection,retrievedAt,time:Date.now()});if(cache.size>8)cache.delete(cache.keys().next().value);
      }finally{active=false;}
    }
    attribution='© OpenStreetMap contributors · ODbL';sourceUrl='https://www.openstreetmap.org/copyright';
  }else throw new Error('Unsupported GIS source');
  return {...projectBuildings(collection,projection,anchor,origin[1],extentMeters),location,attribution,sourceUrl,retrievedAt,osmTimestamp:collection.osmTimestamp??null,source,extentMeters};
}

export async function readGISRequest(request,{publicOrigin=''}={}){
  const origin=request.headers.origin;
  if(origin){
    let parsed;
    try{parsed=new URL(origin);}catch{throw Object.assign(new Error('Cross-origin GIS requests are not allowed'),{statusCode:403});}
    const loopbacks=new Set(['localhost','127.0.0.1','[::1]','::1']);
    let host;
    try{host=new URL(`http://${request.headers.host}`).hostname.toLowerCase();}catch{host='';}
    const originHost=parsed.hostname.toLowerCase();
    const localOrigin=parsed.protocol==='http:'&&loopbacks.has(originHost);
    const localHost=loopbacks.has(host);
    if(!(localOrigin&&localHost)&&!(publicOrigin&&origin===publicOrigin))throw Object.assign(new Error('Cross-origin GIS requests are not allowed'),{statusCode:403});
  }
  let size=0;const chunks=[];
  for await(const chunk of request){size+=chunk.length;if(size>16*1024*1024)throw Object.assign(new Error('GeoJSON 超过 16 MiB 限制'),{statusCode:413});chunks.push(chunk);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Object.assign(new Error('Invalid JSON'),{statusCode:400});}
}
