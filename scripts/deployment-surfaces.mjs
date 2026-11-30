import {readFile,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';

export const requiredSurfaceFiles=['asphalt_02','grass_path_2'].flatMap(name=>['diff','nor_gl','rough'].map(slot=>'src/web/assets/surfaces/'+name+'_'+slot+'.jpg'));
export async function checkSurfaceResources(root){
 const manifest=JSON.parse(await readFile(path.join(root,'src/web/assets/surfaces/manifest.json'),'utf8'));if(!Array.isArray(manifest.files))throw Error('Surface manifest must declare files');
 const files=new Map();for(const entry of manifest.files){if(typeof entry.file!=='string'||!/^src\/web\/assets\/surfaces\/[a-z0-9_]+\.jpg$/.test(entry.file)||files.has(entry.file))throw Error('Invalid or duplicate surface resource path');if(!Number.isSafeInteger(entry.bytes)||entry.bytes<1||!/^[a-f0-9]{64}$/.test(entry.sha256))throw Error('Invalid surface resource fingerprint: '+entry.file);files.set(entry.file,entry);}
 for(const file of requiredSurfaceFiles)if(!files.has(file))throw Error('Required surface resource not declared: '+file);
 let bytes=0;for(const entry of files.values()){const file=path.join(root,entry.file),info=await stat(file).catch(error=>{if(error.code==='ENOENT')throw Error('Surface resource missing: '+entry.file);throw error;});if(!info.isFile()||info.size!==entry.bytes)throw Error('Surface resource size mismatch: '+entry.file);const hash=createHash('sha256');for await(const data of createReadStream(file))hash.update(data);if(hash.digest('hex')!==entry.sha256)throw Error('Surface resource checksum mismatch: '+entry.file);bytes+=info.size;}
 return {files:files.size,hashedResources:files.size,bytes};
}
