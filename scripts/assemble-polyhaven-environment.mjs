import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const tools=process.argv[2];if(!tools)throw Error('Pass the node_modules directory containing gltf-transform and meshoptimizer');
const {ALL_EXTENSIONS}=await import(pathToFileURL(path.join(tools,'@gltf-transform/extensions/dist/index.js')));
const {NodeIO}=await import(pathToFileURL(path.join(tools,'@gltf-transform/core/dist/index.js')));
const sharp=createRequire(path.join(tools,'package.json'))('sharp');
const {prune,weld,simplify,textureCompress}=await import(pathToFileURL(path.join(tools,'@gltf-transform/functions/dist/index.js')));
const {MeshoptSimplifier}=await import(pathToFileURL(path.join(tools,'meshoptimizer/index.js')));await MeshoptSimplifier.ready;
const base='src/web/assets/polyhaven/modular_factory_facade',source=JSON.parse(await fs.readFile(base+'/modular_factory_facade_1k.gltf','utf8'));
for(const [name,floors,wide,deep] of [['factory-hall',2,6,4],['brick-offices',4,4,4],['brick-campus',3,6,3]]){
 const doc=structuredClone(source),nodes=[];
 const add=(index,x,y,z,angle=0)=>nodes.push({mesh:source.nodes[index].mesh,name:source.nodes[index].name,translation:[x,y,z],rotation:[0,Math.sin(angle/2),0,Math.cos(angle/2)]});
 for(let side=0;side<4;side++){
  const count=side%2?deep:wide,angle=side*Math.PI/2,width=wide*3,depth=deep*3;
  for(let bay=0;bay<count;bay++){
   const u=(bay+1)*3-count*1.5,x=Math.cos(angle)*u+Math.sin(angle)*(side%2?width:depth)/2,z=-Math.sin(angle)*u+Math.cos(angle)*(side%2?width:depth)/2;
   for(let floor=0;floor<floors;floor++){
    if(name==='factory-hall'&&side===0&&floor===0&&bay===2)continue;
    if(name==='factory-hall'&&side===0&&floor===0&&bay===3){add(135,x,0,z,angle);add(181,x,0,z,angle);continue;}
    const door=side===0&&bay===Math.floor(count/2)&&floor===0;
    add(door?101:103,x,floor*3,z,angle);add(door?175:22,x,floor*3,z,angle);add(80,x,floor*3+2.9,z,angle);
   }
   add(90,x,floors*3,z,angle);
  }
 }
 for(let x=0;x<wide;x++)for(let z=0;z<deep;z++)nodes.push({mesh:source.nodes[100].mesh,name:'roof_panel',translation:[(x+1)*3-wide*1.5,floors*3,depthCoordinate(z,deep)],rotation:[-Math.SQRT1_2,0,0,Math.SQRT1_2]});
 function depthCoordinate(z,deep){return deep*1.5-z*3;}
 doc.nodes=nodes;doc.scenes=[{name,nodes:nodes.map((_,i)=>i)}];doc.scene=0;doc.asset.extras={source:'https://polyhaven.com/a/modular_factory_facade',license:'CC0-1.0',assembly:'Generic illustrative brick building, not an authored school or hospital'};
 await fs.writeFile(base+'/'+name+'.gltf',JSON.stringify(doc));
 const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
 for(const [level,ratio,error] of [['near',.65,.0003],['mid',.12,.008],['far',.025,.035]]){
  const model=await io.read(base+'/'+name+'.gltf');await model.transform(prune(),weld(),simplify({simplifier:MeshoptSimplifier,ratio,error,lockBorder:level==='near'}),textureCompress({encoder:sharp,targetFormat:'webp',resize:level==='near'?[1024,1024]:level==='mid'?[512,512]:[256,256],quality:85}));
  const out='src/web/assets/lod/polyhaven-buildings';await fs.mkdir(out,{recursive:true});await io.write(out+'/'+name+'-'+level+'.glb',model);
 }
 console.log('Built',name);
}

