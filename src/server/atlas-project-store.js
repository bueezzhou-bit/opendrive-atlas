import {createAtlasDatabase} from './atlas-database.js';
import {mkdir,readFile,writeFile,rename,unlink,stat,readdir,open} from 'node:fs/promises';
import {createReadStream,createWriteStream,openAsBlob} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Transform,Readable} from 'node:stream';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import {PROJECT_FORMAT,encodeProjectValue,decodeProjectValue,projectBlobReferences} from '../domain/atlas-project-codec.js';
export const assertProjectId=id=>{if(typeof id!=='string'||!/^[-a-zA-Z0-9]{1,80}$/.test(id))throw Error('项目或版本标识无效');return id;};
export async function atomicJson(file,value){const temporary=file+'.'+randomUUID()+'.tmp';try{await writeFile(temporary,JSON.stringify(value),{encoding:'utf8',flush:true});await rename(temporary,file);}catch(error){await unlink(temporary).catch(()=>{});throw error;}}
export function createProjectStore(directory){
 const root=path.resolve(directory),database=createAtlasDatabase(root),blobRoot=path.join(root,'blobs'),projects=path.join(root,'projects');let initialized;
 const ready=()=>initialized??=Promise.all([mkdir(blobRoot,{recursive:true}),mkdir(projects,{recursive:true})]);
 const blobPath=hash=>{if(!/^[a-f0-9]{64}$/.test(hash))throw Error('资源标识无效');return path.join(blobRoot,hash);};
 async function putBlob(stream,{maxBytes=512*1024*1024,expectedHash}={}){await ready();const temporary=path.join(blobRoot,randomUUID()+'.tmp'),hash=createHash('sha256');let size=0;const limit=new Transform({transform(chunk,_,callback){size+=chunk.length;if(size>maxBytes)return callback(Error('项目资源超过大小限制'));hash.update(chunk);callback(null,chunk);}});
  try{await pipeline(stream,limit,createWriteStream(temporary,{flags:'wx'}));const digest=hash.digest('hex');if(expectedHash&&expectedHash!==digest)throw Error('项目资源SHA-256校验失败');const target=blobPath(digest);if(await stat(target).catch(()=>null))await unlink(temporary);else await rename(temporary,target);return {hash:digest,size};}catch(error){await unlink(temporary).catch(()=>{});throw error;}}
 async function verifyBlob(reference){const file=blobPath(reference.hash),info=await stat(file);if(!info.isFile()||info.size!==reference.size)throw Error('项目资源缺失或大小损坏');const hash=createHash('sha256');for await(const bytes of createReadStream(file))hash.update(bytes);if(hash.digest('hex')!==reference.hash)throw Error('项目资源SHA-256损坏');return file;}
 async function getVersion(projectId,versionId){await ready();assertProjectId(projectId);assertProjectId(versionId);const stored=database.getVersion(projectId,versionId),file=path.join(projects,projectId,versionId+'.json'),value=stored??JSON.parse(await readFile(file,'utf8'));if(!stored){const {state,...metadata}=value;database.putVersion(value,metadata);}if(value.format!==PROJECT_FORMAT||value.projectId!==projectId||value.versionId!==versionId)throw Error('项目版本格式无效');projectBlobReferences(value.state);return value;}
 async function saveVersion({projectId=randomUUID(),name='未命名项目',label='保存版本',parentVersionId=null,state,provenance=null}={}){
  await ready();assertProjectId(projectId);if(typeof name!=='string'||!name.trim()||name.length>100||typeof label!=='string'||label.length>200)throw Error('项目名称或版本说明无效');if(parentVersionId)await getVersion(projectId,parentVersionId);
  if(!state)throw Error('项目状态缺失');
  // Existing task artifacts may predate text resources. Compact their repeated XML before publishing.
  let compactNodes=0;const texts=new Map();async function compact(value,depth=0){if(++compactNodes>2000000||depth>80)throw Error('项目结构超过安全预算');if(typeof value==='string'&&value.length>16384){if(!texts.has(value))texts.set(value,{$atlas:'text',data:{$atlas:'blob',...await putBlob(Readable.from([Buffer.from(value)])),type:'text/plain;charset=utf-8',file:false,name:'',lastModified:0}});return texts.get(value);}if(!value||typeof value!=='object'||value.$atlas)return value;if(Array.isArray(value)){const result=[];for(const item of value)result.push(await compact(item,depth+1));return result;}const result=Object.create(null);for(const [key,item]of Object.entries(value))Object.defineProperty(result,key,{value:await compact(item,depth+1),enumerable:true});return result;}
  state=await compact(state);if(Buffer.byteLength(JSON.stringify(state))>128*1024*1024)throw Error('项目元数据超过128 MiB');const references=projectBlobReferences(state);for(const ref of references){const info=await stat(blobPath(ref.hash)).catch(()=>null);if(!info?.isFile()||info.size!==ref.size)throw Error('项目资源尚未完整上传');}
  const versionId=randomUUID(),folder=path.join(projects,projectId);await mkdir(folder,{recursive:true});const value={format:PROJECT_FORMAT,projectId,versionId,name:name.trim(),label,parentVersionId,createdAt:new Date().toISOString(),provenance,state};await atomicJson(path.join(folder,versionId+'.json'),value);const {state:omitted,...metadata}=value,summary={...metadata,files:references.length,bytes:references.reduce((n,r)=>n+r.size,0)};database.putVersion(value,summary);await atomicJson(path.join(folder,versionId+'.meta'),summary);return summary;
 }
 async function list(){
  await ready();const indexed=new Set(database.versions().map(v=>JSON.stringify([v.projectId,v.versionId])));
  for(const projectId of await readdir(projects)){if(!/^[-a-zA-Z0-9]{1,80}$/.test(projectId))continue;const folder=path.join(projects,projectId);
   for(const file of await readdir(folder)){if(!/^[\w-]+\.json$/.test(file))continue;const versionId=file.slice(0,-5);let summary;
    try{summary=JSON.parse(await readFile(path.join(folder,versionId+'.meta'),'utf8'));}catch{const {state,...metadata}=await getVersion(projectId,versionId);summary=metadata;await atomicJson(path.join(folder,versionId+'.meta'),summary);}
    const key=JSON.stringify([projectId,versionId]);if(!indexed.has(key)){database.putVersion(await getVersion(projectId,versionId),summary);indexed.add(key);}
   }
  }
  return database.versions();
 }
 async function encode(value){return encodeProjectValue(value,blob=>putBlob(Readable.fromWeb(blob.stream())));}
 async function decode(graph){return decodeProjectValue(graph,async ref=>{const file=await verifyBlob(ref);return openAsBlob(file);});}
 async function artifact(value){const graph=await encode(value);return putBlob(Readable.from([Buffer.from(JSON.stringify(graph))]),{maxBytes:128*1024*1024});}
 async function readArtifact(ref){await verifyBlob(ref);return decode(JSON.parse(await readFile(blobPath(ref.hash),'utf8')));}
 return {root,database,ready,blobPath,putBlob,verifyBlob,getVersion,saveVersion,list,encode,decode,artifact,readArtifact};
}
