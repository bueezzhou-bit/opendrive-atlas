import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

/** Publish immutable template labels without copying local archive records or their indexes. */
export async function bundleTemplateLabels(directory){
 const manifest=JSON.parse(await readFile(path.join(directory,'manifest.json'),'utf8'));
 if(manifest.schema_version!=='atlas-scene-tag-index-1.0')throw Error('Unsupported label manifest');
 const result={...manifest,templates:{},cases:0};await mkdir(path.join(directory,'bundled/templates'),{recursive:true});
 const copy=async(file,target,expected)=>{if(typeof file!=='string'||!/^[a-zA-Z0-9_./-]+$/.test(file)||file.split('/').some(p=>!p||p==='..'||p==='.'))throw Error('Unsafe template label path');const bytes=await readFile(path.join(directory,file)),hash=createHash('sha256').update(bytes).digest('hex');if(expected&&hash!==expected)throw Error('Template label hash mismatch: '+file);await copyFile(path.join(directory,file),path.join(directory,target));return hash;};
 for(const [field,hashField]of [['dictionary','dictionarySha256'],['schema','schemaSha256']]){result[field]='bundled/'+path.basename(manifest[field]);result[hashField]=await copy(manifest[field],result[field],manifest[hashField]);}
 for(const [id,row]of Object.entries(manifest.templates)){
  if(!row.file)continue;
  const key=createHash('sha256').update(id).digest('hex'),file='bundled/templates/'+key+'.json.gz',index='bundled/templates/'+key+'-index.json';
  const sha256=await copy(row.file,file,row.sha256);await writeFile(path.join(directory,index),JSON.stringify({templateId:id,cases:{}})+'\n');result.templates[id]={...row,file,index,sha256};
 }
 await writeFile(path.join(directory,'bundled-manifest.json'),JSON.stringify(result,null,2)+'\n');
 return {templates:Object.keys(result.templates).length,archiveCases:0,directory};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(await bundleTemplateLabels(process.argv[2]??fileURLToPath(new URL('../src/web/assets/scenario-labels',import.meta.url)))));
