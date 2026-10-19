import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const [tools,source,prefix,mode]=process.argv.slice(2);
if(!tools||!source||!prefix)throw Error('Usage: node scripts/prepare-community-lod.mjs NODE_MODULES SOURCE_GLB OUTPUT_PREFIX');
const {NodeIO}=await import(pathToFileURL(path.join(tools,'@gltf-transform/core/dist/index.js')));
const {ALL_EXTENSIONS}=await import(pathToFileURL(path.join(tools,'@gltf-transform/extensions/dist/index.js')));
const {prune,weld,simplify,textureCompress,dedup,flatten,join,normals}=await import(pathToFileURL(path.join(tools,'@gltf-transform/functions/dist/index.js')));
const {MeshoptSimplifier}=await import(pathToFileURL(path.join(tools,'meshoptimizer/index.js')));await MeshoptSimplifier.ready;
const sharp=createRequire(path.join(tools,'package.json'))('sharp'),io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
await fs.mkdir(path.dirname(prefix),{recursive:true});
const levels=prefix.includes('chinese-')?[['near',.035,.004,1024],['mid',.009,.012,512],['far',.002,.03,256]]:[['near',1,0,1024],['mid',.45,.002,512],['far',.15,.008,256]];
for(const [level,ratio,error,size] of levels){
 const doc=await io.read(mode==='prepared'?`${source}-${level}.glb`:source);
 if(prefix.includes('pavilion'))for(const m of doc.getRoot().listMaterials()){
  const c=m.getBaseColorFactor();m.setBaseColorFactor(c.map(v=>Math.round(v*10000)/10000)).setRoughnessFactor(.78).setName('Pavilion material');
 }
 if(prefix.includes('pavilion')&&level!=='near')for(const mesh of doc.getRoot().listMeshes())for(const primitive of mesh.listPrimitives())for(const semantic of ['TEXCOORD_0','NORMAL','TANGENT'])primitive.setAttribute(semantic,null);
 await doc.transform(dedup(),flatten(),join(),weld(),...(mode==='prepared'?[]:[simplify({simplifier:MeshoptSimplifier,ratio,error})]),...(prefix.includes('pavilion')&&level!=='near'?[normals()]:[]),prune(),textureCompress({encoder:sharp,targetFormat:'webp',resize:[size,size],quality:90}));
 await io.write(`${prefix}-${level}.glb`,doc);console.log(level,doc.getRoot().listMeshes().reduce((sum,m)=>sum+m.listPrimitives().reduce((n,p)=>n+(p.getIndices()?.getCount()??p.getAttribute('POSITION')?.getCount()??0)/3,0),0));
}


