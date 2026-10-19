import {parseXml,children,xmlEscape as escape} from './xml-lite.js';
import {laneLayout,laneIds,laneOffset} from './osm-lanes.js';
import {buildOsmJunctions} from './osm-junctions.js';
const highways=new Set(['motorway','motorway_link','trunk','trunk_link','primary','primary_link','secondary','secondary_link','tertiary','tertiary_link','unclassified','residential','living_street','service','road']);
const tagsOf=node=>Object.fromEntries(children(node,'tag').map(t=>[t.attributes.k,t.attributes.v]));
const number=value=>Number(value).toFixed(8).replace(/\.?0+$/,'')||'0';

/** Convert attributed road lanes and synthesize explicitly reported junction movements. */
export function convertOsmXml(source,proj4){
  if(typeof source!=='string'||source.length>32*1024*1024)throw new Error('OSM XML 超过 32 MiB 限制');
  if(/<!DOCTYPE|<!ENTITY/i.test(source))throw new Error('不支持 DTD 或实体声明');
  const root=parseXml(source);if(root.name!=='osm'||root.attributes.version!=='0.6')throw new Error('需要 OSM 0.6 XML；不支持 PBF、压缩文件或 osmChange');
  const rawNodes=children(root,'node');if(rawNodes.length>200000)throw new Error('OSM 超过 200000 个节点，请分区');
  const nodes=new Map();
  for(const node of rawNodes){const {id,lon,lat}=node.attributes,x=Number(lon),y=Number(lat);if(!/^-?\d+$/.test(id??'')||nodes.has(id)||lon===undefined||lat===undefined||!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>180||Math.abs(y)>85)throw new Error('OSM 节点 ID 或经纬度无效');nodes.set(id,[x,y]);}
  const report={format:'OSM 0.6 XML → OpenDRIVE 1.4',attribution:'© OpenStreetMap contributors · ODbL',sourceUrl:'https://www.openstreetmap.org/copyright',sourceTimestamp:root.attributes.timestamp??null,skippedWays:[],omittedNonRoadWays:0,omittedRelations:children(root,'relation').length,pendingTopology:[],roads:[],assumptions:['Right-hand traffic','Piecewise straight reference lines; no curve fitting','Zero elevation; bridge/tunnel levels not reconstructed','Traffic signals, objects, buildings and turn restrictions not converted','Not validated against a complete XSD or simulator']};
  const ways=[],wayIds=new Set(),use=new Map();
  for(const way of children(root,'way')){
    const tags=tagsOf(way),id=way.attributes.id;
    if(!/^-?\d+$/.test(id??'' )||wayIds.has(id))throw new Error('Duplicate or absent OSM way ID');wayIds.add(id);
    if(!highways.has(tags.highway)||tags.area==='yes'){report.omittedNonRoadWays++;continue;}
    try{
      if(tags.driving_side==='left')throw new Error('left-hand traffic is not supported');
      const direction=tags.oneway??(tags.junction==='roundabout'||tags.highway==='motorway'?'yes':'no');
      if(!['yes','true','1','-1','no','false','0'].includes(direction))throw new Error('reversible or unknown oneway');
      const reverse=direction==='-1',oneway=['yes','true','1','-1'].includes(direction),notes=[];
      const lanes=laneLayout(tags,reverse,oneway,notes);
      let refs=children(way,'nd').map(n=>n.attributes.ref);if(refs.some(id=>!nodes.has(id)))throw new Error('missing referenced node');
      refs=refs.filter((id,i)=>!i||id!==refs[i-1]);if(refs.length<2)throw new Error('fewer than two nodes');if(reverse)refs.reverse();
      ways.push({id,tags,refs,lanes,notes,reverse,oneway});for(const ref of refs)use.set(ref,(use.get(ref)??0)+1);
    }catch(error){report.skippedWays.push({id,reason:error.message});}
  }
  if(!ways.length)throw new Error('OSM 没有可转换的机动车道路（缺失节点或车道标签冲突时请先修复）');
  // Center on referenced roads, independent of source ordering and unrelated nodes.
  const extent=[Infinity,Infinity,-Infinity,-Infinity];
  for(const ref of use.keys()){const [lon,lat]=nodes.get(ref);extent[0]=Math.min(extent[0],lon);extent[1]=Math.min(extent[1],lat);extent[2]=Math.max(extent[2],lon);extent[3]=Math.max(extent[3],lat);}
  const center=[(extent[0]+extent[2])/2,(extent[1]+extent[3])/2],projection=`+proj=tmerc +lat_0=${center[1]} +lon_0=${center[0]} +k=1 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs`,converter=proj4('EPSG:4326',projection),points=new Map();
  let maxRadius=0;
  for(const ref of use.keys()){const p=converter.forward(nodes.get(ref));if(!p.every(Number.isFinite))throw new Error('OSM 坐标投影失败，请检查经纬度');maxRadius=Math.max(maxRadius,Math.hypot(...p));if(maxRadius>500000)throw new Error('OSM 路网距投影中心超过 500 公里，请分区以控制投影变形');points.set(ref,p);}
  report.spatialExtent={boundsWgs84:extent,centerWgs84:center,maxRadiusMeters:maxRadius};
  if(maxRadius>50000)report.assumptions.push('Large regional network: centered transverse Mercator projection; scale distortion increases away from the central meridian');
  const roads=[],ends=new Map();
  for(const way of ways){let start=0,part=0;
    for(let i=1;i<way.refs.length;i++)if(i===way.refs.length-1||use.get(way.refs[i])>1){
      const refs=way.refs.slice(start,i+1);start=i;let s=0;const geometry=[];
      for(let j=0;j<refs.length-1;j++){const a=points.get(refs[j]),b=points.get(refs[j+1]),length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<.01)continue;geometry.push({s,x:a[0],y:a[1],hdg:Math.atan2(b[1]-a[1],b[0]-a[0]),length});s+=length;}
      if(!geometry.length){report.skippedWays.push({id:way.id,reason:'zero length segment'});continue;}
      const road={id:`osm_${way.id}_${++part}`,way,geometry,length:s,links:{},laneLinks:{},refs};roads.push(road);
      if(roads.length>30000)throw new Error('转换超过 30000 条道路，请分区');
      for(const end of ['start','end']){const ref=end==='start'?refs[0]:refs.at(-1);if(!ends.has(ref))ends.set(ref,[]);ends.get(ref).push({road,end});}
    }
  }
  if(!roads.length)throw new Error('OSM 道路没有有效长度');
  const restrictedWays=new Set(children(root,'relation').filter(r=>tagsOf(r).type==='restriction').flatMap(r=>children(r,'member').filter(m=>m.attributes.role==='from').map(m=>m.attributes.ref)));
  for(const [node,entries]of ends){
    if(entries.length<2)continue;
    if(entries.length===2&&!entries.some(e=>restrictedWays.has(e.road.way.id)||Object.keys(e.road.way.tags).some(k=>k.startsWith('turn:lanes')))&&entries[0].road.way.tags.layer===entries[1].road.way.tags.layer){const [a,b]=entries,flip=a.end===b.end?-1:1,idsA=laneIds(a.road),idsB=laneIds(b.road),ha=a.end==='start'?a.road.geometry[0].hdg:a.road.geometry.at(-1).hdg,hb=b.end==='start'?b.road.geometry[0].hdg:b.road.geometry.at(-1).hdg;
      const aligned=Math.cos(ha-hb)*(flip===1?1:-1)>.999;
      if(a.road!==b.road&&aligned&&idsA.length===idsB.length&&idsA.every(id=>idsB.includes(id*flip)&&Math.abs(a.road.way.lanes.widths[id]-b.road.way.lanes.widths[id*flip])<.01)){
        for(const [from,to]of[[a,b],[b,a]]){const side=from.end==='start'?'predecessor':'successor';from.road.links[side]={id:to.road.id,end:to.end};from.road.laneLinks[side]=flip;}
      }
    }
    // Remaining endpoints are handled by the lane-level junction builder below.
  }
  const {connectorXml,junctionXml}=buildOsmJunctions(roads,ends,root,report,escape);
  const xmlRoads=roads.map(r=>{
    const lane=(id)=>`<lane id="${id}" type="driving" level="false"><link>${Object.entries(r.laneLinks).map(([side,flip])=>`<${side} id="${id*flip}"/>`).join('')}</link><width sOffset="0" a="${number(r.way.lanes.widths[id])}" b="0" c="0" d="0"/><roadMark sOffset="0" type="${Math.abs(id)===(id<0?r.way.lanes.forward:r.way.lanes.backward)?'solid':'broken'}" color="white" width="0.15"/></lane>`;
    const detail={id:r.id,osmWay:r.way.id,tags:r.way.tags,lanes:r.way.lanes,assumptions:r.way.notes};report.roads.push(detail);
    return `<road name="${escape(r.way.tags.name??r.way.tags.ref??r.way.tags.highway)}" length="${number(r.length)}" id="${escape(r.id)}" junction="-1"><link>${Object.entries(r.links).map(([side,v])=>`<${side} elementType="${v.type??'road'}" elementId="${escape(v.id)}"${v.type==='junction'?'':` contactPoint="${v.end}"`}/>`).join('')}</link><planView>${r.geometry.map(g=>`<geometry s="${number(g.s)}" x="${number(g.x)}" y="${number(g.y)}" hdg="${number(g.hdg)}" length="${number(g.length)}"><line/></geometry>`).join('')}</planView><elevationProfile><elevation s="0" a="0" b="0" c="0" d="0"/></elevationProfile><lateralProfile/><lanes><laneOffset s="0" a="${number(laneOffset(r))}" b="0" c="0" d="0"/><laneSection s="0">${r.way.lanes.backward?`<left>${laneIds(r).filter(id=>id>0).map(lane).join('')}</left>`:''}<center><lane id="0" type="none" level="false"><roadMark sOffset="0" type="solid" color="${r.way.lanes.backward?'yellow':'white'}" width="0.15"/></lane></center><right>${laneIds(r).filter(id=>id<0).map(lane).join('')}</right></laneSection></lanes><objects/><signals/><userData code="osm-provenance" value="${escape(JSON.stringify(detail))}"/></road>`;
  });
  report.convertedWays=ways.length;report.roadSegments=roads.length;report.connectingRoads=connectorXml.length;report.convertedRoads=roads.length+connectorXml.length;report.drivingLaneSegments=roads.reduce((n,r)=>n+laneIds(r).length,0);report.projection=projection;
  report.assumptions=report.assumptions.filter(s=>!s.includes('turn restrictions'));
  report.assumptions.push('Signals/objects/buildings are not converted; junction geometry and untagged lane movements are inferred; only simple via-node restrictions applied');
  report.omittedRelations=children(root,'relation').length-report.restrictions.filter(r=>r.status==='applied').length;
  const xml=`<?xml version="1.0" encoding="UTF-8"?><OpenDRIVE><header revMajor="1" revMinor="4" name="OSM geometric base map" version="1.0"><geoReference><![CDATA[${projection}]]></geoReference><userData code="source" value="${escape(report.attribution+' '+report.sourceUrl)}"/><userData code="conversion-status" value="${escape('Estimated lanes/elevation; pending topology: '+report.pendingTopology.length+'; synthesized lane movements with supported restrictions')}"/></header>${xmlRoads.join('')}${connectorXml.join('')}${junctionXml.join('')}</OpenDRIVE>`;
  return {xml,report};
}
