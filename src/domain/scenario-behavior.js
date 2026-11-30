import {children,child} from './xml-lite.js';
// These are descriptions of authored commands/reference motion, never a DUT verdict.
const all=node=>(node?.children??[]).flatMap(c=>[c,...all(c)]);
export function describeScenarioBehavior(root,run=null,resolve=()=>null){
 const commands=[];
 function visit(node,actors=[],event=null){if(!node)return;let scope=actors;
  if(node.name==='Private')scope=[node.attributes.entityRef];
  if(node.name==='ManeuverGroup')scope=children(child(node,'Actors'),'EntityRef').map(e=>e.attributes.entityRef);
  const current=node.name==='Event'?node.attributes.name:event;
  if(node.name==='Action'||['PrivateAction','GlobalAction','UserDefinedAction'].includes(node.name)&&event===null){
   const types=[...new Set(all(node).filter(n=>n.name.endsWith('Action')&&!['Action','PrivateAction','GlobalAction','UserDefinedAction'].includes(n.name)).map(n=>n.name))];
   if(types.length){const parameters=all(node).flatMap(n=>Object.entries(n.attributes??{}).filter(([,value])=>String(value).includes('$')).map(([attribute,literal])=>({element:n.name,attribute,literal,resolved_number:resolve(literal)})));
    commands.push({actors:scope,event:current,name:node.attributes.name??null,types,parameter_references:parameters,settings:all(node).filter(n=>!['Vertex','WorldPosition','Polyline','Position'].includes(n.name)&&Object.keys(n.attributes??{}).length).map(n=>({element:n.name,attributes:{...n.attributes}})),trigger_verified:false});}
   if(node.name==='Action')return;
  }
  for(const c of node.children??[])visit(c,scope,current);
 }
 visit(root);
 const motion=[],tracks=new Map();for(const [index,frame]of (run?.frames??[]).entries())for(const state of frame.states){const records=tracks.get(state.name)??[];records.push({index,time:frame.time,state});tracks.set(state.name,records);}
 for(const entity of run?.entities??[]){if(entity.referenceOnly)continue;let previous=null,path=0,heading=0,samples=0,intervals=0;const transitions=[];let first=null,last=null;
  for(const frame of tracks.get(entity.name)??[]){const s=frame.state;if(s.visible===false){previous=null;continue;}if(previous&&frame.index!==previous.index+1)previous=null;samples++;first??=s;last=s;
   if(previous&&frame.time>previous.time){const dt=frame.time-previous.time,distance=Math.hypot(...s.position.map((v,i)=>v-previous.state.position[i]));path+=distance;heading+=Math.atan2(Math.sin(s.heading-previous.state.heading),Math.cos(s.heading-previous.state.heading));intervals++;
    if(s.sourceRoadId!==undefined&&s.sourceRoadId===previous.state.sourceRoadId&&s.sourceLaneId!==undefined&&previous.state.sourceLaneId!==undefined&&s.sourceLaneId!==previous.state.sourceLaneId)transitions.push({time_s:frame.time,road_id:s.sourceRoadId,from_lane:previous.state.sourceLaneId,to_lane:s.sourceLaneId});
    if(!Number.isFinite(distance/dt))throw Error('Invalid reference motion interval');
   }previous={state:s,time:frame.time,index:frame.index};
  }
  motion.push({actor_id:entity.name,samples,continuous_intervals:intervals,path_distance_m:path,net_heading_change_rad:heading,net_displacement_m:first&&last?Math.hypot(...last.position.map((v,i)=>v-first.position[i])):null,source_lane_transitions:transitions,evidence:'Consecutive visible reference samples only; gaps excluded; lane transitions are observations, not inferred lane-change intent'});
 }
 return {commands,reference_motion:motion,scope:'Authored Action intent and retained reference-motion measurements are separate; no controller, dynamics or SUT validation claimed'};
}
