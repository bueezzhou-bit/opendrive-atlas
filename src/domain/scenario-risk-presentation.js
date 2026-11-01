import {classifyBrakingTrial,brakingReferenceOutcome} from './scenario-braking-comparison.js';

const EPS=1e-7;
const MIN_LEAD=.8;
const EXTREME_LEAD=2;
const MAX_GAP=.100001;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const seconds=value=>Number(value.toFixed(3)).toString();

function trialOf(trial){
 const lead=finite(trial?.lead)?trial.lead:null;
 const available=typeof trial?.available==='boolean'?trial.available:null;
 const avoided=typeof trial?.avoided==='boolean'?trial.avoided:null;
 const state=available===false?'unavailable':available===true&&avoided===true?'avoided':available===true&&avoided===false?'collision':'unknown';
 return {lead,available,avoided,state,collisionTime:finite(trial?.collisionTime)?trial.collisionTime:null,commandTime:finite(trial?.commandTime)?trial.commandTime:null,effectiveBrakeTime:finite(trial?.effectiveBrakeTime)?trial.effectiveBrakeTime:null,diagnostics:Array.isArray(trial?.diagnostics)?trial.diagnostics.filter(item=>typeof item==='string').slice(0,8).map(item=>item.slice(0,512)):[]};
}

function configuredCoverage(options,trials){
 const fields=['leadMin','leadMax','leadStep'];
 if(!fields.some(key=>options?.[key]!==undefined))return null;
 if(!fields.every(key=>finite(options?.[key]))||options.leadMin<=0||options.leadMin>MIN_LEAD+EPS||options.leadMax<EXTREME_LEAD-EPS||options.leadMax>10||options.leadStep<=0||options.leadStep>MAX_GAP||(options.leadMax-options.leadMin)/options.leadStep>100+EPS)return '配置的制动扫描未完整覆盖 0.8–2.0 秒，或采样间隔大于 0.1 秒，暂不评分。';
 const expected=[];
 for(let i=0;i<=100;i++){
  const lead=options.leadMin+i*options.leadStep;
  if(lead>options.leadMax+EPS)break;
  expected.push(Number(lead.toFixed(9)));
 }
 if(Math.abs(expected.at(-1)-options.leadMax)>EPS)expected.push(options.leadMax);
 if(trials.some(trial=>!expected.some(lead=>Math.abs(lead-trial.lead)<=EPS)))return '实际制动时间点与记录的扫描配置不一致，暂不评分。';
 if(expected.some(lead=>lead>=MIN_LEAD-EPS&&lead<=EXTREME_LEAD+EPS&&!trials.some(trial=>Math.abs(trial.lead-lead)<=EPS)))return '0.8–2.0 秒窗口内缺少配置要求的试验点，暂不评分。';
 return null;
}

function invalidEvidence(raw,trials,requiredLeadTime){
 if(!Array.isArray(raw)||raw.length>128||trials.some(trial=>trial.lead===null||trial.lead<=0||trial.lead>10))return '制动试验时间点无效或超出数量上限，暂不评分。';
 if(trials.some((trial,index)=>index>0&&Math.abs(trial.lead-trials[index-1].lead)<=EPS))return '存在重复或矛盾的制动时间点，暂不评分。';
 if(raw.some(trial=>!trial||typeof trial!=='object'||(trial.available!==undefined&&typeof trial.available!=='boolean')||(trial.avoided!==undefined&&trial.avoided!==null&&typeof trial.avoided!=='boolean')||(trial.available===false&&typeof trial.avoided==='boolean')||(trial.avoided===true&&finite(trial.collisionTime))||['collisionTime','commandTime','effectiveBrakeTime'].some(key=>trial[key]!==undefined&&trial[key]!==null&&!finite(trial[key]))||(finite(trial.collisionTime)&&(trial.collisionTime<0||trial.available===false))||(trial.available===true&&['commandTime','effectiveBrakeTime'].some(key=>finite(trial[key])&&trial[key]<0))||(finite(trial.commandTime)&&finite(trial.effectiveBrakeTime)&&trial.effectiveBrakeTime<trial.commandTime-EPS)))return '制动试验的可用性、避碰结论或碰撞记录互相矛盾，暂不评分。';
 const firstSuccess=trials.find(trial=>trial.state==='avoided');
 if(requiredLeadTime!==undefined&&requiredLeadTime!==null&&(!finite(requiredLeadTime)||!firstSuccess||Math.abs(requiredLeadTime-firstSuccess.lead)>EPS))return '记录的所需提前量与实际最早成功试验不一致，暂不评分。';
 if(requiredLeadTime===null&&firstSuccess)return '记录的所需提前量与实际最早成功试验不一致，暂不评分。';
 return null;
}

