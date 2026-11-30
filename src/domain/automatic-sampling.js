import {generateScenarioVariants,generalizationSearchSpace,generalizationBin,generalizationCombinationGroups} from './scenario-generalization.js';
import {samplingGrid,samplingGridValue,quantizeGeneralizationValue} from './scenario-sampling-grid.js';
import {latinHypercubeProposals,automaticRandom,haltonProposals} from './automatic-lhs.js';
import {exclusiveAutomaticKind} from './automatic-generalization.js';
import {automaticFeasibility} from './automatic-feasibility.js';

export function automaticCoverageState(settings,samples,attempts=[],proofs=[]){
 const groups=generalizationCombinationGroups(settings.dimensions,settings.coverageBins,settings.criticalDimensions??[]);
 return groups.map(group=>{
  const cell=values=>group.dims.map(d=>generalizationBin(values[d.id],d,settings.coverageBins)).join('/');
  const valid=sample=>settings.dimensions.every(d=>Number.isFinite(sample.values?.[d.id]));
  const covered=new Set(samples.filter(s=>exclusiveAutomaticKind(s.kinds)==='nominal'&&valid(s)).map(s=>cell(s.values)));
  const tried=new Map();
  for(const attempt of attempts.filter(valid)){
   const key=cell(attempt.values);
   if(!tried.has(key))tried.set(key,new Set());
   tried.get(key).add(JSON.stringify(settings.dimensions.map(d=>attempt.values[d.id])));
  }
  const unreachable=(proofs.find(p=>JSON.stringify(p.ids)===JSON.stringify(group.dims.map(d=>d.id)))?.cells??[]).filter(p=>!covered.has(p.cell));
  const blocked=new Set(unreachable.map(p=>p.cell));
  const pending=[...tried].filter(([key])=>!covered.has(key)&&!blocked.has(key));
  return {ids:group.dims.map(d=>d.id),total:group.total,covered:covered.size,triedUnqualified:pending.length,repeatedFailure:pending.filter(([,values])=>values.size>=2).length,
   unreachable:unreachable.length,unreachableEvidence:unreachable.slice(0,12),
   untried:group.total-covered.size-blocked.size-pending.length,coveredCells:[...covered],triedCells:[...tried.keys()]};
 });
}

/** Rank bounded proposals by new combinations, prioritizing the weakest group. */
export function generateAutomaticSample(xml,options,samples=[],attempts=[]){
 if(options.policyVersion===3)return adaptiveSample(xml,options,samples,attempts);
 if(options.policyVersion!==2||options.kind!=='nominal')return generateScenarioVariants(xml,options);
 const {dimensions}=generalizationSearchSpace(xml,options);
 const groups=automaticCoverageState({...options,dimensions},samples,attempts);
 const weakest=[...groups].sort((a,b)=>a.covered/a.total-b.covered/b.total)[0];
 const bins=options.coverageBins,raw=generateScenarioVariants(xml,{...options,count:Math.min(48,options.attemptLimit),planOnly:true});
 const known=new Set([...samples,...attempts].map(s=>JSON.stringify(dimensions.map(d=>s.values?.[d.id]))));
 const proposals=raw.variants.map(v=>v.values);
 const missing=[];
 function cells(prefix,index){
  if(index===weakest.ids.length){const key=prefix.join('/');if(!weakest.coveredCells.includes(key))missing.push(prefix);return;}
  const d=dimensions.find(d=>d.id===weakest.ids[index]);
  const count=d.min===d.max?1:d.integer?Math.min(bins,d.max-d.min+1):bins;
  for(let bin=0;bin<count;bin++)cells([...prefix,bin],index+1);
 }
 cells([],0);
 // The seed is deterministic across retries and changes between candidate attempts.
 const offset=[...String(options.seed)].reduce((n,c)=>(Math.imul(n,31)+c.charCodeAt(0))>>>0,0);
 const directed=raw.variants.map((variant,index)=>{
  const values={...variant.values},target=missing[(index+offset)%missing.length];
  if(!target)return values;
  weakest.ids.forEach((id,i)=>{
   const d=dimensions.find(d=>d.id===id),grid=samplingGrid(d),bin=target[i];
   if(grid){
    let low=0,high=grid.count;
    while(low<high){const mid=Math.floor((low+high)/2);if(generalizationBin(samplingGridValue(d,mid),d,bins)<bin)low=mid+1;else high=mid;}
    if(low<grid.count&&generalizationBin(samplingGridValue(d,low),d,bins)===bin){
     const first=low;high=grid.count;
     while(low<high){const mid=Math.floor((low+high)/2);if(generalizationBin(samplingGridValue(d,mid),d,bins)<=bin)low=mid+1;else high=mid;}
     const from=first===0&&low-first>1?1:first,to=low===grid.count&&low-from>1?low-1:low;
     values[id]=samplingGridValue(d,from+((offset+index)%(to-from)));
    }
   }else values[id]=quantizeGeneralizationValue(d.min+(d.max-d.min)*(bin+.5)/bins,d);
  });
  return values;
 });
 const ranked=[...directed,...proposals].filter(values=>!known.has(JSON.stringify(dimensions.map(d=>values[d.id])))).map(values=>{
  const gain=groups.reduce((sum,g)=>sum+Number(!g.coveredCells.includes(g.ids.map(id=>generalizationBin(values[id],dimensions.find(d=>d.id===id),bins)).join('/'))),0);
  const key=weakest.ids.map(id=>generalizationBin(values[id],dimensions.find(d=>d.id===id),bins)).join('/');
  const priority=gain+Number(!weakest.coveredCells.includes(key))*groups.length+Number(!weakest.triedCells.includes(key))*.5;
  return {values,gain,priority};
 }).sort((a,b)=>b.priority-a.priority);
 const result=generateScenarioVariants(xml,{...options,count:1,proposals:ranked.slice(0,options.attemptLimit).map(p=>p.values)});
 return {...result,attempted:Math.max(1,result.attempted),planner:{model:'uncovered-pair-greedy-v1',proposalCount:ranked.length,predictedGain:ranked[0]?.gain??0}};
}

