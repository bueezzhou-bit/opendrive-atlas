import {brakingReferenceOutcome} from './scenario-braking-comparison.js';

/** Version 3 admission reuses completed execution and actual paired-braking evidence. */
export function automaticClassMatches({valid,risk,danger,edge}){
 const braking=brakingReferenceOutcome(risk,2).state;
 const evidence=valid&&['none','green','orange','red'].includes(braking);
 const dangerous=evidence&&['red','orange'].includes(braking)&&danger.accepted;
 const marginal=evidence&&['none','green'].includes(braking)&&edge.accepted;
 // "Nominal" is the configured, non-edge model domain; no traffic representativeness is inferred.
 const nominal=evidence&&['none','green'].includes(braking)&&!marginal;
 return {model:'dual-braking-exclusive-v2',braking,evidence,nominal,danger:dangerous,edge:marginal,matches:[...(dangerous?['danger']:[]),...(marginal?['edge']:[]),...(nominal?['nominal']:[])]};
}
