import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeGeneralization} from '../src/domain/scenario-generalization-analysis.js';

test('all cohorts share configured union bounds and category grids without averaging occupancy',()=>{
 const rows=[entry('n',{speed:0,gap:0,acceleration:-5}),entry('d',{speed:20,gap:10,acceleration:5},{kind:'danger',dimensions:dimensions.map(d=>d.id==='speed'?{...d,max:20,distribution:'gaussian',mean:10,std:2}:d),riskOptions:{deceleration:8,reactionTime:0}}),entry('e',{speed:0,gap:0,acceleration:-5},{kind:'edge',riskOptions:{deceleration:6,reactionTime:.2}})];
 const options={bins:2,axes:['speed','gap','acceleration']},report=analyzeGeneralization(snapshot(rows),options);
 assert.equal(report.groups.length,3);assert.equal(report.dimensions.find(d=>d.id==='speed').max,20);assert.equal(report.joint.total,8);assert.equal(report.joint.covered,2);assert.equal(report.joint.sampleCount,3);
 for(const category of report.categories){assert.equal(category.joint.total,8);assert.equal(category.joint.covered,1);assert.equal(category.joint.sampleCount,1);assert.equal(category.marginal.find(d=>d.id==='speed').max,20);}
 const danger=analyzeGeneralization(snapshot(rows),{...options,kind:'danger'});assert.equal(danger.joint.axes[0].max,20);assert.equal(danger.joint.total,8);assert.equal(danger.categories.find(c=>c.kind==='edge').joint.sampleCount,0);
 const nominal=analyzeGeneralization(snapshot(rows),{...options,kind:'nominal'});assert.equal(nominal.joint.axes[0].max,20);assert.equal(nominal.marginal.find(d=>d.id==='speed').max,20);
 const key=report.joint.cells.find(c=>c.ids.includes('e')).key,selected=analyzeGeneralization(snapshot(rows),{...options,selection:{cellKey:key,kind:'edge'}});assert.deepEqual(selected.entries.map(e=>e.id),['e']);assert.equal(selected.joint.covered,2);
 const filtered=analyzeGeneralization(snapshot(rows),{...options,ranges:{speed:{min:0,max:10}}});assert.equal(filtered.joint.outOfRange,1);assert.equal(filtered.categories.find(c=>c.kind==='danger').joint.outOfRange,1);
 assert.throws(()=>analyzeGeneralization(snapshot(rows),{...options,selection:{cellKey:key,kind:'unsafe'}}));
});

test('empty category retains shared grids and missing dimensions remain missing',()=>{
 const rows=[entry('a',{speed:0,gap:0,acceleration:0}),entry('partial',{speed:10},{kind:'danger',dimensions:[dimensions[0]]})],report=analyzeGeneralization(snapshot(rows),{bins:2,axes:['speed','gap']});
 assert.equal(report.joint.missing,1);assert.equal(report.categories.find(c=>c.kind==='edge').joint.total,4);assert.equal(report.categories.find(c=>c.kind==='edge').joint.ratio,0);
 const empty=analyzeGeneralization(snapshot(rows),{kind:'edge',bins:2,axes:['speed','gap']});assert.equal(empty.summary.count,0);assert.equal(empty.joint.total,4);assert.equal(empty.marginal[0].stats.n,0);
});

const dimensions=[{id:'speed',label:'Speed',unit:'m/s',min:0,max:10,distribution:'uniform'},{id:'gap',label:'Distance',unit:'m',min:0,max:10,distribution:'uniform'},{id:'acceleration',label:'Acceleration',unit:'m/s²',min:-5,max:5,distribution:'uniform'}];
const entry=(id,values,extra={})=>({id,label:id,kind:'nominal',sourceFingerprint:'source-a',sourceRevision:1,mapRevision:1,routeRevision:1,batchId:'batch-a',status:'generated',inclusion:'nominal',dimensions:structuredClone(dimensions),constraints:[],values,...extra});
const snapshot=entries=>({schemaVersion:1,id:'snapshot-a',createdAt:'2026-10-26T00:00:00Z',title:'test',entries});

