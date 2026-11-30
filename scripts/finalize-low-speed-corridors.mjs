import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseXml,serializeXml,child,children,descendants} from '../src/domain/xml-lite.js';
import {parseViewerRoad} from '../src/domain/viewer-map.js';
import {lanesAt} from '../src/domain/scenario-road-fit-lanes.js';

const N=(name,attributes={},children=[])=>({name,attributes:Object.fromEntries(Object.entries(attributes).map(([k,v])=>[k,String(v)])),children,text:''});
export async function finalizeLowSpeedCorridors(stage){
let changed=0;const index=JSON.parse(await readFile(path.join(stage,'index.json'),'utf8')),drivable=new Set(['driving','bidirectional','parking','entry','exit','onRamp','offRamp','connectingRamp']);
for(const e of index.entries){
 const dir=path.join(stage,e.standardCaseId),plan=JSON.parse(await readFile(dir+'/execution-plan.json','utf8'));if(!plan.sourceRecipe.lowSpeedModel||plan.trafficInterference?.type!=='opposing-vehicle-intrusion')continue;
 if(plan.trafficInterference.activation==='timed-motion-entry')continue;changed++;
 const root=parseXml(await readFile(dir+'/scene.xosc','utf8')),name=plan.trafficInterference.actor,anchor=plan.trafficInterference.anchor,map=parseXml(await readFile(dir+'/map.xodr','utf8')),road=children(map,'road').map(parseViewerRoad).find(r=>r.id===anchor.roadId),lanes=lanesAt(road,anchor.s).filter(l=>drivable.has(l.type)),lane=lanes.find(l=>l.id===anchor.laneId);
 let lo=lane.low,hi=lane.high;for(let repeat=0;repeat<lanes.length;repeat++)for(const l of lanes)if(l.low<=hi+.001&&l.high>=lo-.001){lo=Math.min(lo,l.low);hi=Math.max(hi,l.high);}
 const lateral=plan.generalization.dimensions.find(d=>d.id==='parameter:IntrusionOffset'),timing=plan.generalization.dimensions.find(d=>d.id==='parameter:IntrusionTime');lateral.min=Math.ceil(Math.max(-4,lo+1-anchor.t)*20)/20;lateral.max=Math.floor(Math.min(4,hi-1-anchor.t)*20)/20;timing.min=8;timing.max=plan.duration-8;
 if(lateral.min>0||lateral.max<0||lateral.max-lateral.min<.05)throw Error('No verified lateral traffic corridor');
 const storyboard=child(root,'Storyboard'),initial=descendants(child(storyboard,'Init'),'Private').find(n=>n.attributes.entityRef===name);for(const visibility of descendants(initial,'VisibilityAction'))Object.assign(visibility.attributes,{graphics:'$TrafficInterference',traffic:'$TrafficInterference',sensors:'$TrafficInterference'});
 const maneuver=descendants(storyboard,'ManeuverGroup').find(n=>descendants(child(n,'Actors'),'EntityRef').some(n=>n.attributes.entityRef===name));
 child(maneuver,'Maneuver').children=child(maneuver,'Maneuver').children.filter(n=>n.name!=='Event'||n.attributes.name!=='EnterKnownCorridor');
 Object.assign(plan.trafficInterference,{activation:'timed-motion-entry',lateralRange:[lateral.min,lateral.max],observation:'when enabled the actor is visible for the whole observation window; it starts moving at the configured time and remains inside a retained road corridor'});
 const declarations=child(root,'ParameterDeclarations'),definition=declarations.children.find(n=>n.attributes.name==='FunctionalTrafficInterferenceDefinition');if(definition)definition.attributes.value=JSON.stringify(plan.trafficInterference);else declarations.children.push(N('ParameterDeclaration',{name:'FunctionalTrafficInterferenceDefinition',parameterType:'string',value:JSON.stringify(plan.trafficInterference)}));
 plan.assumptions.push('对向侵入车辆为单独标注的工程交通干扰，完整观测期内可见，按设定时刻开始运动并保持其原始运动；不将其交通违法行为归属于主车。');
 plan.sceneSha256=createHash('sha256').update(serializeXml(root)).digest('hex');e.trafficInterference=plan.trafficInterference;e.description+='对向侵入车辆以独立工程输入显式记录，进入时刻与道路内横向位置可泛化。';
 await writeFile(dir+'/scene.xosc',serializeXml(root));await writeFile(dir+'/execution-plan.json',JSON.stringify(plan,null,2));
}
await writeFile(stage+'/index.json',JSON.stringify(index,null,2));return {templates:changed,visibility:'whole-window-visible-when-enabled'};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(await finalizeLowSpeedCorridors(process.argv[2])));
