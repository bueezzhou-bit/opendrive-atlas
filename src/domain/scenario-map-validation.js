import {child,children,descendants} from './xml-lite.js';

/** Reject known invalid initial road coordinates; leave dynamic expressions to the native engine. */
export function validateScenarioInitialMap(root,roads){
 const init=child(child(root,'Storyboard'),'Init'),values=Object.fromEntries(children(child(root,'ParameterDeclarations'),'ParameterDeclaration').map(p=>[p.attributes.name,p.attributes.value])),mutable=new Set(descendants(init,'ParameterAction').map(n=>n.attributes.parameterRef));
 const resolve=raw=>{let value=String(raw??'');const seen=new Set();while(/^\$\w+$/.test(value)){const name=value.slice(1);if(seen.has(name)||mutable.has(name)||!Object.hasOwn(values,name))return null;seen.add(name);value=String(values[name]);}return value.includes('$')?null:value;};
 // Later Story actions cannot change the parameter values used by initial placement.
 for(const position of descendants(init,'Position'))for(const node of position.children.filter(n=>['LanePosition','RoadPosition'].includes(n.name))){
  const id=resolve(node.attributes.roadId);if(id===null)continue;const road=roads.get(id);if(!road)throw Error(`来源地图不匹配：场景初始道路 ${id} 不存在。请读取 XOSC 声明的原 XODR，不能直接用当前目标地图执行原场景。`);
  const text=resolve(node.attributes.s),s=text===null?NaN:Number(text);if(Number.isFinite(s)&&(s<0||s>road.length+1e-4))throw Error(`来源地图不匹配：初始道路 ${id} 的 s=${s} 米超过道路范围 0–${road.length.toFixed(3)} 米。请选择原 XODR 或自动读取场景依赖。`);
  if(node.name==='LanePosition'){const lane=resolve(node.attributes.laneId),index=Number.isFinite(s)?road.sections.findLastIndex(v=>v.s<=s+1e-8):road.sections.length===1?0:-1;if(lane!==null&&index>=0&&!road.sections[index].lanes.includes(Number(lane)))throw Error(`来源地图不匹配：道路 ${id} 的初始车道 ${lane} 不存在。请使用原场景地图，勿将新路线地图当成来源地图。`);}
 }
}
