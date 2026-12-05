import {child,children} from './xml-lite.js';
import {resolveSurfaceSymbol,symbolTriangles} from './road-surface-symbols.js';

const attrs=(node,name)=>children(node,name).map(item=>item.attributes);
const enabled=value=>value==='true'||value==='1';

export function readObjectMarkings(node){
  const readMarks=parent=>children(child(parent,'markings'),'marking').map(mark=>({
    ...mark.attributes,references:attrs(mark,'cornerReference').map(ref=>String(ref.id))
  }));
  return {
    parking:child(node,'parkingSpace')?.attributes??null,
    symbol:children(node,'userData').find(item=>item.attributes.code==='atlas.surfaceMark.symbol')?.attributes.value,
    color:child(node,'material')?.attributes.roadMarkColor,
    markings:readMarks(node),
    outlines:[...children(node,'outline'),...children(child(node,'outlines'),'outline')].map(outline=>({
      ...outline.attributes,local:attrs(outline,'cornerLocal'),road:attrs(outline,'cornerRoad'),global:attrs(outline,'cornerGlobal'),markings:readMarks(outline)
    }))
  };
}

function ribbon(buffer,a,b,width){
  const dx=b[0]-a[0],dz=b[2]-a[2],distance=Math.hypot(dx,dz);
  if(distance<1e-6||!Number.isFinite(width)||width<=0||width>2)return;
  const x=dz*width/(2*distance),z=-dx*width/(2*distance);
  const edge=([u,y,v],sign)=>[u+x*sign,y+.065,v+z*sign];
  const p=edge(a,1),q=edge(a,-1),r=edge(b,1),s=edge(b,-1);
  buffer.push(...p,...q,...r,...q,...s,...r);
}

function drawStroke(buffer,points,mark,width){
  const spans=points.slice(1).map((b,index)=>{
    const a=points[index];
    return {a,b,length:Math.hypot(b[0]-a[0],b[2]-a[2])};
  });
  const starts=Math.max(0,Number(mark.startOffset)||0);
  const ends=spans.reduce((sum,span)=>sum+span.length,0)-Math.max(0,Number(mark.stopOffset)||0);
  const ink=Number(mark.lineLength),gap=Number(mark.spaceLength);
  const period=ink>0&&gap>0&&ink+gap>=.02?ink+gap:0;
  const height=Number(mark.zOffset)||0;
  let distance=0,remaining=4096;
  for(const {a,b,length} of spans){
    const lo=Math.max(distance,starts),hi=Math.min(distance+length,ends);
    if(hi>lo&&remaining>0){
      const point=station=>a.map((value,index)=>value+(b[index]-value)*(station-distance)/length+(index===1?height:0));
      if(!period)ribbon(buffer,point(lo),point(hi),width);
      else for(let origin=starts+Math.floor((lo-starts)/period)*period;origin<hi&&remaining-->0;origin+=period){
        const from=Math.max(lo,origin),to=Math.min(hi,origin+ink);
        if(to>from)ribbon(buffer,point(from),point(to),width);
      }
    }
    distance+=length;
  }
}

function fillPaint(buffer,points){
  const polygon=points.filter((point,index)=>!index||Math.hypot(point[0]-points[index-1][0],point[2]-points[index-1][2])>1e-7);
  if(polygon.length>2&&Math.hypot(polygon[0][0]-polygon.at(-1)[0],polygon[0][2]-polygon.at(-1)[2])<1e-7)polygon.pop();
  if(polygon.length<3||polygon.length>128)return false;
  const cross=(a,b,c)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
  const orientation=Math.sign(polygon.reduce((sum,p,index)=>sum+cross(polygon[0],p,polygon[(index+1)%polygon.length]),0));
  if(!orientation)return false;
  const staged=[];
  while(polygon.length>=3){
    const index=polygon.findIndex((b,i)=>{
      const a=polygon.at(i-1),c=polygon[(i+1)%polygon.length];
      return orientation*cross(a,b,c)>1e-10&&!polygon.some(p=>p!==a&&p!==b&&p!==c&&
        [cross(a,b,p),cross(b,c,p),cross(c,a,p)].every(value=>orientation*value>=-1e-10));
    });
    if(index<0)return false;
    for(const [x,y,z] of [polygon.at(index-1),polygon[index],polygon[(index+1)%polygon.length]])staged.push(x,y+.065,z);
    polygon.splice(index,1);
  }
  buffer.push(...staged);
  return true;
}