const nonMonotonic=trials=>trials.some((trial,index)=>trial.state==='collision'&&trials.slice(0,index).some(previous=>previous.state==='avoided'));
const windowOf=trials=>trials.filter(trial=>trial.lead>=MIN_LEAD-EPS&&trial.lead<=EXTREME_LEAD+EPS);
function incompleteWindow(trials){
 const window=windowOf(trials);
 if(!window.length||Math.abs(window[0].lead-MIN_LEAD)>EPS||Math.abs(window.at(-1).lead-EXTREME_LEAD)>EPS||window.some((trial,index)=>index>0&&trial.lead-window[index-1].lead>MAX_GAP))return '尚未以不超过 0.1 秒的间隔完整扫描 0.8–2.0 秒，不能外推危险评分。';
 if(window.some(trial=>trial.state==='unknown'||trial.state==='unavailable'))return '0.8–2.0 秒窗口内存在不可用或未确定的试验点，暂不评分。';
 return null;
}

function mergedTrials(fullRaw,moderateRaw){
 const full=fullRaw.slice(0,128).map(trialOf),moderate=moderateRaw.slice(0,128).map(trialOf);
 const leads=[...full,...moderate].map(trial=>trial.lead).sort((a,b)=>(a??Infinity)-(b??Infinity)).filter((lead,index,array)=>!index||(lead===null?array[index-1]!==null:array[index-1]===null||Math.abs(lead-array[index-1])>EPS));
 return leads.map(lead=>{
  const sameLead=value=>value===lead||finite(value)&&finite(lead)&&Math.abs(value-lead)<=EPS;
  const fullIndices=full.flatMap((trial,index)=>sameLead(trial.lead)?[index]:[]),moderateIndices=moderate.flatMap((trial,index)=>sameLead(trial.lead)?[index]:[]);
  const a=fullIndices.length?full[fullIndices[0]]:null,b=moderateIndices.length?moderate[moderateIndices[0]]:null;
  const state=fullIndices.length>1||moderateIndices.length>1?'unknown':classifyBrakingTrial(fullIndices.length?fullRaw[fullIndices[0]]:null,moderateIndices.length?moderateRaw[moderateIndices[0]]:null);
  return {lead,state,full:a,moderate:b,duplicate:fullIndices.length>1||moderateIndices.length>1};
 });
}

