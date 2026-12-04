import {createReadStream} from 'node:fs';
import {readFile,realpath,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';

export const libraryIndexes=['index.json',...['road-rules','functional-standards','functional-expansion','functional-matrix','functional-capabilities','road-rule-standard-20261123','functional-unit-standards-20261123','functional-review-20261124','runtime-remediation-20261128','parking-review-v1','motion-quality-v1'].map(name=>name+'/index.json')];
export async function fileHash(file){
 const hash=createHash('sha256');
 for await(const bytes of createReadStream(file))hash.update(bytes);
 return hash.digest('hex');
}
const inside=(root,file)=>{const relative=path.relative(root,file);return relative!==''&&!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative);};
export async function libraryResourcePath(root,value){
 if(typeof value!=='string'||!value||/[\\\x00:?#%]/.test(value)||value.split('/').some(part=>part==='..'||part==='.'))throw Error('Invalid library resource path: '+String(value));
 let base,relative;
 if(value.startsWith('/assets/scenarios/')){base=path.join(root,'src/web/assets/scenarios');relative=value.slice('/assets/scenarios/'.length);}
 else if(value.startsWith('/assets/scenario-library/')){base=path.join(root,'src/web/assets/scenario-library');relative=value.slice('/assets/scenario-library/'.length);}
 else {if(value.startsWith('/')||/^[a-zA-Z][\w+.-]*:/.test(value))throw Error('Invalid library resource path: '+value);base=path.join(root,'src/web/assets/scenario-library');relative=value;}
 const target=path.resolve(base,relative);
 if(!inside(base,target))throw Error('Invalid library resource path: '+value);
 try{
  if(!(await stat(target)).isFile())throw Error('not a regular file');
  if(!inside(await realpath(base),await realpath(target)))throw Error('resource escapes its asset root');
 }catch(error){throw Error('Library resource unavailable: '+value+' ('+error.message+')');}
 return target;
}
function entryReferences(entry){
 const values=['scenario','map','executionScenario','preview','mapPreview','standardEvidence','ruleEvidence','executionReview','unitStandardEvidence'].flatMap(key=>entry[key]==null?[]:[entry[key]]);
 if(!Array.isArray(entry.catalogs))throw Error('Invalid catalogs for template: '+entry.id);
 values.push(...entry.catalogs);
 for(const key of ['referenceReplay','controllerRecording'])if(entry[key]!==undefined){if(!entry[key]?.file)throw Error('Missing '+key+'.file for template: '+entry.id);values.push(entry[key].file);}
 if(entry.originalInputReference){values.push(entry.originalInputReference.scenario,entry.originalInputReference.map,...(entry.originalInputReference.catalogs??[]));}
 for(const source of entry.referenceSources??[])if(typeof source.url==='string'&&source.url.startsWith('/assets/'))values.push(source.url);
 return values;
}
export async function checkLibraryResources(root){
 const ids=new Set(),resources=new Set(),hashed=new Set(),indexes=[];
 for(const index of libraryIndexes){
  const indexPath=await libraryResourcePath(root,index),data=JSON.parse(await readFile(indexPath,'utf8'));
  if(!Array.isArray(data.entries)||data.files!==undefined&&!Array.isArray(data.files))throw Error('Invalid library index: '+index);
  for(const entry of data.entries){
   if(typeof entry.id!=='string'||!entry.id||ids.has(entry.id))throw Error('Missing or duplicate template ID in '+index+': '+entry.id);
   ids.add(entry.id);
   if(typeof entry.scenario!=='string'||entry.importable&&typeof entry.map!=='string')throw Error('Missing scenario/map in '+index+': '+entry.id);
   for(const value of entryReferences(entry))resources.add(await libraryResourcePath(root,value));
  }
  for(const resource of data.files??[]){
   const file=await libraryResourcePath(root,resource.file);resources.add(file);
   if(!Number.isSafeInteger(resource.bytes)||resource.bytes<0||!/^[a-f0-9]{64}$/.test(resource.sha256??''))throw Error('Invalid resource fingerprint: '+resource.file);
   if((await stat(file)).size!==resource.bytes||await fileHash(file)!==resource.sha256)throw Error('Library resource mismatch: '+resource.file);
   hashed.add(file);
  }
  indexes.push({file:index,entries:data.entries.length,declaredHashes:data.files?.length??0});
 }
 return {indexes,templates:ids.size,resources:resources.size,hashedResources:hashed.size,existenceOnlyResources:[...resources].filter(file=>!hashed.has(file)).length};
}
