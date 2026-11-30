import {child,children,descendants,serializeXml} from '../src/domain/xml-lite.js';
import {surfacePoint} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
import {lanesAt} from '../src/domain/scenario-road-fit-lanes.js';
export const N=(name,attributes={},children=[],text='')=>({name,attributes:Object.fromEntries(Object.entries(attributes).map(([k,v])=>[k,String(v)])),children,text});
export const xml=root=>'<?xml version="1.0" encoding="UTF-8"?>\n'+serializeXml(root);
export const ensure=(parent,name)=>{let value=child(parent,name);if(!value){value=N(name);parent.children.push(value);}return value;};
export const pos=p=>N('Position',{},[N('WorldPosition',{x:p[0],y:-p[2],z:p[1],h:p.h??0})]);
export const trigger=time=>N('StartTrigger',{},[N('ConditionGroup',{},[N('Condition',{name:'At-'+time,delay:0,conditionEdge:'none'},[N('ByValueCondition',{},[N('SimulationTimeCondition',{value:time,rule:'greaterOrEqual'})])])])]);
export const stop=time=>N('StopTrigger',{},[N('ConditionGroup',{},[N('Condition',{name:'ReferenceObservationComplete',delay:0,conditionEdge:'none'},[N('ByValueCondition',{},[N('SimulationTimeCondition',{value:time,rule:'greaterThan'})])])])]);
export const privateAction=type=>N('PrivateAction',{},[type]);
export const light=(type,mode)=>privateAction(N('AppearanceAction',{},[N('LightStateAction',{transitionTime:0},[N('LightType',{},[N('VehicleLight',{vehicleLightType:type})]),N('LightState',{mode,luminousIntensity:mode==='off'?0:100})])]));
export const signal=(id,state)=>N('GlobalAction',{},[N('InfrastructureAction',{},[N('TrafficSignalAction',{},[N('TrafficSignalStateAction',{name:id,state})])])]);
export const parameter=(name,value)=>N('GlobalAction',{},[N('ParameterAction',{parameterRef:name},[N('SetAction',{value})])]);
export const event=(name,time,actions)=>N('Event',{name,priority:'parallel'},[...actions.map((a,i)=>N('Action',{name:name+'-'+i},[a])),trigger(time)]);
export const actorGroup=(actor,events)=>N('ManeuverGroup',{name:'Group-'+actor,maximumExecutionCount:1},[N('Actors',{selectTriggeringEntities:false},[N('EntityRef',{entityRef:actor})]),N('Maneuver',{name:'Maneuver-'+actor},events)]);
export const motion=(actor,samples)=>event('ReferenceMotion-'+actor,0,[privateAction(N('RoutingAction',{},[N('FollowTrajectoryAction',{},[
 N('Trajectory',{name:'Reference-'+actor,closed:false},[N('Shape',{},[N('Polyline',{},samples.map(p=>N('Vertex',{time:p.time},[pos(p.position)])))])]),
 N('TimeReference',{},[N('Timing',{domainAbsoluteRelative:'absolute',scale:1,offset:0})]),N('TrajectoryFollowingMode',{followingMode:'position'})])]))]);
export function arcPath(points){const stations=[0];for(let i=1;i<points.length;i++)stations.push(stations.at(-1)+Math.hypot(points[i][0]-points[i-1][0],points[i][2]-points[i-1][2]));return {points,stations,length:stations.at(-1)};}
export function at(path,d){d=Math.max(0,Math.min(path.length,d));let i=path.stations.findIndex(s=>s>d);if(i<1)i=path.points.length-1;const a=path.points[i-1],b=path.points[i],f=(d-path.stations[i-1])/Math.max(1e-9,path.stations[i]-path.stations[i-1]);const p=a.map((v,j)=>v+(b[j]-v)*f);p.h=Math.atan2(-(b[2]-a[2]),b[0]-a[0]);return p;}
export function between(knots,time){let i=knots.findIndex(p=>p[0]>time);if(i<1)i=knots.length-1;const a=knots[i-1],b=knots[i];return a[1]+(b[1]-a[1])*Math.max(0,Math.min(1,(time-a[0])/(b[0]-a[0])));}
export const timed=(pose,duration=12)=>Array.from({length:Math.round(duration*10)+1},(_,i)=>({time:i/10,position:pose(i/10)}));
export function roadPoint(road,s,lane=-1,offset=0){const info=lanesAt(road,s).find(l=>l.id===lane);if(!info)throw Error('Missing lane '+road.id+':'+lane);const p=surfacePoint(road,s,info.center+offset);p.h=pointOnRoad(road,s).heading+(lane>0?Math.PI:0);return p;}
export function pathOnRoad(road,lane,from,to){const count=Math.ceil(Math.abs(to-from)*2);return arcPath(Array.from({length:count+1},(_,i)=>roadPoint(road,from+(to-from)*i/count,lane)));}
export function addSignal(road,id,s,{t=-4,type='1000001',subtype='-1',name='traffic_light',lane=-1,dynamic='yes',country='OpenDRIVE',value,unit}={}){
 const root=ensure(road,'signals');root.children=root.children.filter(n=>n.attributes.id!==id);
 root.children.push(N('signal',{id,name,s,t,zOffset:3,dynamic,orientation:lane<0?'+':'-',country,type,subtype,hOffset:0,height:1,width:.5,...(value===undefined?{}:{value}),...(unit?{unit}:{})},[N('validity',{fromLane:lane,toLane:lane})]));
}
export function addObject(road,id,s,t,length,width,{name=id,type='none',zOffset=.01,height=.01}={}){const object=N('object',{id,name,type,s,t,zOffset,hdg:0,length,width,height,orientation:'none'});ensure(road,'objects').children.push(object);return object;}
