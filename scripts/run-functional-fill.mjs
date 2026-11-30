import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {encodeProjectValue} from '../src/domain/atlas-project-codec.js';
import {XOSC_STOP_POLICY} from '../src/domain/scenario-termination-policy.js';
import {validateAutomaticSettings} from '../src/domain/automatic-generalization.js';

const [stage,stateFile,...args]=process.argv.slice(2);
if(!stage||!stateFile)throw Error('Pass prepared inputs and a campaign state file');
const base='http://127.0.0.1:3100',campaignId='functional-fill-20261118',hash=v=>createHash('sha256').update(v).digest('hex'),json=async p=>JSON.parse(await readFile(p,'utf8'));
const ids=args.find(a=>a.startsWith('--ids='))?.slice(6).split(','),submit=args.includes('--submit');
const index=await json(path.join(stage,'index.json')),entries=index.entries.filter(e=>!ids||ids.includes(e.standardCaseId));
const state=await json(stateFile).catch(error=>{if(error.code!=='ENOENT')throw error;return {version:1,campaignId,endpoint:base,jobs:[]};});
if(state.campaignId!==campaignId||state.endpoint!==base)throw Error('Campaign identity mismatch');
const save=async()=>{await mkdir(path.dirname(path.resolve(stateFile)),{recursive:true});await writeFile(stateFile+'.tmp',JSON.stringify(state,null,2));await rename(stateFile+'.tmp',stateFile);};
const request=async(p,body)=>{const r=await fetch(base+p,{method:body===undefined?'GET':'POST',headers:{Origin:base,...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});const v=await r.json();if(!r.ok)throw Error(v.error??String(r.status));return v;};
const status=await request('/api/storage/status');
if(!status.capabilities?.nominalQuantityTarget||!status.capabilities?.automaticParallel)throw Error('Required durable generation capabilities unavailable');
const currentCounts=new Map((await request('/api/storage/template-counts')).groups.map(g=>[g.id,g]));
const versions=(await request('/api/projects')).versions;
for(const entry of entries){
 const folder=path.join(stage,entry.standardCaseId),[xml,map,catalog,plan,route,originalXml]=await Promise.all(['scene.xosc','map.xodr','FunctionalActors.xosc','execution-plan.json','route.json','original-reference.xosc'].map(n=>n.endsWith('.json')?json(path.join(folder,n)):readFile(path.join(folder,n),'utf8')));
 if(entry.id!==plan.templateId||hash(xml)!==plan.sceneSha256||hash(map)!==plan.mapSha256||hash(catalog)!==plan.catalogSha256||hash(originalXml)!==plan.sourceSceneSha256||!plan.originalNativeProof)throw Error('Input provenance mismatch: '+entry.id);
 const identity=hash(xml+'\0'+map+'\0'+catalog+'\0'+JSON.stringify(plan));
 let row=state.jobs.find(j=>j.templateId===entry.id);
 const counts=currentCounts.get(entry.id)??{};
 if(!row&&!plan.additionalTarget&&(counts.nominal??0)>=plan.minimums.nominalCount&&(counts.danger??0)>=plan.minimums.danger&&(counts.edge??0)>=plan.minimums.edge)continue;
 if(row&&row.inputIdentity!==identity)throw Error('Changed inputs require a new campaign state: '+entry.id);
 if(!row){row={templateId:entry.id,caseId:entry.standardCaseId,title:entry.title,inputIdentity:identity,submissionId:randomUUID(),status:'prepared'};state.jobs.push(row);await save();}
 if(!submit||row.jobId)continue;
 const functional={...entry.functional,catalogueVersion:entry.functional.catalogVersion};
 if(!row.version){
  const mapFile=new File([map],'map.xodr',{type:'application/xml',lastModified:0}),template={id:entry.id,title:entry.title,functional};
  const executionSettings={ego:'Ego',mode:'route',fit:false,sourceFormat:'replay',stopPolicy:XOSC_STOP_POLICY,duration:Math.ceil(plan.duration/Math.min(1,plan.generalization.dimensions[0].min*(plan.speedScale??1))+1)};
  const source={xml,name:entry.file,sourceMap:mapFile,catalogs:[{name:'FunctionalActors.xosc',xml:catalog}],parameters:plan.generalization.parameters,libraryTemplate:template,persistenceSettings:executionSettings};
  const graph={schemaVersion:1,editor:{map:{workingFile:mapFile,draftFile:null,catalog:[],roadEnvironments:[],view:null},route:{route,stops:[]},scenario:{version:1,...source,ego:'Ego',mode:'route',fit:false,models:{},generationSource:source,generalization:{version:1,evidenceVersion:0,confirmed:true,entries:[],packets:[]}}},library:{templates:[{id:entry.id,entry:{...entry,executionValidated:false,libraryStatus:'derived-generalization-input',templateType:'source'},xml,map:mapFile,catalogs:source.catalogs,originalReference:{xml:originalXml,sha256:plan.sourceSceneSha256},preview:{}}],contexts:[],assets:[]},generationRequirements:plan};
  const encoded=await encodeProjectValue(graph,async blob=>{const r=await fetch(base+'/api/projects/blob',{method:'POST',headers:{Origin:base},body:blob}),v=await r.json();if(!r.ok)throw Error(v.error);return v;});
  row.version=versions.find(v=>v.provenance?.campaignRequest===row.submissionId)??await request('/api/projects/versions',{name:entry.title,label:'原模板补齐：保留参考动作的参数化输入',state:encoded,provenance:{campaignId,campaignRequest:row.submissionId,caseId:entry.standardCaseId,inputIdentity:identity,originalTemplateId:entry.id,engineeringInput:true,realInterfaceVerified:false}});await save();
 }
 const automatic={policyVersion:3,functional,dimensions:plan.generalization.dimensions,constraints:plan.generalization.constraints??[],targets:{nominal:0,...plan.minimums},coverageBins:4,roundLimit:3,candidateLimit:200,proposalLimit:20000,stagnationLimit:120,minutes:45,complexity:1,rarity:.5,seed:campaignId+'-'+entry.standardCaseId,samplingMethod:'hybrid',representativeWeight:.5,brakingClass:'any',dangerLevel:'any'};
 validateAutomaticSettings(automatic);
 const job=await request('/api/tasks',{type:'automatic',submissionId:row.submissionId,projectId:row.version.projectId,versionId:row.version.versionId,templateId:entry.id,automatic,parallel:4,riskOptions:{...plan.riskOptions,leadMin:.8,leadMax:2.2,leadStep:.1,maxSampleGap:.1,maxChecks:1000000,timeTolerance:.001}});
 row.jobId=job.id;row.status=job.status;await save();console.log(JSON.stringify({submitted:row.caseId,jobId:job.id}));
}
console.log(JSON.stringify({prepared:state.jobs.length,submitted:state.jobs.filter(j=>j.jobId).length}));
