import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {encodeProjectValue} from '../src/domain/atlas-project-codec.js';
import {CAPABILITY_CAMPAIGN_ID} from '../src/domain/functional-capability-campaign.js';

// New capability packages use the existing local-template API and the configured data disk.
// The source checkout and previously admitted templates are not replaced.
const [stage,audit,endpoint='http://127.0.0.1:3100']=process.argv.slice(2);
if(!stage||!audit)throw Error('Pass reviewed stage and audit directories');
const origin=new URL(endpoint);if(!['http:','https:'].includes(origin.protocol)||!['127.0.0.1','localhost','[::1]'].includes(origin.hostname)||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw Error('Use a local Atlas origin');
const base=origin.origin,json=async p=>JSON.parse(await readFile(p,'utf8')),hash=b=>createHash('sha256').update(b).digest('hex');
const request=async(p,body)=>{const r=await fetch(base+p,{method:body===undefined?'GET':'POST',headers:{Origin:base,'Cache-Control':'no-cache',...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});const result=await r.json();if(!r.ok)throw Error(result.error??r.status);return result;};
const index=await json(path.join(stage,'index.json')),schema=await json(path.join(audit,'local-schemas.json')),browser=await json(path.join(audit,'local-browser-report.json')),visual=await json(path.join(audit,'contact-review.json'));
if(!schema.passed||schema.documents!==index.entries.length*3||!browser.passed||browser.cases.length!==index.entries.length||!visual.passed||visual.ids.length!==index.entries.length)throw Error('Incomplete input acceptance');
const status=await request('/api/storage/status');if(status.restartRequired||!status.enabled)throw Error('Local database unavailable or storage migration pending');
const records=[];
for(const entry of index.entries){
 const id=entry.standardCaseId;if(!/^FC-\d{3}-\d{3}$/.test(id)||entry.capabilityCampaign?.id!==CAPABILITY_CAMPAIGN_ID)throw Error('Invalid capability identity');
 const dir=path.join(stage,id),proof=await json(path.join(dir,'native-validation.json')),review=await json(path.join(dir,'visual-review.json')),plan=await json(path.join(dir,'execution-plan.json'));
 if(!proof.passed||!proof.checks.every(c=>c.pass)||proof.repetitions?.length!==3||new Set(proof.repetitions.map(r=>r.trajectorySha256)).size!==1||!review.passed||review.moments.length!==4||review.replaySha256!==proof.replaySha256||!visual.ids.includes(id)||plan.capabilityContract.id!==id||!browser.cases.some(c=>c.id===id&&c.replaySha256===proof.replaySha256))throw Error('Missing native or replay evidence: '+id);
 const files={};for(const [name,key]of [['scene.xosc','sceneSha256'],['map.xodr','mapSha256'],['FunctionalActors.xosc','catalogSha256'],['execution-plan.json','planSha256']]){const bytes=await readFile(path.join(dir,name));files[name]=bytes.toString('utf8');const digest=hash(bytes);if(digest!==proof.evidenceInputs[key]||name!=='execution-plan.json'&&!schema.items.some(s=>s.id===id&&s.file===name&&s.passed&&s.sha256===digest))throw Error('Stale input: '+id+'/'+name);}
 if(plan.pendingConditions?.length)throw Error('Unresolved capability conditions: '+id);
 const original=plan.originalReference?await readFile(path.join(dir,'original-reference.xosc'),'utf8'):undefined;if(original&&hash(original)!==plan.originalReference.sha256)throw Error('Changed original reference: '+id);
 const localId='local-functional-capabilities-'+id.toLowerCase(),preview=await json(path.join(dir,'preview.json')),mapPreview=await json(path.join(dir,'map-preview.json')),replay=JSON.parse(gunzipSync(await readFile(path.join(dir,'replay.bin'))));
 if(hash(JSON.stringify(replay))!==proof.replaySha256||review.sceneSha256!==proof.evidenceInputs.sceneSha256||review.mapSha256!==proof.evidenceInputs.mapSha256)throw Error('Stale replay: '+id);
 entry.id=localId;entry.automaticPreset={dimensions:plan.generalization?.dimensions??[],labels:plan.generalization?.labels??{},parameters:plan.generalization?.parameters??{},riskOptions:plan.riskOptions??{},sourceDuration:plan.duration};Object.assign(entry,{local:true,templateType:'source',importable:true,executionValidated:true,capabilityInputStatus:'engineering-input-validated',coverageStatus:'partial-capability-coverage',libraryStatus:'reference-input-validated',validationScope:'engineering-input-and-reference-motion',validation:'工程输入与参考轨迹已校验；三类具体场景数量单独统计，真实接口和被测系统未验证'});
 // Local previews carry their own verified geometry and replay rather than stale static URLs.
 delete entry.mapPreview;delete entry.preview;delete entry.referenceReplay;
 const record={id:localId,created:new Date().toISOString(),entry,xml:files['scene.xosc'],...(original?{originalReference:{xml:original,sha256:plan.originalReference.sha256}}:{}),map:new File([files['map.xodr']],'map.xodr',{type:'application/xml',lastModified:0}),catalogs:[{name:'FunctionalActors.xosc',xml:files['FunctionalActors.xosc']}],preview:{...preview,shapes:mapPreview.shapes,signals:mapPreview.signals},run:replay,validationEvidence:{native:proof,visual:review,plan,scope:'engineering-input-and-reference-motion',realInterfaceVerified:false}};
 const encoded=await encodeProjectValue(record,async blob=>{const r=await fetch(base+'/api/projects/blob',{method:'POST',headers:{Origin:base},body:blob});const ref=await r.json();if(!r.ok)throw Error(ref.error);return ref;});
 const stamp=hash(JSON.stringify({...encoded,created:undefined})),existing=await request('/api/storage/record?bucket=templates&id='+encodeURIComponent(localId));
 if(existing&&existing.stamp!==stamp)throw Error('Preserve existing local template; reviewed revision required: '+localId);
 records.push({bucket:'templates',id:localId,value:encoded,stamp});
 const route=await json(path.join(dir,'route.json')),contextId='capability-source-context-'+id.toLowerCase(),context={id:contextId,createdAt:record.created,template:{id:localId,title:entry.title,functional:entry.functional},sourceXml:record.xml,sourceMap:record.map,targetMap:record.map,catalogs:record.catalogs,parameters:{},route,executionSettings:{ego:'Ego',mode:'route',fit:false,sourceFormat:'replay',stopPolicy:'xosc-first-v1',duration:plan.duration},provenance:{scope:'validated-reference-input',concreteScenario:false,sceneSha256:proof.evidenceInputs.sceneSha256,mapSha256:proof.evidenceInputs.mapSha256}};
 const contextEncoded=await encodeProjectValue(context,async blob=>{const r=await fetch(base+'/api/projects/blob',{method:'POST',headers:{Origin:base},body:blob});const ref=await r.json();if(!r.ok)throw Error(ref.error);return ref;}),contextStamp=hash(JSON.stringify({...contextEncoded,createdAt:undefined})),priorContext=await request('/api/storage/record?bucket=contexts&id='+encodeURIComponent(contextId));if(priorContext&&priorContext.stamp!==contextStamp)throw Error('Preserve existing source environment: '+id);records.push({bucket:'contexts',id:contextId,value:contextEncoded,stamp:contextStamp});
}
const committed={records:[]};for(let offset=0;offset<records.length;offset+=50){const result=await request('/api/storage/commit',{records:records.slice(offset,offset+50)});committed.records.push(...result.records);}
await writeFile(path.join(stage,'index.json'),JSON.stringify(index,null,2));
await writeFile(path.join(audit,'database-publication.json'),JSON.stringify({published:index.entries.length,storedRecords:records.length,directory:status.directory,records:committed.records,scope:'engineering-input-only'},null,2));
console.log(JSON.stringify({published:index.entries.length,storedRecords:records.length,directory:status.directory}));
