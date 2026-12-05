import {getScenarioAsset,getScenarioContext} from './scenario-asset-storage.js';
import {readSceneAssessment} from './scenario-assessments.js';
import {createGeneralizationRunCache} from '../domain/scenario-run-cache.js';
import {largestReplayDifference} from '../domain/scenario-compare.js';

async function read(id,expectedVersion){
 const asset=await getScenarioAsset(id);
 if(!asset||expectedVersion!=null&&asset.archiveVersion!==expectedVersion)throw Error('归档不存在或版本已更新，请刷新看板。');
 const [context,assessment]=await Promise.all([getScenarioContext(asset.contextId),readSceneAssessment(asset).catch(()=>null)]);
 const cache=createGeneralizationRunCache();let run=null,warning='';
 if(asset.packet&&cache.putPrepared(id,asset.packet).ok){
  run=await cache.getAsync(id).catch(()=>null);
  if(!run?.frames?.length||run.frames.some((frame,i)=>!Number.isFinite(frame.time)||i&&frame.time<run.frames[i-1].time))run=null;
 }
 const entry=asset.entry??{},map=entry.adaptedXml?context?.targetMap:context?.sourceMap;
 const xml=!run?(entry.adaptedXml??entry.xml):null;
 if(!run)warning='没有可读的归档轨迹，显示可解析的来源地图片段和声明轨迹。';
 const review=asset.recovery?.motionReview??entry.motionReview;
 const evidence=[review?.reason,...(entry.admission?.reasons??[]).map(reason=>reason.message??reason.code)].filter(Boolean);
 return {id,label:asset.label,version:asset.archiveVersion??null,kind:asset.kind,parameters:entry.parameters??asset.analysisRow?.values??{},
  assessment,evidence,run,map,warning,xml:xml?.length<3*1024*1024?xml:undefined};
}

async function sameMap(a,b){
 if(!(a instanceof Blob)||!(b instanceof Blob)||a.size!==b.size||a.size>128*1024*1024)return false;
 const hash=async blob=>new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()));
 const first=await hash(a),second=await hash(b);return first.every((value,index)=>value===second[index]);
}

self.onmessage=async({data})=>{
 const versions=await Promise.allSettled([read(data.original,data.version),read(data.revision)]);
 const sides=versions.map(value=>value.status==='fulfilled'?value.value:{error:value.reason.message});
 const matching=await sameMap(sides[0].map,sides[1].map).catch(()=>false);
 const bounds=[Infinity,Infinity,-Infinity,-Infinity];
 if(matching)for(const side of sides)for(const frame of side.run?.frames??[])for(const actor of frame.states){
  const [x,,z]=actor.position;
  if(actor.visible===false||!Number.isFinite(x)||!Number.isFinite(z))continue;
  bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],z);
  bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],z);
 }
 self.postMessage({sides,matching,viewportPoints:bounds.every(Number.isFinite)?[[bounds[0],0,bounds[1]],[bounds[2],0,bounds[3]]]:null,
  largest:largestReplayDifference(sides[0].run,sides[1].run,{sameMap:matching})});
};
