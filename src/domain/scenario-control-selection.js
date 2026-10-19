/** One inclusive, visibility-aware selection rule shared by the list and viewport. */
export function selectScenarioControl(controls,selected,index,{anchorIndex=-1,shift=false,toggle=false}={}){
 const visible=value=>Number.isInteger(value)&&Boolean(controls[value]?.visible);
 const current=[...new Set(selected.filter(visible))].sort((a,b)=>a-b);
 if(!visible(index))return {selection:current,activeIndex:current.at(-1)??-1,anchorIndex:visible(anchorIndex)?anchorIndex:-1};
 let selection;
 if(shift&&visible(anchorIndex)){
  const low=Math.min(anchorIndex,index),high=Math.max(anchorIndex,index),range=controls.flatMap((point,i)=>i>=low&&i<=high&&visible(i)?[i]:[]);
  selection=toggle?[...new Set([...current,...range])].sort((a,b)=>a-b):range;
 }else if(shift)selection=toggle?[...new Set([...current,index])].sort((a,b)=>a-b):[index];
 else selection=toggle?current.includes(index)?current.filter(value=>value!==index):[...current,index].sort((a,b)=>a-b):current.includes(index)?current:[index];
 return {selection,activeIndex:selection.includes(index)?index:selection.at(-1)??-1,anchorIndex:shift&&visible(anchorIndex)?anchorIndex:index};
}
