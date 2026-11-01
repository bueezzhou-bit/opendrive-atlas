import {mkdir,mkdtemp,rm,stat,readFile,unlink} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import path from 'node:path';
import {assertScenarioOrigin} from './scenario-origin.js';
import {createProjectStore,assertProjectId} from './atlas-project-store.js';
import {createTaskService} from './atlas-task-service.js';
import {importProjectZip,exportProjectZip} from './atlas-project-zip.js';
const json=(res,value)=>{res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(value));};
async function body(req,max=128*1024*1024){let bytes=0;const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>max)throw Error('项目请求超过大小预算');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
export function createProjectAPI(directory,scenarios,{publicOrigin=''}={}){
 if(!directory)return {enabled:false,handle:()=>false,close:async()=>{}};
 const store=createProjectStore(directory),tasks=createTaskService(store,scenarios);let initialized=false;
 async function handle(req,res,url){
  if(!url.pathname.startsWith('/api/projects')&&!url.pathname.startsWith('/api/tasks'))return false;assertScenarioOrigin(req,{publicOrigin});
  if(!initialized){await tasks.ready();initialized=true;}const parts=url.pathname.split('/').filter(Boolean),method=req.method;
  if(parts[1]==='projects'){
   if(parts.length===2&&method==='GET'){json(res,{versions:await store.list()});return true;}
   if(parts[2]==='blob'&&parts.length===3&&method==='POST'){json(res,await store.putBlob(req));return true;}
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
   if(parts.length===3&&method==='GET'){json(res,await tasks.get(id,{offset,limit}));return true;}
   if(parts[3]==='results'&&method==='GET'){json(res,await tasks.results(id,{offset,limit}));return true;}
   if(parts[3]==='ledger'&&method==='GET'){const file=tasks.ledgerPath(id);await tasks.get(id);const info=await stat(file);res.writeHead(200,{'content-type':'application/x-ndjson','content-length':info.size,'content-disposition':`attachment; filename="ledger-${id}.ndjson"`});createReadStream(file).on('error',()=>res.destroy()).pipe(res);return true;}
   if(parts.length===4&&method==='POST'){json(res,await tasks.command(id,parts[3]));return true;}
  }
  throw Object.assign(Error('项目或任务接口不存在'),{statusCode:404});
 }
 return {enabled:true,handle,store,tasks,close:()=>tasks.close()};
}
