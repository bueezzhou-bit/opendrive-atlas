import {parseXml,child,children,serializeXml} from './xml-lite.js';
import {normalizeGeoreference} from './map-geolocation.js';
import {readCoordinateFrame} from './viewer-map-registration.js';

const groupTag=road=>children(road,'userData').find(n=>n.attributes.code==='atlas.map.group')?.attributes.value;
/** Export current coordinates in the reference map frame; never replay the import transform. */
export function exportViewerMapGroup(xml,group,{georeference}={}){
 const root=parseXml(xml);if(root.name!=='OpenDRIVE')throw Error('请选择 OpenDRIVE 地图');
 const header=child(root,'header');if(!header)throw Error('地图缺少 header，无法导出定位信息');
 if(typeof group?.id!=='string'||!group.id)throw Error('请选择有效的地图分组');
 if(children(header,'geoReference').length>1||children(header,'offset').length>1)throw Error('地图定位信息重复，请先修正后导出');
 const frame=readCoordinateFrame(root),projection=normalizeGeoreference(georeference??frame.projection),allRoads=children(root,'road');
 const requested=new Set(group?.roadIds??[]),selected=group?.kind==='map'?allRoads.filter(r=>groupTag(r)===group.id):group?.kind==='selection'&&group.id==='__ungrouped__'?allRoads.filter(r=>!groupTag(r)&&requested.has(r.attributes.id)):[];
 if(!selected.length||group.kind==='selection'&&(selected.length!==requested.size||allRoads.some(r=>!groupTag(r)&&!requested.has(r.attributes.id))))throw Error('地图分组已变化，请重新选择后导出');
 const roadIds=new Set(selected.map(r=>r.attributes.id));if(roadIds.size!==selected.length)throw Error('地图含重复道路 ID，无法单独导出');
 const standard=n=>n.namespaceURI===root.namespaceURI&&!n.name.includes(':');
 const walk=(n,fn,parent=null)=>{if(!standard(n))return;fn(n,parent);for(const next of n.children)walk(next,fn,n);};
 let cleaned=0;const filter=(node,predicate)=>{node.children=node.children.filter(n=>{const keep=!standard(n)||predicate(n);if(!keep)cleaned++;return keep;});};
 root.children=root.children.filter(n=>!standard(n)||n.name!=='road'||roadIds.has(n.attributes.id));
 const signals=new Set(),objects=new Set();for(const road of selected)walk(road,n=>{if(n.name==='signal')signals.add(n.attributes.id);if(n.name==='object')objects.add(n.attributes.id);});
 for(const junction of children(root,'junction'))filter(junction,n=>n.name==='connection'?['incomingRoad','connectingRoad','linkedRoad'].every(k=>n.attributes[k]===undefined||roadIds.has(n.attributes[k])):n.name==='priority'?['high','low'].every(k=>roadIds.has(n.attributes[k])):true);
 filter(root,n=>n.name!=='junction'||children(n,'connection').length>0&&(!n.attributes.mainRoad||roadIds.has(n.attributes.mainRoad)));
 const junctionIds=new Set(children(root,'junction').map(n=>n.attributes.id));
 for(const road of selected){
  if(road.attributes.junction&&road.attributes.junction!=='-1'&&!junctionIds.has(road.attributes.junction))road.attributes.junction='-1';
  const removedEnds=new Set(),link=child(road,'link');if(link)filter(link,n=>{const a=n.attributes,outside=a.elementType==='road'&&!roadIds.has(a.elementId)||a.elementType==='junction'&&!junctionIds.has(a.elementId);if(outside)removedEnds.add(n.name);return !outside;});
  const sections=children(child(road,'lanes'),'laneSection');for(const [end,section]of [['predecessor',sections[0]],['successor',sections.at(-1)]])if(section&&removedEnds.has(end))walk(section,n=>{if(n.name==='lane'){const link=child(n,'link');if(link)filter(link,n=>n.name!==end);}});
  walk(road,n=>{
   filter(n,next=>{const a=next.attributes;return next.name==='signalReference'?signals.has(a.id):next.name==='objectReference'?objects.has(a.id):next.name==='dependency'&&n.name==='signal'?signals.has(a.id):next.name==='reference'&&n.name==='signal'&&['signal','object'].includes(a.elementType)?(a.elementType==='signal'?signals:objects).has(a.id):next.name==='switch'?['mainTrack','sideTrack'].every(kind=>children(next,kind).every(track=>roadIds.has(track.attributes.id))):true;});
  });
 }
 const switches=new Set();for(const road of selected)walk(road,n=>{if(n.name==='switch')switches.add(n.attributes.id);});for(const road of selected)walk(road,n=>{if(n.name==='switch')filter(n,next=>next.name!=='partner'||switches.has(next.attributes.id));});
 for(const controller of children(root,'controller'))filter(controller,n=>n.name!=='control'||signals.has(n.attributes.signalId));
 filter(root,n=>n.name!=='controller'||children(n,'control').length>0);const controllerIds=new Set(children(root,'controller').map(n=>n.attributes.id));
 for(const junction of children(root,'junction'))filter(junction,n=>n.name!=='controller'||controllerIds.has(n.attributes.id));
 for(const junctionGroup of children(root,'junctionGroup'))filter(junctionGroup,n=>n.name!=='junctionReference'||junctionIds.has(n.attributes.junction));
 filter(root,n=>n.name!=='junctionGroup'||children(n,'junctionReference').length>0);
 for(const station of children(root,'station')){for(const platform of children(station,'platform'))filter(platform,n=>n.name!=='segment'||roadIds.has(n.attributes.roadId));filter(station,n=>n.name!=='platform'||children(n,'segment').length>0);}
 filter(root,n=>n.name!=='station'||children(n,'platform').length>0);
 const definitions={road:roadIds,junction:junctionIds,signal:signals,object:objects};
 walk(root,(n,parent)=>{const a=n.attributes;for(const key of ['roadId','incomingRoad','connectingRoad','linkedRoad','mainRoad'])if(a[key]!==undefined&&!roadIds.has(a[key]))throw Error('分组导出仍有跨组道路引用：'+n.name+'.'+key);
  if(a.elementType&&a.elementId!==undefined&&definitions[a.elementType]&&!definitions[a.elementType].has(a.elementId))throw Error('分组导出仍有跨组引用：'+n.name);
  if(['mainTrack','sideTrack'].includes(n.name)&&!roadIds.has(a.id))throw Error('分组导出仍有跨组轨道引用');
  if(n.name==='controller'&&parent?.name==='junction'&&!controllerIds.has(a.id))throw Error('分组导出控制器引用不完整');
 });
 const geo=parseXml('<geoReference><![CDATA['+projection.replaceAll(']]>',']]]]><![CDATA[>')+']]></geoReference>',{namespaces:{'':root.namespaceURI??''}}),oldGeo=child(header,'geoReference');
 if(oldGeo)header.children[header.children.indexOf(oldGeo)]=geo;else header.children.unshift(geo);
 // Keep the reference offset: all rigid registration is already baked into the road coordinates.
 const result=serializeXml(root,{emptyElements:false});
 return {xml:result,roadCount:selected.length,junctionCount:children(root,'junction').length,cleaned,georeference:projection,offset:frame.offset,report:`导出 ${selected.length} 条道路、${children(root,'junction').length} 个路口；清理 ${cleaned} 处组外引用或无关设施，采用当前参考坐标与 offset。`};
}
