import {createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {gunzip} from 'node:zlib';
import {qualityVersions,reviewScenarioQuality} from '../domain/scenario-quality-review.js';
import {assertScenarioOrigin} from './scenario-origin.js';

const inflate=promisify(gunzip);
const catalogues=['','road-rules','functional-standards','functional-expansion','functional-matrix',
  'functional-capabilities','road-rule-standard-20261123','functional-unit-standards-20261123',
  'functional-review-20261124','runtime-remediation-20261128','parking-review-v1','motion-quality-v1'];
const hash=value=>value==null?null:createHash('sha256').update(value).digest('hex');
const maxText=32*1024*1024,maxReplay=24*1024*1024;
const requestError=(message,statusCode)=>Object.assign(Error(message),{statusCode});

export async function reviewQualityInput(input){
  const {entry,xml,map,catalogs,replay,archiveVersion}=input;
  const resources={xosc:hash(xml),xodr:hash(map),catalogs:catalogs.map(hash),replay:hash(replay),plan:hash(input.plan)};
  const fingerprint=hash(JSON.stringify({resources,rules:qualityVersions,archiveVersion}));
  let run=null,damaged=false;
  if(replay)try{
    const unpacked=replay[0]===31&&replay[1]===139?await inflate(replay,{maxOutputLength:96*1024*1024}):replay;
    run=JSON.parse(unpacked.toString('utf8'));
  }catch{damaged=true;}
  let plan=run?.rulePresentation;
  if(!plan&&input.plan)plan=JSON.parse(input.plan.toString('utf8'));
  const parking=Boolean(plan?.targetParkingBay)||/泊入|泊出|泊车|parking-(?:review|indoor)/i.test(entry.title??'');
  const result=input.stale?{rules:qualityVersions,status:'insufficient',checks:[{code:'stale',status:'insufficient',message:'源文件版本已变更，需重新适配后再复核。'}]}:
    reviewScenarioQuality({xml:xml?.toString('utf8'),mapXml:map?.toString('utf8'),mapName:input.mapName,
      catalogs:catalogs.filter(Boolean).map(file=>file.toString('utf8')),run,parking,plan});
  if(damaged){
    result.checks=result.checks.filter(check=>check.code!=='replay');
    result.checks.push({code:'replay',status:'failed',message:'保留回放无法解码。'});
    result.status='failed';
  }
  return {id:input.id,title:input.title,...(archiveVersion===undefined?{}:{archiveVersion}),resources,fingerprint,...result};
}

export async function archiveQualityInput(asset,context){
  const file=context?.targetMap??context?.sourceMap;
  const xml=Buffer.from(asset.entry?.adaptedXml??asset.entry?.xml??'');
  if(xml.length>maxText)throw Error('XOSC 超出读取预算');
  async function blob(value,limit){
    if(!value)return null;
    if(value.size>limit)throw Error('复核资源超出读取预算');
    return Buffer.from(await value.arrayBuffer());
  }
  const [map,replay]=await Promise.all([blob(file,maxText),blob(asset.packet?.blob,maxReplay)]);
  return {id:asset.id,title:asset.label,xml,map,mapName:file?.name,catalogs:(context?.catalogs??[]).map(item=>Buffer.from(item.xml??item)),
    replay,archiveVersion:asset.archiveVersion,entry:{title:asset.templateTitle,templateId:asset.templateId},
    stale:asset.entry?.sourceStale||asset.entry?.adaptationStatus==='stale'};
}

export function createScenarioQualityAPI({root,store,publicOrigin}){
  const assets=path.join(root,'src/web/assets'),library=path.join(assets,'scenario-library'),indexes=new Map();
  let active=0;
  function resource(value){
    if(typeof value!=='string'||!value)return null;
    const base=value.startsWith('/assets/scenarios/')?path.join(assets,'scenarios'):library;
    const relative=value.startsWith('/assets/scenarios/')?value.slice('/assets/scenarios/'.length):value;
    const target=path.resolve(base,relative),within=path.relative(base,target);
    if(!within||within.startsWith('..')||path.isAbsolute(within))throw Error('模板资源路径越界');
    return target;
  }
  async function bytes(file,limit=maxText){
    if(!file)return null;
    const info=await stat(file).catch(error=>{if(error.code!=='ENOENT')throw error;});
    if(!info?.isFile())return null;
    if(info.size>limit)throw Error('单个复核输入超出读取预算');
    return readFile(file);
  }
  async function index(directory){
    const file=path.join(library,directory,'index.json'),info=await stat(file).catch(error=>{if(error.code!=='ENOENT')throw error;});
    if(!info)return {};
    const cached=indexes.get(file);
    if(cached?.mtime===info.mtimeMs&&cached?.size===info.size)return cached.data;
    const data=JSON.parse((await bytes(file)).toString('utf8'));
    indexes.set(file,{mtime:info.mtimeMs,size:info.size,data});
    return data;
  }
  async function builtin(id){
    const all=await Promise.all(catalogues.map(index));
    const entry=all.flatMap(data=>data.entries??[]).find(row=>row.id===id);
    if(!entry)return null;
    const patched=Object.assign({},entry,...all.flatMap(data=>[data.annotations?.[id],data.runtimeAnnotations?.[id]]).filter(Boolean));
    const mapFile=resource(patched.map),scenarioFile=resource(patched.executionScenario??patched.scenario);
    const source=patched.referenceReplay??patched.controllerRecording;
    const [xml,map,catalogs,replay,plan]=await Promise.all([
      bytes(scenarioFile),bytes(mapFile),Promise.all((patched.catalogs??[]).map(file=>bytes(resource(file)))),
      bytes(resource(source?.file),maxReplay),
      patched.referenceReplay&&mapFile&&path.basename(mapFile)==='map.xodr'?bytes(path.join(path.dirname(mapFile),'execution-plan.json')):null
    ]);
    return {id,title:entry.title,xml,map,mapName:mapFile&&path.basename(mapFile),catalogs,replay,plan,entry:patched};
  }
  async function blob(file,limit){
    if(!(file instanceof Blob))return null;
    if(file.size>limit)throw Error('单个归档输入超出读取预算');
    return Buffer.from(await file.arrayBuffer());
  }
  async function archived(id,expectedVersion){
    await store?.ready();
    const record=store?.database.getRecord('assets',id);
    if(!record||record.value.deletedAt)return null;
    const asset=await store.decode(record.value),contextRecord=asset.contextId?store.database.getRecord('contexts',asset.contextId):null;
    if(expectedVersion&&expectedVersion!==asset.archiveVersion)throw requestError('归档版本已变化，请刷新看板后复核。',409);
    const context=contextRecord&&!contextRecord.deleted?await store.decode(contextRecord.value):null;
    const input=await archiveQualityInput(asset,context);
    if(store.database.getRecord('assets',id)?.version!==record.version||
      (asset.contextId&&store.database.getRecord('contexts',asset.contextId)?.version!==contextRecord?.version))throw requestError('复核输入正在更新，请重新执行。',409);
    return {...input,id};
  }
  async function localTemplate(id){
    await store?.ready();
    const row=store?.database.getRecord('templates',id);
    if(!row||row.value.deletedAt)return null;
    const template=await store.decode(row.value),{entry,map,xml,run}=template;
    if(!entry)return null;
    const replay=run?Buffer.from(JSON.stringify(run)):null;
    if(replay?.length>96*1024*1024)throw Error('模板回放超出读取预算');
    return {id,title:entry.title,xml:xml==null?null:Buffer.from(xml),map:await blob(map,maxText),mapName:map?.name,
      catalogs:(template.catalogs??[]).map(item=>Buffer.from(item.xml??item)),replay,entry};
  }
  return async function quality(req,res,url){
    assertScenarioOrigin(req,{publicOrigin});
    const id=url.searchParams.get('id'),scope=url.searchParams.get('scope'),expectedVersion=url.searchParams.get('version');
    if(!id||id.length>512||!['template','archive'].includes(scope)||expectedVersion?.length>512)throw requestError('复核范围无效',400);
    if(active>=3)throw requestError('复核并发已满，请重试。',429);
    active++;
    try{
      const input=scope==='template'?(await builtin(id)??await localTemplate(id)):await archived(id,expectedVersion);
      if(!input)throw requestError('本机没有此版本的可复核资源。',404);
      return {scope,reviewedAt:new Date().toISOString(),...await reviewQualityInput(input)};
    }finally{active--;}
  };
}