test('equivalent declared unit aliases share analysis semantics without editing values or source records',()=>{
 const rows=[entry('native',{speed:5,gap:2,acceleration:0}),entry('aliases',{speed:8,gap:7,acceleration:1},{dimensions:dimensions.map(d=>({...d,unit:d.id==='gap'?'米':d.id==='acceleration'?'m/s^2':'米/秒'}))})],before=JSON.stringify(rows),report=analyzeGeneralization(snapshot(rows));
 assert.equal(report.groups.length,1);assert.equal(report.dimensions.find(d=>d.id==='gap').unit,'m');assert.equal(report.dimensions.find(d=>d.id==='speed').unit,'m/s');assert.equal(report.marginal.find(d=>d.id==='speed').stats.max,8);
 assert(report.issues.some(issue=>issue.code==='unit-aliases'&&issue.aliases.some(alias=>alias.from==='米'&&alias.to==='m')));assert.equal(JSON.stringify(rows),before);
});

test('unknown units, scale differences and distinct sources remain explicit conflicts with evidence',()=>{
 const base=entry('base',{speed:5,gap:5,acceleration:0}),rows=[base,entry('unknown',{speed:5,gap:5,acceleration:0},{dimensions:dimensions.map(d=>d.id==='speed'?{...d,unit:''}:d)}),entry('scale',{speed:18,gap:5,acceleration:0},{dimensions:dimensions.map(d=>d.id==='speed'?{...d,unit:'km/h'}:d)}),entry('other-source',{speed:5,gap:5,acceleration:0},{sourceFingerprint:'other'})],report=analyzeGeneralization(snapshot(rows)),issue=report.issues.find(issue=>issue.code==='parameter-conflict'&&issue.parameterId==='speed');
 assert(issue);assert.equal(issue.groupIds.length,4);assert.deepEqual(new Set(issue.variants.map(variant=>variant.unit)),new Set(['m/s','','km/h']));assert.equal(report.dimensions.length,0);assert.equal(report.summary.count,4);assert.equal(rows[2].values.speed,18);
});

test('source conflict evidence is bounded without truncating scene statistics',()=>{
 const rows=Array.from({length:20},(_,index)=>entry('row-'+index,{speed:5,gap:5,acceleration:0},{sourceFingerprint:'source-'+index})),report=analyzeGeneralization(snapshot(rows));
 assert.equal(report.summary.count,20);assert.equal(report.groups.length,20);
 for(const issue of report.issues.filter(item=>item.code==='parameter-conflict')){assert.equal(issue.variantCount,20);assert.equal(issue.variants.length,12);}
});

test('invalid parameter guidance identifies unique affected scenes without clipping or filling their values',()=>{
 const rows=[entry('valid',{speed:5,gap:5,acceleration:0}),entry('missing',{gap:5,acceleration:0}),entry('outside',{speed:50,gap:5,acceleration:0}),entry('invalid',{speed:'bad',gap:Infinity,acceleration:0})],report=analyzeGeneralization(snapshot(rows)),issue=report.issues.find(issue=>issue.code==='invalid-values');
 assert.deepEqual(new Set(issue.affectedIds),new Set(['missing','outside','invalid']));assert.equal(issue.parameters.find(d=>d.id==='speed').missing,2);assert.equal(issue.parameters.find(d=>d.id==='speed').outOfRange,1);assert.equal(issue.customRanges,false);assert.equal(report.entries.length,4);assert.equal(rows[2].values.speed,50);
 const narrowed=analyzeGeneralization(snapshot(rows),{ranges:{speed:{min:0,max:3}}});assert.equal(narrowed.issues.find(issue=>issue.code==='invalid-values').customRanges,true);
});

test('new exclusive braking classes stay separate from historical classification with identical source revisions',()=>{
 const values={speed:5,gap:5,acceleration:0},old=entry('legacy',values),modern=entry('modern',values,{functional:{planId:'v3-plan',evaluation:{policyVersion:3}}});
 const result=analyzeGeneralization(snapshot([old,modern]));assert.equal(result.groups.length,2);assert.equal(result.summary.count,2);
});

