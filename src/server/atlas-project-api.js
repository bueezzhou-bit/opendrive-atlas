import {createDeliveryService} from './atlas-delivery-service.js';
import functionalCatalog from '../domain/data/functional-units.json' with {type:'json'};
import {currentFunctionalCatalogue} from '../domain/functional-catalogues.js';
import tagCatalog from '../domain/data/scenario-tags.json' with {type:'json'};
import {loadStorageLocation,saveStorageLocation} from './storage-location.js';
import {createStorageAdapter} from './storage-adapter.js';
import {realpath,statfs} from 'node:fs/promises';
import {copyStorageVerified} from './storage-migration.js';
import {selectStorageDirectory,assertLocalDirectoryRequest} from './storage-directory-picker.js';
import {projectBlobReferences} from '../domain/atlas-project-codec.js';
import {mkdir,mkdtemp,rm,stat,readFile,unlink} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {Readable} from 'node:stream';
import path from 'node:path';
import {assertScenarioOrigin} from './scenario-origin.js';
import {createProjectStore,assertProjectId} from './atlas-project-store.js';
import {createTaskService} from './atlas-task-service.js';
import {importProjectZip,exportProjectZip} from './atlas-project-zip.js';
const json=(res,value)=>{res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(value));};
async function body(req,max=128*1024*1024){let bytes=0;const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>max)throw Error('项目请求超过大小预算');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
export function createProjectAPI(directory,scenarios,{publicOrigin='',locationFile,directoryPicker=selectStorageDirectory}={}){
 if(!directory)return {enabled:false,handle:()=>false,close:async()=>{}};
 const bootstrap=path.resolve(directory),configFile=path.resolve(locationFile??path.join(bootstrap,'storage-location.json'));let configuration=loadStorageLocation(bootstrap,configFile);const store=createProjectStore(configuration.localPath),storage=createStorageAdapter(store),tasks=createTaskService(store,scenarios),deliveries=createDeliveryService(store);let initialized=false,migrating=false,pickingDirectory=false,directoryController=null;
 async function dispatch(req,res,url){
  if(!url.pathname.startsWith('/api/projects')&&!url.pathname.startsWith('/api/tasks')&&!url.pathname.startsWith('/api/storage'))return false;assertScenarioOrigin(req,{publicOrigin});
  await store.ready();if(!initialized&&(url.pathname.startsWith('/api/tasks')||req.method!=='GET'&&url.pathname!=='/api/storage/select-directory')){await tasks.ready();initialized=true;}const parts=url.pathname.split('/').filter(Boolean),method=req.method;
  if((migrating||configuration.localPath!==store.root)&&method!=='GET')throw Object.assign(Error(migrating?'正在复制本地存储，请稍后再试':'存储路径已更改，请重启后台后再写入'),{statusCode:409});
  if(parts[1]==='storage'){
   if(parts[2]==='deliveries'){
    const id=parts[3],action=parts[4];
    if(method==='GET'&&!id){json(res,{jobs:await deliveries.list()});return true;}
    if(method==='POST'&&id==='baseline'){json(res,await deliveries.registerBaseline(await body(req,24*1024*1024)));return true;}
    if(method==='POST'&&id==='preview'){json(res,await deliveries.plan(await body(req,256*1024)));return true;}
    if(method==='POST'&&!id){json(res,await deliveries.create(await body(req,256*1024)));return true;}
    if(method==='POST'&&action==='resume'){json(res,await deliveries.resume(id));return true;}
    if(method==='GET'&&action==='download'){
     const job=await deliveries.status(id);if(job.state!=='completed'||job.baselineOnly)throw Error('交付版本尚未完成');
     res.writeHead(200,{'content-type':'application/zip','content-disposition':`attachment; filename="atlas-delivery-${id}.zip"`});
     await pipeline(createReadStream(deliveries.download(id)),res);return true;
    }
    if(method==='GET'&&!action){json(res,await deliveries.details(id));return true;}
    return false;
   }

   if(parts[2]==='select-directory'&&method==='POST'){
    assertLocalDirectoryRequest(req,{publicOrigin});const input=await body(req,8192);
    if(input.initialPath!==undefined&&(typeof input.initialPath!=='string'||input.initialPath.length>4096||input.initialPath.includes('\0')||input.initialPath&&!path.isAbsolute(input.initialPath)))throw Error('请选择或输入本机绝对路径');
    if(pickingDirectory)throw Object.assign(Error('目录选择窗口已经打开，请先完成选择或取消'),{statusCode:409});
    pickingDirectory=true;const controller=new AbortController();directoryController=controller;const cancel=()=>{if(!res.writableEnded)controller.abort();};res.once('close',cancel);
    try{
     let initialPath=input.initialPath||store.root;
     while(!(await stat(initialPath).catch(()=>null))?.isDirectory()){const parent=path.dirname(initialPath);if(parent===initialPath){initialPath=store.root;break;}initialPath=parent;}
     const selected=await directoryPicker({initialPath,signal:controller.signal});
     if(!selected.cancelled&&(typeof selected.directory!=='string'||!path.isAbsolute(selected.directory)||!(await stat(selected.directory).catch(()=>null))?.isDirectory()))throw Error('选择的目录已不可用，请重新选择');
     json(res,selected.cancelled?{directory:null,cancelled:true}:{directory:path.resolve(selected.directory),cancelled:false});
    }finally{pickingDirectory=false;directoryController=null;res.removeListener('close',cancel);}return true;
   }
   if(parts[2]==='overview'&&method==='GET'){const scope=url.searchParams.get('scope')??'library',templateId=url.searchParams.get('template')??'';if(!['library','dashboard'].includes(scope)||templateId.length>512)throw Error('目录读取范围无效');json(res,{...store.database.overview({includeAssets:scope==='dashboard',templateId}),restartRequired:configuration.localPath!==store.root});return true;}
  if(parts[2]==='template-preview'&&method==='GET'){const id=url.searchParams.get('id')??'';if(!id||id.length>512)throw Error('模板标识无效');json(res,store.database.templatePreview(id));return true;}
  if(parts[2]==='template-context'&&method==='GET'){json(res,{context:store.database.templateContext(url.searchParams.get('template')??'')});return true;}
   if(parts[2]==='functional-catalogue'&&method==='GET'){json(res,{functional:functionalCatalog,functionalV2:currentFunctionalCatalogue,tags:tagCatalog});return true;}
   if(parts[2]==='status'&&method==='GET'){const disk=await statfs(store.root);json(res,{enabled:true,availableBytes:disk.bavail*disk.bsize,automaticReserveBytes:512*1024*1024,capabilities:{storageDirectoryPicker:process.platform==='win32'||directoryPicker!==selectStorageDirectory,assetDeletion:true,archiveRecoveryScope:true,nominalQuantityTarget:true,coverageGapTargets:true,automaticGeneralization:true,automationLevels:true,coverageDirectedSampling:true,xoscStopPolicy:true,adaptiveSamplingV3:true,representativeSampling:true,automaticParallel:true,parameterDistributionTasks:true},engine:'SQLite',directory:store.root,database:store.database.file,configuredPath:configuration.localPath,configurationFile:configFile,restartRequired:store.root!==configuration.localPath,cloud:configuration.cloud,records:store.database.countRecords()});return true;}
   if(parts[2]==='delete-asset'&&method==='POST'){const input=await body(req,8192);if(typeof input.id!=='string'||!input.id||input.id.length>512||typeof input.expectedVersion!=='string')throw Error('删除归档请求无效');json(res,store.database.deleteAsset(input.id,input.expectedVersion));return true;}
   if(parts[2]==='batch'&&method==='POST'){const input=await body(req,4096);assertProjectId(input.id);json(res,{code:store.database.reserveBatch(input.id,new Date().toISOString())});return true;}
   if(parts[2]==='functional-stats'&&method==='GET'){json(res,store.database.functionalStatistics({associated:url.searchParams.get('associated')==='true',templateId:url.searchParams.get('template')??'',level:url.searchParams.get('level')??''}));return true;}
   if(parts[2]==='template-counts'&&method==='GET'){json(res,store.database.templateCounts());return true;}
   if(parts[2]==='index'&&method==='GET'){json(res,{records:storage.index({libraryOnly:url.searchParams.get('scope')==='library'})});return true;}
   if(parts[2]==='record'&&method==='GET'){const row=storage.getRecord(url.searchParams.get('bucket'),url.searchParams.get('id'));json(res,row);return true;}
   if(parts[2]==='commit'&&method==='POST'){const {records}=await body(req);if(!Array.isArray(records)||records.length>100)throw Error('数据库写入批量无效');for(const record of records)for(const ref of projectBlobReferences(record.value)){const file=store.blobPath(ref.hash),info=await stat(file);if(info.size!==ref.size)throw Error('数据库资源未上传完整');}json(res,{records:storage.commit(records)});return true;}
   if(parts[2]==='settings'&&method==='POST'){
    const input=await body(req,8192);if(typeof input.localPath!=='string'||!path.isAbsolute(input.localPath)||input.localPath.includes('\0'))throw Error('请输入服务器本机绝对路径');const target=path.resolve(input.localPath),relative=path.relative(store.root,target),reverse=path.relative(target,store.root);if(target===store.root){json(res,{directory:store.root,restartRequired:false});return true;}if(target===path.parse(target).root||!relative.startsWith('..')&&!path.isAbsolute(relative)||!reverse.startsWith('..')&&!path.isAbsolute(reverse))throw Error('新存储路径不得是磁盘根目录或现有目录的上下级');if(tasks.running||(await tasks.list()).some(j=>['running','queued','pausing'].includes(j.status)))throw Error('请先暂停后台任务，再更改存储路径');const existing=await stat(target).catch(()=>null);if(existing){const {readdir}=await import('node:fs/promises');if(!existing.isDirectory()||(await readdir(target)).length)throw Error('请选择不存在或为空的新目录，避免覆盖已有数据');}
    let ancestor=target,suffix=[];while(!await stat(ancestor).catch(()=>null)){suffix.unshift(path.basename(ancestor));const parent=path.dirname(ancestor);if(parent===ancestor)throw Error('存储路径父目录不存在');ancestor=parent;}const physicalTarget=path.join(await realpath(ancestor),...suffix),physicalSource=await realpath(store.root),rel=path.relative(physicalSource,physicalTarget),rev=path.relative(physicalTarget,physicalSource);if(!rel||!rel.startsWith('..')&&!path.isAbsolute(rel)||!rev.startsWith('..')&&!path.isAbsolute(rev))throw Error('实际存储路径与原目录重叠，未复制');
    migrating=true;try{store.database.checkpoint();const verification=await copyStorageVerified(store.root,target);const next={localPath:target,cloud:{provider:'extension',enabled:false}};saveStorageLocation(configFile,next);configuration=next;json(res,{directory:store.root,configuredPath:target,restartRequired:true,verification,message:'数据已复制并通过逐文件校验，原目录保留；请重启后台以启用新目录。'});}finally{migrating=false;}return true;
   }
  }
  if(parts[1]==='projects'){
   if(parts.length===2&&method==='GET'){json(res,{versions:await store.list()});return true;}
   if(parts[2]==='blob'&&parts.length===3&&method==='POST'){json(res,await storage.putBlob(req));return true;}
   if(parts[2]==='blob'&&parts.length===4&&method==='GET'){const hash=parts[3],file=store.blobPath(hash),info=await stat(file);await store.verifyBlob({hash,size:info.size});res.writeHead(200,{'content-type':'application/octet-stream','content-length':info.size,'cache-control':'private, max-age=31536000, immutable'});createReadStream(file).on('error',()=>res.destroy()).pipe(res);return true;}
   if(parts[2]==='versions'&&method==='POST'){json(res,await store.saveVersion(await body(req)));return true;}
   if(parts[2]==='import'&&method==='POST'){
    const staging=path.join(store.root,'imports');await mkdir(staging,{recursive:true});const folder=await mkdtemp(path.join(staging,'upload-')),file=path.join(folder,'project.zip');let bytes=0;
    try{await pipeline(req,new Transform({transform(chunk,_,callback){bytes+=chunk.length;callback(bytes>2.2*1024**3?Error('项目包超过2.2 GiB'):null,chunk);}}),createWriteStream(file));json(res,await importProjectZip(store,file));}finally{if(path.dirname(folder)!==staging)throw Error('导入临时路径无效');await rm(folder,{recursive:true,force:true});}return true;
   }
   if(parts.length>=4){const version=await store.getVersion(parts[2],parts[3]);if(parts.length===5&&parts[4]==='export'&&method==='GET'){await exportProjectZip(store,version,res);return true;}if(parts.length===4&&method==='GET'){json(res,version);return true;}}
  }
  if(parts[1]==='tasks'){
   if(parts.length===2&&method==='GET'){json(res,{jobs:await tasks.list()});return true;}
   if(parts.length===2&&method==='POST'){const input=await body(req,4*1024*1024);input.origin=req.headers.origin??null;json(res,await tasks.create(input));return true;}
   const id=assertProjectId(parts[2]),offset=Math.max(0,Math.floor(Number(url.searchParams.get('offset'))||0)),limit=Math.max(1,Math.min(100,Math.floor(Number(url.searchParams.get('limit'))||20)));
   if(parts.length===3&&method==='GET'){json(res,await tasks.get(id,{offset,limit,status:url.searchParams.get('status')??'',stage:url.searchParams.get('stage')??'',query:url.searchParams.get('q')??''}));return true;}
   if(parts[3]==='results'&&method==='GET'){json(res,await tasks.results(id,{offset,limit}));return true;}
   if(parts.length===6&&parts[3]==='items'&&method==='GET'){
    const itemId=assertProjectId(parts[4]);
    if(parts[5]==='replay'){json(res,await tasks.distributionReplay(id,itemId));return true;}
    if(parts[5]==='map'){
     const map=await tasks.distributionReplay(id,itemId,{map:true});
     res.writeHead(200,{'content-type':'application/xml','content-length':map.size,'cache-control':'no-store'});
     await pipeline(Readable.fromWeb(map.stream()),res);return true;
    }
   }
   if(parts.length===4&&parts[3]==='retry-item'&&method==='POST'){const input=await body(req,8192);json(res,await tasks.retryDistributionItem(id,assertProjectId(input.itemId)));return true;}
   if(parts[3]==='ledger'&&method==='GET'){const file=tasks.ledgerPath(id);await tasks.get(id);const info=await stat(file);res.writeHead(200,{'content-type':'application/x-ndjson','content-length':info.size,'content-disposition':`attachment; filename="ledger-${id}.ndjson"`});createReadStream(file).on('error',()=>res.destroy()).pipe(res);return true;}
   if(parts.length===4&&parts[3]==='replay-candidate'&&method==='POST'){const input=await body(req,8192);if(typeof input.itemId!=='string'||input.itemId.length>128)throw Error('候选编号无效');json(res,await tasks.replayCandidate(id,input.itemId));return true;}
   if(parts.length===4&&method==='POST'){json(res,await tasks.command(id,parts[3],parts[3]==='extend'?await body(req,8192):{}));return true;}
  }
  throw Object.assign(Error('项目或任务接口不存在'),{statusCode:404});
 }
 let writeSerial=Promise.resolve();function handle(req,res,url){if(!/^\/api\/(?:projects|tasks|storage)(?:\/|$)/.test(url.pathname))return false;if(req.method==='GET'||req.method==='HEAD'||req.method==='POST'&&url.pathname==='/api/storage/select-directory')return dispatch(req,res,url);const next=writeSerial.catch(()=>{}).then(()=>dispatch(req,res,url));writeSerial=next;return next;}
 return {enabled:true,handle,store,tasks,cancelInteractions:()=>directoryController?.abort(),close:async()=>{await Promise.all([tasks.close(),deliveries.close()]);store.database.close();}};
}
