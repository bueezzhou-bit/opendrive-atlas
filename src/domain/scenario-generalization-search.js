import {quantizeGeneralizationValue} from './scenario-sampling-grid.js';
import {MAX_GENERALIZATION_ENTRIES,MAX_GENERALIZATION_ATTEMPTS} from './scenario-generalization-budget.js';
import {generalizationSearchSpace,generateScenarioVariants} from './scenario-generalization.js';
import {brakingReferenceOutcome} from './scenario-braking-comparison.js';

const MODEL='feedback-stratified-search-v1';
const MAX_EXTERNAL_SKIPS=MAX_GENERALIZATION_ENTRIES;
const LEVELS=['low','medium','high','unavoidable'];
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const clean=value=>Number(value.toPrecision(12));
const vectorKey=(values,dimensions)=>JSON.stringify(dimensions.map(d=>values[d.id]));
function hash(text){let state=2166136261;for(let i=0;i<text.length;i++)state=Math.imul(state^text.charCodeAt(i),16777619);return (state>>>0).toString(16).padStart(8,'0');}
function randomGenerator(seed){let state=Number.parseInt(hash(String(seed)),16);return ()=>{state+=0x6d2b79f5;let t=state;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
function configuration(xml,options){
 if(!options||typeof options!=='object'||!['danger','edge'].includes(options.kind))throw Error('反馈搜索仅支持危险和边缘场景');
 const count=options.count??20,budget=options.budget??count,level=options.targetLevel??options.level??'any',proposalLimit=options.attemptLimit??Math.min(MAX_GENERALIZATION_ATTEMPTS,Math.max(512,budget*64));
 if(!Number.isInteger(count)||count<1||count>MAX_GENERALIZATION_ENTRIES||!Number.isInteger(budget)||budget<1||budget>MAX_GENERALIZATION_ENTRIES||!Number.isInteger(proposalLimit)||proposalLimit<1||proposalLimit>MAX_GENERALIZATION_ATTEMPTS)throw Error('搜索目标及执行预算超过资源保护边界，候选尝试上限需要 1–16384');
 if(level!=='any'&&!LEVELS.includes(level))throw Error('危险搜索等级无效');
 const brakingClass=options.targetBrakingClass??null;if(brakingClass!==null&&!['any','red','orange','green'].includes(brakingClass))throw Error('危险搜索双制动目标无效');
 const {dimensions,diagnostics}=generalizationSearchSpace(xml,options),sampler={...options,count:1,goal:'count',attemptLimit:proposalLimit},fingerprint=hash(xml+'\0'+JSON.stringify({...options,count,budget,level,proposalLimit}));
 return {dimensions,diagnostics,sampler,count,budget,level,brakingClass,proposalLimit,fingerprint,complexity:options.complexity??1,rarity:options.rarity??0,seed:String(options.seed??'1')};
}
function boundaryValues(d){return d.min===d.max?[]:[d.min,d.max].filter(value=>d.distribution!=='empirical'||d.values.some(item=>item.value===value));}
function cdf(value){const x=Math.abs(value)/Math.sqrt(2),t=1/(1+.3275911*x),erf=1-(((((1.061405429*t-1.453152027)*t+1.421413741)*t-.284496736)*t+.254829592)*t)*Math.exp(-x*x);return (1+Math.sign(value)*erf)/2;}
function gaussianBounds(d){return [d.min-(d.integer?.5:0),d.max+(d.integer?.5:0)];}
function quantile(d,unit){
 const u=clamp(unit,0,1-Number.EPSILON);if(d.min===d.max)return d.min;
 if(d.distribution==='empirical'){let cumulative=0;for(const item of [...d.values].sort((a,b)=>a.value-b.value)){cumulative+=item.weight;if(u<cumulative)return item.value;}return [...d.values].sort((a,b)=>a.value-b.value).at(-1).value;}
 if(d.distribution==='uniform'||(d.max-d.min)/d.std<1e-5)return d.integer?Math.min(d.max,d.min+Math.floor(u*(d.max-d.min+1))):clamp(clean(d.min+(d.max-d.min)*u),d.min,d.max);
 let [lower,upper]=gaussianBounds(d);const a=cdf((lower-d.mean)/d.std),b=cdf((upper-d.mean)/d.std),target=a+(b-a)*u;
 for(let i=0;i<56;i++){const middle=(lower+upper)/2;if(cdf((middle-d.mean)/d.std)<target)lower=middle;else upper=middle;}
 const value=(lower+upper)/2;return clamp(d.integer?Math.round(value):clean(value),d.min,d.max);
}
function unitOf(d,value){
 if(d.min===d.max)return .5;
 if(d.distribution==='empirical'){let cumulative=0;for(const item of [...d.values].sort((a,b)=>a.value-b.value)){if(item.value===value)return cumulative+item.weight/2;cumulative+=item.weight;}return .5;}
 if(d.distribution==='uniform'||(d.max-d.min)/d.std<1e-5)return clamp((value-d.min+(d.integer?.5:0))/(d.max-d.min+(d.integer?1:0)),0,1);
 const [lower,upper]=gaussianBounds(d),a=cdf((lower-d.mean)/d.std),b=cdf((upper-d.mean)/d.std);return clamp((cdf((value-d.mean)/d.std)-a)/(b-a),0,1);
}
function stratifiedUnit(config,index,dimension){
 const size=Math.min(16,Math.max(4,Math.ceil(config.budget/4))),cycle=Math.floor(index/size),slot=index%size,random=randomGenerator(config.seed+':strata:'+cycle+':'+dimension),permutation=Array.from({length:size},(_,i)=>i);
 for(let i=size-1;i>0;i--){const j=Math.floor(random()*(i+1));[permutation[i],permutation[j]]=[permutation[j],permutation[i]];}
 const jitter=randomGenerator(config.seed+':jitter:'+cycle+':'+dimension+':'+slot)();return (permutation[slot]+jitter)/size;
}
function proposal(config,state,index){
 const random=randomGenerator(config.seed+':proposal:'+index),warmup=Math.min(12,Math.max(3,Math.ceil(config.budget/4))),accepted=state.elites.filter(item=>item.feedback.accepted),pool=accepted.length?accepted:state.elites,adaptive=index>0&&(accepted.length>0||state.evaluated>=warmup)&&pool.length&&(index+1)%4!==0;
 const base=adaptive?pool[Math.min(pool.length-1,Math.floor(random()**2*pool.length))]:null,values={};let method=index===0?'source':adaptive?'elite-neighborhood':'stratified';
 // Variance is fitted to the best observed points, with a floor and global restarts.
 // This is an optimization proposal, not an importance-sampling probability estimator.
 for(const d of config.dimensions){
  if(index===0){values[d.id]=d.value;continue;}
  let unit=stratifiedUnit(config,index-1,d.id);
  if(base){const coordinates=pool.map(item=>unitOf(d,item.values[d.id])),mean=coordinates.reduce((sum,v)=>sum+v,0)/coordinates.length,variance=coordinates.reduce((sum,v)=>sum+(v-mean)**2,0)/coordinates.length,spread=clamp(Math.sqrt(variance)*.8,.025,.3),normal=Math.sqrt(-2*Math.log(Math.max(Number.MIN_VALUE,random())))*Math.cos(2*Math.PI*random());unit=clamp(unitOf(d,base.values[d.id])+spread*normal,0,1);}
  values[d.id]=quantile(d,unit);
 }
 if(config.sampler.kind==='edge'&&index!==0){
  const eligible=config.dimensions.filter(d=>boundaryValues(d).length),existing=eligible.filter(d=>values[d.id]===d.min||values[d.id]===d.max),preserve=base&&random()<.75;
  const ordered=preserve?[...existing,...eligible.filter(d=>!existing.includes(d)).map(d=>({d,key:random()})).sort((a,b)=>a.key-b.key).map(item=>item.d)]:eligible.map(d=>({d,key:random()})).sort((a,b)=>a.key-b.key).map(item=>item.d);
  for(const d of ordered.slice(0,config.complexity)){const ends=boundaryValues(d);values[d.id]=preserve&&(base.values[d.id]===d.min||base.values[d.id]===d.max)?base.values[d.id]:ends[Math.floor(random()*ends.length)];}
 }
 for(const d of config.dimensions)values[d.id]=quantizeGeneralizationValue(values[d.id],d);
 return {values,method,parentId:base?.id??null};
}
function proximity(run){
 if(!Array.isArray(run?.frames)||run.frames.length>4000||!Array.isArray(run?.entities)||run.entities.length>64||typeof run.ego!=='string')return null;
 const targets=new Set(run.entities.filter(e=>e&&e.name!==run.ego&&!e.referenceOnly&&e.category!=='landmark').map(e=>e.name));let minimum=Infinity;
 for(const frame of run.frames){if(!Array.isArray(frame?.states))continue;const ego=frame.states.find(s=>s?.name===run.ego&&s.visible===true&&!s.jump&&Array.isArray(s.position)&&s.position.length===3&&s.position.every(Number.isFinite));if(!ego)continue;
  for(const target of frame.states){if(!target||!targets.has(target.name)||target.visible!==true||target.jump||!Array.isArray(target.position)||target.position.length!==3||!target.position.every(Number.isFinite))continue;minimum=Math.min(minimum,Math.hypot(...target.position.map((value,index)=>value-ego.position[index])));}
 }
 return Number.isFinite(minimum)?minimum:null;
}
/** Compact feedback never retains source XML, frames or risk trial arrays. */
export function generalizationSearchFeedback(input={}){
 if(input?.model==='generalization-search-feedback-v1'){
  if(!Array.isArray(input.codes)||input.codes.length>128||input.codes.some(code=>typeof code!=='string'||!code))throw Error('压缩搜索反馈无效');
  if(input.warningCodes!==undefined&&(!Array.isArray(input.warningCodes)||input.warningCodes.length>128||input.warningCodes.some(code=>typeof code!=='string'||!code)))throw Error('压缩搜索警告无效');
  input={id:input.id,admission:{accepted:input.accepted,reasons:input.codes.map(code=>({code})),warnings:(input.warningCodes??[]).map(code=>({code}))},risk:input.risk,metrics:input};
 }
 const {id,admission,risk,run}=input,metrics=input.metrics&&typeof input.metrics==='object'?input.metrics:{};
 if(typeof id!=='string'||!id||!admission||typeof admission.accepted!=='boolean'||!Array.isArray(admission.reasons)||admission.reasons.length>128||admission.reasons.some(reason=>typeof reason?.code!=='string'||!reason.code))throw Error('搜索反馈需要候选标识与准入结果');
 const codes=[...new Set(admission.reasons.map(reason=>reason?.code).filter(code=>typeof code==='string').map(code=>code.slice(0,128)))],warningCodes=[...new Set((Array.isArray(admission.warnings)?admission.warnings:[]).map(warning=>warning?.code).filter(code=>typeof code==='string'&&code).slice(0,128).map(code=>code.slice(0,128)))],fit=run?.adaptation?.roadFit,unresolved=Number.isInteger(metrics.unresolvedRoadMatches)&&metrics.unresolvedRoadMatches>=0?metrics.unresolvedRoadMatches:Array.isArray(fit?.unresolved)?fit.unresolved.length:null,minimum=Number.isFinite(metrics.minCenterDistance)&&metrics.minCenterDistance>=0?metrics.minCenterDistance:proximity(run),roadMatched=typeof metrics.roadMatched==='boolean'?metrics.roadMatched:typeof admission.metrics?.routeMatched==='boolean'?admission.metrics.routeMatched:run?.adaptation?.mode==='route'&&fit&&!fit.skipped&&Array.isArray(fit.fitted)&&Array.isArray(fit.unresolved)&&fit.unresolved.length===0;
 const roadMatchStatus=metrics.roadMatchStatus??admission.metrics?.roadMatchStatus,needsRoadCorrection=metrics.needsRoadCorrection??admission.metrics?.needsRoadCorrection;
 const matchStatus=['matched','needs-correction','unverified'].includes(roadMatchStatus)?roadMatchStatus:unresolved>0?'needs-correction':roadMatched?'matched':'unverified';
 const level=LEVELS.includes(risk?.level)?risk.level:risk?.level==='none'?'none':'unknown',rawClass=brakingReferenceOutcome(risk,2).state,brakingClass=['red','orange','green','none'].includes(rawClass)?rawClass:['red','orange','green','none'].includes(metrics.brakingClass)?metrics.brakingClass:'unknown';
 return {model:'generalization-search-feedback-v1',id,accepted:admission.accepted&&codes.length===0,codes,warningCodes,ended:typeof metrics.ended==='boolean'?metrics.ended:run?.ended===true,roadMatched:Boolean(roadMatched),roadMatchStatus:matchStatus,needsRoadCorrection:typeof needsRoadCorrection==='boolean'?needsRoadCorrection:matchStatus==='needs-correction',unresolvedRoadMatches:unresolved,minCenterDistance:minimum===null?null:clamp(minimum,0,1e9),brakingClass,risk:{status:risk?.status==='evaluated'?'evaluated':'inconclusive',baselineCollision:risk?.baselineCollision===true?true:risk?.baselineCollision===false?false:null,level,requiredLeadTime:Number.isFinite(risk?.requiredLeadTime)&&risk.requiredLeadTime>=0?risk.requiredLeadTime:null}};
}
function gradeDistance(risk,target){
 if(target==='any')return LEVELS.includes(risk.level)?0:4;
 const index=LEVELS.indexOf(risk.level),desired=LEVELS.indexOf(target);if(index<0)return 4;
 if(index===desired)return 0;
 // Lead-time gaps only rank already classified collisions; they never assign a level.
 const bounds={low:[.8,1.2],medium:[1.2,1.7],high:[1.7,2.2]},range=bounds[target],lead=risk.requiredLeadTime;
 return Math.abs(index-desired)+(range&&Number.isFinite(lead)?Math.min(1,Math.max(range[0]-lead,lead-range[1],0)):0);
}
function score(config,feedback){
 // Road-fit diagnostics remain visible feedback, but do not bias metric search.
 const failed=feedback.codes.some(code=>['execution-failed','execution-evidence-invalid','execution-evidence-missing','cancelled'].includes(code)),base=[feedback.accepted?1:0,failed?0:1,feedback.ended?1:0];
 if(config.sampler.kind==='danger'){const classes=['green','orange','red'],known=classes.includes(feedback.brakingClass),distance=config.brakingClass===null?gradeDistance(feedback.risk,config.level):config.brakingClass==='any'?known?0:4:known?Math.abs(classes.indexOf(feedback.brakingClass)-classes.indexOf(config.brakingClass)):4;return [...base,feedback.risk.baselineCollision===true?2:feedback.risk.baselineCollision===false?1:0,feedback.risk.status==='evaluated'?1:0,-distance,feedback.minCenterDistance===null?-1e9:-feedback.minCenterDistance,-feedback.codes.length];}
 return [...base,-feedback.codes.length];
}
function compareScore(left,right){for(let i=0;i<Math.max(left.length,right.length);i++){const difference=(right[i]??0)-(left[i]??0);if(difference)return difference;}return 0;}
function validateState(state,config){
 if(!state||state.model!==MODEL||state.fingerprint!==config.fingerprint||!Number.isInteger(state.generated)||state.generated<0||state.generated>config.budget+MAX_EXTERNAL_SKIPS||!Number.isInteger(state.evaluated)||state.evaluated<0||state.evaluated>config.budget||!Number.isInteger(state.skipped)||state.skipped<0||!Number.isInteger(state.accepted)||state.accepted<0||state.accepted>state.evaluated||!Number.isInteger(state.proposals)||state.proposals<0||state.proposals>config.proposalLimit||!Array.isArray(state.seen)||state.seen.length!==state.generated||state.seen.some(value=>typeof value!=='string'||value.length>4096)||!Array.isArray(state.elites)||state.elites.length>6||state.generated-state.evaluated-state.skipped!==(state.pending?1:0)||!state.rejections||typeof state.rejections!=='object')throw Error('搜索状态无效或源场景与配置已改变，请重新搜索');
 for(const elite of state.elites)if(!elite||typeof elite.id!=='string'||!elite.values||!Array.isArray(elite.score)||elite.score.length>16||!elite.score.every(Number.isFinite)||!config.dimensions.every(d=>Number.isFinite(elite.values[d.id])))throw Error('搜索精英记录无效');
 if(state.pending&&(typeof state.pending.id!=='string'||!state.pending.values||!config.dimensions.every(d=>Number.isFinite(state.pending.values[d.id]))))throw Error('待评估候选记录无效');
}
/** Start a bounded, deterministic search. State is worker-cloneable plain data. */
export function createGeneralizationSearch(xml,options={}){
 const config=configuration(xml,options),validation=generateScenarioVariants(xml,{...config.sampler,proposals:[]}),impossible=options.kind==='edge'&&config.dimensions.filter(d=>boundaryValues(d).length).length<config.complexity;
 return {model:MODEL,fingerprint:config.fingerprint,generated:0,evaluated:0,skipped:0,accepted:0,proposals:0,seen:[],elites:[],pending:null,rejections:{duplicate:0,combination:0,sourceConstraint:0,distribution:0,boundary:0,rarity:0},done:Boolean(impossible),stopReason:impossible?'boundary-support':'',diagnostics:validation.diagnostics.filter(text=>!text.startsWith('采样未达到目标'))};
}
/** Only evaluated candidates consume native budget; externally duplicate proposals may be skipped. */
export function nextGeneralizationCandidate(xml,options,state,feedback){
 const config=configuration(xml,options);if(state===undefined||state===null)state=createGeneralizationSearch(xml,options);validateState(state,config);const next=structuredClone(state);
 if(next.pending){
  if(!feedback)throw Error('请先评估待处理候选并提交反馈');if(feedback.id!==next.pending.id)throw Error('搜索反馈不属于当前候选');
  if(feedback.skipped===true){next.skipped++;next.pending=null;}
  else{const compact=generalizationSearchFeedback(feedback),scored=score(config,compact);next.elites.push({id:next.pending.id,values:next.pending.values,score:scored,feedback:compact,index:next.evaluated});next.elites.sort((a,b)=>compareScore(a.score,b.score)||a.index-b.index);next.elites=next.elites.slice(0,6);next.evaluated++;if(compact.accepted)next.accepted++;next.pending=null;}
 }else if(feedback)throw Error('搜索反馈已消费或没有待评估候选');
 if(next.accepted>=config.count){next.done=true;next.stopReason='target-reached';}else if(next.evaluated>=config.budget){next.done=true;next.stopReason='candidate-budget';}else if(next.generated>=config.budget+MAX_EXTERNAL_SKIPS){next.done=true;next.stopReason='emission-budget';}else if(next.proposals>=config.proposalLimit){next.done=true;next.stopReason='proposal-budget';}
 const known=new Set(next.seen);
 while(!next.done&&next.proposals<config.proposalLimit){
  // Batch only inexpensive proposals; materialize the first valid one through the original
  // sampler so alias/type/source constraints and original rarity evidence stay authoritative.
  const size=Math.min(32,config.proposalLimit-next.proposals),records=[],batchKeys=new Set();
  for(let offset=0;offset<size;offset++){const item=proposal(config,next,next.proposals+offset),key=vectorKey(item.values,config.dimensions);if(known.has(key)||batchKeys.has(key))records.push({...item,offset,duplicate:true});else{batchKeys.add(key);records.push({...item,offset,duplicate:false});}}
  const fresh=records.filter(item=>!item.duplicate),result=generateScenarioVariants(xml,{...config.sampler,proposals:fresh.map(item=>item.values)}),consumed=result.variants.length?fresh[result.attempted-1].offset+1:size,used=records.slice(0,consumed);
  next.proposals+=consumed;next.rejections.duplicate+=used.filter(item=>item.duplicate).length;
  for(const [reason,count]of Object.entries(result.rejections))next.rejections[reason]=(next.rejections[reason]??0)+count;
  if(result.variants.length){
   const item=fresh[result.attempted-1],variant=result.variants[0];next.generated++;next.seen.push(vectorKey(variant.values,config.dimensions));next.pending={id:variant.id,values:variant.values};variant.label=({danger:'危险候选',edge:'边缘'})[options.kind]+' '+String(next.generated).padStart(3,'0');variant.provenance.index=next.generated;
   variant.provenance.search={model:MODEL,method:item.method,parentId:item.parentId,proposalIndex:next.proposals,emissionIndex:next.generated,evaluationIndex:next.evaluated+1,feedbackCount:next.evaluated,budget:config.budget,targetLevel:config.level,assumption:'分层探索及精英反馈邻域搜索；不是原配置分布的独立抽样，不估计事故概率，参与者参考点距离仅作近接排序。'};
   return {state:next,variant,done:false,diagnostics:next.diagnostics};
  }
 }
 if(!next.done){next.done=true;next.stopReason='proposal-budget';}
 const messages={'target-reached':'已达到准入通过的数量目标。','candidate-budget':'达到实际候选执行预算；未降低准入目标。','emission-budget':'达到独立候选递交上限；跳过的已有结果未消耗执行预算。','proposal-budget':'已耗尽有界提案尝试；保留不足及拒绝统计。','boundary-support':'有效分布支持无法达到边界维度目标，未执行无效候选。'};
 return {state:next,variant:null,done:true,diagnostics:[...next.diagnostics,messages[next.stopReason]??'搜索已结束。']};
}
