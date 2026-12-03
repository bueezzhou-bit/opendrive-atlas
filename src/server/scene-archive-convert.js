import path from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,open,rm,stat} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {spawn} from 'node:child_process';
import {Transform,Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {assertScenarioOrigin} from './scenario-origin.js';
import {streamStoredZip} from './atlas-project-zip.js';

const MiB=1024*1024;
let active=false;
const failure=(message,statusCode=400)=>Object.assign(Error(message),{statusCode});
function limit(size,message){let used=0;return new Transform({transform(chunk,_,done){used+=chunk.length;done(used>size?failure(message,413):null,chunk);}});}
function supported(b){
 return ['377abcaf271c','526172211a0700','526172211a070100','1f8b','425a68','fd377a585a00'].some(magic=>b.toString('hex',0,magic.length/2)===magic)||b.toString('ascii',257,262)==='ustar';
}
async function convert(input,output,signal){
 const exe=process.platform==='win32'?path.join(process.env.SystemRoot??'C:\\Windows','System32','tar.exe'):'bsdtar';
 const child=spawn(exe,['-c','--format','ustar','-f','-','@'+input],{windowsHide:true,signal,stdio:['ignore','pipe','pipe']});
 let diagnostic='';child.stderr.on('data',chunk=>{if(diagnostic.length<1024)diagnostic+=chunk.toString('utf8');});
 const exited=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
 exited.catch(()=>{});
 try{
  await pipeline(child.stdout,limit(322*MiB,'压缩包解压后超过大小限制'),createWriteStream(output),{signal});
  if(await exited!==0||diagnostic.trim())throw failure('无法完整读取压缩包。请检查文件是否损坏、加密、分卷，或包含不受支持的条目。');
 }catch(error){child.kill();await exited.catch(()=>{});if(error.code==='ENOENT')throw failure('当前后台缺少 bsdtar，无法读取此格式；ZIP 仍可直接导入。',503);throw error;}
}
const decoder=new TextDecoder('utf-8',{fatal:true});
const field=(buffer,start,end)=>{const bytes=buffer.subarray(start,end),zero=bytes.indexOf(0);return decoder.decode(zero<0?bytes:bytes.subarray(0,zero));};
async function resources(file){
 const handle=await open(file,'r'),length=(await stat(file)).size,seen=new Set(),entries=[];
 try{
  const header=Buffer.alloc(512);let offset=0,complete=false;
  while(offset+512<=length){
   await handle.read(header,0,512,offset);if(header.every(n=>n===0)){complete=true;break;}
   const prefix=field(header,345,500),base=field(header,0,100),type=header[156],rawSize=field(header,124,136).trim();
   const name=(prefix?prefix+'/'+base:base).replaceAll('\\','/').replace(/^\.\//,'').replace(/\/$/,'');
   if(![0,48,53].includes(type)||!/^[0-7]+$/.test(rawSize))throw failure('压缩包包含链接或不支持的条目');
   const size=Number.parseInt(rawSize,8),start=offset+512,next=start+Math.ceil(size/512)*512;
   if(!Number.isSafeInteger(size)||next>length)throw failure('压缩包内容不完整');
   offset=next;if(type===53&&(name===''||name==='.'))continue;
   if(!name||/[\x00-\x1f:]/.test(name)||name.split('/').some(part=>!part||part==='.'||part==='..')||seen.has(name.toLowerCase())||seen.size>=2048)throw failure('压缩包包含重复、不安全或过多的路径');
   seen.add(name.toLowerCase());
   if(type===53||!/\.(xodr|xosc)$/i.test(name))continue;
   if(size>(/\.xosc$/i.test(name)?8:256)*MiB)throw failure('单个场景资源超出大小限制',413);
   entries.push({name,stream:()=>size?createReadStream(file,{start,end:start+size-1}):Readable.from([])});
  }
  if(!complete||!entries.length)throw failure('压缩包不完整或不含 XOSC 和 XODR 资源');
  return entries;
 }finally{await handle.close();}
}

export async function convertSceneArchive(req,res,{publicOrigin}={}){
 assertScenarioOrigin(req,{publicOrigin});
 if(Number(req.headers['content-length'])>256*MiB)throw failure('请选择 256 MiB 以内的压缩包',413);
 if(active)throw failure('正在处理另一个场景压缩包，请稍后重试',409);
 active=true;let work;const temporaryRoot=path.resolve(tmpdir());
 const abort=new AbortController(),signal=AbortSignal.any([abort.signal,AbortSignal.timeout(90000)]);
 const disconnected=()=>{if(!res.writableEnded)abort.abort();};res.once('close',disconnected);
 try{
  work=await mkdtemp(path.join(temporaryRoot,'atlas-scene-archive-'));
  const input=path.join(work,'upload'),output=path.join(work,'converted.tar');
  await pipeline(req,limit(256*MiB,'请选择 256 MiB 以内的压缩包'),createWriteStream(input),{signal});
  const handle=await open(input,'r');const first=Buffer.alloc(512);
  try{await handle.read(first,0,first.length,0);}finally{await handle.close();}
  if(!supported(first))throw failure('无法识别压缩格式。支持 ZIP、7z、RAR、TAR 和常用压缩 TAR。');
  await convert(input,output,signal);const files=await resources(output);
  res.writeHead(200,{'content-type':'application/zip','cache-control':'no-store'});
  await streamStoredZip(files,res);
 }finally{res.off('close',disconnected);active=false;if(work&&path.dirname(path.resolve(work))===temporaryRoot&&path.basename(work).startsWith('atlas-scene-archive-'))await rm(work,{recursive:true,force:true,maxRetries:2});}
}
