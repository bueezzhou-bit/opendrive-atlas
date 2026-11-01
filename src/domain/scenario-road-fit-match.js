import {buildRouteGraph,laneCenter} from './viewer-route.js';
import {pointOnRoad} from './geometry.js';
import {surfacePoint} from './viewer-map.js';
import {roadTypes,direction,lanesAt,connectedLanes} from './scenario-road-fit-lanes.js';

const angle=value=>Math.atan2(Math.sin(value),Math.cos(value));
const distance=(a,b)=>Math.hypot(...a.map((value,index)=>value-b[index]));
const nodeId=(road,index,lane)=>JSON.stringify([String(road),index,lane]);
const sectionAt=(road,s)=>road.sections.findLastIndex(section=>section.s<=s+1e-7);
const stateNode=(graph,state)=>{const road=graph.byRoad.get(String(state.sourceRoadId));return road&&graph.nodes.get(nodeId(road.id,sectionAt(road,state.sourceS),state.sourceLaneId));};

// Wrong-way driving is a valid dangerous scenario. Keep it only when both
// longitudinal road stations and successive world positions support the motion;
// a sideways heading or a stationary ambiguous pose is not this evidence.
export function sourceTrackAlignment(track,sources){
 let opposing=false,aligned=false,moving=0;
 for(const [index,sample]of track.entries()){
  const state=sample.state,road=sources.get(String(state.sourceRoadId));if(!road||!Number.isFinite(state.sourceS)||!Number.isInteger(state.sourceLaneId))continue;
  const heading=pointOnRoad(road,state.sourceS).heading+(direction(road,state.sourceLaneId)<0?Math.PI:0),difference=Math.abs(angle(state.heading-heading));
  if(difference<=Math.PI/3){aligned=true;continue;}
  if(difference<2*Math.PI/3)return {wrongWayPreserved:false};
  opposing=true;
  const next=track[index+1];if(!next||next.state.sourceRoadId!==state.sourceRoadId)continue;
  const span=distance(state.position,next.state.position),ds=next.state.sourceS-state.sourceS;if(span<.02||Math.abs(ds)<.02)continue;
  const motion=Math.atan2(-(next.state.position[2]-state.position[2]),next.state.position[0]-state.position[0]),travel=state.heading+(state.speed<-.001?Math.PI:0);
  if(Math.abs(angle(motion-travel))>Math.PI/6||Math.sign(ds)!==Math.sign(Math.cos(travel-pointOnRoad(road,state.sourceS).heading)))return {wrongWayPreserved:false};
  moving+=span;
 }
 return {wrongWayPreserved:opposing&&!aligned&&moving>.5};
}

function laneChange(a,b,from,to){
 if(a.road.id!==b.road.id||a.index!==b.index||a.dir!==b.dir||Math.abs(a.lane.id-b.lane.id)!==1||a.road.junction!=='-1')return false;
 const inner=Math.abs(a.lane.id)<Math.abs(b.lane.id)?a:b,lo=Math.min(from,to),hi=Math.max(from,to),marks=inner.lane.marks??[];
 for(const s of [lo,hi,...marks.map(mark=>a.lo+Number(mark.sOffset)).filter(s=>s>lo&&s<hi)]){
  const mark=marks.findLast(mark=>Number(mark.sOffset)<=s-a.lo+1e-8),permission=mark?.laneChange??'both';
  if(permission==='none'||permission==='increase'&&b.lane.id<a.lane.id||permission==='decrease'&&b.lane.id>a.lane.id||!mark?.laneChange&&mark?.type?.includes('solid'))return false;
 }
 return true;
}

