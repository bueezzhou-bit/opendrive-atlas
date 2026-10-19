const angle=v=>Math.atan2(Math.sin(v),Math.cos(v));
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
/** Remove executed local lateral motion from the source corridor, then add it to the immutable target route. */
export function egoReferencePath(run,ego){
 const first=run.frames.flatMap(f=>f.states).find(s=>s.name===ego);if(!first)throw Error('选定主车没有可用轨迹，请选择场景中实际存在的参与者');const path=[];let station=0,last=first;
 for(const frame of run.frames){const state=frame.states.find(s=>s.name===ego)??{...last,visible:false,speed:0},lateral=state.localLateral??0,h=state.referenceHeading??state.heading,position=[state.position[0]+Math.sin(h)*lateral,state.position[1],state.position[2]+Math.cos(h)*lateral];const previous=path.at(-1);if(previous)station+=gap(previous.position,position)*(state.speed<-.001?-1:1);path.push({...state,position,heading:h,localLateral:lateral,time:frame.time,distance:station});last=state;}return path;
}
export function localEgoStates(frames,ego){return frames.flatMap(f=>{const s=f.states.find(s=>s.name===ego);return s?[{...s,time:f.time}]:[];});}

export function setupEgoPath(T,parent,origin){
 const group=new T.Group();group.name='EgoLocalPath';parent.add(group);
 return run=>{for(const o of group.children){o.geometry.dispose();o.material.dispose();}group.clear();if(!run||run.egoLocalRoute?.maxLateralOffset<=.05)return;
 const points=run.egoLocalRoute?.waypoints??[];if(points.length<2)return;const offset=origin(),line=new T.Line(new T.BufferGeometry().setFromPoints(points.map(p=>new T.Vector3(...p.position.map((v,i)=>v-offset[i]+(i===1?.16:0))))),new T.LineBasicMaterial({color:0xffd25a}));group.add(line);};
}
