import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {encodeProjectValue} from '../src/domain/atlas-project-codec.js';
import {CAPABILITY_CAMPAIGN_ID,CAPABILITY_MINIMUMS} from '../src/domain/functional-capability-campaign.js';
import {XOSC_STOP_POLICY} from '../src/domain/scenario-termination-policy.js';
import {validateAutomaticSettings} from '../src/domain/automatic-generalization.js';

const hash=value=>createHash('sha256').update(value).digest('hex');
const jsonFile=async file=>JSON.parse(await readFile(file,'utf8'));

/** Submit reviewed inputs through the same local APIs as the editor. A saved request ID prevents duplicate jobs. */
export async function runCapabilityCampaign({stage,stateFile,endpoint='http://127.0.0.1:3100',submit=false,watch=false,ids=[]}){
 const url=new URL(endpoint);if(!['http:','https:'].includes(url.protocol)||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('A local Atlas origin is required');
 const base=url.origin,index=await jsonFile(path.join(stage,'index.json'));
 const entries=index.entries.filter(e=>e.trafficInterference&&(!ids.length||ids.includes(e.standardCaseId)));
 if(!entries.length)throw Error('No reviewed traffic templates selected');
 const state=await jsonFile(stateFile).catch(error=>{if(error.code!=='ENOENT')throw error;return {version:1,campaignId:CAPABILITY_CAMPAIGN_ID,endpoint:base,jobs:[]};});
 if(state.endpoint!==base||state.campaignId!==CAPABILITY_CAMPAIGN_ID)throw Error('Campaign state belongs to another endpoint or scope');
 const save=async()=>{await mkdir(path.dirname(path.resolve(stateFile)),{recursive:true});const temporary=stateFile+'.tmp';await writeFile(temporary,JSON.stringify(state,null,2));const {rename}=await import('node:fs/promises');await rename(temporary,stateFile);};
 const request=async(p,body)=>{const response=await fetch(base+p,{method:body===undefined?'GET':'POST',headers:{Origin:base,'Cache-Control':'no-cache',...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});const value=await response.json();if(!response.ok)throw Error(value.error??response.status);return value;};
 const status=await request('/api/storage/status');if(!status.capabilities?.nominalQuantityTarget)throw Error('Restart the saved backend to enable minimum nominal quantities');
 const versions=(await request('/api/projects')).versions;
 for(const entry of entries){
  if(!/^FC-\d{3}-\d{3}$/.test(entry.standardCaseId))throw Error('Invalid capability package identifier');
  const folder=path.join(stage,entry.standardCaseId),[xml,map,catalog,plan,route,native,visual]=await Promise.all(['scene.xosc','map.xodr','FunctionalActors.xosc','execution-plan.json','route.json','native-validation.json','visual-review.json'].map(async name=>name.endsWith('.json')?jsonFile(path.join(folder,name)):readFile(path.join(folder,name),'utf8')));
  if(entry.capabilityCampaign?.id!==CAPABILITY_CAMPAIGN_ID||!native.passed||!visual.passed||native.evidenceInputs.sceneSha256!==hash(xml)||native.evidenceInputs.mapSha256!==hash(map)||native.evidenceInputs.catalogSha256!==hash(catalog)||native.evidenceInputs.planSha256!==hash(JSON.stringify(plan,null,2))||visual.sceneSha256!==native.evidenceInputs.sceneSha256||visual.replaySha256!==native.replaySha256)throw Error('Unverified or stale template: '+entry.standardCaseId);
  if(!Array.isArray(route.segments)||!route.segments.length||!Array.isArray(route.waypoints)||route.waypoints.length<2||!Array.isArray(route.dense)||route.distance<(plan.sourceRecipe?.lowSpeedModel?1:1000))throw Error('Complete executable route is required');
  const identity=hash(xml+'\0'+map+'\0'+catalog+'\0'+JSON.stringify(plan.generalization));
  let row=state.jobs.find(j=>j.templateId===entry.id);if(row&&row.inputIdentity!==identity)throw Error('Changed inputs require a new campaign state: '+entry.standardCaseId);
  if(!row){row={caseId:entry.standardCaseId,templateId:entry.id,title:entry.title,inputIdentity:identity,submissionId:randomUUID(),status:'reviewed'};state.jobs.push(row);await save();}
  if(!submit||row.jobId)continue;
  if(!row.version){
   const mapFile=new File([map],'map.xodr',{type:'application/xml',lastModified:0}),functional={...entry.functional,catalogueVersion:entry.functional.catalogVersion},template={id:entry.id,title:entry.title,functional};
   const executionSettings={ego:'Ego',mode:'route',fit:false,sourceFormat:'replay',stopPolicy:XOSC_STOP_POLICY,duration:plan.duration??40};
   const source={xml,name:entry.file,sourceMap:mapFile,catalogs:[{name:'FunctionalActors.xosc',xml:catalog}],parameters:plan.generalization.parameters??{},libraryTemplate:template,persistenceSettings:executionSettings};
   const originalReference=plan.originalReference?{xml:await readFile(path.join(folder,'original-reference.xosc'),'utf8'),sha256:plan.originalReference.sha256}:undefined;
   const graph={schemaVersion:1,editor:{map:{workingFile:mapFile,draftFile:null,catalog:[],roadEnvironments:[],view:null},route:{route,stops:[]},scenario:{version:1,xml,name:entry.file,sourceMap:mapFile,catalogs:source.catalogs,parameters:source.parameters,models:{},ego:'Ego',mode:'route',fit:false,libraryTemplate:template,generationSource:source,generalization:{version:1,evidenceVersion:0,confirmed:true,entries:[],packets:[]}}},library:{templates:[{id:entry.id,entry:{...entry,importable:true,executionValidated:true,libraryStatus:'reference-input-validated',local:true,templateType:'source'},xml,...(originalReference?{originalReference}:{}),map:mapFile,catalogs:source.catalogs,preview:{}}],contexts:[],assets:[]}};
   const encoded=await encodeProjectValue(graph,async blob=>{const r=await fetch(base+'/api/projects/blob',{method:'POST',headers:{Origin:base},body:blob}),v=await r.json();if(!r.ok)throw Error(v.error);return v;});
   row.version=versions.find(v=>v.provenance?.campaignRequest===row.submissionId)??await request('/api/projects/versions',{name:entry.title,label:'功能输入＋典型交通干扰：自动泛化输入快照',state:encoded,provenance:{campaignId:CAPABILITY_CAMPAIGN_ID,campaignRequest:row.submissionId,caseId:entry.standardCaseId,inputIdentity:identity,engineeringInput:true,realInterfaceVerified:false}});await save();
  }
  const automatic={policyVersion:3,functional:{...entry.functional,catalogueVersion:entry.functional.catalogVersion},dimensions:plan.generalization.dimensions,constraints:[],targets:{nominal:0,...CAPABILITY_MINIMUMS},coverageBins:4,roundLimit:3,candidateLimit:160,proposalLimit:10000,stagnationLimit:100,minutes:30,complexity:1,rarity:.5,seed:'capability-traffic-v2-'+entry.standardCaseId,samplingMethod:'hybrid',representativeWeight:.5,brakingClass:'any',dangerLevel:'any'};
  validateAutomaticSettings(automatic);
  const job=await request('/api/tasks',{type:'automatic',submissionId:row.submissionId,projectId:row.version.projectId,versionId:row.version.versionId,templateId:entry.id,automatic,parallel:Math.min(4,status.capabilities.automaticParallel?4:1),riskOptions:{deceleration:6,reactionTime:.2,comparisonDeceleration:3,comparisonModel:'dual-braking-v1',baselineModel:'unbraked-route-v1',leadMin:.8,leadMax:2.2,leadStep:.1,maxSampleGap:.1,maxChecks:1000000,timeTolerance:.001,...plan.riskOptions}});
  row.jobId=job.id;row.status=job.status;await save();console.log(JSON.stringify({submitted:row.caseId,jobId:job.id}));
 }
 if(watch&&submit){
  let previous='';
  while(true){const all=(await request('/api/tasks')).jobs;for(const row of state.jobs){if(!row.jobId)continue;const j=all.find(j=>j.id===row.jobId);if(!j)throw Error('Submitted task disappeared: '+row.jobId);Object.assign(row,{status:j.status,progress:j.progress,counts:j.counts,stopReason:j.stopReason,error:j.error,resultVersionId:j.resultVersionId});}
   state.updatedAt=new Date().toISOString();await save();const progress={total:state.jobs.length,reached:state.jobs.filter(j=>j.progress?.reached).length,running:state.jobs.filter(j=>j.status==='running').map(j=>({caseId:j.caseId,counts:j.counts,nominal:j.progress?.nominal,danger:j.progress?.danger,edge:j.progress?.edge})),queued:state.jobs.filter(j=>j.status==='queued').length,needsReview:state.jobs.filter(j=>['failed','paused','interrupted','cancelled'].includes(j.status)||j.status==='completed'&&!j.progress?.reached).map(j=>({caseId:j.caseId,status:j.status,missing:j.progress?.missing,reason:j.stopReason,error:j.error}))};
   const text=JSON.stringify(progress);if(text!==previous){console.log(text);previous=text;}
   if(!state.jobs.some(j=>['queued','running','pausing'].includes(j.status)))break;
   await new Promise(r=>setTimeout(r,5000));
  }
 }
 return state;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [stage,stateFile]=process.argv.slice(2);if(!stage||!stateFile)throw Error('Pass reviewed stage and campaign state file');
 await runCapabilityCampaign({stage,stateFile,submit:process.argv.includes('--submit'),watch:process.argv.includes('--watch'),endpoint:process.argv.find(a=>a.startsWith('--endpoint='))?.slice(11)??'http://127.0.0.1:3100',ids:process.argv.find(a=>a.startsWith('--ids='))?.slice(6).split(',')??[]});
}
