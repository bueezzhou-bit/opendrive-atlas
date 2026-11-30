import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {bundledModelFiles,skyFiles} from '../src/domain/bundled-assets.js';
import {buildRenderInventory,checkRenderResources,modelResourcePath,readModelDocument} from '../scripts/deployment-render-assets.mjs';
import {pngImage} from './fixtures/png-image.js';

const asset='src/web/assets/';
function glb(json){const raw=Buffer.from(JSON.stringify(json)),body=Buffer.alloc(Math.ceil(raw.length/4)*4,32);raw.copy(body);const result=Buffer.alloc(20+body.length);result.writeUInt32LE(0x46546c67,0);result.writeUInt32LE(2,4);result.writeUInt32LE(result.length,8);result.writeUInt32LE(body.length,12);result.writeUInt32LE(0x4e4f534a,16);body.copy(result,20);return result;}
async function fixture(t){const root=await mkdtemp(path.join(tmpdir(),'atlas-render-assets-'));t.after(()=>rm(root,{recursive:true,force:true}));const put=async(file,data)=>{await mkdir(path.dirname(path.join(root,file)),{recursive:true});await writeFile(path.join(root,file),data);};const empty={asset:{version:'2.0'},scene:0,scenes:[{nodes:[]}],nodes:[]};for(const file of bundledModelFiles())await put(asset+file,file.endsWith('.gltf')?JSON.stringify(empty):glb(empty));for(const file of Object.values(skyFiles))await put(asset+'skies/'+file,'hdr-fixture');const freeze=async()=>put(asset+'render-resources.manifest.json',JSON.stringify(await buildRenderInventory(root)));return {root,put,freeze,empty};}
test('render inventory covers all configured LODs and model image/buffer dependencies',async t=>{
 const {root,put,freeze,empty}=await fixture(t);await put(asset+'test/model.gltf',JSON.stringify({...empty,buffers:[{uri:'mesh.bin',byteLength:4}],bufferViews:[{buffer:0,byteLength:4}],images:[{uri:'material.png'}]}));await put(asset+'test/mesh.bin','mesh');await put(asset+'test/material.png',pngImage());await freeze();const result=await checkRenderResources(root);assert.equal(result.modelDependencies,2);assert.equal(result.models,bundledModelFiles().length+1);assert.equal(result.resources,result.hashedResources);await rm(path.join(root,asset+'test/material.png'));await assert.rejects(checkRenderResources(root),/Render asset missing.*material.png/);
});
test('inventory rejects missing runtime models, same-size corruption and unreviewed resource additions',async t=>{
 const {root,put,freeze}=await fixture(t);await put(asset+'test.png',pngImage(1));await freeze();assert.equal(pngImage(1).length,pngImage(2).length);await put(asset+'test.png',pngImage(2));await assert.rejects(checkRenderResources(root),/checksum mismatch/);await put(asset+'test.png',pngImage(1));await put(asset+'unreviewed.png',pngImage());await assert.rejects(checkRenderResources(root),/inventory differs/);await rm(path.join(root,asset+'unreviewed.png'));await rm(path.join(root,asset+bundledModelFiles().find(file=>file.endsWith('-near.glb'))));await assert.rejects(checkRenderResources(root),/Render asset missing/);
});
test('container and buffer bounds reject broken models without accepting traversal or remote dependencies',async t=>{
 const {root,put,freeze,empty}=await fixture(t);const broken=glb(empty);broken.writeUInt32LE(999,8);assert.throws(()=>readModelDocument(broken,'broken.glb'),/header/);
 await put(asset+'test/model.gltf',JSON.stringify({...empty,buffers:[{uri:'mesh.bin',byteLength:4}],bufferViews:[{buffer:0,byteOffset:3,byteLength:4}]}));await put(asset+'test/mesh.bin','mesh');await assert.rejects(freeze(),/bufferView exceeds/);
 for(const uri of ['../../outside.png','https://example.invalid/assets/normal.png','..%2f..%2fprivate.png','file:///C:/private.png'])assert.throws(()=>modelResourcePath(asset+'model/test.gltf',uri));assert.equal(modelResourcePath(asset+'model/test.gltf','pbr/normal%20map.png?rev=1'),asset+'model/pbr/normal map.png');
});
test('source archives remain outside runtime checks while invalid manifest claims are rejected',async t=>{
 const {root,put,freeze}=await fixture(t);await put(asset+'source/manifest.json',JSON.stringify({original:{file:'output/source.zip',bytes:9,sha256:'0'.repeat(64)}}));await freeze();assert.equal((await checkRenderResources(root)).excludedSourceArchives,1);await put(asset+'source/manifest.json',JSON.stringify({files:[{file:'../private.png',bytes:1,sha256:'0'.repeat(64)}]}));await assert.rejects(checkRenderResources(root),/Unsafe render asset path/);
});
test('ignored retired actor exports do not become fresh-device dependencies',async t=>{
 const {root,put,freeze}=await fixture(t);await put(asset+'route-car/car-concept.glb','retired-workstation-export');await put(asset+'scenario-actors/pedestrian-v2.glb','retired-workstation-export');await put(asset+'scenario-actors/manifest.json',JSON.stringify({legacyDerivative:{file:'pedestrian-v2.glb',bytes:99,sha256:'0'.repeat(64)},textureRepairs:[{file:'pedestrian-v2.glb',bytes:99,sha256:'0'.repeat(64)}]}));await freeze();await rm(path.join(root,asset+'route-car/car-concept.glb'));await rm(path.join(root,asset+'scenario-actors/pedestrian-v2.glb'));const result=await checkRenderResources(root);assert.equal(result.models,bundledModelFiles().length);assert.equal(result.excludedHistoricalModels,2);
});
