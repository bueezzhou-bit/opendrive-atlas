import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readdir,readFile,writeFile,rename,stat} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {Readable} from 'node:stream';
import {finished,pipeline} from 'node:stream/promises';
import {gunzipSync} from 'node:zlib';
import {buildScenarioPackage,scenarioZip} from '../domain/scenario-package.js';
import {resolveScenarioDependencies} from '../domain/scenario-dependencies.js';
import {createSceneTags} from '../domain/scenario-labels.js';
import {archiveQualityInput,reviewQualityInput} from './scenario-quality-api.js';
import {qualityVersions} from '../domain/scenario-quality-review.js';
import {streamStoredZip} from './atlas-project-zip.js';

const idPattern=/^[a-f0-9-]{36}$/;
const digest=value=>createHash('sha256').update(value).digest('hex');
const json=async file=>JSON.parse(await readFile(file,'utf8'));
async function atomic(file,value){const temporary=file+'.partial';await writeFile(temporary,JSON.stringify(value));await rename(temporary,file);}
async function fileDigest(file){const hash=createHash('sha256');for await(const b of createReadStream(file))hash.update(b);return hash.digest('hex');}
const kinds=new Set(['nominal','danger','edge']);
const usable=row=>kinds.has(row.kind)&&row.status==='adapted'&&!row.deletedAt&&!row.isSource&&!row.sourceStale&&row.adaptationStatus!=='stale'&&row.recovery?.motionReview?.passed!==false&&row.recovery?.qualified!==false;

export function deliveryDiff(cases,baseline=[]){
 const old=new Map(baseline.map(item=>[item.id,item]));
 const incoming=new Set(cases.map(item=>item.id));
 const items=cases.map(item=>{
  const previous=old.get(item.id),replaced=item.replaces?.filter(id=>old.has(id)&&!incoming.has(id))??[];
  const same=previous&&previous.version===item.version&&previous.contextVersion===item.contextVersion;
  return {...item,change:replaced.length||previous&&!same?'replaced':same?'retained':'added',replaces:replaced};
 });
 const replaced=new Set(items.flatMap(item=>item.replaces));
 return {items,removed:baseline.filter(item=>!incoming.has(item.id)&&!replaced.has(item.id))};
}

