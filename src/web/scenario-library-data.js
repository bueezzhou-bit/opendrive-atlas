import {readSceneTagManifest} from './scenario-labels.js';
import {readDatabaseOverview} from './local-database.js';
import {presentRuleEntry} from './scenario-rule-presentation.js';
const base='/assets/scenario-library/';
import {getLocalTemplate,readLibrarySnapshot} from './scenario-library-storage.js';
export const libraryURL=value=>value?.startsWith('/assets/scenarios/')?value:base+value;
export async function readLibraryInventory({snapshot}={}){
 let standardAnnotations={};const names=['index.json',...['road-rules','functional-standards','functional-expansion','functional-matrix','functional-capabilities','road-rule-standard-20261123','functional-unit-standards-20261123','functional-review-20261124','runtime-remediation-20261128','parking-review-v1','motion-quality-v1'].map(name=>name+'/index.json')];
 const [catalogues,overview,tagManifest]=await Promise.all([Promise.all(names.map(async(name,index)=>{const response=await fetch(base+name,{cache:'no-cache'});if(index&&response.status===404)return [];if(!response.ok)throw Error('场景库索引读取失败：'+name);const data=await response.json();if(['road-rule-standard-20261123/index.json','functional-review-20261124/index.json','runtime-remediation-20261128/index.json'].includes(name))standardAnnotations={...standardAnnotations,...data.annotations,...data.runtimeAnnotations};return data.entries;})),snapshot??readDatabaseOverview({}),readSceneTagManifest().catch(()=>null)]);
 const builtins=catalogues.flat();const qualityRevisions=new Map(builtins.map(entry=>[(entry.qualityReview??entry.parkingReview)?.originalTemplateId,entry.id]).filter(([id])=>id));let records=[],metadata={},management={categories:[],hiddenCategories:[],deletedTemplates:{}};
 try{const state=overview.enabled?overview:await readLibrarySnapshot();records=state.records;metadata=state.metadata;management=state.management;}catch(error){if(globalThis.indexedDB)throw error;}
 return {entries:[...records.map(r=>({...r.entry,createdAt:r.created??r.entry.createdAt})),...builtins].map(entry=>{const decorated=presentRuleEntry({...entry,...standardAnnotations[entry.id]},Object.hasOwn(metadata,entry.id)?metadata[entry.id]:{}),tagRow=tagManifest?.templates?.[entry.id],displayTags=tagRow&&(!tagRow.functionalKey||tagRow.functionalKey===JSON.stringify(decorated.functional??{}))?tagRow.keyTags:[];return {...decorated,qualityRevisionId:qualityRevisions.get(entry.id),displayTags,tags:[...new Set([...(decorated.tags??[]),...displayTags])]};}),management};
}
export async function readLibrary({includeDeleted=false}={}){const {entries,management}=await readLibraryInventory();return includeDeleted?entries:entries.filter(entry=>!Object.hasOwn(management.deletedTemplates,entry.id));}
export async function readTemplate(entry){
 if(!entry?.importable)throw Error('模板依赖或动作不支持直接导入，请查看详情。');
 if(entry.local){const record=await getLocalTemplate(entry.id);if(!record)throw Error('本机模板已不存在');return {scenario:new File([record.xml],entry.file,{type:'application/xml'}),map:record.map,catalogs:record.catalogs??[],run:record.run,previewData:record.preview};}
 const file=async(url)=>{const response=await fetch(libraryURL(url),{cache:'no-cache'});if(!response.ok)throw Error('模板文件读取失败：'+url);return new File([await response.blob()],url.split('/').at(-1),{type:'application/xml'});};
 const [scenario,map,...catalogFiles]=await Promise.all([file(entry.executionScenario??entry.scenario),file(entry.map),...entry.catalogs.map(file)]);
 return {scenario:new File([scenario],entry.file,{type:'application/xml'}),map,catalogs:await Promise.all(catalogFiles.map(async f=>({name:f.name,xml:await f.text()})))};
}
export function filterLibrary(entries,{query='',tag='',group='',status=''}={}){const term=query.trim().toLowerCase(),terms=tag.toLowerCase().split(/[,，]/).map(t=>t.trim()).filter(Boolean);return entries.filter(e=>(!group||e.group===group)&&(!status||(status==='ready'?e.importable:!e.importable))&&terms.every(t=>(e.tags??[]).some(label=>label.toLowerCase().includes(t)))&&(!term||[e.title,e.file,e.description,e.road,e.group,...(e.tags??[]),...e.actions,...e.actors.map(a=>a.name)].join(' ').toLowerCase().includes(term)));}
export function libraryPage(entries,page,size){size=[12,24,48].includes(Number(size))?Number(size):24;const pages=Math.max(1,Math.ceil(entries.length/size)),current=Math.min(pages,Math.max(1,Number(page)||1));return {rows:entries.slice((current-1)*size,current*size),page:current,pages,size};}

export async function readTemplateForRepair(entry,{signal}={}){
 if(entry.local){const record=await getLocalTemplate(entry.id);if(!record)throw Error('本机模板已不存在');return {xml:record.xml,map:record.map,catalogs:record.catalogs??[],issues:[]};}
 const load=async url=>{
  const response=await fetch(libraryURL(url),{signal,cache:'no-cache'});
  if(!response.ok)throw Error('无法读取 '+url+'（'+response.status+'）');
  return new File([await response.blob()],url.split('/').at(-1),{type:'application/xml'});
 };
 const scenario=await load(entry.scenario),issues=[];
 const optional=async url=>{try{return await load(url);}catch(error){if(signal?.aborted)throw error;issues.push(error.message);return null;}};
 const [map,catalogs,execution]=await Promise.all([entry.map?optional(entry.map):null,Promise.all(entry.catalogs.map(optional)),entry.executionScenario?load(entry.executionScenario):scenario]);
 const originalXml=await scenario.text();
 return {xml:execution===scenario?originalXml:await execution.text(),originalXml,map,catalogs:await Promise.all(catalogs.filter(Boolean).map(async f=>({name:f.name,xml:await f.text()}))),issues};
}