// The graph supplies the only road transitions: no inferred edge is added for
// nearby endpoints, parallel lanes, overpasses or a missing junction mapping.
function pathDistance(graph,a,b,limit,reverse=false){
 const sign=reverse?-1:1;
 if(a.node.id===b.node.id){const value=(b.s-a.s)*a.node.dir*sign;if(value>=-.15)return Math.max(0,value);}
 if(laneChange(a.node,b.node,a.s,b.s)){const value=(b.s-a.s)*a.node.dir*sign;if(value>=-.15)return distance(a.position,b.position);}
 const start=a.node,finish=b.node,tail=Math.abs((reverse?start.start:start.end)-a.s),head=Math.abs(b.s-(reverse?finish.end:finish.start));
 if(tail+head>limit+.001)return Infinity;
 const values=[{node:start,cost:tail}],best=new Map([[start.id,tail]]);let searched=0;
 while(values.length&&searched++<256){
  values.sort((x,y)=>y.cost-x.cost);const current=values.pop();if(current.cost!==best.get(current.node.id))continue;
  const edges=reverse?(graph.incoming.get(current.node.id)??[]).map(id=>({id})):current.node.edges;
  for(const edge of edges){
   const node=graph.nodes.get(edge.id);if(!node)continue;
   const seam=distance(reverse?node.last:current.node.last,reverse?current.node.first:node.first);
   // buildRouteGraph limits spatial seams; explicitly preserve the layer too.
   if(seam>.5||Math.abs((reverse?node.last[1]:current.node.last[1])-(reverse?current.node.first[1]:node.first[1]))>.3)continue;
   const entry=current.cost+seam;if(node.id===finish.id&&entry+head<=limit+.001)return entry+head;
   const cost=entry+node.hi-node.lo;if(cost>limit||cost>=(best.get(node.id)??Infinity)-1e-8)continue;
   best.set(node.id,cost);values.push({node,cost});
  }
 }
 return Infinity;
}

function sourceComponent(graph,egoRoads){
 const roads=new Map();for(const node of graph.nodes.values())for(const edge of node.edges){const other=graph.nodes.get(edge.id);if(!roads.has(node.road.id))roads.set(node.road.id,new Set());if(!roads.has(other.road.id))roads.set(other.road.id,new Set());roads.get(node.road.id).add(other.road.id);roads.get(other.road.id).add(node.road.id);}
 const seen=new Set(egoRoads),queue=[...seen];for(let i=0;i<queue.length&&i<4096;i++)for(const next of roads.get(queue[i])??[])if(!seen.has(next)){seen.add(next);queue.push(next);}return seen;
}

function sourceTrack(graph,connected,track,alignment){
 let previous=null;
 for(const sample of track){
  const state=sample.state,road=graph.byRoad.get(String(state.sourceRoadId));
  if(!road||!connected.has(road.id))return '来源道路没有通向主车来源路网的已验证连接';
  if(!Number.isFinite(state.sourceS)||state.sourceS<-.001||state.sourceS>road.length+.001||!Number.isFinite(state.sourceT)||!Number.isInteger(state.sourceLaneId))return '来源车道坐标无效';
  const lanes=lanesAt(road,state.sourceS),lane=lanes.find(lane=>lane.id===state.sourceLaneId),node=stateNode(graph,state);
  if(!node||!lane||!roadTypes.has(lane.type)||lane.width<.5||lane.direction&&lane.direction!=='standard')return '来源不是可匹配的标准方向机动车行驶车道';
  const corridor=connectedLanes(road,lanes,node.dir,lane.id,lane.center);
  if(!corridor.some(value=>state.sourceT>=value.low-.15&&state.sourceT<=value.high+.15))return '来源车辆有意驶离车行区域，保留离路轨迹';
  const surface=surfacePoint(road,state.sourceS,state.sourceT),height=state.position[1]-surface[1]-lane.height;
  if(Math.hypot(state.position[0]-surface[0],state.position[2]-surface[2])>.75)return '来源道路定位与世界坐标不一致，未强制吸附';
  if(state.airborne||Math.abs(height)>.65)return '来源轨迹离地或层级不明确，未吸附到其他路面';
  if(Math.abs(angle(state.heading-pointOnRoad(road,state.sourceS).heading-(node.dir<0?Math.PI:0)))>Math.PI/3&&!alignment.wrongWayPreserved)return '车辆含横穿或独立转向，保留原运动以免压平交叉轨迹';
  if(previous){const motion=distance(previous.state.position,state.position),current={node,s:state.sourceS,position:state.position};if(!Number.isFinite(pathDistance(graph,previous,current,Math.max(5,motion*1.8+2),(state.speed<-.001)!==alignment.wrongWayPreserved)))return '来源连续轨迹的车道连接或行驶方向不连续';previous={...current,state};}
  else previous={node,s:state.sourceS,position:state.position,state};
 }
 return null;
}

