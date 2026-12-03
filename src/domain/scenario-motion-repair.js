import {parseXml,child,children,descendants,serializeXml} from './xml-lite.js';

const node=(name,attributes={},nodes=[])=>({name,attributes:Object.fromEntries(Object.entries(attributes).map(([k,v])=>[k,String(v)])),children:nodes,text:''});
/** Fixed-parameter reference repair: retain the spatial path, use C2 start/stop timing and tangent headings. */
export function repairInteractionMotion(xml,run,names){
 const root=parseXml(xml),repairs=[];
 for(const name of names){
  if(!['AtlasInteractionVehicle','AtlasRampFollowingVehicle','SupplementalWrongWayVehicle'].includes(name))throw Error('Actor is not a recognized generated interaction: '+name);
  const states=run.frames.map(f=>({time:f.time,state:f.states.find(s=>s.name===name)}));if(states.some(p=>!p.state?.visible||p.state.jump))throw Error('Interaction visibility or continuity requires manual review');
  const moving=[];for(let i=1;i<states.length;i++)if(Math.hypot(...states[i].state.position.map((v,k)=>v-states[i-1].state.position[k]))>1e-5)moving.push(i);
  if(moving.length<2)throw Error('No continuous moving interaction to repair');
  const first=moving[0]-1,last=moving.at(-1),start=states[first].time,end=states[last].time,path=states.slice(first,last+1).map(p=>p.state.position),distances=[0];for(let i=1;i<path.length;i++)distances.push(distances.at(-1)+Math.hypot(...path[i].map((v,k)=>v-path[i-1][k])));const distance=distances.at(-1),duration=Math.max(end-start,Math.sqrt(distance*6/5));if(start+duration>=run.duration-.5)throw Error('Insufficient natural-end window for smooth interaction');
  function at(s){let lo=0,hi=distances.length-1;while(lo+1<hi){const mid=(lo+hi)>>1;if(distances[mid]<s)lo=mid;else hi=mid;}const d=distances[hi]-distances[lo],u=d>0?(s-distances[lo])/d:0;return path[lo].map((v,k)=>v+(path[hi][k]-v)*u);}
  let heading=null;const vertices=[];function vertex(time,progress){const s=distance*progress,p=at(s),a=at(Math.max(0,s-.01)),b=at(Math.min(distance,s+.01));let h=Math.atan2(-(b[2]-a[2]),b[0]-a[0]);if(heading!==null)h=heading+Math.atan2(Math.sin(h-heading),Math.cos(h-heading));heading=h;return node('Vertex',{time},[node('Position',{},[node('WorldPosition',{x:p[0],y:-p[2],z:p[1],h})])]);}
  vertices.push(vertex(0,0));if(start>0)vertices.push(vertex(start,0));for(let i=1;i<=200;i++){const u=i/200,q=10*u**3-15*u**4+6*u**5;vertices.push(vertex(start+duration*u,q));}vertices.push(vertex(run.duration,1));
  const group=descendants(root,'ManeuverGroup').find(g=>children(child(g,'Actors'),'EntityRef').some(e=>e.attributes.entityRef===name)),action=group&&descendants(group,'FollowTrajectoryAction')[0];if(!action)throw Error('Generated interaction does not have an inline trajectory');
  const trajectory=child(action,'Trajectory')??child(child(action,'TrajectoryRef'),'Trajectory'),shape=child(trajectory,'Shape'),polyline=child(shape,'Polyline');if(!polyline)throw Error('Generated interaction trajectory is not a Polyline');polyline.children=vertices;
  const ref=child(action,'TimeReference');if(ref)ref.children=[node('Timing',{domainAbsoluteRelative:'absolute',scale:1,offset:0})];
  const initial=descendants(child(child(root,'Storyboard'),'Init'),'Private').find(p=>p.attributes.entityRef===name),teleport=initial&&descendants(initial,'TeleportAction')[0];if(teleport)teleport.children=[structuredClone(vertices[0].children[0])];
  repairs.push({actor:name,start,duration,originalStart:start,originalDuration:end-start,pathDistanceM:distance,model:'fixed-path-c2-time-tangent-heading-v1',parameterScope:'Only the retained sampled interaction geometry is repaired; original parameter values remain a historical snapshot, not a new generalization domain'});
 }
 return {xml:serializeXml(root),repairs};
}
