import {profileValue} from './viewer-map.js';

export const roadTypes=new Set(['driving','entry','exit','onRamp','offRamp','connectingRamp']);
export const direction=(road,laneId)=>(road.rule==='LHT'?1:-1)*Math.sign(laneId);
const laneHeight=(lane,s)=>{const height=lane.heights?.findLast(value=>Number(value.sOffset)<=s);return height?(Number(height.inner??0)+Number(height.outer??0))/2:0;};

export function lanesAt(road,s){
 const section=road.sections?.findLast(value=>value.s<=s);if(!section)return [];
 const lanes=[],offset=profileValue(road.offsets??[],s);
 for(const sign of [-1,1]){
  let edge=offset;
  for(const lane of section.lanes.filter(value=>Math.sign(value.id)===sign).sort((a,b)=>Math.abs(a.id)-Math.abs(b.id))){
   const width=lane.widths?.length?Math.max(0,profileValue(lane.widths,s-section.s,'sOffset')):Math.max(0,Math.abs(profileValue(lane.borders??[],s-section.s,'sOffset'))-Math.abs(edge-offset));
   lanes.push({...lane,width,center:edge+sign*width/2,low:Math.min(edge,edge+sign*width),high:Math.max(edge,edge+sign*width),height:laneHeight(lane,s-section.s)});edge+=sign*width;
  }
 }
 return lanes;
}

export function connectedLanes(road,lanes,dir,anchorId,near){
 const candidates=lanes.filter(lane=>roadTypes.has(lane.type)&&lane.width>=.5&&(!lane.direction||lane.direction==='standard')&&direction(road,lane.id)===dir).sort((a,b)=>a.center-b.center);
 const anchor=anchorId===null?candidates.reduce((best,lane)=>!best||Math.abs(lane.center-near)<Math.abs(best.center-near)?lane:best,null):candidates.find(lane=>lane.id===anchorId);
 if(!anchor)return [];
 let low=candidates.indexOf(anchor),high=low;
 while(low>0&&candidates[low].low-candidates[low-1].high<.001)low--;
 while(high<candidates.length-1&&candidates[high+1].low-candidates[high].high<.001)high++;
 return candidates.slice(low,high+1).sort((a,b)=>a.center*dir-b.center*dir);
}
