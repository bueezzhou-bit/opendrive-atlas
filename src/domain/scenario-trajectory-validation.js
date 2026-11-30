import {child,children} from './xml-lite.js';

export function isAtlasTimedReplay(root){
 const header=child(root,'FileHeader');
 const story=child(child(root,'Storyboard'),'Story');
 return header?.attributes.author==='OpenDRIVE Atlas'
  && header.attributes.description?.startsWith('Adapted execution replay; original XOSC retained separately;')
  && story?.attributes.name==='AtlasReplay';
}

/** Reject gross single-point spikes during replay generalization and archive recovery. */
export function validateReplayPedestrianMotion(run){
 if(run.adaptation?.source!=='edited-source')return;
 const pedestrians=new Set(run.entities.filter(entity=>entity.category==='pedestrian').map(entity=>entity.name));
 if(!pedestrians.size)return;
 const speedLimit=15;
 let previous=new Map(),previousTime;
 for(const frame of run.frames){
  const current=new Map();
  for(const state of frame.states){
   if(!state.visible||!pedestrians.has(state.name))continue;
   current.set(state.name,state);
   const prior=previous.get(state.name);
   const elapsed=frame.time-previousTime;
   const horizontalSpeed=prior&&elapsed>0
    ? Math.hypot(state.position[0]-prior.position[0],state.position[2]-prior.position[2])/elapsed
    : 0;
   const speed=Math.max(Math.abs(state.speed),horizontalSpeed);
   if(speed>speedLimit){
    throw Error(`行人 ${state.name} 在 ${frame.time.toFixed(3)} 秒出现轨迹速度尖峰 ${speed.toFixed(2)} m/s，超过泛化保护阈值 ${speedLimit} m/s。请缩小点位扰动或调整相邻点时间。`);
   }
  }
  previous=current;
  previousTime=frame.time;
 }
}

/** Validate inline Polyline timing in its actual parameter scope, including planned samples. */
export function validateScenarioTrajectories(root,{parameters={},fields={},checkSegmentMotion=false,checkReplayMotion=false}={}){
 const literal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
 const pedestrians=new Set(children(child(root,'Entities'),'ScenarioObject').filter(object=>child(object,'Pedestrian')).map(object=>object.attributes.name));
 function walk(node,path=[],inherited={},pedestrian=false){
  if(node.name==='Private')pedestrian=pedestrians.has(node.attributes.entityRef);
  if(node.name==='ManeuverGroup'){const actors=children(child(node,'Actors'),'EntityRef');pedestrian=actors.length>0&&actors.every(actor=>pedestrians.has(actor.attributes.entityRef));}
  const scope=Object.assign(Object.create(null),inherited);for(const p of children(child(node,'ParameterDeclarations'),'ParameterDeclaration'))scope[p.attributes.name]=node===root&&Object.hasOwn(parameters,p.attributes.name)?parameters[p.attributes.name]:p.attributes.value;
  const resolve=(node,attribute,path,values=scope)=>{
   let text=String(fields[path.join('.')+'@'+attribute]??node?.attributes[attribute]??'').trim();const seen=new Set();
   while(/^\$[A-Za-z_]\w*$/.test(text)){const name=text.slice(1);if(seen.has(name)||!Object.hasOwn(values,name))return null;seen.add(name);text=String(values[name]).trim();}
   if(text.includes('$'))return null;
   if(!literal.test(text)||!Number.isFinite(Number(text)))throw Error('轨迹字段 '+attribute+' 需要有限数值');return Number(text);
  };
  if(node.name==='FollowTrajectoryAction'){
   const timing=child(child(node,'TimeReference'),'Timing'),trajectory=child(node,'Trajectory')??child(child(node,'TrajectoryRef'),'Trajectory'),polyline=child(child(trajectory,'Shape'),'Polyline');
   if(polyline){
    const vertices=children(polyline,'Vertex');if(vertices.length<2)throw Error('轨迹 Polyline 至少需要两个轨迹点');
    const trajectoryPath=child(node,'Trajectory')?[...path,node.children.indexOf(trajectory)]:[...path,node.children.indexOf(child(node,'TrajectoryRef')),child(node,'TrajectoryRef').children.indexOf(trajectory)],shape=child(trajectory,'Shape'),polyPath=[...trajectoryPath,trajectory.children.indexOf(shape),shape.children.indexOf(polyline)];
    const trajectoryScope=Object.assign(Object.create(null),scope);for(const p of children(child(trajectory,'ParameterDeclarations'),'ParameterDeclaration'))trajectoryScope[p.attributes.name]=p.attributes.value;
    const ref=child(node,'TimeReference'),timingPath=timing?[...path,node.children.indexOf(ref),ref.children.indexOf(timing)]:null;
    const scale=timing?resolve(timing,'scale',timingPath):null;
    if(timing){if(scale!==null&&scale<=0)throw Error('轨迹时间缩放比例必须大于 0');resolve(timing,'offset',timingPath);}
    let previous=null,priorPose=null;
    for(const [index,vertex]of polyline.children.entries()){if(vertex.name!=='Vertex')continue;const vertexPath=[...polyPath,index];
     const t=timing?resolve(vertex,'time',vertexPath,trajectoryScope):null;
     if(timing){if(t!==null&&previous!==null&&t<=previous)throw Error('轨迹点时间必须严格递增；请调整采样范围或时间缩放比例');previous=t;}
     const position=child(vertex,'Position');for(const point of position?.children??[]){const keys=point.name==='WorldPosition'?['x','y','z','h','p','r']:point.name==='LanePosition'?['s','offset']:[],pointPath=[...vertexPath,vertex.children.indexOf(position),position.children.indexOf(point)];for(const key of keys)if(Object.hasOwn(point.attributes,key)||Object.hasOwn(fields,pointPath.join('.')+'@'+key)){const value=resolve(point,key,pointPath,trajectoryScope);if(key==='s'&&value!==null&&value<0)throw Error('轨迹点道路 s 坐标不能为负数');}}
     if((checkSegmentMotion||checkReplayMotion)&&pedestrian&&scale===1){
      const world=child(position,'WorldPosition'),worldPath=world?[...vertexPath,vertex.children.indexOf(position),position.children.indexOf(world)]:null;
      const pose=world?{x:resolve(world,'x',worldPath,trajectoryScope),y:resolve(world,'y',worldPath,trajectoryScope),t,
       changed:Object.hasOwn(fields,vertexPath.join('.')+'@time')||['x','y'].some(axis=>Object.hasOwn(fields,worldPath.join('.')+'@'+axis))}:null;
      if(pose&&priorPose&&(checkReplayMotion||pose.changed||priorPose.changed)&&[pose.x,pose.y,pose.t,priorPose.x,priorPose.y,priorPose.t].every(Number.isFinite)
       &&Math.hypot(pose.x-priorPose.x,pose.y-priorPose.y)>15*(pose.t-priorPose.t)){
       throw Error('行人轨迹段连接处超过 15 m/s，请缩小平移量或增大相邻点的时间间隔。');
      }
      priorPose=pose;
     }
    }
   }
  }
  node.children.forEach((c,i)=>walk(c,[...path,i],scope,pedestrian));
 }walk(root);
}
