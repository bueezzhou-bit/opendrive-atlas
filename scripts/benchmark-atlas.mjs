import {readFile,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {readMapStream,sampleViewerRoad} from '../src/domain/viewer-map.js';
import path from 'node:path';
import os from 'node:os';

const args=process.argv.slice(2),out=args.indexOf('--output');
const paths=out<0?args:args.filter((_,i)=>i!==out&&i!==out+1);
if(!paths.length||paths.some(name=>path.extname(name).toLowerCase()!=='.xodr'))throw Error('Provide OpenDRIVE .xodr files; optional --output <new-json-file>');
const report={date:'2026-11-16',node:process.versions.node,platform:process.platform,cpu:os.cpus()[0]?.model,scope:'Local sequential parsing/mesh sampling; no browser or simulator throughput claim',maps:[]};
for(const name of paths){
 const bytes=await readFile(name),trials=[];
 for(let iteration=0;iteration<3;iteration++){
  let roads=0,vertices=0;const started=performance.now();
  await readMapStream(new Blob([bytes]).stream().pipeThrough(new TextDecoderStream()),road=>{roads++;const mesh=sampleViewerRoad(road,5,[0,0,0]);vertices+=mesh.positions.length/3;});
  trials.push({ms:performance.now()-started,roads,vertices,rssAfterBytes:process.memoryUsage().rss});
 }
 const times=trials.map(x=>x.ms).sort((a,b)=>a-b);report.maps.push({file:path.resolve(name),bytes:bytes.length,samplingStepMetres:5,trials,medianMs:times[1]});
}
report.processLifetimeMaxRssKiB=process.resourceUsage().maxRSS;
report.memoryNote='RSS is observed after each trial; lifetime maximum includes all earlier maps and is not a per-map peak.';
if(out>=0){if(!args[out+1])throw Error('--output requires a file');await writeFile(path.resolve(args[out+1]),JSON.stringify(report,null,2)+'\n',{flag:'wx'});}
console.log(JSON.stringify(report,null,2));
