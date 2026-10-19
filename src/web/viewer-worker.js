import {spans} from '/domain/viewer-delete.js';
import {parseXml} from '/domain/xml-lite.js';
import {parseViewerRoad} from '/domain/viewer-map.js';
import { readMapStream, sampleViewerRoad, surfacePoint } from '/domain/viewer-map.js';

let acknowledge;
self.onmessage=async({data})=>{
  if(data.type==='ack'){acknowledge?.();acknowledge=null;return;}
  const {file,origin:fixedOrigin,roadIds,backpressure=false}=data;
  try{
    let origin=fixedOrigin,vertices=0,batch=[],batchVertices=0,last=0,metadata={};
    const ids=new Set();
    // A single outstanding batch bounds queued meshes while the main thread uploads them.
    const flush=()=>{if(!batch.length)return;const pending=backpressure?new Promise(resolve=>{acknowledge=resolve;}):undefined;self.postMessage({type:'batch',roads:batch},batch.flatMap(r=>[r.positions.buffer,r.colors.buffer,r.white.buffer,r.yellow.buffer,r.edges.buffer,r.centers.buffer]));batch=[];batchVertices=0;return pending;};
    if(roadIds){const wanted=new Set(roadIds),xml=await file.text();for(const span of spans(xml,n=>n.path.length===2&&n.name==='road'&&wanted.has(n.attributes.id))){const road=parseViewerRoad(parseXml(xml.slice(span.start,span.end))),sampled=sampleViewerRoad(road,file.size>100*1024*1024?5:2,origin);sampled.revision=JSON.stringify(road);batch.push(sampled);}flush();self.postMessage({type:'done',origin,partial:true});return;}
    const chunks=file.stream().pipeThrough(new TextDecoderStream());
    await readMapStream(chunks,road=>{
      if(ids.has(road.id))throw new Error(`Duplicate road ID: ${road.id}`);ids.add(road.id);
      origin??=surfacePoint(road,0,0);
      const sampled=sampleViewerRoad(road,file.size>100*1024*1024?5:2,origin);
      sampled.revision=JSON.stringify(road);
      vertices+=sampled.positions.length/3;
      if(vertices>12000000)throw new Error('地图超过 1200 万顶点预算，请分区后打开');
      batch.push(sampled);batchVertices+=sampled.positions.length/3;
      if(batch.length>=200||batchVertices>=100000)return flush();
    },(bytes,count)=>{if(performance.now()-last>180){self.postMessage({type:'progress',progress:Math.min(99,bytes/file.size*100),count});last=performance.now();}},header=>{metadata=header;});
    await flush();self.postMessage({type:'done',origin:origin??[0,0,0],vertices,metadata});
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
