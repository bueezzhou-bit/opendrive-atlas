import {statfs} from 'node:fs/promises';
import {automaticCoverageState} from '../domain/automatic-sampling.js';
import {createHash} from 'node:crypto';
import {automaticProgress,automaticSamplingKind,automaticSemanticConfiguration,stableAutomaticJSON} from '../domain/automatic-generalization.js';
import {scenarioName} from '../domain/scenario-naming.js';
const hash=value=>createHash('sha256').update(stableAutomaticJSON(value)).digest('hex');
/** Runs inside the existing durable task lifecycle. Every completed item and round is checkpointed. */
export function createAutomaticExecutor({store,scenarios,work,persist,makeItem,processItem,wait,hasPriority,availableSpace=async()=>{const disk=await statfs(store.root);return disk.bavail*disk.bsize;}}){
 return async function executeAutomatic(job,signal,{publicationOnly=false}={}){
  const settings=job.automatic,context=await store.readArtifact(job.context),adaptive=settings.policyVersion===3,proposalLimit=settings.proposalLimit??Math.max(64,Math.min(100000,settings.candidateLimit*64));
  const retryIds=Array.isArray(job.retryItems)?new Set(job.retryItems):null;
  if(adaptive){if(job.stopReason==='no-progress'){job.noGainCount=0;job.stopReason=null;}for(const round of job.rounds??[])round.attempted=job.items.reduce((n,i)=>n+(i.dispatchReserved?(i.dispatchRounds??[i.round]).filter(r=>r===round.number).length:0),0);if(job.pipeline)job.pipeline.dispatched=job.items.reduce((n,i)=>n+(i.dispatchReserved?(i.dispatchRounds?.length??1):0),0);}
  if(settings.policyVersion>=2&&!job.preflight){job.preflight=await work('automatic-preflight',{xml:context.sourceXml,options:{...settings,catalogs:context.catalogs??[],parameters:context.parameters??{}}},signal);settings.dimensions=job.preflight.dimensions.map(({id,label,unit,integer,min,max,step,distribution,mean,std,values})=>({id,label,unit,integer,min,max,step,distribution,mean,std,values}));await persist(job,{event:'template-preflight'});}
  if(!job.planId){const {id,template,...environment}=context;job.planId=hash(automaticSemanticConfiguration(settings,await store.encode({...environment,templateId:template.id})));if(settings.targetBasis==='additional'){
    const initial=automaticProgress(settings,store.database.automaticSamples(job.planId));
    job.coverageBaseline={nominal:initial.nominal,danger:initial.danger,edge:initial.edge};
    job.requestedAdditional={...settings.targets};
    settings.targets={...settings.targets};
    for(const [key,kind] of [['nominalCount','nominal'],['danger','danger'],['edge','edge']]){
     if(settings.targets[key]>0)settings.targets[key]+=initial[kind];
    }
   }job.rounds??=[];job.pipeline??={sampled:0,rejected:0,duplicate:0,executed:0,assessed:0,published:0,candidate:0};await persist(job,{event:'automatic-plan',planId:job.planId});}
  if(adaptive&&job.coverageProofs===undefined){
   job.coverageProofs=await work('automatic-proofs',{xml:context.sourceXml,options:{...settings,catalogs:context.catalogs??[],parameters:context.parameters??{},fallbackDuration:Number(context.executionSettings?.duration??30)}},signal);
   if(!Array.isArray(job.coverageProofs))job.coverageProofs=[];
   await persist(job,{event:'coverage-proofs'});
  }
  const progress=()=>{const samples=store.database.automaticSamples(job.planId);job.progress=automaticProgress(settings,samples);if(settings.policyVersion>=2){job.coverageCells=automaticCoverageState(settings,samples,job.items.filter(i=>['completed','failed'].includes(i.status)),job.coverageProofs).map(({coveredCells,triedCells,...summary})=>summary);const reasons=new Map();for(const item of job.items)if(item.status==='completed'&&!item.classifications?.includes('nominal')){const key=item.classifications?.length?'classified-'+item.classifications[0]:item.admission?.reasons?.find(r=>r.code==='priority-target-disabled')?.code??(item.feedback?.execution?.complete===false?item.feedback.execution.stage:undefined)??item.admission?.reasons?.[0]?.code??'unqualified';reasons.set(key,(reasons.get(key)??0)+1);}job.coverageBlockers=[...reasons].map(([code,count])=>({code,count}));}return job.progress;};
  progress();
  async function publish(item){if(!item.output||!item.qualified||item.published)return;const record=await store.readArtifact(item.output);record.label=scenarioName(context.template.title,record.kind,job.namingCode,item.ordinal+1);record.archiveVersion=item.output.hash;record.entry.label=record.label;record.analysisRow.label=record.label;if(adaptive)item.label=record.label;record.entry.functional=record.functional;record.analysisRow.functional=record.functional;const encodedRecord=await store.encode(record),encodedContext=await store.encode(context),rows=[];
   if(!store.database.getRecord('contexts',context.id))rows.push({bucket:'contexts',id:context.id,value:encodedContext,stamp:hash(encodedContext)});
   const existing=store.database.automaticSamples(job.planId).find(s=>s.key===item.sampleKey&&s.id!==record.id);if(existing){item.qualified=false;item.published=true;item.admission={accepted:false,reasons:[{code:'duplicate-formal-scene',message:'同一方案已有相同参数的正式场景，已跳过重复归档'}]};job.pipeline.duplicate++;await persist(job,{event:'duplicate-publish-skipped',itemId:item.id});return;}
   const current=store.database.getRecord('assets',record.id);if(current?.value.deletedAt){item.deleted=true;item.published=true;await persist(job,{event:'deleted-output-skipped',itemId:item.id});return;}
   if(current&&current.stamp!==record.archiveVersion)throw Object.assign(Error('目标归档已被其他页面修改，未覆盖；请保留当前版本后处理发布冲突'),{statusCode:409});
   rows.push({bucket:'assets',id:record.id,expectedVersion:current?.version??null,value:encodedRecord,stamp:record.archiveVersion});store.database.commit(rows);item.published=true;item.classifications=record.functional.classifications;job.pipeline.published++;await persist(job,{event:'automatic-published',itemId:item.id});progress();
  }
  for(const item of job.items)if(item.status==='completed')await publish(item);
  if(publicationOnly){progress();return;}
  const seen=new Set(job.items.map(i=>i.sampleKey).filter(Boolean));for(const sample of store.database.automaticSamples(job.planId))seen.add(sample.key);
  for(;;){
   progress();
   if(retryIds&&!job.items.some(i=>i.status==='queued'&&retryIds.has(i.id))){job.stopReason='retry-completed';const remaining=job.items.some(i=>i.status==='queued'),last=job.rounds.at(-1);if(!remaining&&last&&!last.finishedAt){last.finishedAt=new Date().toISOString();last.reason='retry-completed';last.retryOnly=true;}job.status=remaining?'paused':job.items.some(i=>retryIds.has(i.id)&&i.status==='failed')?'failed':'completed';delete job.retryItems;break;}
   if(job.progress.reached&&!job.items.some(i=>i.status==='queued'&&i.retryRequested)){const last=job.rounds.at(-1);if(last&&!last.finishedAt){last.finishedAt=new Date().toISOString();last.reason='targets-reached';}job.stopReason='targets-reached';job.status='completed';break;}
   let round=job.rounds.at(-1);if(!round||round.finishedAt){if(job.rounds.length>=job.roundLimit){job.stopReason='round-limit';job.status='completed';break;}round={number:job.rounds.length+1,attempted:0,activeMs:0,startedAt:new Date().toISOString(),pipelineBefore:{...job.pipeline}};job.rounds.push(round);await persist(job,{event:'round-start',round:round.number});}
   const pending=job.items.find(i=>i.status==='queued'&&(!retryIds||retryIds.has(i.id))&&(i.retryRequested||!job.progress.reached));

   if((!pending||adaptive&&pending.nativeRetryPending)&&(round.attempted>=settings.candidateLimit||round.activeMs>=settings.minutes*60000)){round.finishedAt=new Date().toISOString();round.reason=round.activeMs>=settings.minutes*60000?'time-limit':'candidate-limit';await persist(job,{event:'round-completed',round:round.number,reason:round.reason});continue;}
   if(adaptive&&!pending&&((round.proposed??0)>=proposalLimit||(job.noGainCount??0)>=(settings.stagnationLimit??80))){round.finishedAt=new Date().toISOString();round.reason=(round.proposed??0)>=proposalLimit?'proposal-limit':'no-progress';job.stopReason=round.reason;job.status='paused';await persist(job,{event:'search-blocked',round:round.number,reason:round.reason,progress:job.progress});break;}
   if(signal.aborted)break;
   if(hasPriority()){job.status='queued';job.waitingReason='priority-task';await persist(job,{event:'automatic-yield'});return;}
   let capacity;while((capacity=scenarios.capacity()).active>=capacity.maxConcurrency||Date.now()-Number(capacity.foregroundRequestedAt??0)<750){job.waitingReason=capacity.active>=capacity.maxConcurrency?'capacity':'foreground';if(signal.aborted)return;await wait(signal);if(hasPriority()){job.status='queued';return;}}
   {const freeBytes=await availableSpace(),largest=Math.max(8*1024*1024,...job.items.slice(-8).map(i=>(i.native?.size??0)+(i.adapted?.size??0)+(i.output?.size??0)));if(freeBytes<512*1024*1024+largest*2*Math.max(1,Math.min(adaptive?job.parallel??1:1,capacity.maxConcurrency-capacity.active))){job.status='paused';job.waitingReason='storage';job.stopReason='storage';await persist(job,{event:'storage-paused',freeBytes});return;}}
   delete job.waitingReason;
   const slots=adaptive?Math.max(1,Math.min(job.parallel??1,capacity.maxConcurrency-capacity.active)):1;
   const start=Date.now(),capacityWaitBefore=job.capacityWaitMs??0,wave=[],reserved=new Set();
   try{
    while(wave.length<slots&&!signal.aborted){
     let item=job.items.find(i=>i.status==='queued'&&!reserved.has(i.id)&&(!retryIds||retryIds.has(i.id))&&(i.retryRequested||!job.progress.reached));
     if(retryIds&&!item)break;
     const availableMs=settings.minutes*60000-round.activeMs-(Date.now()-start);
     if((wave.length||!item||item.nativeRetryPending)&&(round.attempted>=settings.candidateLimit||availableMs<=0))break;
     if(hasPriority())break;
     if(adaptive&&!item&&wave.length>0&&(job.noGainCount??0)+wave.length>=(settings.stagnationLimit??80))break;
     if(!item&&adaptive&&(round.proposed??0)>=proposalLimit)break;
     if(adaptive&&item?.nativeRetryPending){item.dispatchRounds??=[item.round];item.dispatchRounds.push(round.number);delete item.nativeRetryPending;round.attempted++;job.pipeline.dispatched=(job.pipeline.dispatched??0)+1;await persist(job,{event:'native-retry-slot',itemId:item.id,round:round.number});}
    if(!item){const kind=automaticSamplingKind(job.progress,adaptive?(job.pipeline.dispatched??0):job.pipeline.sampled),remaining=adaptive?proposalLimit-(round.proposed??0):settings.candidateLimit-round.attempted,options={...settings,kind,count:1,goal:'count',coverageModel:'pairwise-bins-v1',coverageTarget:settings.targets.nominal||1,attemptLimit:Math.min(remaining,adaptive?64:256),...(adaptive?{reservedNominal:wave.filter(i=>i.kind==='nominal').map(i=>i.values),samplingCursor:job.samplingCursor??0,samplingBaseSeed:settings.seed,dispatchIndex:job.pipeline.dispatched??0,fallbackDuration:Number(context.executionSettings?.duration??30),routeDistance:context.route?.distance}:{}),seed:`${settings.seed}:${job.rounds.length}:${round.attempted}`};job.currentCategory=kind;
     const sample=await work('automatic-sample',{xml:context.sourceXml,options:{...options,catalogs:context.catalogs??[],parameters:context.parameters??{}},samples:store.database.automaticSamples(job.planId),attempts:job.items.filter(i=>i.values).map(i=>({values:i.values,completed:['completed','failed'].includes(i.status),valid:i.feedback?.admission?.metrics?.valid===true,qualified:i.qualified===true,classification:i.classifications?.[0],activeMs:i.activeMs}))},signal);if(adaptive){round.proposed=(round.proposed??0)+sample.attempted;job.samplingCursor=sample.nextCursor??((job.samplingCursor??0)+sample.attempted);job.pipeline.preRejected=(job.pipeline.preRejected??0)+(sample.planner?.feasibilityRejected??0);job.pipeline.constraintRejected=(job.pipeline.constraintRejected??0)+(sample.planner?.constraintRejected??0);job.lastPlanner=sample.planner;job.prefilterReasons??={};for(const [code,count]of Object.entries(sample.rejections??{}))if(count)job.prefilterReasons[code]=(job.prefilterReasons[code]??0)+count;}else round.attempted+=sample.attempted;job.pipeline.sampled+=sample.attempted;job.pipeline.rejected+=sample.rejected;await persist(job,{event:'sampling-filter',round:round.number,attempted:sample.attempted,rejections:sample.rejections,planner:sample.planner});
     const variant=sample.variants[0];if(!variant){if(slots===1)break;continue;}const key=hash(variant.values);if(seen.has(key)){job.pipeline.duplicate++;await persist(job,{event:'duplicate-filter',round:round.number,sampleKey:key});if(slots===1)break;continue;}seen.add(key);
     if(kind==='nominal'&&!(job.progress.missing.nominalCount>0)){const proposed=automaticProgress(settings,[...store.database.automaticSamples(job.planId),{values:variant.values,kinds:['nominal']}]);if(proposed.coverage.covered<=job.progress.coverage.covered){job.pipeline.coverageSkipped=(job.pipeline.coverageSkipped??0)+1;await persist(job,{event:'coverage-filter',round:round.number,values:variant.values,seed:options.seed,message:'已命中分箱组合，未派发标称执行；不是无效场景判定'});if(slots===1)break;continue;}}
     item=await makeItem(job,variant,{category:kind,options});item.round=round.number;item.sampleKey=key;item.values=variant.values;item.executionWindow={requiredElements:job.preflight?.requiredElements??[],maxDuration:180,wallSeconds:Math.max(.01,(settings.minutes*60000-round.activeMs)/1000)};
     const asset=await store.readArtifact(item.asset);asset.functional={...settings.functional,...(adaptive?{namingCode:job.namingCode,ordinal:item.ordinal}:{}),planId:job.planId,sampleKey:key,settings,...(job.preflight?{preflight:job.preflight}:{})};asset.entry.functional=asset.functional;item.asset=await store.artifact(asset);if(adaptive){item.dispatchReserved=true;item.dispatchRounds=[round.number];round.attempted++;job.pipeline.dispatched=(job.pipeline.dispatched??0)+1;}job.items.push(item);await persist(job,{event:'candidate',itemId:item.id,round:round.number});
    }
     reserved.add(item.id);wave.push(item);
    }
    const remaining=Math.max(.01,(settings.minutes*60000-round.activeMs-(Date.now()-start))/1000);
    const completed=await Promise.allSettled(wave.map(async item=>{
     if(signal.aborted)return false;
     if(item.executionWindow)item.executionWindow.wallSeconds=remaining;
     if(item.round!==round.number&&!adaptive)round.attempted++;
     const started=Date.now(),waited=job.capacityWaitMs??0;
     await processItem(job,item,signal);
     item.activeMs=Math.max(1,Date.now()-started-(slots===1?(job.capacityWaitMs??0)-waited:0));
     return true;
    }));
    for(const [index,item]of wave.entries()){
     if(completed[index].status!=='fulfilled'||!completed[index].value)continue;
     const before={nominalCount:job.progress.missing.nominalCount??0,covered:job.progress.coverage.covered,danger:job.progress.missing.danger,edge:job.progress.missing.edge};
     if(item.status==='completed'){job.pipeline.executed++;job.pipeline.assessed++;if(item.qualified)await publish(item);else job.pipeline.candidate++;}
     if(adaptive&&['completed','failed'].includes(item.status)){progress();const gain=(job.progress.missing.nominalCount??0)<before.nominalCount||job.progress.coverage.covered>before.covered||job.progress.missing.danger<before.danger||job.progress.missing.edge<before.edge;job.noGainCount=gain?0:(job.noGainCount??0)+1;round.noGain=job.noGainCount;await persist(job,{event:'feedback-cost',itemId:item.id,activeMs:item.activeMs,goalGain:gain});}
    }
    const failure=completed.find(result=>result.status==='rejected');if(failure)throw failure.reason;
   }finally{round.activeMs+=Math.max(0,Date.now()-start-((slots===1?(job.capacityWaitMs??0)-capacityWaitBefore:0)));await persist(job,{event:'round-progress',round:round.number});}
  }
  if(signal.aborted)job.status=job.status==='cancelled'?'cancelled':'paused';
  await persist(job,{event:'automatic-settled',reason:job.stopReason,progress:job.progress});
 };
}
