/** WGS84 GIS registration using the map's PROJ definition and optional header offset. */
export function createMapProjection(metadata,origin,proj4){
  if(typeof metadata?.georeference!=='string'||!metadata.georeference.trim()||metadata.georeference.length>4096)throw new Error('地图缺少可用的 geoReference，不能自动匹配 GIS');
  if(!Array.isArray(origin)||origin.length!==3||!origin.every(Number.isFinite))throw new Error('Invalid map origin');
  const converter=proj4(metadata.georeference,'EPSG:4326'),o=metadata.offset??{},angle=Number(o.hdg??0),c=Math.cos(angle),s=Math.sin(angle),ox=Number(o.x??0),oy=Number(o.y??0);
  if(![angle,ox,oy].every(Number.isFinite))throw new Error('Invalid map offset');
  return {
    toGeographic(p){const x=p[0]+origin[0],y=-(p[2]+origin[2]);const result=converter.forward([c*x-s*y+ox,s*x+c*y+oy]);if(!result.every(Number.isFinite)||Math.abs(result[0])>180||Math.abs(result[1])>85)throw new Error('地图投影无法转换为有效经纬度');return result;},
    toLocal(p){const [x,y]=converter.inverse(p),dx=x-ox,dy=y-oy;return [c*dx+s*dy-origin[0],-(-s*dx+c*dy)-origin[2]];}
  };
}

function meters(value){
  if(typeof value==='number')return Number.isFinite(value)&&value>0?value:null;
  if(typeof value!=='string')return null;
  const m=value.trim().match(/^(\d+(?:\.\d+)?)\s*(m|meters?|metres?|ft|feet)?$/i);if(!m)return null;
  return Number(m[1])*(/ft|feet/i.test(m[2]??'')?.3048:1);
}
export function buildingHeight(properties={}){
  const height=meters(properties.height);if(height&&height<=1000)return {height,heightSource:'source-height'};
  const levels=Number(properties['building:levels']??properties.levels);if(Number.isFinite(levels)&&levels>0&&levels<=200)return {height:levels*3,heightSource:'levels-times-3m'};
  return {height:12,heightSource:'estimated-12m'};
}
const equal=(a,b)=>a[0]===b[0]&&a[1]===b[1];
function joinRings(parts){
  const pending=parts.map(p=>p.slice()),rings=[];
  while(pending.length){const ring=pending.shift();let changed=true;
    while(!equal(ring[0],ring.at(-1))&&changed){changed=false;for(let i=0;i<pending.length;i++){let part=pending[i];if(equal(ring.at(-1),part.at(-1)))part=part.toReversed();if(equal(ring.at(-1),part[0])){ring.push(...part.slice(1));pending.splice(i,1);changed=true;break;}}}
    if(ring.length<4||!equal(ring[0],ring.at(-1)))return null;rings.push(ring);
  }return rings;
}
function contains(point,ring){let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;}
export function osmToGeoJSON(data){
  if(data.remark)throw new Error(`GIS 数据服务未完整返回结果：${String(data.remark).slice(0,120)}`);
  if(!Array.isArray(data.elements))throw new Error('Invalid OSM response');
  const features=[],members=new Set();let skipped=0;
  for(const e of data.elements.filter(e=>e.type==='relation')){
    const segments=role=>(e.members??[]).filter(m=>m.type==='way'&&(m.role||'outer')===role&&m.geometry?.length>1).map(m=>m.geometry.map(p=>[p.lon,p.lat]));
    const outer=joinRings(segments('outer')),inner=joinRings(segments('inner'));
    if(!outer?.length||!inner){skipped++;continue;}
    const polygons=outer.map(r=>[r,...inner.filter(h=>contains(h[0],r))]);
    features.push({type:'Feature',id:`relation/${e.id}`,properties:e.tags??{},geometry:{type:'MultiPolygon',coordinates:polygons}});
    for(const member of e.members??[])members.add(member.ref);
  }
  for(const e of data.elements.filter(e=>e.type==='way'&&!members.has(e.id))){
    const coordinates=e.geometry?.map(p=>[p.lon,p.lat]);
    if(!coordinates||coordinates.length<4||!equal(coordinates[0],coordinates.at(-1))){skipped++;continue;}
    features.push({type:'Feature',id:`way/${e.id}`,properties:e.tags??{},geometry:{type:'Polygon',coordinates:[coordinates]}});
  }
  return {type:'FeatureCollection',features,skipped,osmTimestamp:data.osm3s?.timestamp_osm_base??null};
}

/** Convert only explicit WGS84 polygons; never guess GCJ-02 or an absent map CRS. */
export function projectBuildings(collection,projection,anchor,originY=0,extentMeters=6000){
  if(collection?.type!=='FeatureCollection'||!Array.isArray(collection.features)||collection.features.length>10000)throw new Error('GeoJSON 必须为不超过 10000 要素的 FeatureCollection');
  if(collection.crs)throw new Error('仅接受 WGS84 RFC 7946 GeoJSON，请先转换坐标系');
  const buildings=[];let skipped=Number(collection.skipped??0),vertices=0;
  for(const feature of collection.features){
    const g=feature.geometry,p=feature.properties??{},polygons=g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'?g.coordinates:null;
    if(!polygons){skipped++;continue;}
    const height=buildingHeight(p),minHeight=meters(p.min_height)??0;
    if(minHeight>=height.height){skipped++;continue;}
    for(const polygon of polygons){
      if(!Array.isArray(polygon)||!polygon.length)throw new Error('Invalid polygon');
      const rings=polygon.map(ring=>{
        if(!Array.isArray(ring)||ring.length<4||!equal(ring[0],ring.at(-1)))throw new Error('GeoJSON polygon rings must be closed');
        vertices+=ring.length;if(vertices>200000)throw new Error('GIS polygon vertex budget exceeded');
        return ring.map(coordinate=>{if(!Array.isArray(coordinate)||coordinate.length<2||!coordinate.slice(0,2).every(Number.isFinite)||Math.abs(coordinate[0])>180||Math.abs(coordinate[1])>90)throw new Error('Invalid WGS84 coordinate');const point=projection.toLocal(coordinate.slice(0,2));if(!point.every(Number.isFinite))throw new Error('GIS projection failed');return point;});
      });
      const center=rings[0].reduce((a,p)=>[a[0]+p[0]/rings[0].length,a[1]+p[1]/rings[0].length],[0,0]);
      if(Math.abs(center[0]-anchor[0])>extentMeters/2||Math.abs(center[1]-anchor[2])>extentMeters/2){skipped++;continue;}
      const hasBase=p.vertical_reference==='OpenDRIVE'&&typeof p.base_elevation==='number'&&Number.isFinite(p.base_elevation);
      buildings.push({id:String(feature.id??buildings.length),name:String(p.name??''),rings,...height,base:(hasBase?p.base_elevation-originY:anchor[1])+minHeight,elevationSource:hasBase?'source-opendrive-elevation':'selected-road-estimate',minHeight});
    }
  }
  return {buildings,skipped,estimated:buildings.filter(b=>b.heightSource!=='source-height').length};
}
