import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {cp,lstat,readdir,statfs} from 'node:fs/promises';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';

// SQLite sidecars are process-local; the database is checkpointed before copying.
// The bootstrap location file must stay behind to avoid following a stale pointer.
const excluded=new Set(['atlas.sqlite-wal','atlas.sqlite-shm','storage-location.json']);
const retained=(root,file)=>!excluded.has(path.relative(root,file));
async function inventory(root){
 const files=new Map();
 async function visit(folder){
  for(const entry of await readdir(folder,{withFileTypes:true})){
   const file=path.join(folder,entry.name);
   if(!retained(root,file))continue;
   if(entry.isSymbolicLink())throw Error('存储中含有链接，未迁移：'+path.relative(root,file));
   if(entry.isDirectory())await visit(file);
   else if(entry.isFile())files.set(path.relative(root,file),(await lstat(file)).size);
   else throw Error('存储中含有不支持的文件类型');
  }
 }
 await visit(root);return files;
}
async function digest(file){
 const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest('hex');
}
export async function verifyStorageCopy(source,target){
 const originals=await inventory(source),copies=await inventory(target);
 if(originals.size!==copies.size)throw Error('迁移文件数量不一致，未切换目录');
 let bytes=0;
 for(const [file,size]of originals){
  if(copies.get(file)!==size)throw Error('迁移文件大小不一致，未切换目录：'+file);
  const [before,after]=await Promise.all([digest(path.join(source,file)),digest(path.join(target,file))]);
  if(before!==after)throw Error('迁移文件校验失败，未切换目录：'+file);
  bytes+=size;
 }
 const database=new DatabaseSync(path.join(target,'atlas.sqlite'),{readOnly:true});
 try{
  const result=database.prepare('PRAGMA quick_check').all();
  if(result.length!==1||result[0].quick_check!=='ok')throw Error('目标数据库完整性检查未通过，未切换目录');
 }finally{database.close();}
 return {files:originals.size,bytes,checksum:'SHA-256',databaseCheck:'ok',verifiedAt:new Date().toISOString()};
}
export async function copyStorageVerified(source,target){
 const files=await inventory(source),bytes=[...files.values()].reduce((total,size)=>total+size,0);
 let ancestor=path.dirname(target);
 while(!await lstat(ancestor).catch(()=>null)){const parent=path.dirname(ancestor);if(parent===ancestor)throw Error('目标磁盘不可用');ancestor=parent;}
 const disk=await statfs(ancestor);
 if(disk.bavail*disk.bsize<bytes+64*1024*1024)throw Error('目标磁盘空间不足，未复制或切换目录');
 await cp(source,target,{recursive:true,errorOnExist:true,force:false,filter:file=>retained(source,file)});
 return verifyStorageCopy(source,target);
}
