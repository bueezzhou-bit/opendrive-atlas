import {readFile,writeFile,copyFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseXml,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad,sampleViewerRoad} from '../src/domain/viewer-map.js';
const staged=process.argv[2],resultFile=process.argv[3];if(!staged||!resultFile)throw Error('Pass staging folder and native results');
const base=new URL('../src/web/assets/scenario-library/',import.meta.url);
const checks=JSON.parse(await readFile(resultFile,'utf8')),matches=JSON.parse(await readFile(staged+'/map-matches.json','utf8'));
const index=JSON.parse(await readFile(new URL('road-rules/index.json',base),'utf8')),original=JSON.parse(await readFile(new URL('road-rules/specifications.json',base),'utf8'));
if(checks.some(r=>index.entries.find(e=>e.ruleItemId===r.id)?.executionReview))throw Error('Refusing to overwrite execution-reviewed packages with a bootstrap map match');
const successful=checks.filter(r=>r.ended&&!r.error),geometries=new Map();
await mkdir(new URL('road-rules/maps/',base),{recursive:true});
for(const result of successful){
 const match=matches.find(m=>m.id===result.id),entry=index.entries.find(e=>e.ruleItemId===result.id);
 if(!match||!entry)throw Error('Missing rule match');
 const xml=await readFile(staged+'/'+result.id+'/map.xodr','utf8');
 if(createHash('sha256').update(xml).digest('hex')!==match.mapSha256)throw Error('Map hash mismatch');
 const previewKey=match.sourceId;
 if(!geometries.has(previewKey)){
  const shapes=[],signals=[];let vertices=0;
  for(const node of children(parseXml(xml),'road')){
   const road=parseViewerRoad(node),mesh=sampleViewerRoad(road,Math.max(2,road.length/160),[0,0,0]);
   vertices+=mesh.positions.length/3;
   if(vertices>180000)throw Error('Geometry budget exceeded '+previewKey);
   shapes.push({positions:Array.from(mesh.positions),white:Array.from(mesh.white),yellow:Array.from(mesh.yellow)});
  }
  const file='road-rules/maps/'+previewKey+'.json';
  await writeFile(new URL(file,base),JSON.stringify({shapes,signals}));geometries.set(previewKey,file);
 }
 for(const name of ['map.xodr','scene.xosc','preview.json','replay.bin'])await copyFile(staged+'/'+result.id+'/'+name,new URL('road-rules/'+result.id+'/'+name,base));
 const provenance={...match,native:{ended:result.ended,duration:result.duration,frames:result.frames},matchedAt:'2026-11-11'};
 await writeFile(new URL('road-rules/'+result.id+'/map-source.json',base),JSON.stringify(provenance,null,2)+'\n');
 const spec=original.find(r=>r.id===result.id);
 entry.mapPreview=geometries.get(previewKey);entry.environment=match.reason;entry.mapMatch=provenance;
 entry.facets.road=[match.reason,match.sourceName];
 entry.description=spec.title+'。地图匹配：'+match.sourceName+'；轨迹已按对应车道与高程重建。';
 entry.issues=entry.issues.filter(t=>!t.includes('当前地图为参考轨迹承载路面'));
 entry.issues.push('地图匹配说明：'+match.reason+'。特殊设施、天气与外部输入仍按测试说明逐项验收。');
 const specification={...spec,mapMatch:provenance};await writeFile(new URL('road-rules/'+result.id+'/specification.json',base),JSON.stringify(specification,null,2)+'\n');
}
await writeFile(new URL('road-rules/index.json',base),JSON.stringify(index,null,2)+'\n');
await writeFile(staged+'/published.json',JSON.stringify({updated:successful.length,failed:checks.filter(r=>r.error),maps:[...geometries.keys()]},null,2)+'\n');
console.log('Published',successful.length,'maps',geometries.size);