export function createDeliveryService(store){
 const root=path.join(store.root,'deliveries'),resuming=new Set();let closing=false,running=null,activeId=null;
 const evidenceCache=new Map();
 const directory=id=>{if(!idPattern.test(id??''))throw Error('交付版本标识无效');return path.join(root,id);};
 const status=id=>json(path.join(directory(id),'status.json'));
 const resumable=job=>['failed','interrupted'].includes(job.state)||job.state==='running'&&job.id!==activeId;
 async function list(){await mkdir(root,{recursive:true});const jobs=[];for(const id of (await readdir(root)).filter(name=>idPattern.test(name))){const job=await status(id).catch(()=>null);if(job)jobs.push(job);}return jobs.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));}
 const publicJob=job=>({...job,state:job.state==='running'&&job.id!==activeId?'interrupted':job.state,canResume:resumable(job)});
 async function details(id){
  const job=publicJob(await status(id));
  if(job.baselineOnly||job.templateIds)return job;
  const selection=await json(path.join(directory(id),'selection.json')).catch(()=>null);
  return selection?{...job,inputToken:selection.token,templateIds:selection.templateIds,acceptance:selection.acceptance}:job;
 }
 async function plan(input){
  if(!Array.isArray(input.templateIds)||!input.templateIds.length||input.templateIds.length>2000||input.templateIds.some(id=>typeof id!=='string'||!id||id.length>512))throw Error('请选择有效的模板范围');
  if(input.blockFailed!==undefined&&typeof input.blockFailed!=='boolean')throw Error('交付验收策略无效');
  const blockFailed=input.blockFailed===true,ids=new Set(input.templateIds),baseId=input.baselineId||null;
  if(baseId&&(await status(baseId)).state!=='completed')throw Error('基线交付尚未完成');
  const baseline=baseId?(await json(path.join(directory(baseId),'manifest.json'))).items.filter(item=>ids.has(item.templateId)):[];
  const overview=store.database.overview({includeAssets:true}),records=overview.records??[];
  const deleted=records.find(r=>r.bucket==='settings'&&r.id==='deletedTemplates')?.value??{};
  if([...ids].some(id=>Object.hasOwn(deleted,id)))throw Error('模板已删除，请重新选择交付范围');
  const assets=records.filter(r=>r.bucket==='assets'&&ids.has(r.value.templateId));
  const contexts=new Map(), cases=[],superseded=new Map();
  for(const r of assets){
   for(const next of (r.value.recovery?.motionReview??(r.value.kind==='quarantined'?store.database.getRecord('assets',r.id)?.value.entry?.motionReview:null))?.replacementIds??[]){const prior=superseded.get(next)??[];prior.push(r.id);superseded.set(next,prior);}
  }
  for(const r of assets){
   if(!usable(r.value))continue;
   const asset=store.database.getRecord('assets',r.id);if(asset?.version!==r.version)throw Error('归档正在更新，请重新预览');
   const {contextId}=asset.value;
   if(!contextId)continue;
   if(!contexts.has(contextId))contexts.set(contextId,store.database.getRecord('contexts',contextId));
   const context=contexts.get(contextId),contextVersion=context?.version;if(!contextVersion||context.deleted)continue;
   const evidenceKey=JSON.stringify([r.id,r.version,contextId,contextVersion,qualityVersions]);
   let evidence=evidenceCache.get(evidenceKey);
   if(!evidence){
    try{
     const [decodedAsset,decodedContext]=await Promise.all([store.decode(asset.value),store.decode(context.value)]);
     evidence=await reviewQualityInput(await archiveQualityInput({...decodedAsset,id:r.id},decodedContext));
     evidenceCache.set(evidenceKey,evidence);
     if(evidenceCache.size>24000)evidenceCache.delete(evidenceCache.keys().next().value);
    }catch{
     evidence={id:r.id,status:'insufficient',rules:qualityVersions,checks:[{code:'review-input',status:'insufficient',message:'复核输入缺失、超出读取预算或无法解码。'}]};
    }
   }
   cases.push({id:r.id,version:r.version,archiveVersion:r.value.archiveVersion??null,contextId,contextVersion,templateId:r.value.templateId,templateTitle:r.value.templateTitle??r.value.templateId,title:r.value.label,kind:r.value.kind,replaces:superseded.get(r.id)??[],evidence});
  }
  const delta=deliveryDiff(cases,baseline),counts={added:0,replaced:0,retained:0,removed:delta.removed.length};
  for(const item of delta.items)counts[item.change]++;
  const acceptance={passed:0,failed:0,insufficient:0};
  for(const item of delta.items)acceptance[item.evidence.status]++;
  const selection={blockFailed,acceptance,templateIds:[...ids].sort(),baselineId:baseId,...delta,counts,excluded:assets.length-cases.length};
  return {...selection,token:digest(JSON.stringify(selection))};
 }
 async function registerBaseline(input){
  if(!Array.isArray(input.items)||!input.items.length||input.items.length>40000)throw Error('清单需包含具体场景记录');
  const seen=new Set(),fields=['id','templateId','templateTitle','title','version','contextVersion','archiveVersion'];
  const items=input.items.map(row=>{
   if(!row||typeof row.id!=='string'||!row.id||typeof row.templateId!=='string'||!row.templateId||seen.has(row.id))throw Error('基线清单有缺失或重复的归档标识');
   seen.add(row.id);const result={};for(const key of fields){const v=row[key];if(typeof v==='string'&&v.length<=1024)result[key]=v;}return result;
  });
  const id=randomUUID(),dir=directory(id);await mkdir(dir,{recursive:true});
  const job={id,createdAt:new Date().toISOString(),state:'completed',baselineOnly:true,total:items.length,completed:items.length};
  await atomic(path.join(dir,'manifest.json'),{format:'atlas-delivery-baseline-v1',id,items});
  await atomic(path.join(dir,'status.json'),job);return job;
 }
 async function create(input){
  const selection=await plan(input);if(selection.token!==input.token)throw Object.assign(Error('场景范围已有更新，请重新预览'),{statusCode:409});
  if(selection.blockFailed&&selection.acceptance.failed)throw Object.assign(Error('验收存在失败项，当前策略禁止交付'),{statusCode:409});
  if(!selection.items.length)throw Error('选择范围没有可交付场景');
  const id=randomUUID(),dir=directory(id);await mkdir(path.join(dir,'inputs'),{recursive:true});
  const savedContexts=new Set();
  for(const [i,item] of selection.items.entries()){
   const asset=store.database.getRecord('assets',item.id);
   if(asset?.version!==item.version)throw Error('归档已更新，请重新预览');
   const contextKey=digest(item.contextId+'\0'+item.contextVersion);
   if(!savedContexts.has(contextKey)){
    const context=store.database.getRecord('contexts',item.contextId);if(context?.version!==item.contextVersion)throw Error('场景上下文已更新，请重新预览');
    await atomic(path.join(dir,'inputs',contextKey+'.json'),context.value);savedContexts.add(contextKey);
   }
   item.contextKey=contextKey;
   item.packagePath='cases/'+digest(item.templateId).slice(0,16)+'/'+item.kind+'/'+(i+1)+'.zip';
   await atomic(path.join(dir,'inputs',i+'.json'),asset.value);
  }
  await atomic(path.join(dir,'selection.json'),selection);
  const job={id,createdAt:new Date().toISOString(),state:'queued',phase:'prepare',completed:0,total:selection.items.length,counts:selection.counts,baselineId:selection.baselineId,inputToken:selection.token,templateIds:selection.templateIds,acceptance:selection.acceptance};
  await atomic(path.join(dir,'status.json'),job);pump();return job;
 }
 async function execute(job){
  const dir=directory(job.id),items=[];
  const save=()=>{job.updatedAt=new Date().toISOString();return atomic(path.join(dir,'status.json'),job);};
  try{
   job.state='running';job.phase='prepare';delete job.error;await save();
   const selection=await json(path.join(dir,'selection.json'));
   job.phase='package';
   for(const [i,item] of selection.items.entries()){
    if(closing){job.state='interrupted';await save();return;}
    const file=path.join(dir,i+'.zip'),checkpoint=path.join(dir,i+'.json');
    let details=await json(checkpoint).catch(()=>null);
    if(!details||details.version!==item.version||details.contextVersion!==item.contextVersion||details.evidenceSha256!==evidenceDigest(item)||await fileDigest(file).catch(()=>null)!==details.packageSha256){
     details=await buildCase(store,dir,i,item,file);
     await atomic(checkpoint,details);
    }
    items.push({...item,...details});job.completed=items.length;await save();
   }
   if(closing){job.state='interrupted';await save();return;}
   job.phase='assemble';await save();
   const manifest={format:'atlas-delivery-v1',id:job.id,createdAt:job.createdAt,baselineId:selection.baselineId,scope:selection.templateIds,counts:selection.counts,excluded:selection.excluded,removed:selection.removed,...(selection.acceptance?{acceptance:selection.acceptance,blockFailed:selection.blockFailed}:{}),items};
   await atomic(path.join(dir,'manifest.json'),manifest);
   const output=createWriteStream(path.join(dir,'delivery.zip.partial'));
   const completed=finished(output);completed.catch(()=>{});
   try{
    const interruptible=async function*(stream){for await(const chunk of stream){if(closing)throw Error('交付任务已中断');yield chunk;}};
    const csv=engineerList(items);
    await streamStoredZip([{name:'manifest.json',stream:()=>interruptible(createReadStream(path.join(dir,'manifest.json')))},{name:'engineer-list.csv',stream:()=>Readable.from([Buffer.from(csv)])},...(selection.acceptance?[{name:'acceptance-evidence.json',stream:()=>Readable.from([Buffer.from(JSON.stringify(items.map(item=>({id:item.id,packagePath:item.packagePath,sha256:item.evidenceSha256,...item.evidence}))))])}]:[]),...items.map((item,i)=>({name:item.packagePath,stream:()=>interruptible(createReadStream(path.join(dir,i+'.zip')))}))],output);
    await completed;
   }catch(error){output.destroy();await completed.catch(()=>{});throw error;}
   await rename(path.join(dir,'delivery.zip.partial'),path.join(dir,'delivery.zip'));
   job.sha256=await fileDigest(path.join(dir,'delivery.zip'));job.state='completed';job.phase='completed';await save();
  }catch(error){job.state=closing?'interrupted':'failed';if(!closing)job.error=error.message;await save();}
 }
 function pump(){if(closing||running)return;running=(async()=>{const jobs=await list();for(const job of jobs.reverse())if(!closing&&job.state==='queued'){activeId=job.id;try{await execute(job);}finally{activeId=null;}}})().catch(console.error).finally(()=>{running=null;if(!closing)list().then(jobs=>{if(jobs.some(j=>j.state==='queued'))pump();}).catch(console.error);});}
 async function resume(id){
  if(resuming.has(id))throw Error('正在提交交付续作');
  resuming.add(id);
  try{
   const job=await status(id);
   if(job.id===activeId)throw Error('交付任务正在运行');
   if(job.state!=='queued'&&!resumable(job))throw Error('已完成交付版本不可覆盖');
   if(job.state!=='queued'){job.state='queued';job.updatedAt=new Date().toISOString();await atomic(path.join(directory(id),'status.json'),job);}
   pump();return publicJob(job);
  }finally{resuming.delete(id);}
 }
 return {list:async()=>{const jobs=(await list()).map(publicJob);if(jobs.some(job=>job.state==='queued'))pump();return jobs;},plan,create,resume,status,details,registerBaseline,download:id=>path.join(directory(id),'delivery.zip'),async close(){closing=true;await running;}};
}

