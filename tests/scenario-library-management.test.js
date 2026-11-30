import test,{beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';

// A transaction-level IndexedDB double: requests are asynchronous, writes are
// staged until commit, transactions serialize, and injected failures roll back.
class MemoryDatabase{
 constructor(){this.stores=new Map();this.queue=[];this.current=null;this.failPut=0;this.committedWrites=0;this.abortBeforeThrow=false;this.unhandledErrors=[];}
 createObjectStore(name){this.stores.set(name,new Map());return {};}
 close(){}
 transaction(names,mode='readonly'){const tx=new MemoryTransaction(this,Array.isArray(names)?names:[names],mode);this.queue.push(tx);this.start();return tx;}
 start(){if(this.current||!this.queue.length)return;this.current=this.queue.shift();setImmediate(()=>this.current?.start());}
 release(tx){assert.equal(this.current,tx);this.current=null;this.start();}
 reset(){assert.equal(this.current,null);for(const store of this.stores.values())store.clear();this.failPut=0;this.committedWrites=0;this.abortBeforeThrow=false;this.unhandledErrors=[];}
}
class MemoryTransaction{
 constructor(db,names,mode){this.db=db;this.names=names;this.mode=mode;this.jobs=[];this.started=false;this.scheduled=false;this.ended=false;this.error=null;}
 start(){if(this.ended)return;this.started=true;this.values=new Map(this.names.map(name=>[name,structuredClone(this.db.stores.get(name))]));this.pump();}
 objectStore(name){assert(this.names.includes(name));const request=action=>{const req={};this.jobs.push({req,action});this.pump();return req;};return {get:key=>request(()=>structuredClone(this.values.get(name).get(key))),getAll:()=>request(()=>structuredClone([...this.values.get(name).values()])),put:(value,key)=>{if(this.db.abortBeforeThrow){this.db.abortBeforeThrow=false;this.abort();throw new DOMException('Injected synchronous quota failure after abort','QuotaExceededError');}return request(()=>{assert.equal(this.mode,'readwrite');if(this.db.failPut&&!--this.db.failPut)throw new DOMException('Injected write failure','QuotaExceededError');key??=value.id;this.values.get(name).set(key,structuredClone(value));return key;});}};}
 pump(){if(!this.started||this.scheduled||this.ended)return;this.scheduled=true;setImmediate(()=>{this.scheduled=false;if(this.ended)return;const job=this.jobs.shift();if(job){try{job.req.result=job.action();job.req.onsuccess?.();}catch(error){if(this.ended){this.db.unhandledErrors.push(error);return;}this.error=error;this.abort();return;}this.pump();return;}this.ended=true;if(this.mode==='readwrite'){for(const [name,values]of this.values)this.db.stores.set(name,values);this.db.committedWrites++;}this.db.release(this);this.oncomplete?.();});}
 abort(){if(this.ended)throw new DOMException('The transaction has finished','InvalidStateError');this.ended=true;this.db.release(this);queueMicrotask(()=>this.onabort?.());}
}
const db=new MemoryDatabase(),messages=[],original={indexedDB:globalThis.indexedDB,BroadcastChannel:globalThis.BroadcastChannel,fetch:globalThis.fetch};let created=false,indexEntries=[],ruleEntries=[],lastNotifiedWrite=0;
globalThis.indexedDB={open(){const request={};setImmediate(()=>{request.result=db;if(!created){created=true;request.onupgradeneeded?.();}request.onsuccess?.();});return request;}};
globalThis.BroadcastChannel=class{postMessage(message){assert(db.committedWrites>lastNotifiedWrite,'notifications must follow a new committed write');lastNotifiedWrite=db.committedWrites;messages.push(message);}close(){}};
globalThis.fetch=async url=>({ok:true,json:async()=>({entries:structuredClone(/(?:functional-(?:standards|expansion|matrix|capabilities)|road-rule-standard-20261123|functional-unit-standards-20261123|functional-review-20261124|runtime-remediation-20261128)\/index.json/.test(String(url))?[]:String(url).includes('road-rules/index.json')?ruleEntries:indexEntries)})});
const storage=await import('../src/web/scenario-library-storage.js'),{readLibrary}=await import('../src/web/scenario-library-data.js');
const baseEntry=(id,group='跟驰与调速')=>({id,title:id,group,description:'Original description',tags:['original'],actions:[],actors:[],importable:false});
const localRecord=(id,group='跟驰与调速')=>({id,entry:baseEntry(id,group),xml:'<OpenSCENARIO/>',map:null,created:'2026-10-20T08:00:00Z'});
const metadata=(group='跟驰与调速')=>({title:'Edited title',description:'Edited description',group,tags:['edited'],facets:{ego:['继续行驶']}});
const settings=()=>db.stores.get('settings');
beforeEach(async()=>{await storage.readLibraryManagement();db.reset();messages.length=0;lastNotifiedWrite=0;ruleEntries=[];indexEntries=[baseEntry('builtin-a'),baseEntry('builtin-b','换道与切入')];});
after(()=>{for(const [key,value]of Object.entries(original))globalThis[key]=value;});

test('Legacy categories remain readable; soft deletion filters only the visible library and preserves source records',async()=>{
 settings().set('categories',['Custom']);const record=localRecord('local-a');await storage.saveLocalTemplate(record);
 assert.deepEqual(await storage.getLibraryCategories(),['Custom']);await storage.deleteLibraryTemplate('builtin-a');await storage.deleteLibraryTemplate('local-a');
 assert.deepEqual((await readLibrary()).map(e=>e.id),['builtin-b']);assert.equal((await readLibrary({includeDeleted:true})).length,3);assert.deepEqual(await storage.getLocalTemplate('local-a'),record);
 await storage.restoreLibraryTemplate('local-a');assert.equal((await readLibrary()).length,2);assert.equal((await storage.readLibraryManagement()).deletedTemplates['builtin-a'].deletedAt.length,24);
});

test('separate rule inventory retains its scope and shares explicit delete and restore behavior',async()=>{
 ruleEntries=[{...baseEntry('rule-RR-001'),librarySection:'rules',ruleSubject:'motor'}];
 const before=await readLibrary();assert.equal(before.length,3);
 assert.equal(before.find(e=>e.id==='rule-RR-001').ruleSubject,'motor');
 await storage.deleteLibraryTemplate('rule-RR-001');assert.equal((await readLibrary()).length,2);
 assert.equal((await readLibrary({includeDeleted:true})).length,3);
 await storage.restoreLibraryTemplate('rule-RR-001');assert.equal((await readLibrary()).length,3);
});

test('Concurrent tombstones do not replace each other and prototype-shaped IDs remain ordinary own keys',async()=>{
 await Promise.all([storage.deleteLibraryTemplate('__proto__'),storage.deleteLibraryTemplate('constructor'),storage.deleteLibraryTemplate('builtin-a')]);
 const state=await storage.readLibraryManagement();assert(Object.hasOwn(state.deletedTemplates,'__proto__'));assert(Object.hasOwn(state.deletedTemplates,'constructor'));assert.equal(Object.getPrototypeOf(state.deletedTemplates),Object.prototype);
 const time=state.deletedTemplates['builtin-a'].deletedAt;await storage.deleteLibraryTemplate('builtin-a');assert.equal((await storage.readLibraryManagement()).deletedTemplates['builtin-a'].deletedAt,time);
 await storage.restoreLibraryTemplate('__proto__');assert(!Object.hasOwn((await storage.readLibraryManagement()).deletedTemplates,'__proto__'));assert(Object.hasOwn((await storage.readLibraryManagement()).deletedTemplates,'constructor'));
});

test('Category rename migrates builtin, deleted and newly saved local templates while retaining metadata',async()=>{
 await storage.saveLibraryMetadata('builtin-a',metadata());await storage.deleteLibraryTemplate('builtin-a');const oldBase=await readLibrary({includeDeleted:true});await storage.saveLocalTemplate(localRecord('local-new'));
 const result=await storage.renameLibraryCategory('跟驰与调速','纵向交互',oldBase);assert.equal(result.moved,2);
 const snapshot=await storage.readLibrarySnapshot();assert.deepEqual(snapshot.metadata['builtin-a'],{...metadata(),group:'纵向交互'});assert.equal(snapshot.metadata['local-new'].group,'纵向交互');assert.equal(snapshot.records[0].entry.group,'跟驰与调速');assert(snapshot.management.hiddenCategories.includes('跟驰与调速'));
 await storage.restoreLibraryTemplate('builtin-a');assert.equal((await readLibrary()).find(e=>e.id==='builtin-a').group,'纵向交互');
});

test('Migration uses the latest transactional metadata rather than stale base entries',async()=>{
 const stale=await readLibrary({includeDeleted:true});await storage.saveLibraryMetadata('builtin-a',metadata('换道与切入'));const result=await storage.renameLibraryCategory('跟驰与调速','纵向交互',stale);assert.equal(result.moved,0);assert.equal((await storage.readLibraryMetadata())['builtin-a'].group,'换道与切入');
});

test('category mutations isolate custom, functional and rule branches with identical labels',async()=>{
 indexEntries.push({...baseEntry('functional-a'),librarySection:'functional',functional:{primaryUnitId:'unit-a'}});
 ruleEntries=[{...baseEntry('rule-a'),librarySection:'rules',ruleSubject:'motor',ruleCategory:'跟驰与调速',ruleSubcategory:'车道'}, {...baseEntry('rule-b'),librarySection:'rules',ruleSubject:'delivery',ruleCategory:'跟驰与调速',ruleSubcategory:'车道'}];
 const all=await readLibrary({includeDeleted:true});await storage.renameLibraryCategory('跟驰与调速','自定义新类',all);
 let entries=await readLibrary({includeDeleted:true});assert.equal(entries.find(e=>e.id==='functional-a').group,'跟驰与调速');assert.equal(entries.find(e=>e.id==='rule-a').ruleCategory,'跟驰与调速');
 await storage.renameLibraryCategory('跟驰与调速','机动车新类',entries,{section:'rules',subject:'motor'});
 entries=await readLibrary({includeDeleted:true});assert.equal(entries.find(e=>e.id==='rule-a').ruleCategory,'机动车新类');assert.equal(entries.find(e=>e.id==='rule-a').group,'机动车新类');assert.equal(entries.find(e=>e.id==='rule-b').ruleCategory,'跟驰与调速');
 await storage.renameLibraryCategory('跟驰与调速','功能新类',entries,{section:'functional',unitIds:['unit-a']});
 assert.equal((await readLibrary()).find(e=>e.id==='functional-a').group,'功能新类');assert.equal((await readLibrary()).find(e=>e.id==='rule-b').group,'跟驰与调速');
});

test('rule child migration preserves test IDs and unrelated same-named children and rejects cross-parent destinations',async()=>{
 ruleEntries=[['a','motor','大类甲','子类甲'],['b','motor','大类甲','子类乙'],['c','motor','大类乙','子类甲'],['d','delivery','大类甲','子类甲']].map(([id,subject,parent,child])=>({...baseEntry('rule-'+id,parent),librarySection:'rules',ruleSubject:subject,ruleCategory:parent,ruleSubcategory:child,ruleItemId:id}));
 await storage.deleteLibraryTemplate('rule-a');const context={section:'rules',subject:'motor',field:'ruleSubcategory',parent:'大类甲'};
 await storage.renameLibraryCategory('子类甲','改名子类',await readLibrary({includeDeleted:true}),context);
 let entries=await readLibrary({includeDeleted:true});assert.equal(entries.find(e=>e.id==='rule-a').ruleSubcategory,'改名子类');assert.equal(entries.find(e=>e.id==='rule-c').ruleSubcategory,'子类甲');assert.equal(entries.find(e=>e.id==='rule-d').ruleSubcategory,'子类甲');
 await assert.rejects(storage.deleteLibraryCategory('改名子类','子类甲',entries,context),/已变化/);
 const result=await storage.deleteLibraryCategory('改名子类','子类乙',entries,context);assert.equal(result.moved,1);
 await storage.restoreLibraryTemplate('rule-a');entries=await readLibrary();assert.equal(entries.find(e=>e.id==='rule-a').ruleSubcategory,'子类乙');assert.equal(entries.find(e=>e.id==='rule-a').ruleItemId,'a');assert.equal(entries.find(e=>e.id==='rule-a').ruleCategory,'大类甲');
 await assert.rejects(storage.renameLibraryCategory('子类乙','新类',entries,{section:'rules',subject:'unknown'}),/机动车或无人配送车/);
});

test('Category deletion migrates templates, rejects stale saves, and explicit recreation does not undo migration',async()=>{
 await storage.saveLibraryMetadata('builtin-a',metadata());await storage.deleteLibraryTemplate('builtin-a');const all=await readLibrary({includeDeleted:true});
 const result=await storage.deleteLibraryCategory('跟驰与调速','换道与切入',all);assert.equal(result.moved,1);assert((await storage.readLibraryManagement()).hiddenCategories.includes('跟驰与调速'));
 await assert.rejects(storage.saveLibraryMetadata('builtin-a',metadata()),/已删除或改名/);await assert.rejects(storage.saveLocalTemplate(localRecord('local-stale')),/已删除或改名/);assert.equal(await storage.getLocalTemplate('local-stale'),undefined);
 await assert.rejects(storage.saveLocalTemplate(localRecord('local-spaced',' 跟驰与调速 ')),/已删除或改名/);
 await storage.restoreLibraryTemplate('builtin-a');assert.equal((await readLibrary()).find(e=>e.id==='builtin-a').group,'换道与切入');await storage.addLibraryCategory('跟驰与调速',all);assert(!(await storage.readLibraryManagement()).hiddenCategories.includes('跟驰与调速'));assert.equal((await readLibrary()).find(e=>e.id==='builtin-a').group,'换道与切入');
});

test('Empty builtin categories can be managed and duplicate, reserved, missing or same-target names are rejected',async()=>{
 await storage.renameLibraryCategory('其他示例','辅助场景',[]);assert((await storage.readLibraryManagement()).categories.includes('辅助场景'));
 await assert.rejects(storage.renameLibraryCategory('跟驰与调速','换道与切入',indexEntries),/同名/);await assert.rejects(storage.deleteLibraryCategory('跟驰与调速','跟驰与调速',indexEntries),/相同/);await assert.rejects(storage.deleteLibraryCategory('跟驰与调速','不存在',indexEntries),/已变化/);await assert.rejects(storage.addLibraryCategory('全部模板'),/不能使用/);await assert.rejects(storage.addLibraryCategory('x'.repeat(31)),/1–30/);await assert.rejects(storage.addLibraryCategory('换道与切入',indexEntries),/同名/);
});

test('Competing renames serialize and do not revive an old category or lose unrelated changes',async()=>{
 const all=await readLibrary({includeDeleted:true});const result=await Promise.allSettled([storage.renameLibraryCategory('跟驰与调速','纵向交互',all),storage.renameLibraryCategory('跟驰与调速','第二名称',all),storage.deleteLibraryTemplate('builtin-b')]);assert.equal(result[0].status,'fulfilled');assert.equal(result[1].status,'rejected');assert.equal(result[2].status,'fulfilled');
 const current=await storage.readLibraryManagement();assert(current.categories.includes('纵向交互'));assert(!current.categories.includes('第二名称'));assert(Object.hasOwn(current.deletedTemplates,'builtin-b'));
});

test('An intermediate write failure rolls back the entire category migration and sends no notification',async()=>{
 await storage.saveLibraryMetadata('builtin-a',metadata());const before=await storage.readLibrarySnapshot(),sent=messages.length;db.failPut=2;
 await assert.rejects(storage.renameLibraryCategory('跟驰与调速','纵向交互',indexEntries),/Injected write failure/);assert.deepEqual(await storage.readLibrarySnapshot(),before);assert.equal(messages.length,sent);
});


test('Synchronous put failure after an external abort keeps its original error without a second-abort event exception',async()=>{
 await storage.saveLibraryMetadata('builtin-a',metadata());const before=await storage.readLibrarySnapshot(),sent=messages.length;db.abortBeforeThrow=true;
 await assert.rejects(storage.renameLibraryCategory('跟驰与调速','纵向交互',indexEntries),error=>error.name==='QuotaExceededError'&&error.message==='Injected synchronous quota failure after abort');
 await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(db.unhandledErrors,[],'request event handlers must not leak a finished-transaction abort exception');assert.deepEqual(await storage.readLibrarySnapshot(),before);assert.equal(messages.length,sent);
});

test('Metadata edits preserve unsubmitted fields and safe keys remain owned on subsequent reads',async()=>{
 await storage.saveLibraryMetadata('__proto__',{...metadata(),customEvidence:{retained:true}});await storage.saveLibraryMetadata('__proto__',{title:'New title',group:'换道与切入'});
 const current=await storage.readLibraryMetadata();assert(Object.hasOwn(current,'__proto__'));assert.equal(current['__proto__'].title,'New title');assert.equal(current['__proto__'].description,'Edited description');assert.deepEqual(current['__proto__'].customEvidence,{retained:true});assert.equal(Object.getPrototypeOf(current),Object.prototype);
});

test('stale detail metadata cannot revert a scoped category migration or overwrite a newer edit',async()=>{
 const original={...baseEntry('rule-a','旧大类'),librarySection:'rules',ruleSubject:'motor',ruleCategory:'旧大类',ruleSubcategory:'原子类',facets:{road:['城市道路']}};ruleEntries=[original];
 const expected=storage.libraryMetadataExpectation(original);
 await storage.renameLibraryCategory('旧大类','新大类',await readLibrary(),{section:'rules',subject:'motor'});
 const before=await storage.readLibrarySnapshot(),sent=messages.length;
 await assert.rejects(storage.saveLibraryMetadata(original.id,{title:'旧页编辑',group:'旧大类',librarySection:'rules'},{baseEntry:original,expected}),error=>error.code==='TEMPLATE_CHANGED');
 assert.deepEqual(await storage.readLibrarySnapshot(),before);assert.equal(messages.length,sent);
 const fresh=(await readLibrary()).find(e=>e.id===original.id),options={baseEntry:fresh,expected:storage.libraryMetadataExpectation(fresh)};
 await storage.saveLibraryMetadata(fresh.id,{title:'新名称',group:fresh.group,librarySection:'rules'},options);
 await assert.rejects(storage.saveLibraryMetadata(fresh.id,{title:'后到的旧名称',group:fresh.group,librarySection:'rules'},options),error=>error.code==='TEMPLATE_CHANGED');
 assert.equal((await readLibrary()).find(e=>e.id===fresh.id).title,'新名称');
});

test('guarded metadata saves retain unrelated evidence and cannot edit a deleted template',async()=>{
 const original=indexEntries[0],options={baseEntry:original,expected:storage.libraryMetadataExpectation(original)};
 await storage.saveLibraryMetadata(original.id,{title:original.title,group:original.group,customEvidence:{retained:true}});
 const next=await storage.saveLibraryMetadata(original.id,{title:'只改标题',group:original.group},options);
 assert.deepEqual((await storage.readLibraryMetadata())[original.id].customEvidence,{retained:true});
 await storage.saveLibraryMetadata(original.id,{title:'只改标题',group:original.group,description:'连续保存的描述'},{baseEntry:original,expected:next});
 assert.equal((await readLibrary()).find(e=>e.id===original.id).description,'连续保存的描述');
 const fresh=(await readLibrary()).find(e=>e.id===original.id);await storage.deleteLibraryTemplate(original.id);
 await assert.rejects(storage.saveLibraryMetadata(original.id,{title:'迟到的编辑',group:original.group},{baseEntry:fresh,expected:storage.libraryMetadataExpectation(fresh)}),error=>error.code==='TEMPLATE_CHANGED');
});
