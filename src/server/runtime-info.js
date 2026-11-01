import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';

const sourceFiles=['package.json','src/server.js','src/server/scenario-service.js','src/domain/xml-lite.js','src/domain/viewer-map.js','src/domain/scenario-risk.js','src/web/viewer-scenario-capacity.js'];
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