function spatialIndex(graph){
 const cells=new Map();let count=0;
 for(const node of graph.nodes.values()){
  const samples=Math.max(1,Math.ceil((node.hi-node.lo)/4));
  for(let i=0;i<=samples;i++){
   if(++count>500000)throw Error('道路匹配采样超过预算，请使用地图分区');
   const s=node.lo+(node.hi-node.lo)*i/samples,position=laneCenter(node.road,node.index,node.lane.id,s),key=Math.floor(position[0]/12)+','+Math.floor(position[2]/12);
   if(!cells.has(key))cells.set(key,[]);cells.get(key).push({node,s,position});
  }
 }
 return cells;
}

function candidates(graph,cells,state,width,wrongWay){
 const x=Math.floor(state.position[0]/12),z=Math.floor(state.position[2]/12),near=[];
 for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)for(const seed of cells.get((x+dx)+','+(z+dz))??[]){const gap=distance(state.position,seed.position);if(gap<=12)near.push({...seed,gap});}
 near.sort((a,b)=>a.gap-b.gap);const seeds=new Set(),best=new Map();
 for(const seed of near){
  const seedKey=seed.node.id+':'+Math.round(seed.s/8);if(seeds.has(seedKey))continue;seeds.add(seedKey);if(seeds.size>64)break;
  const {node}=seed;let lo=Math.max(node.lo,seed.s-4),hi=Math.min(node.hi,seed.s+4);
  for(let i=0;i<15;i++){const a=lo+(hi-lo)/3,b=hi-(hi-lo)/3;if(distance(state.position,laneCenter(node.road,node.index,node.lane.id,a))<distance(state.position,laneCenter(node.road,node.index,node.lane.id,b)))hi=b;else lo=a;}
  const s=(lo+hi)/2,lanes=lanesAt(node.road,s),lane=lanes.find(lane=>lane.id===node.lane.id);if(!lane||lane.width<.5)continue;
  const roadFrame=pointOnRoad(node.road,s),heading=roadFrame.heading+(node.dir<0?Math.PI:0)+(wrongWay?Math.PI:0),headingError=Math.abs(angle(state.heading-heading));if(headingError>Math.PI/4)continue;
  const corridor=connectedLanes(node.road,lanes,node.dir,lane.id,lane.center),low=Math.min(...corridor.map(lane=>lane.low))+width/2,high=Math.max(...corridor.map(lane=>lane.high))-width/2;if(low>high)continue;
  const lateral=-(state.position[0]-roadFrame.x)*Math.sin(roadFrame.heading)+(-state.position[2]-roadFrame.y)*Math.cos(roadFrame.heading),bounded=Math.max(low,Math.min(high,lateral));
  const targetLane=corridor.reduce((best,lane)=>Math.abs(lane.center-bounded)<Math.abs(best.center-bounded)?lane:best,corridor[0]),targetNode=graph.nodes.get(nodeId(node.road.id,node.index,targetLane.id)),position=surfacePoint(node.road,s,bounded);position[1]+=targetLane.height;
  const correction=distance(state.position,position),heightError=Math.abs(state.position[1]-position[1]);if(correction>8||heightError>.65||!targetNode)continue;
  const value={node:targetNode,s,position,heading,correction,cost:correction*correction+headingError*headingError*9},key=targetNode.id+':'+Math.round(s/2),previous=best.get(key);if(!previous||value.cost<previous.cost)best.set(key,value);
 }
 return [...best.values()].sort((a,b)=>a.cost-b.cost).slice(0,12);
}

