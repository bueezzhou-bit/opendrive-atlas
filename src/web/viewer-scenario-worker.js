import {adaptScenario} from '/domain/scenario-adapt.js';
import {readMapStream} from '/domain/viewer-map.js';

async function selectedRoads(file,ids){
 if(!file||!ids.size)return [];const roads=[];
 await readMapStream(file.stream().pipeThrough(new TextDecoderStream()),road=>{if(ids.has(String(road.id))){road.objects=[];road.signals=[];road.signalReferences=[];roads.push(road);}});
 return roads;
}
self.onmessage=async({data})=>{try{
 const options={...data.options};
 if(options.mode!=='rigid'){
  const sourceIds=new Set(data.run.frames.flatMap(frame=>frame.states.map(state=>state.sourceRoadId).filter(id=>id!==undefined).map(String))),targetIds=new Set(data.route.dense.map(point=>String(point.roadId)));
  if(sourceIds.size>4096||targetIds.size>4096)throw Error('场景道路匹配范围过大，请使用更短路线或地图分区');
  [options.sourceRoads,options.targetRoads]=await Promise.all([selectedRoads(data.sourceFile,sourceIds),selectedRoads(data.targetFile,targetIds)]);
 }
 self.postMessage({run:adaptScenario(data.run,data.route,options)});
}catch(error){self.postMessage({error:error.message});}};
