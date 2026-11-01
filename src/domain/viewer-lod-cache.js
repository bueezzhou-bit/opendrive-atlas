export function sameLODValues(previous,values){return Boolean(previous&&previous.length===values.length&&values.every((value,index)=>value===previous[index]));}

/** Stable top-k: identical selection/order to a full descending stable sort. */
export function topVisibleLOD(items,limit,evaluate,stats={}){
 const heap=[];const worse=(a,b)=>{stats.comparisons=(stats.comparisons??0)+1;return a.pixels<b.pixels||a.pixels===b.pixels&&a.index>b.index;};
 function down(){let i=0;while(true){let j=i*2+1;if(j>=heap.length)return;if(j+1<heap.length&&worse(heap[j+1],heap[j]))j++;if(!worse(heap[j],heap[i]))return;[heap[j],heap[i]]=[heap[i],heap[j]];i=j;}}
 for(let index=0;index<items.length;index++){
  stats.tested=(stats.tested??0)+1;const item=items[index],pixels=evaluate(item);if(!Number.isFinite(pixels)||pixels<2||limit<1)continue;
  const entry={item,pixels,index};if(heap.length<limit){heap.push(entry);let i=heap.length-1;while(i>0){const parent=(i-1)>>1;if(!worse(heap[i],heap[parent]))break;[heap[i],heap[parent]]=[heap[parent],heap[i]];i=parent;}}
  else if(worse(heap[0],entry)){heap[0]=entry;down();}
 }
 stats.sorted=(stats.sorted??0)+heap.length;return heap.sort((a,b)=>b.pixels-a.pixels||a.index-b.index);
}