test('coverage is recomputed from final rows and fixed configured ranges, ignoring old batch snapshots',()=>{
 const rows=[entry('a',{speed:0,gap:0,acceleration:-5}),entry('b',{speed:10,gap:10,acceleration:5}),entry('duplicate',{speed:10,gap:10,acceleration:5})];for(const row of rows)row.coverage={ratio:1,covered:100,total:100};const before=structuredClone(rows),result=analyzeGeneralization(snapshot(rows),{bins:5});
 assert.equal(result.groups.length,1);assert.equal(result.summary.count,3);assert.equal(result.summary.uniqueCount,2);assert.equal(result.summary.pending,3);const speed=result.marginal.find(item=>item.id==='speed');assert.deepEqual(speed.counts,[1,0,0,0,2]);assert.equal(speed.ratio,.4);assert.equal(speed.stats.n,3);assert.equal(speed.stats.median,10);assert(Math.abs(speed.stats.mean-20/3)<1e-12);assert.equal(speed.boundary.ratio,1);assert.equal(result.joint.covered,2);assert.equal(result.joint.total,25);assert.equal(result.joint.sampleCount,3);assert.deepEqual(rows,before);
 const after=analyzeGeneralization(snapshot(rows.slice(0,1)),{bins:5});assert.equal(after.marginal.find(item=>item.id==='speed').ratio,.2);assert.equal(after.joint.ratio,1/25);
});

test('missing, non-finite and out-of-range values are never clamped into a bin or completed joint vector',()=>{
 const rows=[entry('valid',{speed:5,gap:5,acceleration:0}),entry('missing',{gap:1,acceleration:0}),entry('high',{speed:11,gap:1,acceleration:0}),entry('low',{speed:-1,gap:1,acceleration:0}),entry('nan',{speed:NaN,gap:1,acceleration:0}),entry('string',{speed:'5',gap:1,acceleration:0})];const result=analyzeGeneralization(snapshot(rows),{bins:5,axes:['speed','gap']});const speed=result.marginal.find(item=>item.id==='speed');assert.deepEqual(speed.counts,[0,0,1,0,0]);assert.equal(speed.missing,3);assert.equal(speed.outOfRange,2);assert.equal(speed.stats.n,1);assert.equal(result.joint.sampleCount,1);assert.equal(result.joint.missing,3);assert.equal(result.joint.outOfRange,2);assert.equal(result.joint.covered,1);assert(result.warnings.some(text=>text.includes('未夹入')));
});

test('two- and three-dimensional grids enumerate the actual shape and table selection leaves statistics unchanged',()=>{
 const rows=[entry('a',{speed:0,gap:0,acceleration:-5}),entry('b',{speed:10,gap:10,acceleration:5}),entry('c',{speed:1,gap:9,acceleration:0})],options={bins:2,axes:['speed','gap','acceleration']},result=analyzeGeneralization(snapshot(rows),options);assert.deepEqual(result.joint.shape,[2,2,2]);assert.equal(result.joint.cells.length,8);assert.equal(result.joint.covered,3);assert.equal(result.joint.ratio,3/8);const cell=result.joint.cells.find(cell=>cell.ids.includes('b')),filtered=analyzeGeneralization(snapshot(rows),{...options,selection:{cellKey:cell.key}});assert.deepEqual(filtered.entries.map(row=>row.id),['b']);assert.equal(filtered.summary.count,3);assert.equal(filtered.cohortEntries.length,3);assert.deepEqual(filtered.joint,result.joint);assert.deepEqual(filtered.marginal,result.marginal);
 const binFiltered=analyzeGeneralization(snapshot(rows),{...options,selection:{dimensionId:'speed',bin:0}});assert.deepEqual(binFiltered.entries.map(row=>row.id),['a','c']);assert.equal(binFiltered.summary.count,3);
});

test('original cohorts remain separate and conflicting source semantics are excluded from aggregate grids',()=>{
 const base=entry('base',{speed:2,gap:2,acceleration:0}),variants=[{sourceFingerprint:'other'},{sourceRevision:2},{mapRevision:2},{routeRevision:2},{dimensions:dimensions.map(d=>d.id==='speed'?{...d,max:20}:d)},{dimensions:dimensions.map(d=>d.id==='speed'?{...d,unit:'km/h'}:d)},{dimensions:dimensions.map(d=>d.id==='speed'?{...d,distribution:'gaussian',mean:5,std:1}:d)},{constraints:[{left:'speed',op:'<=',right:'gap'}]},{risk:{options:{deceleration:8,reactionTime:0}}}].map((patch,index)=>({...structuredClone(base),...patch,id:'different-'+index})),result=analyzeGeneralization(snapshot([base,...variants]));assert.equal(result.groups.length,10);assert.equal(result.summary.count,10);assert.deepEqual(result.dimensions,[]);assert.deepEqual(result.marginal,[]);assert.equal(result.joint,null);assert(result.warnings.some(text=>text.includes('来源或单位冲突')));
 const selected=analyzeGeneralization(snapshot([base,...variants]),{groupId:result.groups[0].id});assert.equal(selected.summary.count,1);assert.equal(selected.dimensions.length,3);assert.equal(selected.joint.total,25);assert.equal(selected.groups.length,10);
});

