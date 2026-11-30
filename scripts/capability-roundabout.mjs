import {children,child} from '../src/domain/xml-lite.js';
import {parseViewerRoad,surfacePoint} from '../src/domain/viewer-map.js';
import {pointOnRoad} from '../src/domain/geometry.js';
import {lanesAt} from '../src/domain/scenario-road-fit-lanes.js';

/** Add a real tangential exit without replacing the supplied ring or entry topology. */
export function appendCapabilityRoundaboutExit(map,N){
 const ring=parseViewerRoad(children(map,'road').find(r=>r.attributes.id==='1')),lane=lanesAt(ring,ring.length-.001).find(l=>l.id===-1),p=surfacePoint(ring,ring.length,lane.center),heading=pointOnRoad(ring,ring.length,0).heading,h1=heading-.7;
 const end={x:p[0]+45*Math.cos(heading)+25*Math.sin(heading),y:-p[2]+45*Math.sin(heading)-25*Math.cos(heading)},dx=(end.x-p[0])*Math.cos(heading)+(end.y+p[2])*Math.sin(heading),dy=-(end.x-p[0])*Math.sin(heading)+(end.y+p[2])*Math.cos(heading),reach=30,du=reach*Math.cos(h1-heading),dv=reach*Math.sin(h1-heading);
 const c={aU:0,bU:reach,cU:3*dx-2*reach-du,dU:-2*dx+reach+du,aV:0,bV:0,cV:3*dy-dv,dV:-2*dy+dv,pRange:'normalized'};
 let length=0,prior=[0,0];for(let i=1;i<=2000;i++){const t=i/2000,q=[c.bU*t+c.cU*t*t+c.dU*t*t*t,c.cV*t*t+c.dV*t*t*t];length+=Math.hypot(q[0]-prior[0],q[1]-prior[1]);prior=q;}
 const lanes=()=>N('lanes',{},[N('laneOffset',{s:0,a:1.75,b:0,c:0,d:0}),N('laneSection',{s:0},[N('center',{},[N('lane',{id:0,type:'none',level:false},[N('roadMark',{sOffset:0,type:'solid',color:'white',width:.15})])]),N('right',{},[N('lane',{id:-1,type:'driving',level:false},[N('link',{},[N('predecessor',{id:-1}),N('successor',{id:-1})]),N('width',{sOffset:0,a:3.5,b:0,c:0,d:0}),N('roadMark',{sOffset:0,type:'solid',color:'white',width:.15})])])])]);
 map.children.push(N('road',{id:'60004',name:'Engineering tangential roundabout exit',length,junction:'60000',rule:'RHT'},[N('link',{},[N('predecessor',{elementType:'road',elementId:'1',contactPoint:'end'}),N('successor',{elementType:'road',elementId:'60005',contactPoint:'start'})]),N('planView',{},[N('geometry',{s:0,x:p[0],y:-p[2],hdg:heading,length},[N('paramPoly3',c)])]),lanes()]));
 map.children.push(N('road',{id:'60005',name:'Engineering roundabout outbound road',length:400,junction:-1,rule:'RHT'},[N('link',{},[N('predecessor',{elementType:'junction',elementId:'60000'})]),N('planView',{},[N('geometry',{s:0,x:end.x,y:end.y,hdg:h1,length:400},[N('line')])]),lanes()]));
 child(map,'junction').children.push(N('connection',{id:'round-exit',incomingRoad:'1',connectingRoad:'60004',contactPoint:'start'},[N('laneLink',{from:-1,to:-1})]));
 return {id:'60004',outbound:'60005',length,engineeringExample:true};
}
