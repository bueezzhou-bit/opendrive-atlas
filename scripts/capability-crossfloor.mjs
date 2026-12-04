import {crossFloorParkingBays} from '../src/domain/parking-crossfloor-layout.js';
import {parseViewerRoad} from '../src/domain/viewer-map.js';
import {referencePose} from '../src/domain/functional-reference-motion.js';

/** Two physical parking levels joined by an explicit 3.75% ramp; all dimensions are engineering examples. */
export function configureCrossFloor({N,map,roadNodes,roads:roadIndex,plan,setEgo,addActor,state,shape}){
 const lane=(id,width)=>N('lane',{id,type:id===0?'none':'driving',level:false},id===0?[N('roadMark',{sOffset:0,type:'solid',color:'yellow',width:.15})]:[N('link',{},[N('predecessor',{id:-1}),N('successor',{id:-1})]),N('width',{sOffset:0,a:width,b:0,c:0,d:0}),N('roadMark',{sOffset:0,type:'solid',color:'white',width:.15})]);
 const ids=['parking-lower','parking-ramp','parking-upper'];
 const road=(id,x,z,length,slope,width,offset,previous,next)=>N('road',{id,name:id,length,junction:-1,rule:'RHT'},[
  N('link',{},[...(previous?[N('predecessor',{elementType:'road',elementId:previous,contactPoint:'end'})]:[]),...(next?[N('successor',{elementType:'road',elementId:next,contactPoint:'start'})]:[])]),
  N('type',{s:0,type:'lowSpeed'},[N('speed',{max:15,unit:'km/h'})]),N('planView',{},[N('geometry',{s:0,x,y:0,hdg:0,length},[N('line')])]),N('elevationProfile',{},[N('elevation',{s:0,a:z,b:slope,c:0,d:0})]),
  N('lanes',{},[N('laneOffset',{s:0,a:offset,b:0,c:0,d:0}),N('laneSection',{s:0},[N('center',{},[lane(0,0)]),N('right',{},[lane(-1,width)])])]),
  N('objects',{},[N('tunnel',{id:'covered-'+id,name:'Covered parking engineering level',s:0,length,type:'standard',daylight:0,lighting:.2})])]);
 const roads=[road(ids[0],0,0,60,0,24,0,null,ids[1]),road(ids[1],60,0,80,.0375,6.5,-8.75,ids[0],ids[2]),road(ids[2],140,3,200,0,24,0,ids[1],null)];
 for(const level of roads){
  const bays=crossFloorParkingBays(level.attributes.id).map(bay=>N('object',{...bay,type:'parkingSpace',subtype:'closedSpace',zOffset:0,orientation:'none',height:0},[N('parkingSpace',{access:'all'})]));
  level.children.find(node=>node.name==='objects').children.unshift(...bays);
 }
 // Remove dangling lane references at the two free ends; middle section links remain exact.
 roads[0].children.find(n=>n.name==='lanes').children.at(-1).children.at(-1).children[0].children[0].children=roads[0].children.find(n=>n.name==='lanes').children.at(-1).children.at(-1).children[0].children[0].children.filter(n=>n.name!=='predecessor');
 const upperLane=roads[2].children.find(n=>n.name==='lanes').children.at(-1).children.at(-1).children[0];upperLane.children[0].children=upperLane.children[0].children.filter(n=>n.name!=='successor');
 map.children=map.children.filter(n=>!['road','junction','controller'].includes(n.name));map.children.push(...roads);roadNodes.splice(0,roadNodes.length,...roads);roadIndex.clear();for(const node of roads)roadIndex.set(node.attributes.id,parseViewerRoad(node));
 const p=(x,y,z,h=0)=>({x,y,z,h}),knots=[[0,p(20,-12,0)],[10,p(60,-12,0)],[25,p(140,-12,3)],[40,p(240,-12,3)],[48,p(260,-5.9,3,Math.PI/2)],[50,p(260,-5.9,3,Math.PI/2)]];
 setEgo(time=>referencePose(knots,time));
 for(const x of [230,290])addActor('UpperParked-'+x,'car',()=>p(x,-4.5,3));
 state('parkingLevel','停车场楼层','L0',[[10,'ramp-L0-to-L1'],[25,'L1'],[48,'L1-bay-260-occupied']]);
 state('parkingResource','上层车位资源','bay-260-free-engineering',[[48,'bay-260-occupied-by-ego']]);
 shape('上层目标泊位工程输入',[p(258.4,-7.5,3),p(261.6,-7.5,3),p(261.6,-1.5,3),p(258.4,-1.5,3)],'parking-boundary');
 plan.targetParkingBay={x:260,y:-4.5,z:3,length:6,width:3.2,heading:Math.PI/2};plan.routeRoadIds=ids;plan.crossFloor={height:3,rampLength:80,grade:.0375,sourceDuration:50,engineeringExample:true};
 plan.assumptions.push('跨层净高3m、坡道80m/3.75%、上层泊位为明确工程输入；不是正式建筑设计或真实寻位算法验收。');
}