test('group keys remain stable when rows reorder, labels change or semantically identical constraints reorder',()=>{
 const a=entry('a',{speed:2,gap:3,acceleration:0},{constraints:[{left:'speed',op:'<=',right:'gap'},{left:'gap',op:'>=',value:0}]}),b=entry('b',{speed:4,gap:6,acceleration:0},{dimensions:[...dimensions].reverse().map(d=>({...d,label:'Renamed '+d.id})),constraints:[{left:'gap',op:'>=',value:0},{left:'speed',op:'<=',right:'gap'}]});const first=analyzeGeneralization(snapshot([a,b])),second=analyzeGeneralization(snapshot([b,a]));assert.equal(first.groups.length,1);assert.equal(first.groups[0].id,second.groups[0].id);assert.equal(first.summary.uniqueCount,2);
});

test('kind, batch, state and manual inclusion filters do not reclassify rejected risk as safe or successful',()=>{
 const rows=[entry('nominal',{speed:1,gap:1,acceleration:0}),entry('automatic',{speed:2,gap:2,acceleration:0},{kind:'danger',inclusion:'automatic-qualified',status:'adapted',adaptationStatus:'adapted',risk:{status:'evaluated',level:'high'},provenance:{search:{model:'feedback'}}}),entry('manual',{speed:3,gap:3,acceleration:0},{kind:'danger',inclusion:'manual-unqualified',status:'failed',risk:{status:'inconclusive',level:'high'},manualReview:{reason:'Retain',at:'2026-10-26T00:00:00Z'}}),entry('stale',{speed:4,gap:4,acceleration:0},{status:'adapted',adaptationStatus:'stale',batchId:'batch-b'})];const result=analyzeGeneralization(snapshot(rows));assert.deepEqual(result.summary,{count:4,uniqueCount:4,automatic:1,manual:1,adapted:1,pending:1,failed:1,stale:1});assert.equal(result.riskCounts.high,1);assert.equal(result.riskCounts.unknown,3);assert.equal(result.riskCounts.none,0);assert(result.warnings.some(text=>text.includes('抽样分布')));
 assert.deepEqual(analyzeGeneralization(snapshot(rows),{kind:'danger',inclusion:'manual-unqualified'}).entries.map(row=>row.id),['manual']);assert.deepEqual(analyzeGeneralization(snapshot(rows),{status:'stale',batchId:'batch-b'}).entries.map(row=>row.id),['stale']);assert.deepEqual(analyzeGeneralization(snapshot(rows),{status:'adapted'}).entries.map(row=>row.id),['automatic']);
});

test('integer and fixed dimensions use reachable bin counts with inclusive endpoints',()=>{
 const dims=[{id:'count',label:'Count',min:1,max:3,integer:true,distribution:'uniform'},{id:'fixed',label:'Fixed',min:8,max:8,distribution:'uniform'}],rows=[entry('a',{count:1,fixed:8},{dimensions:dims}),entry('b',{count:2,fixed:8},{dimensions:dims}),entry('c',{count:3,fixed:8},{dimensions:dims}),entry('bad',{count:1.5,fixed:8},{dimensions:dims})],result=analyzeGeneralization(snapshot(rows),{bins:12,axes:['count','fixed']});assert.deepEqual(result.joint.shape,[3,1]);assert.equal(result.joint.total,3);assert.equal(result.joint.covered,3);assert.equal(result.joint.missing,1);assert.deepEqual(result.marginal[0].counts,[1,1,1]);assert.equal(result.marginal[1].boundary.total,1);assert.equal(result.marginal[1].boundary.covered,1);
});

