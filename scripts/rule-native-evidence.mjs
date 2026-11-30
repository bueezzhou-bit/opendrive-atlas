import {createHash} from 'node:crypto';
export const ruleDigest=value=>createHash('sha256').update(value).digest('hex');
export const nativeRuleDigest=run=>ruleDigest(JSON.stringify({frames:run.frames,entities:run.entities,ended:run.ended,duration:run.duration,executionEvidence:run.executionEvidence,ruleObservationModel:run.ruleObservationModel,sourceSignals:run.sourceSignals,source:run.source,signalProgram:run.signalProgram}));
export function assertRuleEvidence({scene,map,planBytes,run,validation}){
 const expected={sceneSha256:ruleDigest(scene),mapSha256:ruleDigest(map),planSha256:ruleDigest(planBytes)};
 if(!validation.passed||!run.ended||JSON.stringify(validation.evidenceInputs)!==JSON.stringify(expected)||JSON.stringify(run.validatedInputs)!==JSON.stringify(expected)||validation.nativeEvidenceSha256!==nativeRuleDigest(run))throw Error('Stale or unbound native execution evidence');
}
