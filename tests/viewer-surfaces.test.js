import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const vendor=new URL('../vendor/three.module.js',import.meta.url).href,source=(await readFile(new URL('../src/web/viewer-surfaces.js',import.meta.url),'utf8')).replace("from 'three'",'from '+JSON.stringify(vendor));
const {surfaceMaterial}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
function images(){const previous=globalThis.document,created=[];globalThis.document={createElementNS(){const events=new Map(),image={complete:false,naturalWidth:4,naturalHeight:4,addEventListener:(name,fn)=>events.set(name,fn),removeEventListener:name=>events.delete(name),emit(name){this.complete=name==='load';events.get(name)?.call(this,{type:name});}};created.push(image);return image;}};return {created,restore(){if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}};}
const renderer={capabilities:{getMaxAnisotropy:()=>8}};

test('surface maps bind only decoded images and failed normals leave geometric normals active',()=>{
 const mock=images();let material;try{material=surfaceMaterial('asphalt_02',0xffffff,renderer);assert.equal(material.map,null);assert.equal(material.normalMap,null);assert.equal(material.roughnessMap,null);assert.equal(mock.created.length,3);
  const find=suffix=>mock.created.find(image=>image.src.endsWith(suffix));find('_diff.jpg').emit('load');assert.equal(material.map.image.naturalWidth,4);assert.equal(material.normalMap,null);
  find('_nor_gl.jpg').emit('error');find('_rough.jpg').emit('load');assert.equal(material.normalMap,null);assert.equal(material.userData.surfaceTextures.normalMap.status,'failed');assert.equal(material.userData.surfaceTextures.map.status,'loaded');assert(material.roughnessMap.image);
 }finally{material?.dispose();mock.restore();}
});
test('late successful textures do not attach to a disposed material',()=>{
 const mock=images();try{const material=surfaceMaterial('asphalt_02',0xffffff,renderer);mock.created[0].emit('load');let released=0;material.map.addEventListener('dispose',()=>released++);material.dispose();mock.created[1].emit('load');mock.created[2].emit('load');assert.equal(released,1);assert.equal(material.normalMap,null);assert.equal(material.roughnessMap,null);
 }finally{mock.restore();}
});