/** Read-only, dual-braking lead-time index; original risk grade and admission are preserved. */
export function summarizeBrakingRisk(risk){
 const fullRaw=Array.isArray(risk?.trials)?risk.trials:[],comparison=risk?.comparison;
 const moderateRaw=Array.isArray(comparison?.trials)?comparison.trials:[];
 const fullTrials=fullRaw.slice(0,128).map(trialOf).sort((a,b)=>(a.lead??Infinity)-(b.lead??Infinity)),moderateTrials=moderateRaw.slice(0,128).map(trialOf).sort((a,b)=>(a.lead??Infinity)-(b.lead??Infinity));
 const firstFull=fullTrials.find(trial=>trial.state==='avoided'),firstModerate=moderateTrials.find(trial=>trial.state==='avoided');
 const nonMonotonicEvidence=nonMonotonic(fullTrials)||nonMonotonic(moderateTrials)||risk?.diagnostics?.includes?.('non-monotonic-avoidance-window')===true||comparison?.diagnostics?.includes?.('non-monotonic-avoidance-window')===true;
 const rawReference=brakingReferenceOutcome(risk,EXTREME_LEAD),referenceOutcome={...rawReference,full:rawReference.full?trialOf(rawReference.full):null,moderate:rawReference.moderate?trialOf(rawReference.moderate):null};
 const result={score:null,level:'unknown',label:'证据不足',requiredLeadTime:firstFull?.lead??null,moderateRequiredLeadTime:firstModerate?.lead??null,extreme:false,reason:'缺少完整的双制动试验证据，暂不评分。',nonMonotonic:nonMonotonicEvidence,trials:mergedTrials(fullRaw,moderateRaw),fullTrials,moderateTrials,referenceOutcome,reference:{min:MIN_LEAD,extreme:EXTREME_LEAD},scoreVersion:'dual-brake-lead-v1'};
 const unknown=reason=>({...result,reason});
 if(risk?.status!=='evaluated')return unknown('模型评估未完成或证据不足，暂不评分；色块仅展示已记录的试验结果。');
 if(typeof risk.baselineCollision!=='boolean')return unknown('基准碰撞是否发生尚未确定，暂不评分。');
 const fullError=invalidEvidence(risk.trials??[],fullTrials,risk.requiredLeadTime);
 if(fullError)return unknown(`全力制动：${fullError}`);
 if(risk.baselineCollision===false){
  if(fullTrials.length||moderateTrials.length||comparison?.baselineCollision===true)return unknown('基准未碰撞却存在制动反事实试验，记录不一致，暂不评分。');
  return {...result,score:0,level:'none',label:'无预测碰撞',reason:'当前模型在已评估的基准轨迹中未检测到碰撞；不表示真实道路安全。'};
 }
 if(comparison?.model!=='dual-braking-v1')return unknown('缺少减速度 3 m/s² 的对照评估，旧单模型记录需重新评估后才能按双制动规则评分。');
 if(comparison.status!=='evaluated'||comparison.baselineCollision!==true)return unknown('减速度 3 m/s² 的评估未完成，或两组基准碰撞记录不一致，暂不评分。');
 const moderateError=invalidEvidence(comparison.trials,moderateTrials,comparison.requiredLeadTime);
 if(moderateError)return unknown(`3 m/s² 制动：${moderateError}`);
 if(nonMonotonicEvidence)return unknown('避碰结果非单调：更早制动也可能再次碰撞，不能用单一提前量可靠评分。');
 for(const [label,options,trials]of [['全力制动',risk.options,fullTrials],['3 m/s² 制动',comparison.options,moderateTrials]]){
  const error=configuredCoverage(options,trials)||incompleteWindow(trials);
  if(error)return unknown(`${label}：${error}`);
 }
 if(!['red','orange','green'].includes(referenceOutcome.state))return unknown('双制动模型配置、时序或 2.0 秒试验证据不一致或不足，暂不评分。');
 const fullWindow=windowOf(fullTrials),moderateWindow=windowOf(moderateTrials);
 if(fullWindow.length!==moderateWindow.length||fullWindow.some((trial,index)=>Math.abs(trial.lead-moderateWindow[index].lead)>EPS))return unknown('两组制动扫描未在相同时间点完成，暂不评分。');
 if(result.trials.some(trial=>trial.lead>=MIN_LEAD-EPS&&trial.lead<=EXTREME_LEAD+EPS&&['unknown','unavailable'].includes(trial.state)))return unknown('双制动窗口内存在不一致、不可用或未确定的配对试验，暂不评分。');
 const fraction=lead=>Math.max(0,Math.min(1,(lead-MIN_LEAD)/(EXTREME_LEAD-MIN_LEAD)));
 if(referenceOutcome.state==='red'){
  if(!fullWindow.every(trial=>trial.state==='collision'))return unknown('2.0 秒仍碰撞，但较晚制动曾成功，不能按单调提前量评分。');
  return {...result,score:100,level:'extreme',label:'极端危险',extreme:true,reason:`当前全力制动模型在完整 0.8–2.0 秒窗口内均未能避碰，提前 2.0 秒仍碰撞。${firstFull?`已记录全力制动提前 ${seconds(firstFull.lead)} 秒可避碰。`:''}结论仅限当前模型与扫描窗口，不表示所有更早制动或其他避险行为都无效。`};
 }
 if(referenceOutcome.state==='orange'){
  if(!firstFull)return unknown('缺少全力制动成功试验，暂不评分。');
  return {...result,score:50+Math.round(45*fraction(firstFull.lead)),level:'high',label:'仅全力制动可避碰',reason:`提前 2.0 秒时，全力制动能避免碰撞，3 m/s² 制动仍碰撞；全力制动最小成功采样提前量 ${seconds(firstFull.lead)} 秒，映射为 50–95 分。`};
 }
 if(!firstModerate)return unknown('缺少 3 m/s² 制动成功试验，暂不评分。');
 return {...result,score:Math.round(49*fraction(firstModerate.lead)),level:'low',label:'双制动均可避碰',reason:`提前 2.0 秒时，两种制动均能避免碰撞；3 m/s² 制动最小成功采样提前量 ${seconds(firstModerate.lead)} 秒，映射为 0–49 分。越需要提前制动，分数越高；低分不等于真实道路安全。`};
}
