import {parseXml,children} from './xml-lite.js';
import {parseViewerRoad,surfacePoint,profileValue} from './viewer-map.js';
import {lanesAt} from './scenario-road-fit-lanes.js';
export function laneLocations(xml,roadId,targets,origin=[0,0,0]){
 const node=children(parseXml(xml),'road').find(r=>r.attributes.id===String(roadId));if(!node)throw Error('道路不存在');const road=parseViewerRoad(node);if(!Array.isArray(targets)||targets.length>2048)throw Error('定位项过多');let budget=0;
 return targets.map(target=>{const start=Math.max(0,Number(target.start)),end=Math.min(road.length,Number(target.end??road.length)),id=Number(target.id);if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||!Number.isInteger(id))throw Error('车道定位范围无效');const points=[],steps=Math.max(2,Math.min(240,Math.ceil((end-start)/2)));budget+=steps;if(budget>100000)throw Error('定位几何超过预算，请分段配置');for(let i=0;i<=steps;i++){const s=start+(end-start)*i/steps,at=Math.min(s,end-1e-7),lane=lanesAt(road,at).find(l=>l.id===id);if(id!==0&&!lane)continue;const t=id===0?profileValue(road.offsets,at):target.mode==='mark'?(id>0?lane.high:lane.low):lane.center,p=surfacePoint(road,s,t).map((v,j)=>v-origin[j]);p[1]+=(lane?.height??0)+.12;points.push(p);}return {...target,roadId:road.id,points,position:points[Math.floor(points.length/2)]};}).filter(t=>t.points.length>1);
}
