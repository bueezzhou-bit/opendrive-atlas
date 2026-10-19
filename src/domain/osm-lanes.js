const count=value=>value===undefined?null:/^\d+$/.test(value)&&Number(value)<=12?Number(value):NaN;
export const defaultLaneWidth=highway=>/^motorway(?:_link)?$/.test(highway)?3.75:/^(trunk|primary|secondary)(?:_link)?$/.test(highway)?3.5:3.25;

export function laneLayout(tags,reverse,oneway,notes){
  if(tags['lanes:both_ways']&&tags['lanes:both_ways']!=='0')throw new Error('shared center lanes require manual conversion');
  let total=count(tags.lanes),forward=count(tags['lanes:forward']),backward=count(tags['lanes:backward']);
  const inferredCount=direction=>{const value=tags['width:lanes:'+direction]??tags['turn:lanes:'+direction];return value===undefined?null:value.split('|').length;};
  if(forward===null&&inferredCount('forward')!==null){forward=inferredCount('forward');notes.push('forward lane count inferred from per-lane tags');}
  if(backward===null&&inferredCount('backward')!==null){backward=inferredCount('backward');notes.push('backward lane count inferred from per-lane tags');}
  if(oneway&&total===null&&(tags['width:lanes']??tags['turn:lanes'])!==undefined){total=(tags['width:lanes']??tags['turn:lanes']).split('|').length;notes.push('oneway lane count inferred from per-lane tags');}
  if([total,forward,backward].some(Number.isNaN)||total===0)throw new Error('invalid lane counts');
  if(reverse)[forward,backward]=[backward,forward];
  if(oneway){
    if(backward)throw new Error('oneway contradicts directional lanes');
    forward??=total??(tags.highway==='motorway'?2:1);backward=0;
    if(total!==null&&total!==forward)throw new Error('inconsistent directional lane counts');
  }else{
    if(forward===null&&backward===null){forward=Math.ceil((total??2)/2);backward=Math.floor((total??2)/2);if(total!==null&&total%2)throw new Error('odd bidirectional lane count without direction tags');}
    else if(forward===null)forward=total!==null?total-backward:1;
    else if(backward===null)backward=total!==null?total-forward:1;
    if(forward<1||backward<1||total!==null&&forward+backward!==total)throw new Error('inconsistent bidirectional lane counts');
  }
  if(forward<1||forward+backward>12)throw new Error('invalid total lane count');
  if(tags.lanes===undefined||tags['lanes:forward']===undefined&&!oneway)notes.push('lane count/direction inferred where absent');
  const widthMatch=tags.width?.match(/^(\d+(?:\.\d+)?)\s*(?:m)?$/),width=widthMatch?Number(widthMatch[1])/(forward+backward):defaultLaneWidth(tags.highway);
  notes.push(widthMatch?'tagged width distributed equally over motor lanes':`estimated class-based lane width ${width} m`);
  const widths={};
  for(const [direction,n,sign] of [['forward',forward,-1],['backward',backward,1]]){
    const original=reverse?(direction==='forward'?'backward':'forward'):direction;
    const value=tags['width:lanes:'+original]??(oneway?tags['width:lanes']:undefined);
    const values=value?.split('|').map(Number);if(values&&values.length!==n)throw new Error('width:lanes count contradicts lanes');
    for(let i=1;i<=n;i++){
      const w=values?.[i-1]??width;if(!Number.isFinite(w)||w<2||w>6)throw new Error('width cannot be interpreted as motor-lane width');widths[sign*i]=w;
    }
    if(values)notes.push(`explicit ${original} per-lane widths used`);
  }
  return {forward,backward,width,widths};
}
export const laneIds=r=>Object.keys(r.way.lanes.widths).map(Number);
export const laneOffset=r=>(Object.entries(r.way.lanes.widths).reduce((sum,[id,w])=>sum+(Number(id)<0?w:-w),0))/2;
export function laneCenter(r,id){
  const sign=Math.sign(id);let t=laneOffset(r);
  for(let i=1;i<Math.abs(id);i++)t+=sign*r.way.lanes.widths[sign*i];
  return t+sign*r.way.lanes.widths[id]/2;
}
