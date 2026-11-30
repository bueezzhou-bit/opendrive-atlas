import {rename,rm} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {child,children,lexXmlTokens} from '../domain/xml-lite.js';

/** Correct only sub-0.1 mm station roundoff in the disposable native map copy. */
export function scenarioMapStationPatches(road,{start=0,xml}){
 if(road.name!=='road')return [];
 const length=Number(road.attributes.length),signals=children(child(road,'signals'),'signal').concat(children(child(road,'signals'),'signalReference')),corrections=new Map();
 for(const signal of signals){
  const s=Number(signal.attributes.s),excess=s-length;
  if(!Number.isFinite(length)||length<0||!Number.isFinite(s)||s<0||excess>.0001)throw Error(`来源道路 ${road.attributes.id} 的信号 ${signal.attributes.id} 位置无效：s=${signal.attributes.s}，道路长度=${road.attributes.length}；请修正来源地图`);
  if(excess>0)corrections.set(signal,String(length));
 }
 if(!corrections.size)return [];
 const nodes=[];function visit(node){nodes.push(node);node.children.forEach(visit);}visit(road);
 const patches=[];let index=0;
 for(const tag of lexXmlTokens(xml)){
  if(tag.kind!=='tag'||tag.closing)continue;
  const node=nodes[index++],value=corrections.get(node);if(value===undefined)continue;
  const attribute=[...tag.raw.matchAll(/([^\s=<>/]+)\s*=\s*("[^"]*"|'[^']*')/g)].find(m=>m[1]==='s');
  if(!attribute)throw Error('无法安全定位信号 s 坐标');
  const begin=tag.start+attribute.index+attribute[0].indexOf(attribute[2][0])+1;
  patches.push({start:start+Buffer.byteLength(xml.slice(0,begin)),end:start+Buffer.byteLength(xml.slice(0,begin+attribute[2].length-2)),value,
   diagnostic:`来源道路 ${road.attributes.id} 的信号 ${node.attributes.id} 存在终点舍入误差；执行副本将 s=${node.attributes.s} 修正为 ${value}，原地图不修改。`});
 }
 return patches;
}

/** Stream replacements by original UTF-8 byte offsets; never load the complete map. */
export async function patchScenarioMapCopy(file,patches){
 if(!patches.length)return;
 const temporary=file+'.compatible';
 async function* contents(){
  let cursor=0;
  for(const patch of patches){
   if(patch.start<cursor||patch.end<patch.start)throw Error('信号修正区间无效');
   if(patch.start>cursor)yield* createReadStream(file,{start:cursor,end:patch.start-1});
   yield Buffer.from(patch.value);cursor=patch.end;
  }
  yield* createReadStream(file,{start:cursor});
 }
 try{await pipeline(contents(),createWriteStream(temporary,{flags:'wx'}));await rename(temporary,file);}
 catch(error){await rm(temporary,{force:true});throw error;}
}

/** Resolve each applicability location to one physical definition without inventing signal heads. */
export function resolveScenarioSignalReferences(references,definitions){
 const byId=new Map();
 for(const signal of definitions){
  const matches=byId.get(signal.id)??[];
  matches.push(signal.roadId);byId.set(signal.id,matches);
 }
 return references.map(reference=>{
  const matches=byId.get(reference.id)??[];
  const {id,roadId,s,t,orientation,validity}=reference;
  return {id,roadId,s:Number(s),t:Number(t),orientation,validity,
   status:matches.length===1?'resolved':matches.length?'ambiguous':'missing',
   ...(matches.length===1?{definitionRoadId:matches[0],nativeScope:matches[0]===roadId?'same-road':'cross-road-unverified'}:{})};
 });
}
