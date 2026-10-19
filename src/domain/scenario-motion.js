import {child,children,descendants} from './xml-lite.js';
/** Resolve actor parameters in their storyboard scope before associating native callbacks. */
export function scenarioMotionActions(root,catalogRoots=[]){
 const result=[];
 function walk(node,inherited={},actors=[],path=[],references=[],assigned={}){
  const parameters={...inherited};for(const p of children(child(node,'ParameterDeclarations'),'ParameterDeclaration'))parameters[p.attributes.name]=p.attributes.value;Object.assign(parameters,assigned);
  const resolve=value=>{for(let i=0;i<16&&/^\$[\w]+$/.test(value??'');i++)value=parameters[value.slice(1)]??value;return value;};
  if(node.name==='CatalogReference'){const catalog=resolve(node.attributes.catalogName),entry=resolve(node.attributes.entryName),key=catalog+'/'+entry;if(references.includes(key)||references.length>=16)throw Error('目录引用存在循环或过深');const selected=catalogRoots.map(r=>child(r,'Catalog')).find(r=>r?.attributes.name===catalog)?.children.find(r=>r.attributes.name===entry);if(selected){const assignments={};for(const p of descendants(node,'ParameterAssignment'))assignments[p.attributes.parameterRef]=resolve(p.attributes.value);walk(selected,parameters,actors,path,[...references,key],assignments);}return;}
  const named=['Story','Act','ManeuverGroup','Maneuver','Event','Action'].includes(node.name)&&node.attributes.name,next=named?[...path,resolve(node.attributes.name)]:path;
  if(node.name==='ManeuverGroup'){const a=child(node,'Actors');actors=a?.attributes.selectTriggeringEntities==='true'?['*']:children(a,'EntityRef').map(n=>resolve(n.attributes.entityRef));}
  if(node.name==='Private'&&node.attributes.entityRef){for(const p of children(node,'PrivateAction')){const lateral=child(p,'LateralAction'),trajectory=descendants(p,'FollowTrajectoryAction').length>0;if(lateral||trajectory){const actor=resolve(node.attributes.entityRef);result.push({name:'Init '+actor+' '+(lateral?'LateralAction':'RoutingAction'),actors:[actor],initial:true,kind:trajectory?'trajectory':'lateral'});}}}
  if(node.name==='Action'){const p=child(node,'PrivateAction'),lateral=child(p,'LateralAction'),trajectory=descendants(p,'FollowTrajectoryAction').length>0;if(lateral||trajectory){if(actors.some(a=>a?.startsWith('$')))throw Error('无法解析横向动作的参与者参数');result.push({name:resolve(node.attributes.name),actors,kind:trajectory?'trajectory':'lateral',path:next.join('/')});}}
  for(const c of node.children??[])walk(c,parameters,actors,next,references);
 }
 walk(root);for(const a of result)if(result.filter(b=>b.name===a.name).length>1)a.pathSuffix=a.path;return result;
}
