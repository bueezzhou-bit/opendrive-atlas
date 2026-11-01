let opening;
export async function writeProjectTemplates(records,prefix,{remove=false}={}){if(!/^project-[a-f0-9-]+-$/.test(prefix)||records.some(r=>typeof r.id!=='string'||!r.id.startsWith(prefix)))throw Error('项目模板命名空间无效');const db=await database();await new Promise((resolve,reject)=>{const tx=db.transaction('templates','readwrite'),store=tx.objectStore('templates');for(const row of records)remove?store.delete(row.id):store.put(row);tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error??Error('项目模板恢复失败'));});}
function database(){return opening??=new Promise((resolve,reject)=>{const request=indexedDB.open('atlas-scenario-library',1);request.onupgradeneeded=()=>{request.result.createObjectStore('templates',{keyPath:'id'});request.result.createObjectStore('settings');};request.onsuccess=()=>{request.result.onversionchange=()=>{request.result.close();opening=null;};resolve(request.result);};request.onerror=()=>{opening=null;reject(request.error);};request.onblocked=()=>{opening=null;reject(Error('场景库保存被旧页面阻塞，请关闭旧场景库页面重试'));};});}
async function transaction(store,mode,action){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction(store,mode),request=action(tx.objectStore(store));tx.oncomplete=()=>resolve(request.result);tx.onabort=tx.onerror=()=>reject(tx.error??Error('本机场景库写入失败'));});}
const own=(object,key)=>object&&Object.hasOwn(object,key)?object[key]:undefined;
const names=value=>Array.isArray(value)?[...new Set(value.filter(name=>typeof name==='string'&&name.trim()).map(name=>name.trim()))]:[];
const dictionary=value=>value&&typeof value==='object'&&!Array.isArray(value)?{...value}:{};
const settingsKeys=['categories','hiddenCategories','deletedTemplates','metadata'];
export const BUILT_IN_LIBRARY_CATEGORIES=['跟驰与调速','换道与切入','道路汇入','行人与信控','其他示例'];
function categoryName(value){if(typeof value!=='string'||!value.trim()||value.trim().length>30||value.trim()==='全部模板')throw Error('大类名称需要 1–30 个字符，且不能使用“全部模板”');return value.trim();}
function templateId(value){if(typeof value!=='string'||!value.trim()||value.length>512)throw Error('模板标识无效');return value;}
function notify(){const channel=new BroadcastChannel('atlas-scenario-library');channel.postMessage({type:'updated'});channel.close();}

// Keeping reads, validation and writes in one transaction prevents stale pages from
// partially migrating a category or replacing another page's management changes.
async function withLibraryState(mode,action,{records=false,templates=false}={}){
 const db=await database();return new Promise((resolve,reject)=>{
  const tx=db.transaction(records||templates?['settings','templates']:'settings',mode),settings=tx.objectStore('settings'),state={},reads=settingsKeys.map(key=>[key,settings.get(key)]);if(records)reads.push(['records',tx.objectStore('templates').getAll()]);let pending=reads.length,result,reason;
  for(const [key,request]of reads)request.onsuccess=()=>{state[key]=request.result;if(--pending)return;try{state.categories=names(state.categories);state.hiddenCategories=names(state.hiddenCategories);state.deletedTemplates=dictionary(state.deletedTemplates);state.metadata=dictionary(state.metadata);result=action(state,{settings,templates:records||templates?tx.objectStore('templates'):null});}catch(error){reason=error;try{tx.abort();}catch{reject(reason);}}};
  tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(reason??tx.error??Error('本机场景库写入失败，原数据已保留'));
 });
}
function management(state){return {categories:state.categories,hiddenCategories:state.hiddenCategories,deletedTemplates:state.deletedTemplates};}
function effectiveEntries(baseEntries,state){const definitions=new Map((baseEntries??[]).map(entry=>[entry.id,entry]));for(const record of state.records??[])definitions.set(record.id,record.entry);return [...definitions.values()].map(entry=>({...entry,...own(state.metadata,entry.id)}));}
function availableCategories(baseEntries,state){const hidden=new Set(state.hiddenCategories);return [...new Set([...BUILT_IN_LIBRARY_CATEGORIES,...state.categories,...effectiveEntries(baseEntries,state).map(entry=>entry.group)].filter(name=>typeof name==='string'&&name.trim()&&!hidden.has(name)))];}
function migrateCategory(name,target,baseEntries,state){let moved=0;for(const entry of effectiveEntries(baseEntries,state))if(entry.group===name){state.metadata={...state.metadata,[entry.id]:{...own(state.metadata,entry.id),group:target}};moved++;}state.categories=[...new Set([...state.categories.filter(value=>value!==name),target])];state.hiddenCategories=[...new Set([...state.hiddenCategories,name])];return moved;}
function writeCategories(state,settings){for(const key of ['categories','hiddenCategories','metadata'])settings.put(state[key],key);}

