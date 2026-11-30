// Engineering tangential diverge: a mainline continues while its outer lane can exit.
export function functionalExitMap(N){
 const mark=()=>N('roadMark',{sOffset:0,type:'broken',color:'white',width:.15});
 const lane=(id,from,to)=>N('lane',{id,type:'driving',level:false},[N('link',{},[...(from?[N('predecessor',{id:from})]:[]),...(to?[N('successor',{id:to})]:[])]),N('width',{sOffset:0,a:3.5,b:0,c:0,d:0}),mark()]);
 const lanes=(ids,from=ids,to=ids)=>N('lanes',{},[N('laneSection',{s:0},[N('center',{},[N('lane',{id:0,type:'none',level:false},[mark()])]),N('right',{},ids.map((id,i)=>lane(id,from[i],to[i])))])]);
 const end={x:150+60*Math.sin(.35),y:-3.5-60*(1-Math.cos(.35)),h:-.35};
 const road=(id,length,x,y,h,links,ids,{junction='-1',arc=null,from=ids,to=ids}={})=>N('road',{id,name:'Engineering tangential exit '+id,length,junction,rule:'RHT'},[N('link',{},links),N('type',{s:0,type:'motorway'}),N('planView',{},[N('geometry',{s:0,x,y,hdg:h,length},[arc?N('arc',{curvature:arc}):N('line')])]),lanes(ids,from,to)]);
 const j=(name)=>N(name,{elementType:'junction',elementId:'100'}),link=(name,id,contactPoint)=>N(name,{elementType:'road',elementId:id,contactPoint});
 return N('OpenDRIVE',{},[N('header',{revMajor:1,revMinor:4,name:'Engineering tangent exit',version:1,north:0,south:0,east:0,west:0}),
  road('0',150,0,0,0,[j('successor')],[-1,-2]),
  road('2',20,150,0,0,[link('predecessor','0','end'),link('successor','3','start')],[-1,-2],{junction:'100'}),
  road('3',500,170,0,0,[j('predecessor')],[-1,-2]),
  road('4',21,150,-3.5,0,[link('predecessor','0','end'),link('successor','5','start')],[-1],{junction:'100',arc:-1/60,from:[-2],to:[-1]}),
  road('5',500,end.x,end.y,end.h,[j('predecessor')],[-1]),
  N('junction',{id:'100',name:'Tangential diverge'},[
   N('connection',{id:0,incomingRoad:'0',connectingRoad:'2',contactPoint:'start'},[-1,-2].map(id=>N('laneLink',{from:id,to:id}))),
   N('connection',{id:1,incomingRoad:'0',connectingRoad:'4',contactPoint:'start'},[N('laneLink',{from:-2,to:-1})])])]);
}