const evidenceText=item=>item.evidence?JSON.stringify(item.evidence):null;
const evidenceDigest=item=>item.evidence?digest(evidenceText(item)):undefined;

async function buildCase(store,dir,i,item,file){
 const asset=await store.decode(await json(path.join(dir,'inputs',i+'.json'))),context=await store.decode(await json(path.join(dir,'inputs',item.contextKey+'.json')));
 const source=asset.entry, map=context.targetMap??context.sourceMap;
 if(!source?.adaptedXml||!map)throw Error(`${item.id} 缺少归档回放或地图`);
 const catalogs=(context.catalogs??[]).map(c=>typeof c==='string'?{xml:c}:c);
 let run=null;
 if(asset.packet?.blob instanceof Blob){
  const bytes=Buffer.from(await asset.packet.blob.arrayBuffer());
  if(bytes[0]===0x1f&&bytes[1]===0x8b){
   try{run=JSON.parse(gunzipSync(bytes,{maxOutputLength:128*1024*1024}));}
   catch(error){if(!item.evidence)throw error;}
  }
 }
 const sceneTags=await createSceneTags({id:item.id,templateId:item.templateId,title:item.title,kind:item.kind,sourceStamp:item.archiveVersion,xml:source.xml,mapXml:await map.text(),run,functional:asset.functional??source.functional,parameters:source.parameters,classificationContext:source.classificationContext});
 const files=await buildScenarioPackage({xml:source.adaptedXml,name:item.title,sourceMap:map,originalSourceMap:context.sourceMap,catalogs,originalParameters:source.parameters,sceneTags,tagContext:{id:item.id,templateId:item.templateId,title:item.title,kind:item.kind,functional:asset.functional??source.functional,sourceXml:source.xml,assessmentEntry:source},returnFiles:true});
 const byName=new Map(files.map(f=>[f.path,f.content])),tags=JSON.parse(byName.get('scenario-tags.json')),assessment=JSON.parse(byName.get('scenario-assessment.json'));
 if(tags.scenario.id!==item.id||tags.scenario.template_id!==item.templateId||tags.scenario.kind!==item.kind||JSON.stringify(tags.assessment)!==JSON.stringify(assessment))throw Error(`${item.id} 标签和评估身份不一致`);
 for(const ref of tags.resources.package_files)if(!byName.has(ref.path)||digest(byName.get(ref.path))!==ref.sha256)throw Error(`${item.id} 资源摘要不一致：${ref.path}`);
 for(const name of ['scenario.xosc','source/scenario.xosc'].filter(name=>byName.has(name))){
  const prefix=name.startsWith('source/')?'source/':'';
  const entries=files.filter(f=>f.path.startsWith(prefix)&&!(prefix===''&&f.path.startsWith('source/'))).map(f=>({path:'delivery/'+f.path,getFile:async()=>new File([f.content],f.path.split('/').at(-1))}));
  const deps=await resolveScenarioDependencies(byName.get(name),'scenario.xosc',entries);
  if(!deps.map||deps.missing.length)throw Error(`${item.id} ${name} 依赖无效：${[deps.mapWarning,...deps.missing].join('、')}`);
 }
 if(item.evidence)files.push({path:'scenario-acceptance.json',content:evidenceText(item)});
 const zip=await scenarioZip(files),partial=file+'.partial';await pipeline(Readable.fromWeb(zip.stream()),createWriteStream(partial));await rename(partial,file);
 const traits=assessment.evaluation.traits;
 return {version:item.version,contextVersion:item.contextVersion,evidenceSha256:evidenceDigest(item),packageSha256:await fileDigest(file),tagSha256:digest(byName.get('scenario-tags.json')),assessmentSha256:digest(byName.get('scenario-assessment.json')),keyTags:tags.key_tags_zh,representativeness:traits.representativeness.score,danger:traits.danger.score,edge:traits.edge.score,recommendation:assessment.allocation.recommendation};
}

function engineerList(items){
 const cell=value=>{let s=String(value??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 const withEvidence=items.some(item=>item.evidence);
 const rows=[['模板','场景名称','归档 ID','类别','版本变更','关键标签','代表性','危险性','边缘性','测试建议','场景包','标签 SHA256','评估 SHA256',...(withEvidence?['场景验收','验收规则版本','验收指纹','验收证据 SHA256']:[])]];
 for(const item of items)rows.push([item.templateTitle,item.title,item.id,item.kind,item.change,item.keyTags.join('；'),item.representativeness,item.danger,item.edge,item.recommendation,item.packagePath,item.tagSha256,item.assessmentSha256,...(withEvidence?[({passed:'通过',failed:'失败',insufficient:'证据不足'})[item.evidence?.status],item.evidence?.rules.join('；'),item.evidence?.fingerprint,item.evidenceSha256]:[])]);
 return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
}