function adaptiveSample(xml,options,samples,attempts){
 const {dimensions}=generalizationSearchSpace(xml,options),count=Math.max(1,Math.min(64,options.attemptLimit??64));
 const cursor=options.samplingCursor??0,random=automaticRandom(options.seed+':'+cursor),exploreCount=Math.min(32,count);
 const method=options.samplingMethod??'lhs',lhsCount=method==='qmc'?0:method==='hybrid'?Math.ceil(exploreCount/2):exploreCount,qmcCount=exploreCount-lhsCount;
 const lhs=latinHypercubeProposals(dimensions,lhsCount,options.seed+':lhs:'+cursor).values;
 const qmc=haltonProposals(dimensions,qmcCount,options.samplingBaseSeed??options.seed,cursor);
 const exploratory=method==='hybrid'?lhs.flatMap((v,i)=>qmc[i]?[v,qmc[i]]:[v]):[...lhs,...qmc];
 const proposals=exploratory.map(v=>({...v}));
 const groups=automaticCoverageState({...options,dimensions},samples,attempts),weakest=[...groups].sort((a,b)=>a.covered/a.total-b.covered/b.total)[0];
 const quantityMode=options.kind==='nominal'&&options.targets?.nominalCount>0&&(!options.targets.nominal||groups.every(g=>g.covered/g.total+1e-12>=options.targets.nominal));
 const byId=new Map(dimensions.map(d=>[d.id,d]));
 const cellOf=(group,values)=>group.ids.map(id=>generalizationBin(values[id],byId.get(id),options.coverageBins)).join('/');
 const reservations=options.kind==='nominal'&&Array.isArray(options.reservedNominal)?options.reservedNominal.filter(values=>dimensions.every(d=>Number.isFinite(values?.[d.id]))):[];
 const reserved=new Map(groups.map(group=>[group,new Set(reservations.map(values=>cellOf(group,values)))]));
 const successful=attempts.filter(a=>a.qualified&&a.classification===options.kind),history=attempts.filter(a=>a.completed).slice(-512);
 const representatives=options.representativeWeight>0&&options.kind==='nominal'
  ? samples.filter(sample=>exclusiveAutomaticKind(sample.kinds??[])==='nominal'&&dimensions.every(d=>Number.isFinite(sample.values?.[d.id]))).slice(-512):[];
 const distance=(a,b)=>dimensions.reduce((n,d)=>n+((a[d.id]-b[d.id])/(d.max-d.min||1))**2,0)/dimensions.length;
 const key=values=>JSON.stringify(dimensions.map(d=>values[d.id])),known=new Set([...samples,...attempts].map(s=>key(s.values)));
 const missing=[];
 function enumerate(prefix,index){if(index===weakest.ids.length){if(!weakest.coveredCells.includes(prefix.join('/')))missing.push(prefix);return;}const d=dimensions.find(d=>d.id===weakest.ids[index]),bins=d.min===d.max?1:d.integer?Math.min(options.coverageBins,d.max-d.min+1):options.coverageBins;for(let i=0;i<bins;i++)enumerate([...prefix,i],index+1);}
 enumerate([],0);
 const fresh=missing.filter(cell=>!reserved.get(weakest).has(cell.join('/'))),targets=fresh.length?fresh:missing;
 while(proposals.length<count){
  const i=proposals.length,base=successful.length&&i%2?successful[Math.floor(random()*successful.length)].values:exploratory[i%exploratory.length],values={...base};
  if(quantityMode&&successful.length){
   Object.assign(values,successful[Math.floor(random()*successful.length)].values);
   const d=dimensions[Math.floor(random()*dimensions.length)],span=(d.max-d.min)*.1;
   values[d.id]=quantizeGeneralizationValue(Math.max(d.min,Math.min(d.max,values[d.id]+(random()*2-1)*span)),d);
  }else if(options.kind==='nominal'&&targets.length){
   const target=targets[Math.floor(random()*targets.length)];
   weakest.ids.forEach((id,j)=>{const d=dimensions.find(d=>d.id===id);values[id]=quantizeGeneralizationValue(d.min+(d.max-d.min)*(target[j]+.5)/options.coverageBins,d);});
  }else {const d=dimensions[Math.floor(random()*dimensions.length)];values[d.id]=quantizeGeneralizationValue(d.min+random()*(d.max-d.min),d);}
  proposals.push(values);
 }
 if(options.kind==='edge')for(const values of proposals){const selected=dimensions.filter(d=>d.min<d.max);for(let i=selected.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[selected[i],selected[j]]=[selected[j],selected[i]];}for(const d of selected.slice(0,options.complexity))values[d.id]=random()<.5?d.min:d.max;}
 const pool=generateScenarioVariants(xml,{...options,count,goal:'count',attemptLimit:count,proposals});
 const feasible=[],reasons={},sourceRejected=pool.rejected,constraintRejected=pool.rejected-(pool.rejections.duplicate??0);let duplicate=0,supported=0;
 for(const variant of pool.variants){
  if(known.has(key(variant.values))){duplicate++;continue;}
  const check=automaticFeasibility(variant.xml,{parameters:variant.parameters??{},fallbackDuration:options.fallbackDuration??30});
  if(check.supported)supported++;
  if(!check.accepted){for(const reason of check.reasons)reasons[reason.code]=(reasons[reason.code]??0)+1;continue;}
  let gains=0,freshGains=0;
  for(const group of groups){
   const cell=cellOf(group,variant.values);
   if(group.coveredCells.includes(cell))continue;
   gains++;
   if(!reserved.get(group).has(cell))freshGains++;
  }
  let weight=0,complete=0,hit=0,cost=0;
  for(const h of history){const w=Math.exp(-distance(variant.values,h.values)*10);weight+=w;if(h.valid)complete+=w;if(h.qualified&&h.classification===options.kind)hit+=w;cost+=w*Math.max(1,h.activeMs??1000);}
  const success=(1+complete)/(2+weight),target=(1+hit)/(2+complete),costMs=weight?cost/weight:1000;
  const routeFactor=Number.isFinite(options.routeDistance)&&check.estimatedDistance?Math.min(1,options.routeDistance/Math.max(1,check.estimatedDistance)):1;
  const spread=representatives.length?Math.sqrt(representatives.reduce((nearest,row)=>Math.min(nearest,distance(variant.values,row.values)),1)):0;
  const representativeFactor=1+(options.representativeWeight??0)*spread;
  const nearestSuccess=quantityMode&&successful.length?Math.sqrt(successful.reduce((n,row)=>Math.min(n,distance(variant.values,row.values)),1)):0;
  const score=routeFactor*success*target*(options.kind==='nominal'?(quantityMode?1:1+gains)*representativeFactor:1)/(1+nearestSuccess*20)/Math.sqrt(Math.max(1,costMs/1000+(check.estimatedSeconds??0)/20));
  feasible.push({variant,score,gains,freshGains,check,success,target,costMs,spread});
 }
 const exploration=(options.dispatchIndex??attempts.length)%4===0;
 if(!exploration||reservations.length)feasible.sort((a,b)=>(reservations.length&&!quantityMode?b.freshGains-a.freshGains:0)||(exploration?0:b.score-a.score));
 const selected=feasible[0],feasibilityRejected=pool.variants.length-duplicate-feasible.length;
 const lhsKeys=new Set(lhs.map(key)),retainedLhs=feasible.filter(v=>lhsKeys.has(key(v.variant.values)));
 const quantizedStrata=dimensions.map(d=>({id:d.id,raw:lhsCount,retained:new Set(retainedLhs.map(v=>generalizationBin(v.variant.values[d.id],d,lhsCount))).size}));
 return {variants:selected?[selected.variant]:[],attempted:count,rejected:sourceRejected+feasibilityRejected+duplicate,rejections:{...pool.rejections,...reasons,knownDuplicate:duplicate},nextCursor:cursor+count,
  planner:{model:method+'-feedback-coverage-v1',method,quantityMode,lhsStrata:lhsCount,qmcProposals:qmcCount,representativeWeight:options.representativeWeight??0,nearestNominalDistance:selected?.spread??null,exploration,constraintRejected,feasibilityRejected,knownDuplicate:duplicate+(pool.rejections.duplicate??0),supported,proposalCount:count,retained:feasible.length,quantizedStrata,predictedGain:selected?.gains??0,predictedUnreservedGain:selected?.freshGains??0,estimatedSeconds:selected?.check.estimatedSeconds??null,predictedCompletion:selected?.success??null,predictedTarget:selected?.target??null,estimatedCostMs:selected?.costMs??null,warning:'均匀性与分层性质仅适用于原始提案；量化、约束过滤及反馈选样后的子集需单独统计。代表性权重衡量配置域内与已收录标称的参数距离。'}};
}

