export function createCalibrationSession(files){
 let worker,serial=0;
 const waiting=new Map();
 function reset(){
  worker?.terminate();worker=null;
  for(const {finish} of waiting.values())finish({error:'地图校准已取消'});
  waiting.clear();
 }
 return {reset,request(input,finish,progress){
  let sources;
  if(!worker){
   sources=files();worker=new Worker('/viewer-georeference-calibration-worker.js',{type:'module'});
   worker.onmessage=({data})=>{
    const request=waiting.get(data.id);if(!request)return;
    if(data.progress){request.progress?.(data.progress);return;}
    waiting.delete(data.id);request.finish(data);
   };
   worker.onerror=reset;
  }
  const id=++serial;waiting.set(id,{finish,progress});worker.postMessage({id,...sources,...input});
 }};
}
