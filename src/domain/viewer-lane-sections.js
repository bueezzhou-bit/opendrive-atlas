const sides=['left','center','right'];
const polynomials=new Set(['widths','borders']);
const fields=['widths','borders','marks','heights','speeds'];
const station=record=>Number(record.sOffset??0);

function shiftedRecord(record,delta,polynomial){
 const next={...record,sOffset:0};
 if(polynomial){const a=Number(record.a??0),b=Number(record.b??0),c=Number(record.c??0),d=Number(record.d??0);next.a=((d*delta+c)*delta+b)*delta+a;next.b=(3*d*delta+2*c)*delta+b;next.c=c+3*d*delta;next.d=d;}
 return next;
}
function clipRecords(records,start,end,sourceStart,field){
 const offset=start-sourceStart,length=end-start,active=records.findLast(r=>station(r)<=offset),future=records.filter(r=>station(r)>offset&&station(r)<offset+length),out=[];
 if(active){const next=shiftedRecord(active,offset-station(active),polynomials.has(field));if(field==='marks')next.phaseS=sourceStart+station(active);out.push(next);}
 for(const record of future){const next={...record,sOffset:station(record)-offset};if(field==='marks')next.phaseS=sourceStart+station(record);out.push(next);}
 return out;
}

/** Read-only union of side-specific intervals. Source XML and parsed nodes stay intact. */
export function normalizeViewerLaneSections(sections,length){
 if(!sections.some(s=>s.singleSide))return sections.map(({s,lanes})=>({s,lanes}));
 const history=Object.fromEntries(sides.map(side=>[side,[]])),stations=[];let previous=-Infinity;
 for(const section of sections){
  if(!Number.isFinite(section.s)||section.s<0||section.s>=length||section.s<previous)throw Error('单侧车道段的起点必须沿道路升序且位于道路范围内');
  previous=section.s;if(stations.at(-1)!==section.s)stations.push(section.s);
  for(const side of sides){
   if(section.singleSide&&!section.present.includes(side))continue;
   const lanes=section.lanes.filter(lane=>side==='left'?lane.id>0:side==='right'?lane.id<0:lane.id===0),updates=history[side],same=updates.at(-1);
   if(same?.s===section.s){if(JSON.stringify(same.lanes)!==JSON.stringify(lanes))throw Error('同一位置存在冲突的单侧车道定义');continue;}
   updates.push({s:section.s,lanes});
  }
 }
 if(stations[0]!==0)throw Error('首个单侧车道段必须从道路起点开始');
 return stations.map((s,index)=>{
  const end=stations[index+1]??length,lanes=[];
  for(const side of sides){
   const updates=history[side],at=updates.findLastIndex(update=>update.s<=s);if(at<0)continue;
   const source=updates[at],sourceEnd=updates[at+1]?.s??length;
   for(const lane of source.lanes){
    const next={...lane};for(const field of fields)next[field]=clipRecords(lane[field]??[],s,end,source.s,field);
    next.links=(lane.links??[]).filter(link=>link.type!=='predecessor'&&link.type!=='successor').map(link=>({...link}));
    for(const type of ['predecessor','successor']){const synthetic=type==='predecessor'?s>source.s:end<sourceEnd;next.links.push(...(synthetic?[{type,id:String(lane.id)}]:(lane.links??[]).filter(link=>link.type===type).map(link=>({...link}))));}
    lanes.push(next);
   }
  }
  return {s,lanes};
 });
}
