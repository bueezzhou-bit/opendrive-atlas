// v3.9.0 RoadManager::RMObject::Str2Type returns NONE after this map-only fallback.
// Keep the allowlist exact: it does not cover scenario objects, actions or unknown types.
// https://github.com/esmini/esmini/blob/v3.9.0/EnvironmentSimulator/Modules/RoadManager/RoadManager.cpp
const staticObjectFallback=/^(?:\[(?:\d+(?:\.\d+)?)?\]\s*)?(?:\[(?:error|warn|info)\]\s*)?Unsupported object type: (text|rail-pole|guide-post) - interpret as NONE$/;

export function scenarioLogDiagnostics(log){
 const errors=[],diagnostics=[],staticObjects=new Map();
 for(const raw of log.split('\n')){
  const line=raw.trim(),fallback=staticObjectFallback.exec(line);if(fallback){staticObjects.set(fallback[1],(staticObjects.get(fallback[1])??0)+1);continue;}
  if(/not supported|unsupported|not implemented|unhandled|\[error\]/i.test(line))errors.push(line);
  else if(/\[warn\]/i.test(line)&&!/3D model|model.*not located/i.test(line))diagnostics.push(line);
 }
 if(staticObjects.size){const count=[...staticObjects.values()].reduce((sum,n)=>sum+n,0),textOnly=staticObjects.size===1&&staticObjects.has('text'),types=[...staticObjects].map(([type,n])=>`${type} × ${n}`).join('、');diagnostics.unshift(`来源地图含 ${count} 条${textOnly?'文字':'静态装饰'}对象兼容提示：esmini 将 ${types} 按 NONE 降级读取；原地图不修改。`);}
 return {errors,diagnostics:diagnostics.slice(0,20)};
}
