import {isEditableSurfaceMark} from './road-surface-symbols.js';
import {crossFloorParkingBays} from './parking-crossfloor-layout.js';
import {readObjectMarkings,appendObjectMarkings} from './viewer-object-markings.js';
import {markStripes,markIntervals} from './road-mark-presets.js';
import {laneArrowDirections,appendLaneArrow} from './lane-arrows.js';
import { parseXml, child, children } from './xml-lite.js';
import { pointOnRoad } from './geometry.js';
import { repeatFurniture, outlineFurniture, furnitureKind } from './road-furniture.js';
import { createSurfaceSampler, nearestReference } from './furniture-ground.js';
import {readTrafficMetadata} from './junction-traffic.js';
import {normalizeViewerLaneSections} from './viewer-lane-sections.js';
import {viewerUtf8Bytes} from './viewer-utf8.js';

const supported = new Set(['line','arc','spiral','poly3','paramPoly3']);
const numbers = (a) => Object.fromEntries(Object.entries(a).map(([k,v])=>[k, /^[-+]?\d/.test(v) && Number.isFinite(Number(v)) ? Number(v):v]));
const records = (node,name) => children(node,name).map(n=>numbers(n.attributes));
const links = node => ['predecessor','successor'].flatMap(type=>children(child(node,'link'),type).map(n=>({type,...n.attributes})));
const sourceElements = (node,name) => children(node,name).map(n=>({...n.attributes,...readTrafficMetadata(n),kind:name,validity:records(n,'validity'),repeats:records(n,'repeat'),localOutlines:[...children(n,'outline'),...children(child(n,'outlines'),'outline')].map(outline=>records(outline,'cornerLocal')),complex:Boolean(child(n,'outlines')||child(n,'outline')||child(n,'repeat'))}));
const poly = (p,t) => ((Number(p?.d??0)*t+Number(p?.c??0))*t+Number(p?.b??0))*t+Number(p?.a??0);
export function profileValue(records,s,key='s') {
  const r=records.findLast(p=>Number(p[key])<=s);
  return r?poly(r,s-Number(r[key])):0;
}

