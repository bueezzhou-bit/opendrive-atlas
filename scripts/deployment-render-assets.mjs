import {readFile,readdir,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {bundledModelFiles,skyFiles} from '../src/domain/bundled-assets.js';
import {validateImageContainer} from './render-image-validation.mjs';

const assetPrefix='src/web/assets/',inventoryName=assetPrefix+'render-resources.manifest.json';
const retiredModels=new Set(['route-car/car-concept.glb','route-car/sedan.glb',...['pedestrian','cyclist','motorcyclist'].flatMap(name=>['scenario-actors/'+name+'.glb','scenario-actors/'+name+'-v2.glb'])].map(file=>assetPrefix+file));
const media=/\.(?:glb|gltf|png|jpg|jpeg|webp|gif|bmp|avif|ktx2?|hdr|ico)$/i;
const slash=value=>value.replaceAll('\\','/');
function safeAssetFile(file){if(typeof file!=='string'||!file.startsWith(assetPrefix)||file.includes('\\')||file.includes('\0')||file.split('/').some(part=>!part||part.startsWith('.'))||path.posix.normalize(file)!==file)throw Error('Unsafe render asset path');return file;}
export function modelResourcePath(model,uri){
 if(typeof uri!=='string'||uri.includes('\\')||uri.includes('\0'))throw Error('Invalid model resource URI: '+model);
 const url=new URL(uri,'http://atlas.invalid/'+model.slice('src/web/'.length));if(url.origin!=='http://atlas.invalid'||!url.pathname.startsWith('/assets/'))throw Error('Model dependency must remain in bundled assets: '+model);
 return safeAssetFile('src/web'+decodeURIComponent(url.pathname));
}
export function readModelDocument(bytes,file){
 if(file.endsWith('.gltf'))return {json:JSON.parse(bytes.toString('utf8')),binaryBytes:0};
 if(bytes.length<20||bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('Invalid GLB header: '+file);
 let offset=12,json=null,binaryBytes=0,binary=null;
 while(offset<bytes.length){if(offset+8>bytes.length)throw Error('Truncated GLB chunk: '+file);const length=bytes.readUInt32LE(offset),type=bytes.readUInt32LE(offset+4);offset+=8;if(length%4||offset+length>bytes.length)throw Error('Invalid GLB chunk length: '+file);if(type===0x4e4f534a){if(json||offset!==20)throw Error('Invalid GLB JSON chunk: '+file);json=JSON.parse(bytes.subarray(offset,offset+length).toString('utf8').replace(/\0+$/,''));}else if(type===0x004e4942){if(binaryBytes)throw Error('Duplicate GLB BIN chunk: '+file);binaryBytes=length;binary=bytes.subarray(offset,offset+length);}offset+=length;}
 if(!json)throw Error('Missing GLB JSON: '+file);return {json,binaryBytes,binary};
}
async function walkAssets(root){const files=[];async function visit(folder){for(const entry of await readdir(path.join(root,folder),{withFileTypes:true})){if(entry.name.startsWith('.'))continue;const file=folder+'/'+entry.name;if(retiredModels.has(file))continue;if(entry.isDirectory()||entry.isSymbolicLink()&&file===assetPrefix+'scenario-actors'&&(await stat(path.join(root,file))).isDirectory())await visit(file);else if(entry.isFile())files.push(file);else throw Error('Unexpected link or non-file render asset: '+file);}}await visit(assetPrefix.slice(0,-1));return files.sort();}
async function info(root,file){safeAssetFile(file);const value=await stat(path.join(root,file)).catch(error=>{if(error.code==='ENOENT')throw Error('Render asset missing: '+file);throw error;});if(!value.isFile()||!value.size)throw Error('Empty or non-file render asset: '+file);return value;}
export async function scanRenderResources(root){
 const files=await walkAssets(root),resources=new Set(files.filter(file=>media.test(file))),models=files.filter(file=>/\.(glb|gltf)$/i.test(file)),references=[],claims=[],excludedSources=[],retiredDerivatives=[];
 for(const file of files.filter(file=>/\.(png|jpe?g|webp)$/i.test(file)))validateImageContainer(await readFile(path.join(root,file)),null,file);
 const required=[...bundledModelFiles().map(file=>assetPrefix+file),...Object.values(skyFiles).map(file=>assetPrefix+'skies/'+file)];for(const file of required){await info(root,file);resources.add(file);}
 for(const file of models){
  const {json,binaryBytes,binary}=readModelDocument(await readFile(path.join(root,file)),file);if(json.asset?.version!=='2.0')throw Error('Unsupported glTF version: '+file);const buffers=json.buffers??[],views=json.bufferViews??[],images=json.images??[];
  const dependency=async uri=>{if(uri.startsWith('data:')){const comma=uri.indexOf(',');if(comma<0||!uri.slice(0,comma).endsWith(';base64'))throw Error('Invalid embedded model resource: '+file);return Buffer.from(uri.slice(comma+1),'base64').length;}const resource=modelResourcePath(file,uri),entry=await info(root,resource);resources.add(resource);references.push({model:file,file:resource});return entry.size;};
  for(const [index,buffer]of buffers.entries()){if(!Number.isSafeInteger(buffer.byteLength)||buffer.byteLength<0)throw Error('Invalid glTF buffer length: '+file);if(buffer.uri){if(await dependency(buffer.uri)<buffer.byteLength)throw Error('Truncated model buffer: '+file);}else if(index!==0||binaryBytes<buffer.byteLength||binaryBytes-buffer.byteLength>3)throw Error('Invalid embedded GLB buffer: '+file);}
  for(const view of views){if(!Number.isSafeInteger(view.buffer)||!buffers[view.buffer]||!Number.isSafeInteger(view.byteOffset??0)||!Number.isSafeInteger(view.byteLength)||(view.byteOffset??0)<0||view.byteLength<0||(view.byteOffset??0)+view.byteLength>buffers[view.buffer].byteLength)throw Error('Model bufferView exceeds buffer: '+file);}
  for(const [index,image]of images.entries()){if(image.uri){await dependency(image.uri);if(image.uri.startsWith('data:'))validateImageContainer(Buffer.from(image.uri.slice(image.uri.indexOf(',')+1),'base64'),image.mimeType??image.uri.slice(5,image.uri.indexOf(';')),file+' image '+index);}else{if(!Number.isSafeInteger(image.bufferView)||!views[image.bufferView])throw Error('Invalid embedded model image: '+file);const view=views[image.bufferView],buffer=buffers[view.buffer],uri=buffer.uri;let data;if(uri?.startsWith('data:'))data=Buffer.from(uri.slice(uri.indexOf(',')+1),'base64');else if(uri)data=await readFile(path.join(root,modelResourcePath(file,uri)));else data=binary;validateImageContainer(data.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength),image.mimeType,file+' image '+index);}}
  for(const texture of json.textures??[])if(texture.source!==undefined&&(!Number.isSafeInteger(texture.source)||!images[texture.source]))throw Error('Invalid model texture source: '+file);
 }
 for(const manifest of files.filter(file=>file!==inventoryName&&!file.includes('/scenario-library/')&&(/manifest[^/]*\.json$/i.test(file)||file.endsWith('/sources.json')))){
  const data=JSON.parse(await readFile(path.join(root,manifest),'utf8')),folder=path.posix.dirname(manifest),traffic=manifest===assetPrefix+'traffic-assets.manifest.json'||manifest===assetPrefix+'traffic-update.manifest.json';
  function visit(value,field='',repairHistory=false){if(!value||typeof value!=='object')return;if(['legacyDerivative','previousDerivative'].includes(field)){retiredDerivatives.push({manifest,file:value.file});return;}repairHistory||=field==='textureRepairs';const declared=value.file??value.path;if(typeof declared==='string'&&(value.sha256!==undefined||value.bytes!==undefined)){
   if(declared.startsWith('output/'))excludedSources.push({manifest,file:declared});else{const file=declared.startsWith(assetPrefix)?safeAssetFile(declared):safeAssetFile((traffic?assetPrefix:folder+'/')+declared);if(value.sha256!==undefined&&!/^[a-f0-9]{64}$/.test(value.sha256)||value.bytes!==undefined&&(!Number.isSafeInteger(value.bytes)||value.bytes<1))throw Error('Invalid render manifest fingerprint: '+manifest);if(repairHistory&&retiredModels.has(file))retiredDerivatives.push({manifest,file});else claims.push({manifest,file,bytes:value.bytes,sha256:value.sha256});}
  }for(const [key,next]of Object.entries(value))visit(next,key,repairHistory);}visit(data);
 }
 for(const claim of claims)await info(root,claim.file);
 return {resources:[...resources].sort(),models,references,claims,excludedSources,retiredDerivatives};
}
async function fingerprint(root,file,cache){if(!cache.has(file)){const entry=await info(root,file),hash=createHash('sha256');for await(const bytes of createReadStream(path.join(root,file)))hash.update(bytes);cache.set(file,{file,bytes:entry.size,sha256:hash.digest('hex')});}return cache.get(file);}
async function verifyClaims(root,claims,cache){for(const claim of claims){const actual=await fingerprint(root,claim.file,cache);if(claim.bytes!==undefined&&actual.bytes!==claim.bytes)throw Error('Render asset size mismatch: '+claim.file+' ('+claim.manifest+')');if(claim.sha256!==undefined&&actual.sha256!==claim.sha256)throw Error('Render asset checksum mismatch: '+claim.file+' ('+claim.manifest+')');}}
export async function buildRenderInventory(root){
 const scan=await scanRenderResources(root),cache=new Map();await verifyClaims(root,scan.claims.filter(row=>row.manifest!==inventoryName),cache);const resources=[];for(const file of scan.resources)resources.push(await fingerprint(root,file,cache));return {version:1,scope:'Bundled models, model dependencies, images and HDR environments; source archives and user data excluded.',resources};
}
export async function checkRenderResources(root){
 const scan=await scanRenderResources(root),inventory=JSON.parse(await readFile(path.join(root,inventoryName),'utf8'));if(inventory.version!==1||!Array.isArray(inventory.resources))throw Error('Invalid render resource inventory');
 const files=new Set();for(const row of inventory.resources){safeAssetFile(row.file);if(files.has(row.file)||!Number.isSafeInteger(row.bytes)||row.bytes<1||!/^[a-f0-9]{64}$/.test(row.sha256))throw Error('Invalid render inventory entry');files.add(row.file);}
 const actual=new Set(scan.resources),missing=[...files].filter(file=>!actual.has(file)),unlisted=[...actual].filter(file=>!files.has(file));if(missing.length||unlisted.length)throw Error('Render inventory differs: '+JSON.stringify({missing,unlisted}));
 const cache=new Map();await verifyClaims(root,[...scan.claims,...inventory.resources.map(row=>({...row,manifest:inventoryName}))],cache);
 return {models:scan.models.length,modelDependencies:scan.references.length,resources:files.size,hashedResources:files.size,bytes:inventory.resources.reduce((n,row)=>n+row.bytes,0),declaredManifests:new Set(scan.claims.map(row=>row.manifest)).size,excludedSourceArchives:scan.excludedSources.length,excludedHistoricalModels:scan.retiredDerivatives.length};
}