export function appendObjectMarkings(object,source,roadPoint,white,yellow,heightAt){
  const label=[object.type,object.subtype,object.name].join(' ');
  const parking=source.parking||/parkingSpace/i.test(object.type??'')||/^车位[-\s]/u.test(object.name??'');
  const fishbone=/鱼骨|fish[\s_-]*bone|herringbone|chevron/i.test(label);
  const paint=/roadMark|road[_ -]?marking|标线/i.test(label);
  const yaw=object.heading,c=Math.cos(yaw),s=Math.sin(yaw);
  const local=(u,v,z=0)=>[object.p[0]+u*c-v*s,object.p[1]+Number(object.zOffset??0)+z,object.p[2]-u*s-v*c];
  const length=Number(object.length),width=Number(object.width);
  const rectangle=length>0&&width>0?[[-length/2,-width/2],[length/2,-width/2],[length/2,width/2],[-length/2,width/2]]:null;
  const at=(outline,corner)=>outline.road.length?roadPoint(Number(corner.s),Number(corner.t),Number(corner.dz??0)):local(Number(corner.u),Number(corner.v),Number(corner.z??0));
  const symbol=resolveSurfaceSymbol(object,source.symbol);
  const explicit=source.markings.length||source.outlines.some(outline=>outline.markings.length||outline.fillType==='paint');
  if(symbol&&(source.symbol||!explicit)){
    const coords=source.outlines.flatMap(outline=>(outline.road.length?outline.road:outline.local)
      .map(corner=>at(outline,corner)).filter(p=>p?.every(Number.isFinite)));
    if(symbol==='stop-line'&&coords.length===2){
      ribbon(source.color==='yellow'?yellow:white,coords[0],coords[1],Number(object.width)||.3);
      return;
    }
    const bounds=[Infinity,Infinity,-Infinity,-Infinity];
    for(const [x,,z] of coords){
      const dx=x-object.p[0],dy=object.p[2]-z,u=c*dx+s*dy,v=-s*dx+c*dy;
      bounds[0]=Math.min(bounds[0],u);bounds[1]=Math.min(bounds[1],v);
      bounds[2]=Math.max(bounds[2],u);bounds[3]=Math.max(bounds[3],v);
    }
    const measuredLength=bounds[2]-bounds[0],measuredWidth=bounds[3]-bounds[1];
    if((measuredLength>.02&&measuredWidth>.02)||rectangle){
      const hasOutline=measuredLength>.02&&measuredWidth>.02;
      const middle=hasOutline?[(bounds[0]+bounds[2])/2,(bounds[1]+bounds[3])/2]:[0,0];
      const project=(u,v)=>{
        const p=local(u+middle[0],v+middle[1]);
        const surface=heightAt?.(p[0],p[2]);
        if(Number.isFinite(surface))p[1]=surface;
        p[1]+=.065;
        return p;
      };
      symbolTriangles(symbol,hasOutline?measuredLength:length,hasOutline?measuredWidth:width,project,source.color==='yellow'?yellow:white);
      return;
    }
  }
  const outlines=source.outlines.length?source.outlines:rectangle&&(parking||source.markings.length||paint&&!fishbone)?[{local:rectangle.map(([u,v],id)=>({u,v,id})),road:[],closed:'true',markings:[]}]:[];
  for(const outline of outlines){
    if(outline.road.length&&outline.local.length)continue;
    const corners=outline.road.length?outline.road:outline.local;
    const points=corners.map(corner=>at(outline,corner));
    if(points.length<2||points.some(p=>!p?.every(Number.isFinite)))continue;
    const closed=outline.closed===undefined?Boolean(parking||paint):enabled(outline.closed);
    const segmentCount=closed?points.length:points.length-1;
    const draw=(mark,from,to)=>{
      const path=[];
      for(let i=from;i<=to;i++)path.push(points[i%points.length]);
      drawStroke((mark.color??source.color)==='yellow'?yellow:white,path,mark,Number(mark.width??(parking ? .12 : .08)));
    };
    const mapped=[...outline.markings,...source.markings.filter(mark=>mark.outlineId===undefined||String(outline.id)===String(mark.outlineId))];
    if(!mapped.length&&outline.fillType==='paint'&&!source.outlines.some(item=>item.outer==='false'||item.outer==='0')&&
      fillPaint(source.color==='yellow'?yellow:white,points))continue;
    if(!mapped.length){draw({},0,segmentCount);continue;}
    for(const mark of mapped){
      if(!mark.references.length){
        const sides=['right','front','left','rear'];
        const side=sides.indexOf(mark.side);
        if(side>=0&&points.length===4&&!source.outlines.length)draw(mark,side,side+1);
        continue;
      }
      const from=corners.findIndex(corner=>String(corner.id)===mark.references[0]);
      const to=corners.findIndex(corner=>String(corner.id)===mark.references.at(-1));
      if(from<0||to<0||from>=segmentCount)continue;
      if(to>from)draw(mark,from,to);
      else if(closed)draw(mark,from,to+points.length);
    }
  }
  // A named fishbone with no source strokes has an illustrative pattern within its declared box.
  if(fishbone&&!source.outlines.length&&rectangle){
    const span=Math.min(width/2,length/3),spacing=Math.max(.8,span*.9,length/160);
    for(let u=-length/2;u+span<=length/2;u+=spacing){
      const tip=local(u+span,0);
      for(const v of [-width/2,width/2])ribbon(white,local(u,v),tip,.12);
    }
  }
}