/** Parse one road at a time so source XML memory does not scale with file size. */
export async function readMapStream(chunks,onRoad,onProgress=()=>{},onHeader=()=>{},onJunction=null,onController=null,{onElement,byteOffset=0}={}) {
  let buffer='',roadText='',capturing=false,captureName='',bytes=0,rootSeen=false,closed=false,count=0,headerSeen=false;
  let cursor=byteOffset,captureStart=0;const advance=text=>{if(onElement)cursor+=viewerUtf8Bytes(text);};
  const stack=[];
  for await (const chunk of chunks) {
    bytes+=chunk.length;buffer+=chunk;
    while(buffer.length) {
      const begin=buffer.indexOf('<');
      if(begin<0){if(!stack.length&&buffer.trim())throw new Error('Unexpected XML text');if(capturing)roadText+=buffer;advance(buffer);buffer='';break;}
      if(!stack.length&&buffer.slice(0,begin).trim())throw new Error('Unexpected XML text');
      if(begin){if(capturing)roadText+=buffer.slice(0,begin);advance(buffer.slice(0,begin));buffer=buffer.slice(begin);}
      let end;
      if(buffer.startsWith('<!--')) {end=buffer.indexOf('-->');if(end<0)break;end+=3;}
      else if(buffer.startsWith('<![CDATA[')){end=buffer.indexOf(']]>');if(end<0)break;end+=3;}
      else {const match=/^<(?:[^>"']|"[^"]*"|'[^']*')*>/.exec(buffer);if(!match)break;end=match[0].length;}
      const token=buffer.slice(0,end),tokenStart=cursor;advance(token);buffer=buffer.slice(end);
      if(/^<!DOCTYPE|^<!ENTITY/i.test(token))throw new Error('DTD and entities are not supported');
      if(token.startsWith('<?')||token.startsWith('<!')){if(capturing)roadText+=token;continue;}
      const closing=token.startsWith('</'),name=token.match(/^<\/?([^\s/>]+)/)?.[1];
      const selfClosing=/\/\s*>$/.test(token);
      if(closing){if(stack.pop()!==name)throw new Error(`Malformed XML: ${name}`);}
      else {
        if(!rootSeen){if(name!=='OpenDRIVE')throw new Error('Expected OpenDRIVE root');rootSeen=true;}
        else if(!stack.length)throw new Error('Multiple XML roots');
        if((name==='road'||name==='header'||name==='junction'&&(onJunction||onElement)||name==='controller'&&(onController||onElement))&&stack.length===1){capturing=true;captureName=name;captureStart=tokenStart;roadText='';}
        if(!selfClosing)stack.push(name);
      }
      if(capturing)roadText+=token;
      if(roadText.length>32*1024*1024)throw new Error('Single road exceeds 32 MiB limit');
      if(capturing&&name===captureName&&(closing||selfClosing)){
        const node=parseXml(roadText);
        onElement?.(node,{start:captureStart,end:cursor,xml:roadText});
        if(name==='road'){const pending=onRoad(parseViewerRoad(node));if(pending?.then)await pending;count++;}
        else if(name==='junction'){onJunction?.(node);}else if(name==='controller'){onController?.(node);}else if(name==='header'){headerSeen=true;onHeader({georeference:child(node,'geoReference')?.text?.trim()??'',offset:numbers(child(node,'offset')?.attributes??{}),name:node.attributes.name??''});}
        capturing=false;roadText='';
      }
      if(closing&&name==='OpenDRIVE')closed=true;
    }
    if(buffer.length>32*1024*1024)throw new Error('XML token exceeds limit');
    onProgress(bytes,count);
  }
  if(buffer.trim()||stack.length||!closed||!count&&!headerSeen)throw new Error('Incomplete OpenDRIVE document');
  return count;
}

export function parseViewerRoad(node) {
  const a=node.attributes;
  const road={id:a.id,name:a.name||'',length:Number(a.length),junction:a.junction??'-1',rule:a.rule??'RHT'};
  road.roundaboutId=children(node,'userData').find(n=>n.attributes.code==='atlas.roundabout')?.attributes.value||null;
  road.templateId=children(node,'userData').find(n=>n.attributes.code==='atlas.template')?.attributes.value||null;
  road.templateName=children(node,'userData').find(n=>n.attributes.code==='atlas.template.name')?.attributes.value||null;
  road.mapGroupId=children(node,'userData').find(n=>n.attributes.code==='atlas.map.group')?.attributes.value||null;
  road.mapGroupName=children(node,'userData').find(n=>n.attributes.code==='atlas.map.name')?.attributes.value||null;
  const center=children(node,'userData').find(n=>n.attributes.code==='atlas.roundabout.center')?.attributes.value?.split(',').map(Number);
  road.roundaboutCenter=center?.length===3&&center.every(Number.isFinite)?center:null;
  road.environmentType=child(node,'type')?.attributes.type??'';
  road.types=children(node,'type').map(n=>({...numbers(n.attributes),speed:child(n,'speed')?numbers(child(n,'speed').attributes):null}));
  const provenance=children(node,'userData').find(n=>n.attributes.code==='osm-provenance');
  let osm={};
  if(provenance){try{osm=JSON.parse(provenance.attributes.value).tags??{};road.environmentType=osm.highway??road.environmentType;}catch{ /* Optional display metadata. */ }}
  if(!road.id||!Number.isFinite(road.length)||road.length<=0||road.length>100000)throw new Error('Invalid road ID or length');
  road.geometrySegments=children(child(node,'planView'),'geometry').map(g=>{
    const shape=g.children[0];
    if(!shape||!supported.has(shape.name))throw new Error(`Road ${road.id}: unsupported geometry ${shape?.name}`);
    return {...numbers(g.attributes),...numbers(shape.attributes),type:shape.name};
  });
  if(!road.geometrySegments.length)throw new Error(`Road ${road.id}: no geometry`);
  road.elevation=records(child(node,'elevationProfile'),'elevation');
  road.bank=records(child(node,'lateralProfile'),'superelevation');
  const lanes=child(node,'lanes');road.offsets=records(lanes,'laneOffset');
  const rawSections=children(lanes,'laneSection').map(section=>({s:Number(section.attributes.s),singleSide:['true','1'].includes(section.attributes.singleSide),present:['left','center','right'].filter(side=>child(section,side)),lanes:['left','center','right'].flatMap(side=>children(child(section,side),'lane')).map(l=>({id:Number(l.attributes.id),type:l.attributes.type,direction:l.attributes.direction,widths:records(l,'width'),borders:records(l,'border'),marks:records(l,'roadMark'),heights:records(l,'height'),speeds:records(l,'speed'),links:links(l)}))}));
  road.sections=normalizeViewerLaneSections(rawSections,road.length);
  road.links=links(node);
  road.objects=sourceElements(child(node,'objects'),'object');
  road.objectMarkings=children(child(node,'objects'),'object').map(readObjectMarkings);
  const parkingLevels=['parking-lower','parking-upper'];
  const covered=children(child(node,'objects'),'tunnel').map(item=>item.attributes);
  road.crossFloorParking=parkingLevels.includes(road.id)&&covered.some(item=>item.id==='covered-'+road.id&&item.name==='Covered parking engineering level');
  road.parkingGarage=covered.find(item=>item.name==='Engineering covered parking'||road.crossFloorParking&&item.id==='covered-'+road.id);
  const objects=child(node,'objects'),marked=value=>typeof value==='string'&&value.trim()!==''&&!/^(no|false|0)$/i.test(value);
  road.structureSummary={
    ramp:/^(motorway|trunk|primary|secondary|tertiary)_link$/i.test(road.environmentType)||road.sections.some(section=>section.lanes.some(lane=>['onRamp','offRamp','connectingRamp'].includes(lane.type))),
    tunnel:children(objects,'tunnel').length>0||marked(osm.tunnel),
    bridge:children(objects,'bridge').length>0||marked(osm.bridge),
    interchange:marked(osm.interchange)?(/^(yes|true|1)$/i.test(osm.interchange)?road.name:osm.interchange)||null:/立交|\binterchange\b/i.test(road.name)?road.name:null
  };
  road.signals=sourceElements(child(node,'signals'),'signal');
  road.signalReferences=sourceElements(child(node,'signals'),'signalReference');
  return road;
}

/** Road-space to world-space, including elevation and superelevation. */
export function surfacePoint(road,s,t) {
  const bank=profileValue(road.bank,s),p=pointOnRoad(road,s,t*Math.cos(bank));
  return [p.x,profileValue(road.elevation,s)+t*Math.sin(bank),-p.y];
}

export function sampleViewerRoad(road,step=3,origin=[0,0,0],{planView=false}={}) {
  const positions=[],colors=[],white=[],yellow=[],edges=[],centers=[],anchors=[],laneBoundaries=[];
  const garageStart=Number(road.parkingGarage?.s),garageEnd=Math.min(road.length,garageStart+Number(road.parkingGarage?.length));
  const bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
  const add=(p)=>{if(!p.every(Number.isFinite))throw new Error(`Road ${road.id}: nonfinite coordinates`);for(let i=0;i<3;i++){bounds[i]=Math.min(bounds[i],p[i]);bounds[i+3]=Math.max(bounds[i+3],p[i]);}};
  // Lane vertices at a station share the same reference heading and road profiles.
  const frames=new Map();
  function frameAt(s){
    let frame=frames.get(s);
    if(!frame){
      const p=pointOnRoad(road,s),bank=profileValue(road.bank,s);
      frame={...p,sin:Math.sin(p.heading),cos:Math.cos(p.heading),bankCos:Math.cos(bank),bankSin:Math.sin(bank),elevation:profileValue(road.elevation,s)};
      frames.set(s,frame);
    }
    return frame;
  }
  function localSurface(s,t){
    const p=frameAt(s),offset=t*p.bankCos;
    return [p.x-offset*p.sin-origin[0],p.elevation+t*p.bankSin-origin[1],-(p.y+offset*p.cos)-origin[2]];
  }
  const point=(s,t)=>{const p=localSurface(s,t);add(p);return p;};
  const triangle=(a,b,c,color)=>{positions.push(...a,...b,...c);if(!planView)for(let i=0;i<3;i++)colors.push(...color);};
  for(let sectionIndex=0;sectionIndex<road.sections.length;sectionIndex++) {
    frames.clear();
    const section=road.sections[sectionIndex],end=road.sections[sectionIndex+1]?.s??road.length;
    const breaks=new Set([section.s,end]);
    for(const g of road.geometrySegments)if(g.s>section.s&&g.s<end)breaks.add(g.s);
    for(const lane of section.lanes)for(const r of [...lane.widths,...lane.borders,...lane.marks,...(lane.heights||[])]){const s=section.s+Number(r.sOffset);if(s>section.s&&s<end)breaks.add(s);}
    const sorted=[...breaks].sort((a,b)=>a-b),samples=[];
    for(let i=0;i<sorted.length-1;i++){const n=Math.max(1,Math.ceil((sorted[i+1]-sorted[i])/step));for(let j=0;j<n;j++)samples.push(sorted[i]+(sorted[i+1]-sorted[i])*j/n);}samples.push(end);
    if(samples.length>100000)throw new Error(`Road ${road.id}: excessive sampling`);
    const sides=[1,-1].map(sign=>section.lanes.filter(lane=>lane.id*sign>0).sort((a,b)=>Math.abs(a.id)-Math.abs(b.id)));
    const rows=samples.map(s=>{
      const offset=profileValue(road.offsets,s),row=new Map([[0,[offset,offset]]]);
      for(const [index,lanes] of sides.entries()){const sign=index?-1:1;let t=offset;for(const lane of lanes){
        const width=lane.widths.length?Math.max(0,profileValue(lane.widths,s-section.s,'sOffset')):Math.max(0,Math.abs(profileValue(lane.borders,s-section.s,'sOffset'))-Math.abs(t-offset));
        if(!Number.isFinite(width)||width>100)throw new Error(`Road ${road.id}: invalid lane width`);
        row.set(lane.id,[t,t+sign*width]);t+=sign*width;
      }}return row;
    });
    for(const lane of section.lanes){const color=lane.type==='median'?[.25,.32,.22]:lane.type==='curb'?[.48,.48,.43]:lane.type==='shoulder'?[.22,.24,.25]:lane.type==='sidewalk'?[.38,.42,.40]:lane.type==='biking'?[.10,.24,.17]:[.055,.07,.085];
      const raisedEdges=lane.heights?.some(h=>Number(h.inner)||Number(h.outer));
      const shade=raisedEdges?color.map(v=>v*.72):null;
      const edgeLane=lane.id===0?sides.some(side=>!side.length):sides[lane.id<0?1:0].at(-1)?.id===lane.id;
      const arrowDirections=lane.id!==0?laneArrowDirections(road.rule,lane):[];
      const stripes=new Map(lane.marks.filter(mark=>mark.type!=='none').map(mark=>[mark,markStripes(mark,lane.id)]));
      const raised=(s,t,f,track=true)=>{const p=localSurface(s,t),h=lane.heights?.findLast(h=>Number(h.sOffset)<=s-section.s);let height=h?Number(h.inner||0)*(1-f)+Number(h.outer||0)*f:0;if(lane.id===0){for(const side of sides){const inner=side[0]?.heights?.findLast(h=>Number(h.sOffset)<=s-section.s);height=Math.max(height,Number(inner?.inner||0));}}p[1]+=height;if(track)add(p);return p;};
      for(let i=0;i<samples.length-1;i++){
        const s=samples[i],next=samples[i+1],a=rows[i].get(lane.id),b=rows[i+1].get(lane.id);
        if(lane.id!==0){const p=raised(s,a[0],0),q=raised(s,a[1],1),r=raised(next,b[0],0),t=raised(next,b[1],1);if(lane.id>0){triangle(p,r,q,color);triangle(q,r,t,color);}else{triangle(p,q,r,color);triangle(q,t,r,color);}if(raisedEdges){for(const [u,v,lat,latNext]of [[p,r,a[0],b[0]],[q,t,a[1],b[1]]]){const low=point(s,lat),lowNext=point(next,latNext);triangle(u,low,v,shade);triangle(low,lowNext,v,shade);}}}
        if(planView&&!edgeLane)laneBoundaries.push(...raised(s,a[1],1,false),...raised(next,b[1],1,false));
        if(lane.id!==0){const p=raised(s,(a[0]+a[1])/2,.5),q=raised(next,(b[0]+b[1])/2,.5);p[1]+=.10;q[1]+=.10;centers.push(...p,...q);
          if(!planView){
            const spacing=24,first=section.s+Math.min(12,(end-section.s)/2),station=first+Math.max(0,Math.ceil((s-first)/spacing))*spacing;
            if(station>=s&&station<next)for(const direction of arrowDirections)appendLaneArrow(centers,p,q,(station-s)/(next-s),direction,Math.abs(a[1]-a[0]));
          }
        }
        if(edgeLane){const p=raised(s,a[1],1),q=raised(next,b[1],1);p[1]+=.10;q[1]+=.10;edges.push(...p,...q);}
        const mark=lane.marks.findLast(m=>Number(m.sOffset)<=s-section.s);
        for(const stripe of stripes.get(mark)??[]){
          const {width,shift}=stripe;if(!Number.isFinite(width)||width<=0||width>2)continue;
          for(const [from,to]of markIntervals(stripe.type,s,next,mark.phaseS??section.s+Number(mark.sOffset))){
            const lateral=station=>a[1]+(b[1]-a[1])*(station-s)/(next-s),edge=(station,offset)=>raised(station,lateral(station)+shift+offset,1,false),half=width/2,p=edge(from,-half),q=edge(from,half),r=edge(to,-half),t=edge(to,half);
            for(const v of [p,q,r,t])v[1]+=.06;(mark.color==='yellow'?yellow:white).push(...p,...q,...r,...q,...t,...r);
          }
        }
      }
    }
    if(!planView&&road.junction==='-1')for(let i=0;i<samples.length;i+=Math.max(1,Math.ceil(24/step))){if(samples[i]>=garageStart&&samples[i]<garageEnd)continue;const values=[...rows[i].values()].flat();anchors.push({roadId:road.id,p:localSurface(samples[i],Math.max(...values)+4),heading:frameAt(samples[i]).heading,width:Math.max(...values)-Math.min(...values),environmentType:road.environmentType});}
  }
  if(!positions.length&&!planView)throw new Error(`Road ${road.id}: no lane surfaces`);
  // Source elements have their own s/t frame, independent of road banking.
  const place=o=>{const s=Number(o.s??0),p=pointOnRoad(road,s,Number(o.t??0));return {...o,roadId:road.id,p:[p.x,profileValue(road.elevation,s),-p.y].map((v,i)=>v-origin[i]),heading:p.heading+(o.kind==='signal'?Number(o.hOffset??0)+(o.orientation==='+'?Math.PI:0):Number(o.hdg??0))};};
  const objects=road.objects.map(place),signals=road.signals.map(place);
  const markingSources=[...(road.objectMarkings??[])];
  if(road.crossFloorParking){
    for(const bay of crossFloorParkingBays(road.id)){
      const index=objects.findIndex(item=>item.id===bay.id||Math.abs(Number(item.s)-bay.s)<.01&&Math.abs(Number(item.t)-bay.t)<.01);
      if(index>=0){
        if(objects[index].id==='upper-bay-260'&&!markingSources[index]?.parking){
          markingSources[index]={...markingSources[index],parking:{access:'all'}};
        }
        continue;
      }
      objects.push(place({...bay,kind:'object',type:'parkingSpace',height:0,zOffset:0,repeats:[],localOutlines:[]}));
      markingSources.push({parking:{access:'all'},outlines:[],markings:[]});
    }
  }
  if(road.parkingGarage){
    for(let s=garageStart+5,index=1;s<garageEnd;s+=14,index++){
      for(const t of [1.4,-22]){
        objects.push(place({id:`atlas-garage-column-${index}-${t}`,name:'Garage column',type:'atlasGarageColumn',kind:'object',s,t,height:3,width:.55,length:.55,zOffset:0,repeats:[],localOutlines:[]}));
      }
      if(index%2===1){
        objects.push(place({id:`atlas-garage-beam-${index}`,name:'Garage overhead beam',type:'atlasGarageBeam',kind:'object',s,t:-10.3,height:.34,width:23.95,length:.42,zOffset:2.66,repeats:[],localOutlines:[]}));
      }
    }
  }
  const roadMarkPoint=(s,t,dz)=>{
    if(![s,t,dz].every(Number.isFinite)||s<0||s>road.length)return null;
    const p=pointOnRoad(road,s,t);
    return [p.x-origin[0],profileValue(road.elevation,s)+dz-origin[1],-p.y-origin[2]];
  };
  const surface=!planView&&(objects.length||signals.length)?createSurfaceSampler(positions):null;
  let repeatBudget=4000;
  for(const [index,o] of objects.entries()){
    const marks=markingSources[index];
    if(marks){
      const whiteStart=white.length,yellowStart=yellow.length;
      appendObjectMarkings(o,marks,roadMarkPoint,white,yellow,surface);
      if(o.id&&isEditableSurfaceMark(o,marks.symbol)&&(white.length>whiteStart||yellow.length>yellowStart)){
        // Keep a compact footprint alongside the object while the triangles stay batched.
        const extent=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
        const c=Math.cos(o.heading),s=Math.sin(o.heading);
        for(const [vertices,start] of [[white,whiteStart],[yellow,yellowStart]]){
          for(let index=start;index<vertices.length;index+=3){
            const dx=vertices[index]-o.p[0],dz=vertices[index+2]-o.p[2];
            const coords=[c*dx-s*dz,vertices[index+1],s*dx+c*dz];
            for(let axis=0;axis<3;axis++){
              extent[axis]=Math.min(extent[axis],coords[axis]);
              extent[axis+3]=Math.max(extent[axis+3],coords[axis]);
            }
          }
        }
        o.surfaceMarkExtent=extent;
      }
      if(marks.parking)o.parkingSpace=marks.parking;
    }
    const budget=Math.min(512,repeatBudget);
    if(o.repeats.length)o.renderRepeat=repeatFurniture(o,road.length,place,budget);
    else if(o.localOutlines.length&&['guardrail','barrier'].includes(furnitureKind(o)))o.renderRepeat=outlineFurniture(o,budget);
    if(o.renderRepeat)repeatBudget-=o.renderRepeat.placements.length;
    delete o.localOutlines;
  }
  if(planView)return {positions,white,yellow,edges,centers,laneBoundaries,objects,signals};
  // Display correction is separate from the standard's source reference-line frame.
  const reference=[];
  const count=Math.max(1,Math.ceil(road.length/5));
  if(objects.some(o=>o.renderRepeat&&!o.repeats.length))for(let i=0;i<=count;i++){const s=road.length*i/count,p=pointOnRoad(road,s);reference.push({s,p:[p.x-origin[0],0,-p.y-origin[2]]});}
  function ground(o,outline=false){
    let height=surface(o.p[0],o.p[2]);
    if(height===null){
      const closest=outline?nearestReference(o.p[0],o.p[2],reference):{s:Number(o.s??0),outside:false,distance:Math.abs(Number(o.t??0))};
      if(!closest||closest.outside||closest.distance>30)return;
      const center=pointOnRoad(road,closest.s),dx=o.p[0]+origin[0]-center.x,dy=-(o.p[2]+origin[2])-center.y;
      const lateral=-dx*Math.sin(center.heading)+dy*Math.cos(center.heading),bank=profileValue(road.bank,closest.s);
      height=profileValue(road.elevation,closest.s)+lateral*Math.tan(bank)-origin[1];
    }
    if(Number.isFinite(height))o.groundY=height;
  }
  for(const o of [...objects,...signals]){
    ground(o);
    for(const item of o.renderRepeat?.placements??[]){ground(item,!o.repeats.length);if(item.end)ground(item.end,!o.repeats.length);}
  }
  return {id:road.id,name:road.name,mapGroupId:road.mapGroupId,mapGroupName:road.mapGroupName,length:road.length,environmentType:road.environmentType,structureSummary:road.structureSummary,junction:road.junction,templateId:road.templateId,templateName:road.templateName,roundaboutId:road.roundaboutId,roundaboutCenter:road.roundaboutCenter,links:road.links,signalReferences:road.signalReferences,sections:road.sections.length,lanes:Math.max(...road.sections.map(s=>s.lanes.filter(l=>l.id!==0).length)),geometry:[...new Set(road.geometrySegments.map(g=>g.type))].join(', '),bounds,positions:new Float32Array(positions),colors:new Float32Array(colors),white:new Float32Array(white),yellow:new Float32Array(yellow),edges:new Float32Array(edges),centers:new Float32Array(centers),anchors,objects,signals};
}
