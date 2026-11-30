import {summarizeScenarioAssets} from './scenario-asset-summary.js';

export const SCENARIO_SERIES=['templates','total','nominal','danger','edge'];
const kinds=new Set(['nominal','danger','edge']);
const timestamp=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?Date.parse(value):null;
const iso=value=>new Date(value).toISOString();
function uniqueRows(rows){const seen=new Set();return rows.filter(row=>{if(row.deletedAt||row.isSource||!kinds.has(row.kind)||seen.has(row.id))return false;seen.add(row.id);return true;});}

/** Missing historical dates become explicit observations, never invented creation dates. */
export function observeScenarioTimeline(templates,rows,previous,{now=new Date().toISOString()}={}){
 const time=timestamp(now);if(time===null)throw Error('统计时间无效');
 const initial=previous?.version!==1,startedAt=initial?iso(time):previous.startedAt;
 const templateDates=new Map(previous?.templateDates??[]),assetDates=new Map(previous?.assetDates??[]);let changed=initial;
 const definitions=new Map(templates.map(t=>[t.id,t])),groups=summarizeScenarioAssets(templates,rows).groups;
 function stamp(entity,dates){
  const created=timestamp(entity.createdAt),saved=dates.get(entity.id);let record=saved;
  if(created!==null){const at=iso(created);if(saved?.at!==at||saved?.basis!=='created')record={at,basis:'created'};}
  else if(!saved||timestamp(saved.at)===null)record={at:iso(time),basis:initial?'baseline':'observed'};
  if(record!==saved){dates.set(entity.id,record);changed=true;}
  return {...entity,timelineAt:record.at,timelineBasis:record.basis};
 }
 const observedTemplates=groups.map(group=>stamp({...definitions.get(group.id),...group},templateDates));
 return {templates:observedTemplates,rows:uniqueRows(rows).map(row=>stamp(row,assetDates)),state:{version:1,startedAt,templateDates,assetDates},changed};
}

// Library dates are recorded in ISO UTC; bucket boundaries use the application's UTC+8 calendar.
function bucket(time,interval){if(interval==='event')return time;const date=new Date(time+8*3600000);return Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),interval==='month'?1:date.getUTCDate())-8*3600000;}
export function buildScenarioAccumulation(templates,rows,{interval='event',asOf=new Date().toISOString()}={}){
 if(!['event','day','month'].includes(interval))throw Error('累计曲线时间粒度无效');
 const end=timestamp(asOf);if(end===null)throw Error('统计截止时间无效');
 const events=new Map(),unknownBefore={},observed={templates:0,total:0,nominal:0,danger:0,edge:0};
 function add(entity,series){const at=timestamp(entity.timelineAt??entity.createdAt);if(at===null)throw Error('场景记录缺少可确认的统计时间');const time=bucket(at,interval),event=events.get(time)??Object.fromEntries(SCENARIO_SERIES.map(k=>[k,0]));for(const key of series){event[key]++;if(entity.timelineBasis!=='created'&&entity.timelineBasis!==undefined)observed[key]++;if(entity.timelineBasis==='baseline')unknownBefore[key]=Math.max(unknownBefore[key]??-Infinity,time);}events.set(time,event);}
 const seen=new Set();for(const template of templates)if(!seen.has(template.id)){seen.add(template.id);add(template,['templates']);}
 for(const row of uniqueRows(rows))add(row,['total',row.kind]);
 if(!events.size)return {points:[],observed,unknownBefore,interval};
 let last=-Infinity;for(const time of events.keys())last=Math.max(last,time);const until=bucket(Math.max(end,last),interval);if(!events.has(until))events.set(until,Object.fromEntries(SCENARIO_SERIES.map(k=>[k,0])));
 const counts=Object.fromEntries(SCENARIO_SERIES.map(k=>[k,0]));
 const points=[...events].sort((a,b)=>a[0]-b[0]).map(([time,event])=>{for(const key of SCENARIO_SERIES)counts[key]+=event[key];return {time,...Object.fromEntries(SCENARIO_SERIES.map(k=>[k,unknownBefore[k]!==undefined&&time<unknownBefore[k]?null:counts[k]]))};});
 return {points,observed,unknownBefore,interval};
}