/** Prove a projected cell only when every full-grid assignment in it has a hard blocker. */
export function automaticCoverageProofs(xml,options){
 const {dimensions}=generalizationSearchSpace(xml,options);
 const grids=dimensions.map(samplingGrid);
 if(grids.some(grid=>!grid))return [];
 const combinations=grids.reduce((n,grid)=>n*grid.count,1);
 if(combinations>64||combinations*xml.length>2_000_000)return [];
 const groups=generalizationCombinationGroups(dimensions,options.coverageBins,options.criticalDimensions??[]);
 const cells=groups.map(()=>new Map());
 function visit(values,index){
  if(index<dimensions.length){
   const d=dimensions[index];
   for(let i=0;i<grids[index].count;i++)visit({...values,[d.id]:samplingGridValue(d,i)},index+1);
   return;
  }
  const variant=generateScenarioVariants(xml,{...options,kind:'nominal',goal:'count',count:1,attemptLimit:1,proposals:[values]}).variants[0];
  const proof=variant?automaticFeasibility(variant.xml,{parameters:variant.parameters,fallbackDuration:options.fallbackDuration??30}).reasons.find(r=>r.proof):null;
  for(const [i,group]of groups.entries()){
   const key=group.dims.map(d=>generalizationBin(values[d.id],d,options.coverageBins)).join('/');
   const status=cells[i].get(key)??{cell:key,checked:0,blocked:0,reasons:new Set()};
   status.checked++;
   if(proof){status.blocked++;status.reasons.add(proof.message);}
   cells[i].set(key,status);
  }
 }
 visit({},0);
 return groups.map((group,i)=>({ids:group.dims.map(d=>d.id),cells:[...cells[i].values()].filter(c=>c.checked===c.blocked).map(({cell,checked,reasons})=>({cell,checked,reasons:[...reasons]}))}));
}
