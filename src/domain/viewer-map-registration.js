import {parseXml,child,children} from './xml-lite.js';
import {spans} from './viewer-delete.js';
import {parseViewerRoad,profileValue} from './viewer-map.js';
import {pointOnRoad} from './geometry.js';
import {rigidRoadXml} from './viewer-groups.js';

const finitePoint=p=>Array.isArray(p)&&p.length===3&&p.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e10);
export function mapCoordinateFrame(metadata){
 const offset=['x','y','z','hdg'].map(k=>Number(metadata?.offset?.[k]??0));
 if(!offset.every(Number.isFinite))throw Error('地图 header.offset 无效');
 return {projection:(metadata?.georeference??'').trim().replace(/\s+/g,' '),offset};
}
export function readCoordinateFrame(root){const header=child(root,'header');return mapCoordinateFrame({georeference:child(header,'geoReference')?.text,offset:child(header,'offset')?.attributes});}
export const sameCoordinateFrame=(a,b)=>a.projection===b.projection&&a.offset.every((v,i)=>Math.abs(v-b.offset[i])<=1e-9);
export function headerRegistration(base,incoming){
 if(base.projection!==incoming.projection)throw Error('投影定义不同，请选择手动配准');
 const [bx,by,bz,bh]=base.offset,[ix,iy,iz,ih]=incoming.offset,c=Math.cos(bh),s=Math.sin(bh);
 return {source:[0,0,0],target:[c*(ix-bx)+s*(iy-by),-s*(ix-bx)+c*(iy-by),iz-bz],angle:Math.atan2(Math.sin(ih-bh),Math.cos(ih-bh))};
}

export const projectionRegistrationTolerance=.02;