export const listLocalTemplates=()=>transaction('templates','readonly',s=>s.getAll());
export const getLocalTemplate=id=>transaction('templates','readonly',s=>s.get(id));
export const readLibraryManagement=()=>withLibraryState('readonly',management);
export const readLibrarySnapshot=()=>withLibraryState('readonly',state=>({records:state.records,metadata:state.metadata,management:management(state)}),{records:true});
export const getLibraryCategories=async()=>(await readLibraryManagement()).categories;
export const readLibraryMetadata=()=>withLibraryState('readonly',state=>state.metadata);
export async function saveLocalTemplate(record){
 if(!record?.id?.startsWith('local-')||!record.entry?.title?.trim()||typeof record.xml!=='string'||record.entry.importable&&!(record.map instanceof Blob)||record.map!==null&&record.map!==undefined&&!(record.map instanceof Blob)||record.xml.length>8*1024*1024)throw Error('模板名称、场景或关联地图无效');
 const group=record.entry.group===undefined?undefined:categoryName(record.entry.group),saved=group===undefined?record:{...record,entry:{...record.entry,group}};
 await withLibraryState('readwrite',(state,{templates})=>{if(state.hiddenCategories.includes(group))throw Error('该大类已删除或改名，请选择当前可用的大类');templates.put(saved);},{templates:true});notify();return saved.entry;
}
export async function saveLibraryMetadata(id,metadata){
 templateId(id);if(!metadata?.title?.trim()||metadata.title.length>100||!metadata.group?.trim()||metadata.group.trim().length>30||metadata.group.trim()==='全部模板'||metadata.description?.length>2000)throw Error('请填写有效名称、大类与描述');
 await withLibraryState('readwrite',(state,{settings})=>{if(state.hiddenCategories.includes(metadata.group.trim()))throw Error('该大类已删除或改名，请选择当前可用的大类');settings.put({...state.metadata,[id]:{...own(state.metadata,id),...metadata,group:metadata.group.trim()}},'metadata');});notify();
}
export async function addLibraryCategory(value,baseEntries=[]){
 const name=categoryName(value);await withLibraryState('readwrite',(state,{settings})=>{if(availableCategories(baseEntries,state).includes(name))throw Error('同名大类已存在，请使用其他名称');state.categories=[...state.categories,name];state.hiddenCategories=state.hiddenCategories.filter(value=>value!==name);settings.put(state.categories,'categories');settings.put(state.hiddenCategories,'hiddenCategories');},{records:true});notify();return name;
}
export async function renameLibraryCategory(value,newValue,baseEntries){
 const name=categoryName(value),target=categoryName(newValue);if(name===target)throw Error('请输入不同的大类名称');
 const result=await withLibraryState('readwrite',(state,{settings})=>{const available=availableCategories(baseEntries,state);if(!available.includes(name))throw Error('原大类已变化，请刷新后重试');if(available.includes(target))throw Error('同名大类已存在，请使用其他名称');const moved=migrateCategory(name,target,baseEntries,state);state.hiddenCategories=state.hiddenCategories.filter(value=>value!==target);writeCategories(state,settings);return {from:name,to:target,moved};},{records:true});notify();return result;
}
export async function deleteLibraryCategory(value,targetValue,baseEntries){
 const name=categoryName(value),target=categoryName(targetValue);if(name===target)throw Error('迁移目标不能与删除的大类相同');
 const result=await withLibraryState('readwrite',(state,{settings})=>{const available=availableCategories(baseEntries,state);if(!available.includes(name)||!available.includes(target))throw Error('大类或迁移目标已变化，请刷新后重试');const moved=migrateCategory(name,target,baseEntries,state);writeCategories(state,settings);return {from:name,to:target,moved};},{records:true});notify();return result;
}
export async function deleteLibraryTemplate(value){const id=templateId(value);const result=await withLibraryState('readwrite',(state,{settings})=>{const record=own(state.deletedTemplates,id)??{deletedAt:new Date().toISOString()};settings.put({...state.deletedTemplates,[id]:record},'deletedTemplates');return {id,...record};});notify();return result;}
export async function restoreLibraryTemplate(value){const id=templateId(value);await withLibraryState('readwrite',(state,{settings})=>{const next={...state.deletedTemplates};delete next[id];settings.put(next,'deletedTemplates');});notify();}
