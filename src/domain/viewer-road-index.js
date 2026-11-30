import {readMapStream} from './viewer-map.js';
import {child,children} from './xml-lite.js';

export function createRoadIndexAccumulator(size,token){
 const elements=[],ids=new Set();
 return {add(node,range){
  if(node.name==='road'){if(ids.has(node.attributes.id))throw Error('地图含重复道路 ID');ids.add(node.attributes.id);}
  const roadLinks=node.name==='road'?(child(node,'link')?.children??[]).map(n=>({...n.attributes})):[],references=node.name==='road'?roadLinks.filter(n=>n.elementType==='road').map(n=>n.elementId):node.name==='junction'?children(node,'connection').flatMap(n=>[n.attributes.incomingRoad,n.attributes.connectingRoad,n.attributes.linkedRoad].filter(v=>v!==undefined)):[];
  const tags=new Map(children(node,'userData').map(n=>[n.attributes.code,n.attributes.value])),signalNodes=children(child(node,'signals'),'signal');
  elements.push({name:node.name,id:node.attributes.id,...range,references,roadLinks,junction:node.attributes.junction,mapGroupId:tags.get('atlas.map.group'),templateId:tags.get('atlas.template'),roundaboutId:tags.get('atlas.roundabout'),signals:signalNodes.map(n=>({id:n.attributes.id,related:[...children(n,'dependency'),...children(n,'reference').filter(r=>r.attributes.elementType==='signal')].map(d=>d.attributes.id).filter(Boolean)})),signalReferences:children(child(node,'signals'),'signalReference').map(n=>n.attributes.id),controllerIds:node.name==='junction'?children(node,'controller').map(n=>n.attributes.id):[],controlledSignals:node.name==='controller'?children(node,'control').map(n=>n.attributes.signalId):[]});
 },finish(){return {version:1,size,token,elements};}};
}
export async function buildViewerRoadIndex(file,token){
 const prefix=new Uint8Array(await file.slice(0,3).arrayBuffer()),byteOffset=prefix.length===3&&prefix[0]===239&&prefix[1]===187&&prefix[2]===191?3:0,index=createRoadIndexAccumulator(file.size,token);
 await readMapStream(file.stream().pipeThrough(new TextDecoderStream()),()=>{},()=>{},()=>{},null,null,{byteOffset,onElement:index.add});return index.finish();
}
export function validateViewerRoadIndex(index,size,token){
 if(index?.version!==1||index.size!==size||index.token!==token||!Array.isArray(index.elements))throw Error('道路索引与当前地图版本不匹配');
 let end=0;for(const e of index.elements){if(!Number.isSafeInteger(e.start)||!Number.isSafeInteger(e.end)||e.start<end||e.end<=e.start||e.end>size)throw Error('道路索引范围无效');end=e.end;}
 return index;
}
/** Include reverse links/junction references so a free endpoint is never invented. */
export async function readIndexedRoads(file,index,ids,{references=false,allowMissing=false,token=index?.token}={}){
 validateViewerRoadIndex(index,file.size,token);const wanted=new Set(ids.map(String)),found=new Set(),parts=[];
 for(const entry of index.elements){const match=entry.name==='road'&&wanted.has(String(entry.id));if(match)found.add(String(entry.id));if(match||references&&entry.references.some(id=>wanted.has(String(id))))parts.push(entry);}
 for(const id of wanted)if(!allowMissing&&!found.has(id))throw Error('当前地图找不到道路 '+id);
 const xml=await Promise.all(parts.map(entry=>file.slice(entry.start,entry.end).text()));return '<OpenDRIVE>'+xml.join('')+'</OpenDRIVE>';
}

export async function readIndexedContext(file,index,query){
 validateViewerRoadIndex(index,file.size,index.token);const entries=index.elements,selected=new Set(),wanted=new Set();
 if(query.kind==='junction'){
  const junction=entries.find(e=>e.name==='junction'&&e.id===query.id);if(junction){selected.add(junction);for(const id of junction.references)wanted.add(id);}
  for(const e of entries)if(e.name==='road'&&(e.junction===query.id||e.roadLinks.some(l=>l.elementType==='junction'&&l.elementId===query.id))){selected.add(e);wanted.add(e.id);if(e.junction===query.id)for(const link of e.roadLinks)if(link.elementType==='road')wanted.add(link.elementId);}
  for(const e of entries)if(e.name==='road'&&wanted.has(e.id))selected.add(e);
  if(query.traffic){
   const controllers=new Set(junction?.controllerIds??[]),signalIds=new Set();for(const e of entries)if(e.name==='controller'&&controllers.has(e.id)){selected.add(e);for(const id of e.controlledSignals)signalIds.add(id);}
   for(const e of selected)if(e.name==='road'){for(const s of e.signals){signalIds.add(s.id);for(const id of s.related)signalIds.add(id);}for(const id of e.signalReferences)signalIds.add(id);}
   let changed=true;while(changed){changed=false;for(const e of entries)if(e.name==='road'&&e.signals.some(s=>signalIds.has(s.id))){selected.add(e);for(const s of e.signals)if(signalIds.has(s.id))for(const id of s.related)if(!signalIds.has(id)){signalIds.add(id);changed=true;}}}
  }
 }else if(query.kind==='group'){
  const g=query.group,explicit=new Set(g.roadIds??[]);for(const e of entries)if(e.name==='road'&&(g.kind==='selection'?explicit.has(e.id):g.kind==='map'?e.mapGroupId===g.id:g.kind==='junction'?e.junction===g.id:g.kind==='template'?e.templateId===g.id:e.roundaboutId===g.id))selected.add(e);
  if(g.kind==='selection'&&selected.size!==explicit.size)throw Error('框选道路已变化，请重新框选');
 }
 const xml=await Promise.all(entries.filter(e=>e.name==='header'||selected.has(e)).map(e=>file.slice(e.start,e.end).text()));return '<OpenDRIVE>'+xml.join('')+'</OpenDRIVE>';
}

/** Identity is an immutable Blob object, never its filename, size or timestamp. */
export function createFileRoadIndexCache({createToken=()=>crypto.randomUUID()}={}){
 const entries=new WeakMap();
 const entry=file=>{if(!entries.has(file))entries.set(file,{token:createToken(),index:null});return entries.get(file);};
 return {token:file=>entry(file).token,get:file=>entries.get(file)?.index??null,accept(file,index){const current=entry(file);validateViewerRoadIndex(index,file.size,current.token);current.index=index;return index;},adopt(file,index){validateViewerRoadIndex(index,file.size,index.token);if(entries.has(file))return this.accept(file,index);entries.set(file,{token:index.token,index});return index;}};
}