test('custom ranges keep out-of-range observations separate and empty snapshots do not invent coverage',()=>{
 const rows=[entry('a',{speed:2,gap:2,acceleration:0}),entry('b',{speed:8,gap:8,acceleration:0})],result=analyzeGeneralization(snapshot(rows),{bins:5,ranges:{speed:{min:0,max:5}}});const speed=result.marginal.find(item=>item.id==='speed');assert.equal(speed.max,5);assert.equal(speed.outOfRange,1);assert.equal(speed.stats.n,1);assert.equal(speed.ratio,1/5);assert.equal(result.summary.count,2);
 const empty=analyzeGeneralization(snapshot([]));assert.equal(empty.summary.count,0);assert.equal(empty.summary.uniqueCount,0);assert.deepEqual(empty.marginal,[]);assert.equal(empty.joint,null);assert.equal(empty.rarityStats.mean,null);
 const old=analyzeGeneralization(snapshot([entry('old',{speed:2},{dimensions:[],constraints:null})]));assert.equal(old.summary.count,1);assert.equal(old.joint,null);assert(old.warnings.some(text=>text.includes('不能从观测最小最大值')));
});

test('edge summaries remain configuration rarity proxies and rectangular gaps are not presented as feasible holes',()=>{
 const rows=[entry('edge-a',{speed:0,gap:0,acceleration:-5},{kind:'edge',inclusion:'automatic-qualified',provenance:{complexity:3,rarityEstimate:{score:.9}},constraints:[{left:'speed',op:'<=',right:'gap'}]}),entry('edge-b',{speed:10,gap:10,acceleration:5},{kind:'edge',inclusion:'manual-unqualified',provenance:{complexity:2,rarityEstimate:{score:.5}},constraints:[{left:'speed',op:'<=',right:'gap'}]}),entry('nominal',{speed:0,gap:0,acceleration:-5},{provenance:{complexity:12,rarityEstimate:{score:1}},constraints:[{left:'speed',op:'<=',right:'gap'}]})],result=analyzeGeneralization(snapshot(rows),{bins:5});assert.equal(result.joint.total,25);assert.equal(result.joint.covered,2);assert.equal(result.complexityCounts[3],1);assert.equal(result.complexityCounts[2],1);assert.equal(result.complexityCounts[12],undefined);assert.equal(result.rarityStats.n,2);assert(Math.abs(result.rarityStats.mean-.7)<1e-12);assert(result.warnings.some(text=>text.includes('不能直接认定')));
});

test('analysis rejects invalid bounds, repeated ids and unbounded analysis options before grid allocation',()=>{
 const valid=snapshot([entry('one',{speed:1,gap:1,acceleration:0})]);
 for(const options of [{bins:13},{bins:0},{boundaryRatio:1},{kind:'other'},{axes:['speed','speed']},{axes:['speed','gap','acceleration','extra']},{axes:['unknown']},{ranges:{speed:{min:2,max:1}}},{selection:{dimensionId:'speed',bin:99}}])assert.throws(()=>analyzeGeneralization(valid,options));
 assert.throws(()=>analyzeGeneralization(snapshot(Array.from({length:10001},(_,i)=>entry(String(i),{})))));assert.throws(()=>analyzeGeneralization(snapshot([valid.entries[0],valid.entries[0]])),/重复/);assert.throws(()=>analyzeGeneralization(snapshot([entry('bad',{}, {dimensions:[{id:'x',min:1,max:NaN}]})])));assert.throws(()=>analyzeGeneralization({entries:[]}));
});

test('finite extreme ranges have stable bins and finite descriptive statistics',()=>{
 const dims=[{id:'x',min:-1e308,max:1e308,distribution:'uniform'},{id:'y',min:0,max:1,distribution:'uniform'}],result=analyzeGeneralization(snapshot([entry('a',{x:-1e308,y:0},{dimensions:dims}),entry('b',{x:1e308,y:1},{dimensions:dims})]),{bins:2,axes:['x','y']});assert.deepEqual(result.marginal[0].counts,[1,1]);assert.equal(result.marginal[0].stats.mean,0);assert.equal(result.marginal[0].stats.std,1e308);assert.equal(result.joint.covered,2);
});

