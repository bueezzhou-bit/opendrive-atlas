// v3.9.0 RoadManager::RMObject::Str2Type returns NONE after this map-only fallback.
// Keep the allowlist exact: it does not cover scenario objects, actions or unknown types.
// https://github.com/esmini/esmini/blob/v3.9.0/EnvironmentSimulator/Modules/RoadManager/RoadManager.cpp
const staticObjectFallback=/^(?:\[(?:\d+(?:\.\d+)?)?\]\s*)?(?:\[(?:error|warn|info)\]\s*)?Unsupported object type: (text|rail-pole|guide-post) - interpret as NONE$/;
// RoadManager 3.9.0 ignores this map-only linkage and continues loading signal definitions.
const signalReferenceFallback=/^(?:\[(?:\d+(?:\.\d+)?)?\]\s*)?\[error\]\s*INFO: signal element "signalReference" not supported yet$/;

// The pinned engine explicitly ignores this out-of-range paint entry. Apply only
// after a completed preview, and never to other map geometry or action diagnostics.
const ignoredRoadmark=/^(?:\[(?:\d+(?:\.\d+)?)?\]\s*)?\[error\]\s*Roadmark sOffset (-?\d+(?:\.\d+)?) beyond road length (\d+(?:\.\d+)?), ignoring roadmark[.]?$/;

export function scenarioLogDiagnostics(log,{previewOnly=false}={}){
 const errors=[],diagnostics=[],previewWarnings=[],staticObjects=new Map();let roadmarks=0,example;let signalReferences=false;
 for(const raw of log.split('\n')){
  const line=raw.trim(),fallback=staticObjectFallback.exec(line);if(fallback){staticObjects.set(fallback[1],(staticObjects.get(fallback[1])??0)+1);continue;}
  if(previewOnly){
   const match=ignoredRoadmark.exec(line);
   if(match&&Number.isFinite(Number(match[1]))&&Number.isFinite(Number(match[2]))&&Number(match[1])>=Number(match[2])){
    roadmarks++;example??=match.slice(1);continue;
   }
  }
  if(signalReferenceFallback.test(line)){signalReferences=true;continue;}
  if(/not supported|unsupported|not implemented|unhandled|\[error\]/i.test(line))errors.push(line);
  else if(/\[warn\]/i.test(line)&&!/3D model|model.*not located/i.test(line))diagnostics.push(line);
 }
 if(staticObjects.size){const count=[...staticObjects.values()].reduce((sum,n)=>sum+n,0),textOnly=staticObjects.size===1&&staticObjects.has('text'),types=[...staticObjects].map(([type,n])=>`${type} × ${n}`).join('、');diagnostics.unshift(`来源地图含 ${count} 条${textOnly?'文字':'静态装饰'}对象兼容提示：esmini 将 ${types} 按 NONE 降级读取；原地图不修改。`);}
 if(signalReferences)diagnostics.unshift('esmini 3.9.0 未实现地图 signalReference 的跨道路适用关系；信号定义继续读取，请核对跨道路信控适用范围。原地图不修改。');
 if(roadmarks)previewWarnings.push(`原生预览忽略了 ${roadmarks} 条超出道路长度的标线记录（例如 sOffset ${example[0]} m，路长 ${example[1]} m）。原始 XODR 保留。`);
 return {errors,diagnostics:diagnostics.slice(0,20),previewWarnings};
}