export function projectionRegistration(base,incoming,root,proj4){
 if(!base.projection||!incoming.projection||typeof proj4!=='function')throw Error('自动配准需要两张地图的有效 geoReference');
 if(base.projection===incoming.projection)return {...headerRegistration(base,incoming),maxResidual:0,samples:0};
 let from,to,wgs;
 try{
  from=new proj4.Proj(incoming.projection);to=new proj4.Proj(base.projection);wgs=new proj4.Proj('EPSG:4326');
 }catch{throw Error('无法解析两张地图的 geoReference，请检查投影定义');}
 for(const crs of [from,to]){
  if(crs.projName==='longlat'||(crs.to_meter??1)!==1)throw Error('自动配准要求两张 XODR 使用米制投影坐标');
 }
 if([base.projection,incoming.projection].some(p=>/\+(geoidgrids|vunits|vto_meter)=|VERT(?:_CS|CRS)\[/i.test(p)))throw Error('地图带有独立垂直基准，需先核对高程转换');
 const toGeographic=proj4(from,wgs),toBase=proj4(wgs,to);
 const [bx,by,bz,bh]=base.offset,[ix,iy,iz,ih]=incoming.offset;
 const bc=Math.cos(bh),bs=Math.sin(bh),ic=Math.cos(ih),is=Math.sin(ih);
 function project([x,y,z]){
  const geographic=toGeographic.forward([ix+ic*x-is*y,iy+is*x+ic*y]);
  const [east,north]=toBase.forward(geographic),dx=east-bx,dy=north-by;
  const result=[bc*dx+bs*dy,-bs*dx+bc*dy,z+iz-bz];
  if(!finitePoint(result))throw Error('地理投影转换产生无效坐标');
  return result;
 }
 const roads=children(root,'road'),source=mapReferenceBounds(root).center,target=project(source);
 const east=project([source[0]+10,source[1],source[2]]),north=project([source[0],source[1]+10,source[2]]);
 const angle=Math.atan2(east[1]-target[1]-(north[0]-target[0]),east[0]-target[0]+north[1]-target[1]);
 const registration={source,target,angle},rigid=registrationTransform(registration);
 let maxResidual=0,samples=0;
 function inspect(point){
  if(++samples>750000)throw Error('待配准路网超过自动复核范围，请分区或先在 GIS 工具统一投影');
  const expected=project(point),actual=rigid(point);
  maxResidual=Math.max(maxResidual,Math.hypot(actual[0]-expected[0],actual[1]-expected[1]));
  if(maxResidual>projectionRegistrationTolerance)throw Error(`投影差异无法保持道路几何（复核偏差已达 ${maxResidual.toFixed(3)} m，限值 0.020 m）。请先统一投影或选择手动配准`);
 }
 for(const node of roads){
  const road=parseViewerRoad(node);
  const count=Math.max(1,Math.ceil(road.length/5));
  for(let i=0;i<=count;i++)for(const t of [0,-12,12]){
   const station=road.length*i/count,p=pointOnRoad(road,station,t);
   inspect([p.x,p.y,profileValue(road.elevation,station)]);
  }
  const visit=node=>{
   if(['positionInertial','cornerGlobal'].includes(node.name))inspect(['x','y','z'].map(k=>Number(node.attributes[k]??0)));
   for(const child of node.children)visit(child);
  };
  visit(node);
 }
 return {...registration,maxResidual,samples};
}

/** Rigid XY fit with vertical translation: no scaling, tilt or road deformation. */
export function registrationFromPairs(source,target){
 if(!Array.isArray(source)||!Array.isArray(target)||![1,2].includes(source.length)||target.length!==source.length||![...source,...target].every(finitePoint))throw Error('请提供一对或两对有效 XYZ 对应点（米）');
 const mean=points=>points[0].map((v,i)=>v+(points.length===2?(points[1][i]-v)/2:0)),a=mean(source),b=mean(target);let angle=0,sourceLength=0,targetLength=0;
 if(source.length===2){const ax=source[1][0]-source[0][0],ay=source[1][1]-source[0][1],bx=target[1][0]-target[0][0],by=target[1][1]-target[0][1];sourceLength=Math.hypot(ax,ay);targetLength=Math.hypot(bx,by);if(Math.min(sourceLength,targetLength)<.01)throw Error('两对点的水平间距至少为 0.01 m，请选择分开的对应位置');angle=Math.atan2(ax*by-ay*bx,ax*bx+ay*by);}
 const result={source:a,target:b,angle,sourceLength,targetLength},move=registrationTransform(result),residuals=source.map((p,i)=>Math.hypot(...move(p).map((v,k)=>v-target[i][k])));
 return {...result,residuals,maxResidual:Math.max(...residuals),lengthDifference:targetLength-sourceLength};
}
export function registrationTransform({source,target,angle}){
 if(!finitePoint(source)||!finitePoint(target)||!Number.isFinite(angle)||Math.abs(angle)>Math.PI*4)throw Error('配准变换无效');
 const c=Math.cos(angle),s=Math.sin(angle);return p=>[target[0]+(p[0]-source[0])*c-(p[1]-source[1])*s,target[1]+(p[0]-source[0])*s+(p[1]-source[1])*c,target[2]+(p[2]-source[2])];
}
export function mapReferenceBounds(root){
 const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
 for(const node of children(root,'road')){const road=parseViewerRoad(node);for(let i=0;i<=8;i++){const station=road.length*i/8,p=pointOnRoad(road,station),v=[p.x,p.y,profileValue(road.elevation,station)];if(!finitePoint(v))throw Error('地图道路坐标无效');for(let k=0;k<3;k++){low[k]=Math.min(low[k],v[k]);high[k]=Math.max(high[k],v[k]);}}}
 if(!low.every(Number.isFinite))throw Error('地图不含可定位的道路');return {low,high,center:low.map((v,i)=>v+(high[i]-v)/2)};
}
export function nearbyRegistration(base,incoming){
 const a=mapReferenceBounds(base),b=mapReferenceBounds(incoming),gap=Math.max(10,Math.min(50,(a.high[0]-a.low[0])*.05));
 return {source:b.center,target:[a.high[0]+gap+(b.high[0]-b.low[0])/2,a.center[1],a.center[2]],angle:0};
}
export const mapRegistrationBounds=xml=>mapReferenceBounds(parseXml(xml));
/** Rewrite only selected road coordinates; leave the reference network byte-identical. */
export function transformRegisteredRoads(xml,ids,registration){
 const move=registrationTransform(registration),moved=p=>{const [x,y,z]=move([p.x,p.y,p.z]);if(![x,y,z].every(Number.isFinite))throw Error('配准后坐标无效');return {x,y,z};},selected=new Set(ids),edits=[];
 for(const span of spans(xml,n=>n.path.length===2&&n.name==='road'&&selected.has(n.attributes.id))){const raw=xml.slice(span.start,span.end),road=parseViewerRoad(parseXml(raw,{namespaces:span.namespaces}));
  for(const node of spans(raw,n=>n.name==='geometry'&&n.path.includes('planView')||n.name==='elevation'&&n.path.includes('elevationProfile')||['positionInertial','cornerGlobal'].includes(n.name),{namespaces:span.namespaces})){
   const required=node.name==='geometry'?['x','y','hdg']:node.name==='elevation'?['a']:['x','y'];for(const key of required)if(!Number.isFinite(Number(node.attributes[key])))throw Error('待配准道路含无效全局坐标');
   for(const key of ['x','y','z','hdg','a'])if(node.attributes[key]!==undefined&&!Number.isFinite(Number(node.attributes[key])))throw Error('待配准道路含无效全局坐标');
  }
  edits.push({...span,text:rigidRoadXml(raw,road,moved,registration.angle,registration.target[2]-registration.source[2],true,span.namespaces)});
 }
 if(edits.length!==selected.size)throw Error('配准道路已变化，请重新选择');let result=xml;for(const edit of edits.reverse())result=result.slice(0,edit.start)+edit.text+result.slice(edit.end);return result;
}
export function registerViewerMapGroup(xml,group,registration){
 if(group?.kind!=='map'||typeof group.id!=='string')throw Error('请选择要移动的地图分组');
 const root=parseXml(xml),roads=children(root,'road'),members=roads.filter(r=>children(r,'userData').some(n=>n.attributes.code==='atlas.map.group'&&n.attributes.value===group.id)),ids=new Set(members.map(r=>r.attributes.id));if(!ids.size)throw Error('地图分组已变化，请重新选择');
 const junctionMembers=new Map(),add=(junction,id)=>{if(!junction||junction==='-1')return;if(!junctionMembers.has(junction))junctionMembers.set(junction,new Set());junctionMembers.get(junction).add(id);};
 for(const road of roads){add(road.attributes.junction,road.attributes.id);for(const link of child(road,'link')?.children??[]){const a=link.attributes;if(a.elementType==='road'&&ids.has(road.attributes.id)!==ids.has(a.elementId))throw Error('该分组已与其他地图接通，请先断开跨组连接再配准，避免移动参考地图');if(a.elementType==='junction')add(a.elementId,road.attributes.id);}}
 for(const junction of children(root,'junction'))for(const connection of children(junction,'connection'))for(const key of ['incomingRoad','connectingRoad','linkedRoad'])if(connection.attributes[key])add(junction.attributes.id,connection.attributes[key]);
 for(const linked of junctionMembers.values())if([...linked].some(id=>ids.has(id))&&[...linked].some(id=>!ids.has(id)))throw Error('该分组与其他地图共用路口，请先断开跨组连接再配准');
 const fit=registrationFromPairs(registration?.source,registration?.target),result=transformRegisteredRoads(xml,[...ids],fit),rotation=fit.angle*180/Math.PI;
 return {xml:result,id:members[0].attributes.id,optimized:true,affected:[...ids],report:[`配准地图分组：${ids.size} 条道路，旋转 ${rotation.toFixed(6)}°，高程位移 ${(fit.target[2]-fit.source[2]).toFixed(3)} m，最大对应点残差 ${fit.maxResidual.toFixed(3)} m。`,'仅执行刚性平移和水平旋转，不缩放、不自动连接；参考地图保持不变，请复核预览。']};
}