test('compact empirical metadata groups by the original full-distribution fingerprint without inventing support',()=>{
 const compact={id:'x',label:'Empirical',min:0,max:10,distribution:'empirical',distributionFingerprint:'full-descriptor-1:1024',empiricalSupportCount:1024,empiricalValuesOmitted:true},rows=[entry('a',{x:1},{dimensions:[compact]}),entry('b',{x:2},{dimensions:[compact]}),entry('different',{x:1},{dimensions:[{...compact,distributionFingerprint:'full-descriptor-2:1024'}]})],result=analyzeGeneralization(snapshot(rows));assert.equal(result.groups.length,2);assert.equal(result.joint,null);const group=analyzeGeneralization(snapshot(rows),{groupId:result.groups[0].id});assert.equal(group.summary.count,2);assert.equal(group.dimensions[0].empiricalSupportCount,1024);assert.equal(group.marginal[0].stats.n,2);assert.equal(group.marginal[0].covered,2);assert.equal(group.dimensions[0].values,undefined);
 const {distributionFingerprint,...bad}=compact;assert.throws(()=>analyzeGeneralization(snapshot([entry('bad',{x:1},{dimensions:[bad]})])),/指纹/);
});

test('source-only failures retain distinct configured risk models when no evaluated risk exists',()=>{
 const rows=[entry('eight',{speed:2,gap:2,acceleration:0},{kind:'danger',status:'failed',risk:null,riskOptions:{deceleration:8,reactionTime:0},inclusion:'manual-unqualified'}),entry('four',{speed:2,gap:2,acceleration:0},{kind:'danger',status:'failed',risk:null,riskOptions:{deceleration:4,reactionTime:0},inclusion:'manual-unqualified'})],result=analyzeGeneralization(snapshot(rows));assert.equal(result.groups.length,2);assert.equal(result.marginal.length,3);assert.equal(result.riskCounts.unknown,2);assert.equal(result.summary.manual,2);
 const preferred=entry('evaluated',{speed:2,gap:2,acceleration:0},{kind:'danger',status:'failed',risk:{status:'inconclusive',options:{deceleration:8,reactionTime:0}},riskOptions:{deceleration:4,reactionTime:0},inclusion:'manual-unqualified'});assert.equal(analyzeGeneralization(snapshot([rows[0],preferred])).groups.length,1);
});

test('opaque dimension ids remain exact through value lookup and joint selections up to the contract limit',()=>{
 const id='action:'+('x'.repeat(8185)),dims=[{id,label:'Long action field',min:0,max:10,distribution:'uniform'},{id:'gap',min:0,max:10,distribution:'uniform'}],rows=[entry('a',{[id]:0,gap:0},{dimensions:dims}),entry('b',{[id]:10,gap:10},{dimensions:dims})],result=analyzeGeneralization(snapshot(rows),{bins:2,axes:[id,'gap']});assert.equal(id.length,8192);assert.equal(result.marginal.find(d=>d.id===id).stats.n,2);assert.equal(result.joint.covered,2);assert.deepEqual(analyzeGeneralization(snapshot(rows),{bins:2,axes:[id,'gap'],selection:{dimensionId:id,bin:1}}).entries.map(row=>row.id),['b']);assert.throws(()=>analyzeGeneralization(snapshot([entry('bad',{},{dimensions:[{...dims[0],id:id+'x'}]})])));
});

test('group labels expose source, revisions, configured ranges and risk model without changing identity',()=>{
 const base=entry('eight',{speed:2,gap:2,acceleration:0},{sourceName:'source.xosc',kind:'danger',riskOptions:{deceleration:8,reactionTime:0}}),differentRange=entry('range',{speed:2,gap:2,acceleration:0},{sourceName:'source.xosc',kind:'danger',dimensions:dimensions.map(d=>d.id==='speed'?{...d,max:20}:d),riskOptions:{deceleration:8,reactionTime:0}}),differentModel={...structuredClone(base),id:'four',riskOptions:{deceleration:4,reactionTime:.5}},result=analyzeGeneralization(snapshot([base,differentRange,differentModel]));assert.equal(result.groups.length,3);for(const group of result.groups){assert(group.label.includes('source.xosc'));assert(group.label.includes('S1/M1/R1'));assert(group.label.length<=400);}
 assert(result.groups[0].label.includes('制动 8 m/s²'));assert(result.groups[2].label.includes('制动 4 m/s²'));assert(result.groups[2].label.includes('反应 0.5 s'));
 assert(result.groups[0].label.includes('0～10'));assert(result.groups[1].label.includes('0～20'));const renamed=analyzeGeneralization(snapshot([{...base,sourceName:'other-visible-name.xosc'}]));assert.equal(result.groups[0].id,renamed.groups[0].id);assert.notEqual(result.groups[0].label,renamed.groups[0].label);
});
