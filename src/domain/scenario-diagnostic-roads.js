import {surfacePoint,profileValue} from './viewer-map.js';
import {lanesAt} from './scenario-road-fit-lanes.js';
import {readScenarioRoadContext} from './scenario-road-context.js';

/** Bounded display-only projection of actual XODR surfaces and road marks. */
export function projectDiagnosticRoads(roads,{maxPoints=60000,step=3}={}){
 if(!Number.isInteger(maxPoints)||maxPoints<16||maxPoints>60000||!Number.isFinite(step)||step<=0)throw Error('道路简图采样预算无效');
 let points=0,truncated=false;const result=[];
 for(const road of roads){const surfaces=[],lines=[];
  for(let sectionIndex=0;sectionIndex<road.sections.length;sectionIndex++){
   const section=road.sections[sectionIndex],end=road.sections[sectionIndex+1]?.s??road.length,steps=Math.max(1,Math.min(512,Math.ceil((end-section.s)/step))),stations=Array.from({length:steps+1},(_,i)=>section.s+(end-section.s)*i/steps),rows=stations.map(s=>lanesAt(road,Math.min(s,end-1e-7))),xy=(s,t)=>{const p=surfacePoint(road,s,t);return [p[0],-p[2]];};
   for(const lane of section.lanes){
    const at=rows.map(row=>row.find(item=>item.id===lane.id));if(lane.id!==0&&at.some(value=>!value))continue;
    const cost=stations.length*(lane.id===0?1:3);if(points+cost>maxPoints){truncated=true;break;}points+=cost;
    if(lane.id!==0){const inner=stations.map((s,i)=>xy(s,lane.id>0?at[i].low:at[i].high)),outer=stations.map((s,i)=>xy(s,lane.id>0?at[i].high:at[i].low));surfaces.push({laneId:lane.id,type:lane.type,points:[...inner,...outer.toReversed()]});
     if(!section.lanes.some(other=>Math.sign(other.id)===Math.sign(lane.id)&&Math.abs(other.id)>Math.abs(lane.id)))lines.push({type:'edge',color:'white',points:outer});
    }
    // Split at source mark changes; do not invent paint where no roadMark exists.
    let segment=null;for(let i=0;i<stations.length;i++){const s=stations[i],mark=lane.marks?.findLast(m=>Number(m.sOffset)<=s-section.s),t=lane.id===0?profileValue(road.offsets??[],s):lane.id>0?at[i].high:at[i].low,p=xy(s,t),key=mark&&mark.type!=='none'?`${mark.type}:${mark.color??'white'}`:null;
     if(segment?.key!==key){if(segment){segment.points.push(p);if(segment.points.length>1)lines.push(segment);}segment=key?{key,type:mark.type,color:mark.color??'white',points:[p]}:null;}else if(segment)segment.points.push(p);
    }if(segment?.points.length>1)lines.push(segment);
   }if(truncated)break;
  }
  result.push({id:String(road.id),surfaces,lines});if(truncated)break;
 }
 return {roads:result,points,truncated,coordinateSystem:'native-xy',source:'target-xodr'};
}

export async function readDiagnosticRoads(file,ids){
 if(!file?.stream||!Array.isArray(ids)||!ids.length||ids.length>256)throw Error('缺少目标地图或诊断道路范围过大');
 const context=await readScenarioRoadContext(file,new Set(ids.map(String)),{hops:1,limit:256});return projectDiagnosticRoads(context.roads);
}
