import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const dataModule=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const fakeLoader=dataModule('export class GLTFLoader {constructor(manager){this.manager=manager;}loadAsync(url){return globalThis.__atlasModelFixture(this.manager,url);}}');
const source=(await readFile(new URL('../src/web/viewer-model-loader.js',import.meta.url),'utf8')).replace("from 'three'",'from '+JSON.stringify(new URL('../vendor/three.module.js',import.meta.url).href)).replace("from 'three/addons/loaders/GLTFLoader.js'",'from '+JSON.stringify(fakeLoader)).replace("from './viewer-resource.js'",'from '+JSON.stringify(new URL('../src/web/viewer-resource.js',import.meta.url).href));
const {loadBundledGLTF}=await import(dataModule(source));
test('bundled model loader preserves successful model identity',async()=>{
 const result={scene:{name:'unchanged'}};try{globalThis.__atlasModelFixture=async()=>result;assert.equal(await loadBundledGLTF('/assets/model.glb'),result);}finally{delete globalThis.__atlasModelFixture;}
});
test('a model with dropped textures is rejected and partial resources are disposed',async()=>{
 let geometries=0,materials=0,textures=0;const texture={isTexture:true,dispose(){textures++;}},material={map:texture,dispose(){materials++;}},scene={traverse(fn){fn({geometry:{dispose(){geometries++;}},material});}};
 try{globalThis.__atlasModelFixture=async manager=>{manager.itemError('/assets/pbr/normal.png');return {scene};};await assert.rejects(loadBundledGLTF('/assets/model.glb'),error=>error.code==='MODEL_DEPENDENCY_MISSING'&&error.resources[0]==='/assets/pbr/normal.png');assert.deepEqual([geometries,materials,textures],[1,1,1]);}finally{delete globalThis.__atlasModelFixture;}
});
test('model failures remain failures and embedded resource diagnostics do not print payloads',async()=>{
 try{const original=Error('model unavailable');globalThis.__atlasModelFixture=async()=>{throw original;};await assert.rejects(loadBundledGLTF('/assets/missing.glb'),error=>error===original);globalThis.__atlasModelFixture=async manager=>{manager.itemError('data:image/png;base64,private-payload');return {scene:{traverse(){}}};};await assert.rejects(loadBundledGLTF('/assets/bad.glb'),error=>error.message.includes('[embedded resource]')&&!error.message.includes('private-payload'));}finally{delete globalThis.__atlasModelFixture;}
});
