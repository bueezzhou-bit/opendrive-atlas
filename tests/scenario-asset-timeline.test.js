import assert from 'node:assert/strict';
import test from 'node:test';
import {observeScenarioTimeline,buildScenarioAccumulation,SCENARIO_SERIES} from '../src/domain/scenario-asset-timeline.js';
import {summarizeScenarioAssets} from '../src/domain/scenario-asset-summary.js';

const at=value=>Date.parse(value);
const counts=point=>Object.fromEntries(SCENARIO_SERIES.map(key=>[key,point[key]]));
const now='2026-10-29T04:00:00.000Z';
const row=(id,templateId,kind,createdAt,extra={})=>({id,templateId,kind,createdAt,...extra});

test('Accumulation uses real creation times and matches deduplicated source-excluded summary counts',()=>{
 const templates=[{id:'a',title:'A',createdAt:'2026-10-20T08:00:00Z'},{id:'b',title:'B',createdAt:'2026-10-21T08:00:00Z'}];
 const rows=[row('source','a','nominal','2026-10-22T08:00:00Z',{isSource:true}),row('1','a','nominal','2026-10-22T08:00:00Z'),row('1','a','nominal','2026-10-22T08:00:00Z'),row('2','a','danger','2026-10-23T08:00:00Z'),row('3','b','edge','2026-10-24T08:00:00Z'),row('invalid','b','other','2026-10-24T08:00:00Z')];
 const observed=observeScenarioTimeline(templates,rows,null,{now});
 const timeline=buildScenarioAccumulation(observed.templates,observed.rows,{asOf:now});
 const summary=summarizeScenarioAssets(templates,rows);
 assert.deepEqual(counts(timeline.points.at(-1)),{templates:summary.templates,total:summary.total,nominal:summary.nominal,danger:summary.danger,edge:summary.edge});
 assert.deepEqual(counts(timeline.points[0]),{templates:1,total:0,nominal:0,danger:0,edge:0});
 assert.equal(timeline.points[0].time,at(templates[0].createdAt));
 assert.equal(timeline.points.at(-1).time,at(now));
 assert.equal(observed.rows.length,3);
 assert.ok([...observed.templates,...observed.rows].every(item=>item.timelineBasis==='created'));
 assert.deepEqual(timeline.observed,{templates:0,total:0,nominal:0,danger:0,edge:0});
});

test('Missing history creates an explicit baseline and gaps instead of invented historical zero values',()=>{
 const inventory=observeScenarioTimeline([{id:'legacy'},{id:'dated',createdAt:'2026-10-01T00:00:00Z'}],[row('known','dated','danger','2026-10-02T00:00:00Z'),row('legacy','legacy','nominal',undefined)],null,{now});
 assert.equal(inventory.templates.find(t=>t.id==='legacy').timelineBasis,'baseline');
 assert.equal(inventory.templates.find(t=>t.id==='legacy').timelineAt,now);
 const timeline=buildScenarioAccumulation(inventory.templates,inventory.rows,{asOf:now});
 assert.deepEqual(counts(timeline.points[0]),{templates:null,total:null,nominal:null,danger:0,edge:0});
 assert.equal(timeline.points[1].danger,1);
 assert.equal(timeline.points[1].total,null);
 assert.deepEqual(counts(timeline.points.at(-1)),{templates:2,total:2,nominal:1,danger:1,edge:0});
 assert.deepEqual(timeline.observed,{templates:1,total:1,nominal:1,danger:0,edge:0});
});

test('First observations persist across refresh and newly discovered records get their actual observation time',()=>{
 const initial=observeScenarioTimeline([{id:'legacy'}],[row('old','legacy','nominal')],undefined,{now});
 const initialState=structuredClone(initial.state);
 const later='2026-10-30T04:00:00.000Z';
 const refresh=observeScenarioTimeline([{id:'legacy',title:'Renamed'}],[row('old','legacy','nominal',undefined,{status:'adapted'})],initial.state,{now:later});
 assert.equal(refresh.changed,false);
 assert.equal(refresh.state.startedAt,now);
 assert.equal(refresh.rows[0].timelineAt,now);
 assert.equal(refresh.rows[0].timelineBasis,'baseline');
 assert.notEqual(refresh.state.assetDates,initial.state.assetDates);
 const added=observeScenarioTimeline([{id:'legacy'},{id:'new-template'}],[row('old','legacy','nominal'),row('new','new-template','edge')],initial.state,{now:later});
 assert.equal(added.changed,true);
 assert.equal(added.templates.find(t=>t.id==='new-template').timelineBasis,'observed');
 assert.equal(added.rows.find(r=>r.id==='new').timelineAt,later);
 assert.equal(added.rows.find(r=>r.id==='new').timelineBasis,'observed');
 assert.deepEqual(initial.state,initialState);
 const repeat=observeScenarioTimeline(added.templates,added.rows,added.state,{now:'2026-10-31T04:00:00.000Z'});
 assert.equal(repeat.changed,false);
 assert.equal(repeat.rows.find(r=>r.id==='new').timelineAt,later);
});

test('A subsequently available genuine creation date replaces an observation without mutating the saved ledger',()=>{
 const initial=observeScenarioTimeline([{id:'a'}],[row('1','a','nominal')],null,{now});
 const saved=structuredClone(initial.state);
 const createdAt='2026-10-05T08:00:00.000Z';
 const updated=observeScenarioTimeline([{id:'a',createdAt}],[row('1','a','nominal',createdAt)],initial.state,{now:'2026-10-30T04:00:00.000Z'});
 assert.equal(updated.changed,true);
 assert.equal(updated.templates[0].timelineBasis,'created');
 assert.equal(updated.rows[0].timelineAt,createdAt);
 assert.deepEqual(initial.state,saved);
 const curve=buildScenarioAccumulation(updated.templates,updated.rows,{asOf:now});
 assert.deepEqual(curve.unknownBefore,{});
});

