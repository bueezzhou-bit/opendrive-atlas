export const markOptions=[['broken','白虚线'],['solid','白实线'],['solid solid','双白实线'],['broken solid','虚实线（内虚外实）'],['solid broken','实虚线（内实外虚）'],['broken broken','双虚线'],['wide broken','粗虚线（0.30 m）'],['yellow solid solid','双黄线'],['yellow solid','黄实线'],['yellow broken','黄虚线'],['none','无标线']];
export function markAttributes(key,color='white'){
 if(!markOptions.some(([value])=>value===key))throw Error('无效标线类型');
 const yellow=key.startsWith('yellow '),wide=key==='wide broken';
 return {type:yellow?key.slice(7):wide?'broken':key,color:yellow?'yellow':color,width:wide?.3:.15,weight:wide?'bold':'standard'};
}
export function markPreset(mark){const a=mark?.attributes;if(!a)return 'none';if(a.color==='yellow'&&['solid','broken','solid solid'].includes(a.type))return 'yellow '+a.type;if(a.type==='broken'&&(a.weight==='bold'||Number(a.width)>=.3))return 'wide broken';return a.type;}
// Compound types run inside-to-outside; the center lane runs left-to-right.
export function markStripes(mark,laneId){const width=Number(mark.width??(mark.weight==='bold'?.3:.12)),types=String(mark.type).split(' ');return types.map((type,i)=>({type,width,shift:types.length===2?(i?1:-1)*(Math.sign(laneId)||-1)*width:0}));}
export function markIntervals(type,start,end,origin=0){if(type!=='broken')return [[start,end]];const result=[];for(let cycle=Math.floor((start-origin)/9);origin+cycle*9<end;cycle++){const a=Math.max(start,origin+cycle*9),b=Math.min(end,origin+cycle*9+3);if(b>a)result.push([a,b]);}return result;}
