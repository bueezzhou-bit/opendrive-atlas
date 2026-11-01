export const BRAKING_COMPARISON_MODEL='dual-braking-v1';
export const COMPARISON_DECELERATION=3;
export const BRAKING_REFERENCE_LEAD=2;
const EPS=1e-7;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=EPS;

function trialState(trial){
 if(!trial||typeof trial!=='object'||!finite(trial.lead)||trial.lead<=0||trial.lead>10||typeof trial.available!=='boolean')return 'unknown';
 if(trial.avoided!==null&&trial.avoided!==undefined&&typeof trial.avoided!=='boolean')return 'unknown';
 if(trial.collisionTime!==null&&trial.collisionTime!==undefined&&(!finite(trial.collisionTime)||trial.collisionTime<0))return 'unknown';
 if(['commandTime','effectiveBrakeTime'].some(key=>trial[key]!==undefined&&trial[key]!==null&&!finite(trial[key])))return 'unknown';
 if(finite(trial.commandTime)&&finite(trial.effectiveBrakeTime)&&trial.effectiveBrakeTime<trial.commandTime-EPS)return 'unknown';
 if(!trial.available)return typeof trial.avoided==='boolean'||finite(trial.collisionTime)?'unknown':'unavailable';
 if(finite(trial.commandTime)&&trial.commandTime<0||finite(trial.effectiveBrakeTime)&&trial.effectiveBrakeTime<0)return 'unknown';
 if(trial.avoided===true)return finite(trial.collisionTime)?'unknown':'avoided';
 if(trial.avoided===false)return 'collision';
 return 'unknown';
}

/** A cell reports recorded paired evidence, never an interpolated or inferred collision result. */
export function classifyBrakingTrial(fullTrial,moderateTrial){
 const full=trialState(fullTrial);
 if(full==='unavailable')return 'unavailable';
 if(full==='unknown')return 'unknown';
 if(full==='collision')return 'red';
 const moderate=trialState(moderateTrial);
 if(!close(fullTrial.lead,moderateTrial?.lead)||['commandTime','effectiveBrakeTime'].some(key=>finite(fullTrial[key])&&finite(moderateTrial?.[key])&&!close(fullTrial[key],moderateTrial[key])))return 'unknown';
 if(moderate==='unavailable')return 'unavailable';
 if(moderate==='collision')return 'orange';
 return moderate==='avoided'?'green':'unknown';
}

function scanOptionsValid(options){
 return options&&finite(options.deceleration)&&options.deceleration>=3&&options.deceleration<=100&&finite(options.reactionTime)&&options.reactionTime>=0&&options.reactionTime<=30&&finite(options.leadMin)&&options.leadMin>0&&finite(options.leadMax)&&options.leadMax>=options.leadMin&&options.leadMax<=10&&finite(options.leadStep)&&options.leadStep>0&&(options.leadMax-options.leadMin)/options.leadStep<=100+EPS;
}

function configuredLead(options,lead){
 if(lead<options.leadMin-EPS||lead>options.leadMax+EPS)return false;
 if(close(lead,options.leadMax))return true;
 const index=(lead-options.leadMin)/options.leadStep;
 return index>=-EPS&&Math.abs(index-Math.round(index))<=EPS;
}

/** Classification at one actual paired trial. Unknown evidence cannot become a generation target. */
export function brakingReferenceOutcome(risk,lead=BRAKING_REFERENCE_LEAD){
 const outcome={state:'unknown',lead,full:null,moderate:null,reason:'missing-comparison-evidence'};
 const unknown=reason=>({...outcome,reason});
 if(!finite(lead)||lead<=0||lead>10)return unknown('invalid-reference-lead');
 const comparison=risk?.comparison;
 if(comparison?.model!==BRAKING_COMPARISON_MODEL)return unknown('missing-or-unsupported-comparison-model');
 if(comparison.deceleration!==COMPARISON_DECELERATION||comparison.options?.deceleration!==COMPARISON_DECELERATION)return unknown('invalid-comparison-deceleration');
 if(!scanOptionsValid(risk.options)||!scanOptionsValid(comparison.options))return unknown('invalid-braking-options');
 const keys=['reactionTime','leadMin','leadMax','leadStep','maxSampleGap','timeTolerance','maxChecks'];
 if(keys.some(key=>!close(risk.options[key],comparison.options[key])))return unknown('braking-options-mismatch');
 if(risk.status!=='evaluated'||comparison.status!=='evaluated')return unknown('braking-evaluation-incomplete');
 if(typeof risk.baselineCollision!=='boolean'||risk.baselineCollision!==comparison.baselineCollision)return unknown('baseline-evidence-mismatch');
 if(!Array.isArray(risk.trials)||!Array.isArray(comparison.trials)||risk.trials.length>128||comparison.trials.length>128)return unknown('invalid-trial-collection');
 if(risk.baselineCollision===false){
  if(risk.trials.length||comparison.trials.length)return unknown('non-colliding-baseline-with-braking-trials');
  return {...outcome,state:'none',reason:'no-baseline-collision'};
 }
 if(!configuredLead(risk.options,lead))return unknown('reference-lead-not-scanned');
 const full=risk.trials.filter(trial=>close(trial?.lead,lead)),moderate=comparison.trials.filter(trial=>close(trial?.lead,lead));
 outcome.full=full.length===1?full[0]:null;outcome.moderate=moderate.length===1?moderate[0]:null;
 if(full.length!==1||moderate.length!==1)return {...outcome,reason:full.length>1||moderate.length>1?'duplicate-reference-trials':'missing-reference-trials'};
 const state=classifyBrakingTrial(outcome.full,outcome.moderate);
 return {...outcome,state,reason:{red:'full-braking-collision',orange:'full-avoids-moderate-collides',green:'both-braking-models-avoid',unknown:'inconsistent-reference-evidence',unavailable:'reference-time-unavailable'}[state]};
}