/** A bounded lane-graph matcher for previously unresolved vehicle tracks. */
export function createTopologyRoadMatcher({raw,sourceRoads,targetRoads,sourceJunctions=[],targetJunctions=[],ego}){
 let sourceGraph,targetGraph,connected,cells,error;
 function initialize(){
  if(sourceGraph||error)return;
  try{sourceGraph=buildRouteGraph(sourceRoads,sourceJunctions);targetGraph=buildRouteGraph(targetRoads,targetJunctions);connected=sourceComponent(sourceGraph,new Set(raw.frames.flatMap(frame=>frame.states.filter(state=>state.name===ego).map(state=>String(state.sourceRoadId)))));}catch(reason){error=reason.message;}
 }
 const match=(track,frames,entity)=>{
  initialize();if(error)return {reason:error};const alignment=sourceTrackAlignment(track,sourceGraph.byRoad),invalid=sourceTrack(sourceGraph,connected,track,alignment);if(invalid)return {reason:invalid};
  try{cells??=spatialIndex(targetGraph);}catch(reason){error=reason.message;return {reason:error};}
  const layers=[];let previous=null;
  for(const sample of track){
   const state=frames[sample.frameIndex].states.find(state=>state.name===entity.name),choices=candidates(targetGraph,cells,state,Math.max(.5,Number(entity.dimensions?.width??1.8)),alignment.wrongWayPreserved);
   if(!choices.length)return {reason:'目标路面附近没有同层、同向且宽度足够的车道候选'};
   const layer=[];
   for(const candidate of choices){
    if(!previous){layer.push({...candidate,total:candidate.cost,parent:-1});continue;}
    let best=Infinity,parent=-1;
    const before=track[layers.length-1],expected=frames[before.frameIndex].states.find(state=>state.name===entity.name),motion=distance(expected.position,state.position),limit=Math.max(5,motion*1.8+2);
    for(const [index,value]of previous.entries()){
     const travelled=pathDistance(targetGraph,value,candidate,limit,(sample.state.speed<-.001)!==alignment.wrongWayPreserved);if(!Number.isFinite(travelled)||Math.abs(travelled-motion)>Math.max(4,motion*.65))continue;
     const cost=value.total+candidate.cost+(travelled-motion)**2*.25;if(cost<best){best=cost;parent=index;}
    }
    if(parent>=0)layer.push({...candidate,total:best,parent});
   }
   if(!layer.length)return {reason:'目标候选之间没有符合连续运动及行驶方向的已验证车道路径'};
   layers.push(layer);previous=layer;
  }
  const finals=previous.map((value,index)=>({value,index})).sort((a,b)=>a.value.total-b.value.total),best=finals[0];
  const sequence=end=>{const mapped=[];let index=end;for(let layer=layers.length-1;layer>=0;layer--){const value=layers[layer][index];mapped.push(value);index=value.parent;}return mapped.reverse();};
  const matched=sequence(best.index),signature=values=>values.map(value=>value.node.id).filter((id,index,all)=>!index||id!==all[index-1]).join('|');
  const alternative=finals.find(value=>signature(sequence(value.index))!==signature(matched));if(alternative&&(alternative.value.total-best.value.total)/track.length<.5)return {reason:'存在评分接近的多条目标道路路径，无法唯一匹配'};
  let cumulative=0;
  return {mapped:matched.map((value,index)=>{
   const sample=track[index];if(index)cumulative+=distance(value.position,matched[index-1].position)*(sample.state.speed<0?-1:1);
   return {...sample,position:value.position,station:(frames[track[0].frameIndex].states.find(state=>state.name===entity.name).distance??0)+cumulative,roadId:String(value.node.road.id),laneId:value.node.lane.id,s:value.s,heading:value.heading,constrained:value.correction>.001};
  }),maxCorrection:Math.max(...matched.map(value=>value.correction)),method:'topology-map-match',wrongWayPreserved:alignment.wrongWayPreserved};
 };
 match.validate=(samples,wrongWay)=>{
  initialize();if(error)return error;let previous=null;
  for(const sample of samples){
   const road=targetGraph.byRoad.get(sample.roadId),node=road&&targetGraph.nodes.get(nodeId(road.id,sectionAt(road,sample.s),sample.laneId));if(!node)return '目标连续轨迹缺少可行驶车道定位';
   const current={node,s:sample.s,position:sample.position};
   if(previous){const motion=distance(previous.position,current.position);if(!Number.isFinite(pathDistance(targetGraph,previous,current,Math.max(5,motion*1.8+2),(sample.state.speed<-.001)!==wrongWay)))return '目标轨迹跨越未连接道路、车道或层面，未强制吸附';}
   previous=current;
  }
  return null;
 };
 return match;
}
