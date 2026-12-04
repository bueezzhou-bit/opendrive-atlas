import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';

const sourceFiles=['src/server/scenario-quality-api.js','src/domain/scenario-quality-review.js','src/domain/parking-quality-review.js','src/domain/scenario-vehicle-kinematics.js','src/domain/scenario-generalization-admission.js','src/domain/scenario-reference-classification.js','src/domain/scenario-library-overview.js','src/domain/scenario-run-cache.js','src/domain/scenario-low-speed-risk.js','src/domain/scenario-export.js','src/domain/scenario-replay-inputs.js','src/domain/functional-catalogues.js','src/domain/data/functional-framework.json','scripts/scenario-runtime/run-scenario.py','src/domain/scenario-rule-observations.js','src/domain/scenario-signals.js','src/domain/scenario-signal-binding.js','src/domain/scenario-signal-timing.js','src/domain/traffic-lights.js','package.json','scripts/start-atlas.mjs','src/server/runtime-restart.js','src/server.js','src/server/runtime-info.js','src/server/scenario-service.js','src/server/scene-archive-convert.js','src/server/scenario-origin.js','src/server/scenario-log.js','src/domain/scenario-import.js','src/domain/scenario-map-validation.js','src/server/scenario-map-compatibility.js','src/domain/scenario-trajectory-validation.js','src/domain/scenario-action-edit.js','src/domain/scenario-generalization.js','src/server/atlas-project-api.js','src/server/atlas-delivery-service.js','src/server/atlas-project-store.js','src/server/atlas-project-zip.js','src/server/atlas-database.js','src/server/atlas-count-index.js','src/server/atlas-functional-index.js','src/server/storage-adapter.js','src/server/storage-directory-picker.js','src/server/storage-location.js','src/server/storage-migration.js','src/server/atlas-task-service.js','src/server/atlas-task-worker.js','src/server/atlas-automatic-task.js','src/domain/atlas-project-codec.js','src/domain/automatic-generalization.js','src/domain/automatic-sampling.js','src/domain/automatic-lhs.js','src/domain/scenario-risk-baseline.js','src/domain/scenario-archive-recovery.js','src/domain/xml-lite.js','src/domain/viewer-map.js','src/domain/scenario-risk.js','src/web/viewer-scenario-capacity.js'];
export async function sourceFingerprint(root,files=sourceFiles){
 const hash=createHash('sha256');
 for(const file of files){hash.update(file);hash.update('\0');hash.update(await readFile(path.join(root,file)));hash.update('\0');}
 return hash.digest('hex').slice(0,20);
}

/** A running process keeps its startup identity even when files on disk change. */
export function createRuntimeInfo({root,files=sourceFiles,startedAt=new Date().toISOString(),processId=process.pid,platform=process.platform,nodeVersion=process.versions.node}={}){
 const startup=sourceFingerprint(root,files).then(value=>({value}),error=>({error}));
 return async()=>{
  const boot=await startup;if(boot.error)throw boot.error;
  const buildId=boot.value,sourceBuildId=await sourceFingerprint(root,files);
  return {protocolVersion:1,buildId,sourceBuildId,restartRequired:buildId!==sourceBuildId,startedAt,processId,projectDirectory:root,nodeVersion,platform,engineVersion:'esmini 3.9.0'};
 };
}
