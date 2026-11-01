import {createReadStream} from 'node:fs';
import {writeFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {readMapStream,profileValue} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
const source=process.argv[2]??'chongqing_10km_repaired.xodr';
const destination=process.argv[3]??'output/template-review/source-index.json';
const roads=[];
await readMapStream(createReadStream(source,{encoding:'utf8'}),r=>{
 const n=Math.max(6,Math.min(240,Math.ceil(r.length/8))),points=Array.from({length:n+1},(_,i)=>{const s=r.length*i/n,p=pointOnRoad(r,s);return [p.x,p.y,profileValue(r.elevation,s),p.heading];});
 let turn=0,absoluteTurn=0;for(let i=1;i<points.length;i++){const d=Math.atan2(Math.sin(points[i][3]-points[i-1][3]),Math.cos(points[i][3]-points[i-1][3]));turn+=d;absoluteTurn+=Math.abs(d);}
 const sections=r.sections.map(s=>({s:s.s,lanes:s.lanes.filter(l=>l.id!==0).map(l=>({id:l.id,type:l.type,width:l.widths[0]?.a??0}))}));
 roads.push({id:r.id,name:r.name,length:r.length,junction:r.junction,type:r.environmentType,links:r.links,sections,points,turn,absoluteTurn});
});
await mkdir(dirname(destination),{recursive:true});await writeFile(destination,JSON.stringify(roads));
console.log(JSON.stringify({roads:roads.length,loopCandidates:roads.filter(r=>Math.abs(r.turn)>Math.PI).length}));
