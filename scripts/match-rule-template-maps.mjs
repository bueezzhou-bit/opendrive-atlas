import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseXml,child,children,descendants,serializeXml} from '../src/domain/xml-lite.js';
import {parseViewerRoad,surfacePoint} from '../src/domain/viewer-map.js';
import {lanesAt,roadTypes} from '../src/domain/scenario-road-fit-lanes.js';
const base=new URL('../src/web/assets/scenario-library/',import.meta.url);
const specs=JSON.parse(await readFile(new URL('road-rules/specifications.json',base),'utf8'));
const index=JSON.parse(await readFile(new URL('road-rules/index.json',base),'utf8'));
if(index.entries.some(e=>e.executionReview))throw Error('Execution-reviewed packages exist; use a scoped repair plan rather than remapping the entire library');
const output=process.argv[2];if(!output)throw Error('Pass an isolated output directory');
await mkdir(output,{recursive:true});
const choices=n=>{
 if(n===70)return ['structure','source-r251155','环岛与下穿'];
 if([17,34,35,36,38,39,40,41,73].includes(n))return ['scenario','fabriksgatan_traffic_lights','内置信控路口'];
 if([18,19,20,37,69,71,72,74,75,76,77,78,79,80,81,83,84].includes(n))return ['structure','source-j239507','内置十字路口'];
 if([53,54,61,91,92].includes(n))return ['scenario',n===54||n===61?'crest-curve':'curves_elevation','弯道与高程变化'];
 if([64,65,66,68].includes(n))return ['scenario','curve_r100','曲线路段'];
 if([26,30,31,32,86,96,97,98,99,100,101,111].includes(n))return ['scenario','parking_demo','停车与路侧空间'];
 if(n===105)return ['structure','source-c258160','城市快速路立交'];
 if([12,13,14,15,16,21,45,57,58,59,60,62,63,82,85,90,107].includes(n))return ['scenario','two_plus_one','双向与多车道路段'];
 if([7,8,46,47,48,49,50].includes(n))return ['scenario','straight_500m_signs','限速设施道路'];
 if([22,23,24,103].includes(n))return ['scenario','fabriksgatan','城市道路与行人交互'];
 return ['scenario','e6mini','内置城市道路'];
};
const documents=new Map();
async function load(selection){
 const [kind,id]=selection,key=kind+id;if(documents.has(key))return documents.get(key);
 let xml,name;
 if(kind==='structure'){const data=JSON.parse(await readFile(new URL('../templates/'+id+'.json',new URL('../',base)),'utf8'));xml=data.xml;name=data.name;}
 else {xml=await readFile(new URL('resources/xodr/'+id+'.xodr',base),'utf8');name=id+'.xodr';}
 const sourceSha256=createHash('sha256').update(xml).digest('hex'),root=parseXml(xml),compatibility=[];
 for(const object of descendants(root,'object'))if(object.attributes.type==='number'){object.attributes.type='none';compatibility.push({objectId:object.attributes.id,from:'number',to:'none'});}
 if(compatibility.length)xml='<?xml version="1.0" encoding="UTF-8"?>\n'+serializeXml(root);
 const roads=children(root,'road').map(parseViewerRoad),roadMap=new Map(roads.map(r=>[r.id,r]));
 const result={xml,root,roads,roadMap,name,sourceSha256,compatibility};documents.set(key,result);return result;
}
function lane(road,id,s){return lanesAt(road,s).find(l=>l.id===id&&roadTypes.has(l.type)&&l.width>1.5);}
function sample(road,id,from,to){
 const points=[];const direction=to>=from?1:-1;
 for(let s=from;direction*(to-s)>=-1e-6;s+=direction*.5){const l=lane(road,id,Math.max(0,Math.min(road.length,s)));if(!l)throw Error('lane width/type transition');points.push(surfacePoint(road,s,l.center));}
 if(!points.length)throw Error('empty segment');return points;
}
function buildRoute(map,n){
 const candidates=[];
 for(const junction of children(map.root,'junction'))for(const conn of children(junction,'connection')){
  const incoming=map.roadMap.get(conn.attributes.incomingRoad),connector=map.roadMap.get(conn.attributes.connectingRoad);
  if(!incoming||!connector||conn.attributes.contactPoint!=='start')continue;
  for(const link of children(conn,'laneLink')){
   const from=Number(link.attributes.from),to=Number(link.attributes.to);
   if(from>=0||to>=0)continue;
   const successor=connector.links?.find(link=>link.type==='successor'),out=successor?.elementType==='road'?map.roadMap.get(successor.elementId):null;
   if(!out||successor.contactPoint!=='start')continue;
   const nextLane=lane(connector,to,connector.length-.01)?.links?.find(link=>link.type==='successor')?.id??to;
   try{
    const a=sample(incoming,from,Math.max(0,incoming.length-30),incoming.length-.01),b=sample(connector,to,.01,connector.length-.01),c=sample(out,Number(nextLane),.01,Math.min(out.length-.01,35));
    const gap=(p,q)=>Math.hypot(p[0]-q[0],p[2]-q[2],p[1]-q[1]);if(gap(a.at(-1),b[0])>2||gap(b.at(-1),c[0])>2)continue;
    const heading=p=>Math.atan2(-(p.at(-1)[2]-p[0][2]),p.at(-1)[0]-p[0][0]);
    let angle=heading(c)-heading(a);angle=Math.atan2(Math.sin(angle),Math.cos(angle));
    const desired=[38,74].includes(n)?-Math.PI/2:[37,66,71,75,76,79,80].includes(n)?Math.PI/2:0;
    candidates.push({points:[...a,...b,...c],roadIds:[incoming.id,connector.id,out.id],laneIds:[from,to,Number(nextLane)],score:Math.abs(angle-desired)});
   }catch{}
  }
 }
 if(candidates.length)return candidates.sort((a,b)=>a.score-b.score)[0];
 const straight=map.roads.filter(r=>r.length>40).sort((a,b)=>b.length-a.length);
 for(const road of straight)for(let start=1;start<road.length-30;start+=10)for(const l of lanesAt(road,start).filter(l=>l.id<0&&roadTypes.has(l.type)&&l.width>2)){
  for(const length of [120,80,50,30])try{return {points:sample(road,l.id,start,Math.min(road.length-1,start+length)),roadIds:[road.id],laneIds:[l.id],score:null};}catch{}
 }
 throw Error('No continuous drivable route');
}
function routeData(points){
 const stations=[0];for(let i=1;i<points.length;i++)stations.push(stations.at(-1)+Math.hypot(points[i][0]-points[i-1][0],points[i][2]-points[i-1][2]));
 return {points,stations,length:stations.at(-1)};
}
function at(route,s,offset=0){
 s=Math.max(0,Math.min(route.length-.001,s));let i=route.stations.findIndex(v=>v>s);if(i<=0)i=route.points.length-1;
 const a=route.points[i-1],b=route.points[i],f=(s-route.stations[i-1])/Math.max(1e-8,route.stations[i]-route.stations[i-1]);
 const h=Math.atan2(-(b[2]-a[2]),b[0]-a[0]);return {x:a[0]+(b[0]-a[0])*f-offset*Math.sin(h),y:-(a[2]+(b[2]-a[2])*f)+offset*Math.cos(h),z:a[1]+(b[1]-a[1])*f,h};
}
const manifest=[];
for(const spec of specs){
 const n=Number(spec.id.slice(3)),selection=choices(n),map=await load(selection),path=buildRoute(map,n),route=routeData(path.points);
 const original=await readFile(new URL('road-rules/'+spec.id+'/scene.xosc',base),'utf8'),root=parseXml(original);
 const egoPath=spec.referencePaths.Ego;
 const travel=egoPath.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[1]-egoPath[i][1],p[2]-egoPath[i][2]),0);
 const desired=[...new Set([17,18,19,20,34,35,36,37,38,69,70,71,72,73,74,75,76,77,78,79,80,81,83,84])].includes(n)?route.length-5:Math.min(travel,route.length-15);
 const scale=desired/Math.max(1,travel),world=new Map();let distance=5;
 const vertices=egoPath.map((p,i)=>{if(i)distance+=Math.hypot(p[1]-egoPath[i-1][1],p[2]-egoPath[i-1][2])*scale;return {time:p[0],...at(route,distance)};});
 world.set('Ego',vertices);
 const conflict=route.length/2;
 for(const [name,points] of Object.entries(spec.referencePaths)){
  if(name==='Ego')continue;
  world.set(name,points.map(p=>({time:p[0],...at(route,name==='LeadVehicle'||name==='OtherDelivery'?5+(p[1]-15)*scale:name==='Oncoming'?route.length-5-(p[1]-40)*scale:conflict,name==='Oncoming'?3.5:name==='LeadVehicle'||name==='OtherDelivery'?0:p[2]+1.75)})));
 }
 for(const act of descendants(root,'Act')){
  const name=act.attributes.name.slice(4),samples=world.get(name);if(!samples)throw Error('Missing actor route');
  const polyline=descendants(act,'Polyline')[0];polyline.children=[];
  // Sample the mapped curve every 0.1 seconds so geometry follows the native road rather than chords.
  const dense=[];
  for(let t=0;t<=12.0001;t+=.1){
   const time=Number(t.toFixed(2));let i=samples.findIndex(p=>p.time>time);if(i<0)i=samples.length-1;if(i===0)i=1;
   const a=samples[i-1],b=samples[i],f=Math.max(0,Math.min(1,(time-a.time)/(b.time-a.time)));
   let value;
   if(name==='Ego'){
    const start=route.stations.reduce((best,s,j)=>Math.hypot(route.points[j][0]-a.x,route.points[j][2]+a.y)<best.dist?{dist:Math.hypot(route.points[j][0]-a.x,route.points[j][2]+a.y),s}:best,{dist:Infinity,s:0}).s;
    const end=route.stations.reduce((best,s,j)=>Math.hypot(route.points[j][0]-b.x,route.points[j][2]+b.y)<best.dist?{dist:Math.hypot(route.points[j][0]-b.x,route.points[j][2]+b.y),s}:best,{dist:Infinity,s:0}).s;
    value=at(route,start+(end-start)*f);
   }else value={x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,z:a.z+(b.z-a.z)*f,h:a.h};
   dense.push({time,...value});
  }
  for(const point of dense){
   const worldNode={name:'WorldPosition',attributes:Object.fromEntries(['x','y','z','h'].map(k=>[k,String(point[k])])),children:[],text:''};
   polyline.children.push({name:'Vertex',attributes:{time:String(point.time)},children:[{name:'Position',attributes:{},children:[worldNode],text:''}],text:''});
  }
  const init=descendants(child(root,'Storyboard'),'Private').find(p=>p.attributes.entityRef===name);
  const position=descendants(init,'WorldPosition')[0];Object.assign(position.attributes,Object.fromEntries(['x','y','z','h'].map(k=>[k,String(dense[0][k])])));
 }
 const folder=output+'/'+spec.id;await mkdir(folder,{recursive:true});
 await writeFile(folder+'/map.xodr',map.xml);
 await writeFile(folder+'/scene.xosc','<?xml version="1.0" encoding="UTF-8"?>\n'+serializeXml(root));
 await writeFile(folder+'/RuleActors.xosc',await readFile(new URL('road-rules/'+spec.id+'/RuleActors.xosc',base)));
 const match={id:spec.id,sourceType:selection[0],sourceId:selection[1],sourceName:map.name,reason:selection[2],sourceSha256:map.sourceSha256,compatibility:map.compatibility,mapSha256:createHash('sha256').update(map.xml).digest('hex'),roadIds:path.roadIds,laneIds:path.laneIds,routeLength:route.length};
 manifest.push(match);
}
await writeFile(output+'/map-matches.json',JSON.stringify(manifest,null,2));console.log(output,manifest.length);
