/** Import complete, pinned CARLA parser-test maps without altering source XML. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {parseXml,children,child} from '../src/domain/xml-lite.js';
import {parseViewerRoad,profileValue} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';

const revision='5929b67cc414b611b701ad251fe1e6d30f465bba';
const repository='https://github.com/carla-simulator/opendrive-test-files';
const base=`https://raw.githubusercontent.com/carla-simulator/opendrive-test-files/${revision}`;
const hashes=[
 '15794f0dff5911837e6059ed628618ad666b3526748b698c0be25cdef7b27f70',
 'a6f47c763e09cdf34e759540eef8ef9399e2d899d8eaa33054a5203bceb5494b',
 'a711706c130c12b788538439fa326f95c92b2486cff810c3001e8c5e04098299',
 '1f334fab0f430819a93ad9f0c4a18cec8ff0c4d208412fa77eabaacdb327360d',
 'd01a356d8f5bfb2e508347d08cfaa09f4f395062187038ba8b4212141e354e37',
 '0e1d68c9a37a6052b95d76c8bdee32da879deac7e8a82566e8bd1d57b2fa5abc',
 'b76247ec1796b072df79c018402cb7f3312a91c3c09af044954a7f4df06b4ef2'
];
const sha=data=>createHash('sha256').update(data).digest('hex');
const args=process.argv.slice(2);
if(args.length&&(args.length!==2||args[0]!=='--source-dir'||!args[1]))throw Error('Usage: node scripts/import-carla-templates.mjs [--source-dir DIRECTORY]');
const sourceDirectory=args.length?resolve(args[1]):null;
const output=resolve('src/web/templates'),catalogPath=join(output,'source-catalog.json');
const catalog=JSON.parse(await readFile(catalogPath,'utf8'));
async function load(path,localName){
 if(sourceDirectory)return readFile(join(sourceDirectory,localName));
 const response=await fetch(`${base}/${path}`);if(!response.ok)throw Error(`${path}: HTTP ${response.status}`);
 const data=Buffer.from(await response.arrayBuffer());if(data.length>4*1024*1024)throw Error('Source exceeds bounded map size');return data;
}
const licenseText=(await load('LICENSE','CARLA-LICENSE.txt')).toString('utf8');
if(!licenseText.startsWith('MIT License')||!licenseText.includes('Copyright (c) 2019 Computer Vision Center'))throw Error('Unexpected source license');
const license={id:'MIT',holder:'Computer Vision Center (CVC), Universitat Autonoma de Barcelona (UAB)',year:2019,url:`${base}/LICENSE`,notice:licenseText};
await mkdir(output,{recursive:true});
await writeFile(join(output,'CARLA-LICENSE.txt'),licenseText);
const imported=[];
for(let i=0;i<hashes.length;i++){
 const town=`Town0${i+1}`,source=`${town}.xodr`,bytes=await load(`OpenDrive/${source}`,source);
 if(sha(bytes)!==hashes[i])throw Error(`Pinned source hash mismatch: ${source}`);
 const xml=bytes.toString('utf8'),root=parseXml(xml),roadNodes=children(root,'road'),junctionNodes=children(root,'junction');
 const roads=roadNodes.map(parseViewerRoad),roadIds=roadNodes.map(r=>r.attributes.id),junctionIds=junctionNodes.map(j=>j.attributes.id);
 const roadSet=new Set(roadIds),junctionSet=new Set(junctionIds);
 for(const r of roads)for(const l of r.links)if(!(l.elementType==='road'?roadSet:junctionSet).has(l.elementId))throw Error(`${source}: external road link`);
 for(const j of junctionNodes)for(const c of children(j,'connection'))for(const k of ['incomingRoad','connectingRoad','linkedRoad'])if(c.attributes[k]&&!roadSet.has(c.attributes[k]))throw Error(`${source}: external junction reference`);
 const lines=roads.map(r=>{const count=Math.max(2,Math.min(500,Math.ceil(r.length/3)));return Array.from({length:count+1},(_,j)=>{const s=r.length*j/count;return {...pointOnRoad(r,s),z:profileValue(r.elevation,s)};});});
 const points=lines.flat(),bounds={};for(const k of ['x','y','z'])bounds[k]=[Math.min(...points.map(p=>p[k])),Math.max(...points.map(p=>p[k]))];
 const center=Object.fromEntries(Object.entries(bounds).map(([k,[a,b]])=>[k,(a+b)/2]));
 const scale=440/Math.max(bounds.x[1]-bounds.x[0],bounds.y[1]-bounds.y[0],1);
 const paths=lines.map((line,j)=>{
  const r=roads[j],width=Math.max(3.5,...r.sections.map(s=>s.lanes.reduce((n,l)=>n+(Number(l.widths?.[0]?.a)||3.5),0)));
  const d=line.map((p,k)=>`${k?'L':'M'}${(30+(p.x-bounds.x[0])*scale).toFixed(2)},${(30+(bounds.y[1]-p.y)*scale).toFixed(2)}`).join(' ');
  return `<path d="${d}" stroke="#465961" stroke-width="${Math.max(1,width*scale).toFixed(2)}"/><path d="${d}" stroke="#e8e3b7" stroke-width=".45"/>`;
 });
 const id=`source-carla-${town.toLowerCase()}`,name=`完整城市路网 · CARLA ${town}`;
 const payload={id,name,category:'other',source,sourceProvider:'CARLA parser-test maps',sourceUrl:`${base}/OpenDrive/${source}`,sourceRepository:repository,sourceRevision:revision,sourceSha256:hashes[i],sourceBytes:bytes.length,license,center,roadIds,junctionIds,boundaryPorts:[],evidence:'CARLA 官方解析器测试资源（2019 固定版本）；完整地图 XML、所有道路、车道段、连接与高程原样保留；无边界裁切。不是当前 CARLA 发布包的新版地图；源文件未包含交通信号灯与三维场景资产。',xml,thumbnail:`/templates/${id}.svg`};
 await writeFile(join(output,id+'.json'),JSON.stringify(payload));
 await writeFile(join(output,id+'.svg'),`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500"><title>CARLA ${town} complete source road network</title><rect width="500" height="500" fill="#afc6a8"/><g fill="none" stroke-linejoin="round">${paths.join('')}</g></svg>`);
 imported.push(Object.fromEntries(Object.entries(payload).filter(([k])=>!['xml','boundaryPorts','license'].includes(k))));
}
catalog.templates=catalog.templates.filter(t=>!t.id.startsWith('source-carla-')).concat(imported);
catalog.counts={};for(const t of catalog.templates)catalog.counts[t.category]=(catalog.counts[t.category]||0)+1;
catalog.sources=(catalog.sources||[{source:catalog.source,sha256:catalog.sha256}]).filter(s=>s.repository!==repository);
catalog.sources.push({provider:'CARLA parser-test maps',repository,revision,license:{id:'MIT',url:license.url,noticeFile:'/templates/CARLA-LICENSE.txt'},maps:imported.map(t=>({source:t.source,sha256:t.sourceSha256,bytes:t.sourceBytes}))});
await writeFile(catalogPath,JSON.stringify(catalog,null,2)+'\n');
console.log(JSON.stringify({templates:imported.map(t=>({id:t.id,roads:t.roadIds.length,junctions:t.junctionIds.length,sourceBytes:t.sourceBytes})),totalTemplates:catalog.templates.length,counts:catalog.counts}));
