import {existsSync,readFileSync,statSync,mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';

function readConfiguration(file){
 let saved;
 try{saved=JSON.parse(readFileSync(file,'utf8'));}
 catch(error){if(error.code==='ENOENT')return null;throw Error('存储路径配置不可读取，未回退到默认目录：'+error.message);}
 if(typeof saved.localPath!=='string'||!path.isAbsolute(saved.localPath)||saved.localPath.includes('\0'))throw Error('存储路径配置无效，未回退到默认目录：'+file);
 const selected=path.resolve(saved.localPath),database=path.join(selected,'atlas.sqlite');
 if(!existsSync(database)||!statSync(database).isFile())throw Error('已配置数据库不可用，未创建默认数据库。请恢复配置或连接原存储目录：'+database);
 return {localPath:selected,cloud:{provider:'extension',enabled:false}};
}
export function loadStorageLocation(bootstrap,file){
 const primary=readConfiguration(file);if(primary)return primary;
 const backup=readConfiguration(file+'.bak');
 if(backup){saveStorageLocation(file,backup);return backup;}
 const legacy=path.join(bootstrap,'storage-location.json');
 if(path.resolve(file)!==path.resolve(legacy)){
  const previous=readConfiguration(legacy);if(previous){saveStorageLocation(file,previous);return previous;}
 }
 return {localPath:bootstrap,cloud:{provider:'extension',enabled:false}};
}
export function saveStorageLocation(file,configuration){
 mkdirSync(path.dirname(file),{recursive:true});
 const value=JSON.stringify({version:1,localPath:configuration.localPath,cloud:{provider:'extension',enabled:false}},null,2);
 // Both copies record the selected directory, outside the database tree in production.
 for(const destination of [file+'.bak',file]){
  const temporary=destination+'.'+randomUUID()+'.tmp';
  writeFileSync(temporary,value,{encoding:'utf8',flush:true});renameSync(temporary,destination);
 }
}
