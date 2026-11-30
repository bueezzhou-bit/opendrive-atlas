import {parseXml,child,children} from './xml-lite.js';
export const LOW_SPEED_BASELINE_MODEL='low-speed-signed-motion-v1';
export const LOW_SPEED_LIMIT_MPS=4.2;

export function declaredScenarioRiskModel(xml){
 const root=parseXml(xml),value=children(child(root,'ParameterDeclarations'),'ParameterDeclaration').find(p=>p.attributes.name==='FunctionalRiskModel')?.attributes.value;
 if(value!==undefined&&!['unbraked-route-v1',LOW_SPEED_BASELINE_MODEL].includes(value))throw Error('未知场景风险模型，请核对FunctionalRiskModel声明');
 return value??'unbraked-route-v1';
}

/** A separate recorded-motion model. It never removes braking, extrapolates a parking path or changes gear. */
export function prepareLowSpeedRiskRun(run){
 const output=run&&typeof run==='object'?structuredClone(run):{},metadata={model:LOW_SPEED_BASELINE_MODEL,status:'inconclusive',ego:typeof run?.ego==='string'?run.ego:'',changed:false,speedPolicy:'recorded-signed-speed',pathSource:'recorded-manoeuvre-path',collisionSource:'first-geometric-collision-in-recorded-run',maximumSpeedMps:LOW_SPEED_LIMIT_MPS,directionConstraint:'stop-before-direction-transition',diagnostics:[],directionSegments:[]};output.riskBaseline=metadata;
 if(!Array.isArray(run?.frames)||run.frames.length<2||!run.ego){metadata.diagnostics.push('low-speed-missing-ego-evidence');return output;}
 let maximum=0,prior=null;
 for(const frame of run.frames){const state=frame.states.find(s=>s.name===run.ego);if(!state||!Number.isFinite(state.speed)||!state.visible||state.jump){metadata.diagnostics.push('low-speed-discontinuous-ego');return output;}maximum=Math.max(maximum,Math.abs(state.speed));const direction=Math.abs(state.speed)<.05?0:Math.sign(state.speed);if(!prior||prior.direction!==direction){prior={from:frame.time,to:frame.time,direction};metadata.directionSegments.push(prior);}else prior.to=frame.time;}
 metadata.observedMaximumSpeedMps=maximum;metadata.start=run.frames[0].time;metadata.end=run.frames.at(-1).time;
 if(maximum>LOW_SPEED_LIMIT_MPS+1e-5){metadata.diagnostics.push('low-speed-limit-exceeded');return output;}
 metadata.status='recorded';return output;
}
