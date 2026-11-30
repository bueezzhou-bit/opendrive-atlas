import {constants} from 'node:fs';
import {readFile,writeFile,mkdir,copyFile,stat,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {readModelDocument} from './deployment-render-assets.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),folder=path.join(root,'src/web/assets/scenario-actors'),backup='D:/Atlas-runtime/asset-audit-20261117/legacy-model-backups',receiptFile=path.join(root,'output/asset-audit-20261117/legacy-texture-repair.json');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),png=Buffer.from('89504e470d0a1a0a','hex');
async function model(name){const bytes=await readFile(path.join(folder,name)),{json}=readModelDocument(bytes,name);let at=12,binary;while(at<bytes.length){const size=bytes.readUInt32LE(at);if(bytes.readUInt32LE(at+4)===0x004e4942)binary=bytes.subarray(at+8,at+8+size);at+=8+size;}return {bytes,json,binary};}
const sourceNames=['motorcycle-source.glb','pedestrian-source.glb'],sources=new Map();
for(const name of sourceNames){const data=await model(name);for(const image of data.json.images??[]){if(image.bufferView===undefined)continue;const view=data.json.bufferViews[image.bufferView],bytes=data.binary.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength);if(image.name&&bytes.subarray(0,8).equals(png)&&!sources.has(image.name))sources.set(image.name,{name,bytes,sha256:hash(bytes)});}}
await mkdir(backup,{recursive:true});const resolved=await realpath(folder);if(!resolved.startsWith(path.resolve('D:/Atlas-runtime/assets')+path.sep)&&!resolved.startsWith(path.resolve(root,'src/web/assets')+path.sep))throw Error('Unexpected model directory');
const repairs=[];
for(const name of ['motorcycle.glb','motorcyclist.glb']){
 const original=await model(name),json=structuredClone(original.json),parts=[original.binary],images=[];let length=original.binary.length;
 for(const [index,image]of json.images.entries()){const view=json.bufferViews[image.bufferView],bytes=original.binary.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength);if(bytes.subarray(0,8).equals(png))continue;const source=sources.get(image.name);if(!source)throw Error('Missing unambiguous retained source image: '+image.name);const pad=(4-length%4)%4;if(pad){parts.push(Buffer.alloc(pad));length+=pad;}image.bufferView=json.bufferViews.length;json.bufferViews.push({buffer:0,byteOffset:length,byteLength:source.bytes.length});parts.push(source.bytes);length+=source.bytes.length;images.push({index,name:image.name,source:source.name,bytes:source.bytes.length,sha256:source.sha256});}
 if(!images.length)throw Error('No malformed images remain in '+name+'; refusing a repeated repair');
 for(const key of ['meshes','nodes','accessors','animations','materials','textures','skins','scenes','scene'])if(!isDeepStrictEqual(json[key],original.json[key]))throw Error('Repair changed model semantics: '+key);
 if(!isDeepStrictEqual(json.bufferViews.slice(0,original.json.bufferViews.length),original.json.bufferViews))throw Error('Repair changed existing buffer views');
 const tail=(4-length%4)%4;if(tail){parts.push(Buffer.alloc(tail));length+=tail;}const binary=Buffer.concat(parts);if(!binary.subarray(0,original.binary.length).equals(original.binary))throw Error('Repair changed original geometry/animation bytes');json.buffers[0].byteLength=binary.length;
 const encoded=Buffer.from(JSON.stringify(json)),jsonBytes=Buffer.alloc(Math.ceil(encoded.length/4)*4,32);encoded.copy(jsonBytes);const output=Buffer.alloc(28+jsonBytes.length+binary.length);output.writeUInt32LE(0x46546c67,0);output.writeUInt32LE(2,4);output.writeUInt32LE(output.length,8);output.writeUInt32LE(jsonBytes.length,12);output.writeUInt32LE(0x4e4f534a,16);jsonBytes.copy(output,20);output.writeUInt32LE(binary.length,20+jsonBytes.length);output.writeUInt32LE(0x004e4942,24+jsonBytes.length);binary.copy(output,28+jsonBytes.length);readModelDocument(output,name);
 const backupFile=path.join(backup,name);try{await stat(backupFile);throw Error('Refusing to overwrite model backup');}catch(error){if(error.code!=='ENOENT')throw error;}await copyFile(path.join(folder,name),backupFile,constants.COPYFILE_EXCL);if(hash(await readFile(backupFile))!==hash(original.bytes))throw Error('Backup mismatch');await writeFile(path.join(folder,name),output);
 repairs.push({file:name,bytes:output.length,sha256:hash(output),previousBytes:original.bytes.length,previousSha256:hash(original.bytes),backup:backupFile,geometryAndAnimationPrefixPreserved:true,sourceImages:images});
}
const manifestFile=path.join(folder,'manifest.json'),manifest=JSON.parse(await readFile(manifestFile,'utf8'));
function update(value){if(!value||typeof value!=='object')return;const repair=repairs.find(row=>row.file===value.file);if(repair&&value.sha256){value.bytes=repair.bytes;value.sha256=repair.sha256;}for(const child of Object.values(value))update(child);}update(manifest);
manifest.textureRepairs=[...(manifest.textureRepairs??[]),...repairs.map(({backup,sourceImages,...row})=>({...row,reason:'Replaced malformed embedded PNG payloads with same-name images from retained source GLBs; geometry, materials, transforms and animation kept.',sourceImages}))];
await writeFile(manifestFile,JSON.stringify(manifest,null,2)+'\n');await writeFile(receiptFile,JSON.stringify({repairs,sourceHashes:await Promise.all(sourceNames.map(async file=>({file,sha256:hash(await readFile(path.join(folder,file)))})))},null,2)+'\n');console.log(JSON.stringify(repairs.map(row=>({file:row.file,images:row.sourceImages.length,bytes:row.bytes,backup:row.backup}))));
