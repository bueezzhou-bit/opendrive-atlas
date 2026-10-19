import {children} from './xml-lite.js';
import {connectorGeometry,blend} from './connection-geometry.js';
import {laneIds,laneCenter} from './osm-lanes.js';
const tagsOf=node=>Object.fromEntries(children(node,'tag').map(t=>[t.attributes.k,t.attributes.v]));
const heading=e=>(e.end==='start'?e.road.geometry[0]:e.road.geometry.at(-1)).hdg;
const incoming=e=>laneIds(e.road).filter(id=>e.end==='end'?id<0:id>0).sort((a,b)=>Math.abs(a)-Math.abs(b));
const outgoing=e=>laneIds(e.road).filter(id=>e.end==='start'?id<0:id>0).sort((a,b)=>Math.abs(a)-Math.abs(b));
function point(e,id){
  const g=e.end==='start'?e.road.geometry[0]:e.road.geometry.at(-1),s=e.end==='start'?0:g.length,t=laneCenter(e.road,id);
  return {x:g.x+s*Math.cos(g.hdg)-t*Math.sin(g.hdg),y:g.y+s*Math.sin(g.hdg)+t*Math.cos(g.hdg),heading:g.hdg+(id>0?Math.PI:0)};
}
function trim(r,start,end){
  const last=r.length-end,geometry=[];let offset=0;
  for(const g of r.geometry){const a=Math.max(start,g.s),b=Math.min(last,g.s+g.length);if(b-a<1e-6)continue;
    geometry.push({...g,s:offset,x:g.x+(a-g.s)*Math.cos(g.hdg),y:g.y+(a-g.s)*Math.sin(g.hdg),length:b-a});offset+=b-a;
  }
  r.geometry=geometry;r.length=offset;
}
function turnLanes(e){
  const way=e.road.way,forward=e.end==='end',original=way.reverse?!forward:forward;
  return way.tags['turn:lanes:'+(original?'forward':'backward')]??(way.oneway?way.tags['turn:lanes']:undefined);
}
function allows(value,movement){
  if(value===undefined||value===''||value==='none')return true;
  return value.split(';').some(v=>movement==='straight'?v==='through':movement==='left'?['left','slight_left','sharp_left'].includes(v):['right','slight_right','sharp_right'].includes(v));
}

