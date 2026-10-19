/** Junction extents are the union of their source connecting-road surfaces. */
export function indexJunctions(roads){
 const groups=new Map();
 for(const road of roads){
  if(road.junction==null||String(road.junction)==='-1')continue;
  const id=String(road.junction);
  if(!groups.has(id))groups.set(id,{id,kind:'junction',name:`路口 ${id}`,roads:[],bounds:[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]});
  const group=groups.get(id);group.roads.push(road);
  for(let i=0;i<3;i++){group.bounds[i]=Math.min(group.bounds[i],road.bounds[i]);group.bounds[i+3]=Math.max(group.bounds[i+3],road.bounds[i+3]);}
 }
 return groups;
}
export function canFocusSelection(event){
 return event.key?.toLowerCase()==='f'&&!event.repeat&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.isComposing&&!event.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
}