test('Historical orphan templates are represented consistently and template scope excludes other templates',()=>{
 const templates=[{id:'a',title:'A',createdAt:'2026-10-01T00:00:00Z'},{id:'empty',title:'Empty',createdAt:'2026-10-02T00:00:00Z'}];
 const rows=[row('1','a','nominal','2026-10-03T00:00:00Z'),row('2','a','danger','2026-10-04T00:00:00Z'),row('3','deleted-template','edge','2026-10-05T00:00:00Z',{templateTitle:'Archived template'})];
 const inventory=observeScenarioTimeline(templates,rows,undefined,{now});
 assert.equal(inventory.templates.length,3);
 assert.equal(inventory.templates.find(t=>t.id==='deleted-template').title,'Archived template');
 const overall=buildScenarioAccumulation(inventory.templates,inventory.rows,{asOf:now});
 assert.deepEqual(counts(overall.points.at(-1)),{templates:3,total:3,nominal:1,danger:1,edge:1});
 const scoped=buildScenarioAccumulation(inventory.templates.filter(t=>t.id==='a'),inventory.rows.filter(r=>r.templateId==='a'),{asOf:now});
 assert.deepEqual(counts(scoped.points.at(-1)),{templates:1,total:2,nominal:1,danger:1,edge:0});
 assert.equal(scoped.points[0].time,at(templates[0].createdAt));
});

test('Day and month buckets follow the UTC+8 calendar at midnight and month boundaries',()=>{
 const templates=[{id:'a',createdAt:'2026-01-31T15:59:59.999Z'},{id:'b',createdAt:'2026-01-31T16:00:00.000Z'}];
 const rows=[row('1','a','nominal','2026-01-31T15:59:59.999Z'),row('2','b','danger','2026-01-31T16:00:00.000Z')];
 const inventory=observeScenarioTimeline(templates,rows,null,{now:'2026-01-31T16:00:00.000Z'});
 const daily=buildScenarioAccumulation(inventory.templates,inventory.rows,{interval:'day',asOf:'2026-01-31T16:00:00.000Z'});
 assert.deepEqual(daily.points.map(p=>p.time),[at('2026-01-30T16:00:00.000Z'),at('2026-01-31T16:00:00.000Z')]);
 assert.deepEqual(daily.points.map(p=>p.templates),[1,2]);
 const monthly=buildScenarioAccumulation(inventory.templates,inventory.rows,{interval:'month',asOf:'2026-01-31T16:00:00.000Z'});
 assert.deepEqual(monthly.points.map(p=>p.time),[at('2025-12-31T16:00:00.000Z'),at('2026-01-31T16:00:00.000Z')]);
 assert.deepEqual(monthly.points.map(p=>p.total),[1,2]);
});

test('Empty and single-observation inventory do not create fictional earlier growth points',()=>{
 assert.deepEqual(buildScenarioAccumulation([],[],{asOf:now}).points,[]);
 const inventory=observeScenarioTimeline([{id:'a'},{id:'b'}],[],null,{now});
 const timeline=buildScenarioAccumulation(inventory.templates,inventory.rows,{asOf:now});
 assert.equal(timeline.points.length,1);
 assert.equal(timeline.points[0].time,at(now));
 assert.deepEqual(counts(timeline.points[0]),{templates:2,total:0,nominal:0,danger:0,edge:0});
});

test('Metadata edits and re-adaptation of stable asset IDs do not add accumulation events',()=>{
 const templates=[{id:'a',createdAt:'2026-10-01T00:00:00Z'}];
 const rows=[row('stable','a','danger','2026-10-02T00:00:00Z',{status:'pending'})];
 const initial=observeScenarioTimeline(templates,rows,null,{now});
 const refreshed=observeScenarioTimeline([{...templates[0],title:'Revised',group:'Custom'}],[{...rows[0],status:'adapted',contextId:'new-context',sourceStale:false}],initial.state,{now:'2026-10-30T00:00:00Z'});
 assert.equal(refreshed.changed,false);
 assert.deepEqual(buildScenarioAccumulation(refreshed.templates,refreshed.rows,{asOf:now}).points,buildScenarioAccumulation(initial.templates,initial.rows,{asOf:now}).points);
});

test('Invalid historical dates use observation fallback and invalid analysis inputs fail explicitly',()=>{
 const inventory=observeScenarioTimeline([{id:'a',createdAt:'invalid'}],[row('1','a','nominal','not-a-date')],null,{now});
 assert.equal(inventory.templates[0].timelineBasis,'baseline');
 assert.equal(inventory.rows[0].timelineAt,now);
 assert.throws(()=>observeScenarioTimeline([],[],null,{now:'invalid'}),/统计时间无效/);
 assert.throws(()=>buildScenarioAccumulation([],[],{asOf:'invalid'}),/统计截止时间无效/);
 assert.throws(()=>buildScenarioAccumulation([],[],{interval:'year',asOf:now}),/时间粒度无效/);
 assert.throws(()=>buildScenarioAccumulation([{id:'missing-date'}],[],{asOf:now}),/缺少可确认的统计时间/);
});