/** Materialize lane movements only at shared OSM nodes; preserve unresolved cases in the report. */
export function buildOsmJunctions(roads,ends,root,report,escape){
  const restrictions=[],blockedWays=new Set();
  report.restrictions=[];report.junctions=[];
  for(const relation of children(root,'relation')){
    const tags=tagsOf(relation);if(tags.type!=='restriction')continue;
    const members=children(relation,'member').map(m=>m.attributes),from=members.find(m=>m.role==='from'),to=members.find(m=>m.role==='to'),via=members.filter(m=>m.role==='via');
    const supported=from?.type==='way'&&to?.type==='way'&&via.length===1&&via[0].type==='node'&&/^(no|only)_(left_turn|right_turn|straight_on|u_turn)$/.test(tags.restriction??'')&&!Object.keys(tags).some(k=>k.includes('conditional'))&&!tags.except;
    report.restrictions.push({id:relation.attributes.id,status:supported?'applied':'pending',tags});
    if(supported)restrictions.push({from:from.ref,to:to.ref,node:via[0].ref,value:tags.restriction});
    else if(from)blockedWays.add(from.ref);
  }
  const candidates=[];
  for(const [node,entries] of ends){
    if(entries.length<2||entries.every(e=>e.road.links[e.end==='start'?'predecessor':'successor']))continue;
    const fail=reason=>report.pendingTopology.push({node,roads:entries.map(e=>({id:e.road.id,end:e.end})),reason});
    if(entries.length>8||entries.some(e=>e.road.length<4||blockedWays.has(e.road.way.id)||e.road.way.tags.junction==='roundabout')){fail('Short/dense junction, roundabout or unsupported restriction requires review');continue;}
    // Shared OSM node IDs establish connectivity, including bridge/tunnel portals
    // where the adjoining ways legitimately have different layer tags.
    if(entries.some(e=>turnLanes(e)!==undefined&&turnLanes(e).split('|').length!==incoming(e).length)){fail('turn:lanes count differs from incoming lane count');continue;}
    const moves=[];
    for(const from of entries)for(const to of entries){
      if(from.road===to.road)continue;
      const ins=incoming(from),outs=outgoing(to);if(!ins.length||!outs.length)continue;
      const h1=heading(from)+(from.end==='start'?Math.PI:0),h2=heading(to)+(to.end==='end'?Math.PI:0),angle=Math.atan2(Math.sin(h2-h1),Math.cos(h2-h1));
      if(Math.abs(angle)>Math.PI*.85)continue;
      const movement=Math.abs(angle)<Math.PI/4?'straight':angle>0?'left':'right';
      const rules=restrictions.filter(r=>r.node===node&&r.from===from.road.way.id);
      const matches=r=>r.to===to.road.way.id&&r.value.endsWith(movement==='straight'?'straight_on':movement+'_turn');
      if(rules.some(r=>r.value.startsWith('no_')&&matches(r))||(rules.some(r=>r.value.startsWith('only_'))&&!rules.some(r=>r.value.startsWith('only_')&&matches(r))))continue;
      const tagged=turnLanes(from)?.split('|');
      const selected=ins.filter((id,i)=>tagged?allows(tagged[i],movement):entries.length===2||movement==='straight'||movement==='left'&&i===0||movement==='right'&&i===ins.length-1);
      selected.forEach((id,i)=>{
        const index=movement==='left'?Math.min(i,outs.length-1):movement==='right'?Math.max(0,outs.length-selected.length+i):Math.min(outs.length-1,Math.floor(ins.indexOf(id)*outs.length/ins.length));
        moves.push({from,to,fromLane:id,toLane:outs[index],movement,inferred:!tagged});
      });
    }
    if(!moves.length){fail('No supported permitted lane movements');continue;}
    candidates.push({node,entries,moves,id:'osm_j_'+node});
  }
  const cuts=new Map();
  for(const j of candidates){
    const span=Math.max(8,...j.entries.map(e=>Object.values(e.road.way.lanes.widths).reduce((a,b)=>a+b,0)*1.2));
    for(const e of j.entries){if(!cuts.has(e.road))cuts.set(e.road,{start:0,end:0});cuts.get(e.road)[e.end]=Math.min(span,e.road.length*.2);}
  }
  for(const [r,c] of cuts)trim(r,c.start,c.end);
  const connectorXml=[],junctionXml=[];
  for(const j of candidates){
    const connections=[],details=[];
    for(const e of j.entries)e.road.links[e.end==='start'?'predecessor':'successor']={id:j.id,type:'junction'};
    for(const m of j.moves){
      const p=point(m.from,m.fromLane),q=point(m.to,m.toLane);
      if(Math.hypot(p.x-q.x,p.y-q.y)<.1){report.pendingTopology.push({node:j.node,reason:'Coincident connector lane endpoints'});continue;}
      const id=`${j.id}_c${connections.length+1}`,g=connectorGeometry(p,q),a=m.from.road.way.lanes.widths[m.fromLane],b=m.to.road.way.lanes.widths[m.toLane],width=blend(a,b,g.length);
      const attrs=o=>Object.entries(o).map(([k,v])=>`${k}="${escape(v)}"`).join(' ');
      const shape=g.segments.map(({type,s,x,y,hdg,length,...poly})=>`<geometry ${attrs({s,x,y,hdg,length})}><paramPoly3 ${attrs(poly)}/></geometry>`).join('');
      connectorXml.push(`<road id="${id}" name="${m.movement}" length="${g.length}" junction="${j.id}"><link><predecessor elementType="road" elementId="${m.from.road.id}" contactPoint="${m.from.end}"/><successor elementType="road" elementId="${m.to.road.id}" contactPoint="${m.to.end}"/></link><planView>${shape}</planView><lanes><laneOffset s="0" ${attrs(Object.fromEntries(Object.entries(width).map(([k,v])=>[k,v/2])))}/><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><link><predecessor id="${m.fromLane}"/><successor id="${m.toLane}"/></link><width sOffset="0" ${attrs(width)}/><roadMark sOffset="0" type="none"/></lane></right></laneSection></lanes><userData code="osm-inferred-movement" value="${m.movement}"/></road>`);
      connections.push(`<connection id="${connections.length}" incomingRoad="${m.from.road.id}" connectingRoad="${id}" contactPoint="start"><laneLink from="${m.fromLane}" to="-1"/></connection>`);
      details.push({id,from:m.from.road.id,to:m.to.road.id,fromLane:m.fromLane,toLane:m.toLane,movement:m.movement,inferred:m.inferred});
      if(connectorXml.length>50000)throw new Error('Too many junction lane movements; split the OSM region');
    }
    junctionXml.push(`<junction id="${j.id}" name="OSM node ${j.node}">${connections.join('')}</junction>`);report.junctions.push({id:j.id,node:j.node,movements:details});
  }
  return {connectorXml,junctionXml};
}
