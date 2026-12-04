import {parseXml,child,children,serializeXml,xmlEscape} from './xml-lite.js';
import {spans} from './viewer-delete.js';
import {readCoordinateFrame,sameCoordinateFrame,headerRegistration,projectionRegistration,nearbyRegistration,transformRegisteredRoads} from './viewer-map-registration.js';

const groupCode='atlas.map.group',nameCode='atlas.map.name';
const definitionKinds=new Set(['road','junction','controller','junctionGroup','signal','object','bridge','tunnel','switch','station']);
const tag=(code,value)=>({name:'userData',attributes:{code,value},children:[],text:''});
const visit=(root,fn)=>{const walk=(node,parent=null)=>{if(node.name.includes(':')||node.namespaceURI!==root.namespaceURI)return;fn(node,parent);for(const next of node.children)walk(next,node);};walk(root);};
const groupTag=road=>children(road,'userData').find(n=>n.attributes.code===groupCode)?.attributes.value;
function document(xml){const root=parseXml(xml);if(root.name!=='OpenDRIVE')throw Error('请选择 OpenDRIVE 地图');return root;}
/** Import one independent network; never infer cross-file links from repeated IDs or proximity. */
export function mergeViewerMaps(xml,incomingXml,{baseName='原地图',name='导入地图',placement,proj4}={}){
 const base=document(xml);let incoming=document(incomingXml);const baseFrame=readCoordinateFrame(base),incomingFrame=readCoordinateFrame(incoming),mode=placement?.mode??'unchanged';let registration=null;
 if(!['unchanged','header','geographic','nearby','original'].includes(mode))throw Error('请选择有效的导入定位方式');
 if(mode==='unchanged'&&!sameCoordinateFrame(baseFrame,incomingFrame))throw Error('两张地图的 geoReference 或 header.offset 不一致，请选择坐标系处理与定位配准方式后合并');
 if(mode==='header')registration=headerRegistration(baseFrame,incomingFrame);
 if(mode==='geographic')registration=projectionRegistration(baseFrame,incomingFrame,incoming,proj4);
 if(mode==='nearby')registration=nearbyRegistration(base,incoming);
 if(registration){incomingXml=transformRegisteredRoads(incomingXml,children(incoming,'road').map(r=>r.attributes.id),registration);incoming=document(incomingXml);}
 if(base.namespaceURI!==incoming.namespaceURI)throw Error('两张地图的 OpenDRIVE 命名空间不一致，请先统一后合并');
 const sourceRoads=children(incoming,'road');if(!sourceRoads.length)throw Error('导入地图不含道路');
 const used=new Set();for(const root of [base,incoming])visit(root,n=>{if(n.attributes.id!==undefined)used.add(n.attributes.id);if(n.name==='userData'&&[groupCode,'atlas.template','atlas.roundabout'].includes(n.attributes.code))used.add(n.attributes.value);});
 let serial=1;const allocate=()=>{let id;do{id='atlas_map_'+serial++;}while([...used].some(v=>v===id||v.startsWith(id+'_')));used.add(id);return id;};
 const originalGroup=allocate(),importedGroup=allocate(),prefix=importedGroup+'_',ids=new Map();
 visit(incoming,(n,parent)=>{if(!definitionKinds.has(n.name)||n.attributes.id===undefined||n.name==='controller'&&parent?.name!=='OpenDRIVE')return;const key=n.name+':'+n.attributes.id;if(ids.has(key)&&['road','junction','controller','junctionGroup','switch'].includes(n.name))throw Error('导入地图存在重复 '+key);ids.set(key,prefix+n.name+'_'+n.attributes.id);});
 const remap=(kind,id)=>{const result=ids.get(kind+':'+id);if(!result)throw Error('导入地图存在未闭合引用 '+kind+':'+id+'，未合并');return result;};
 visit(incoming,(n,parent)=>{
  const a=n.attributes;if(definitionKinds.has(n.name)&&a.id!==undefined)a.id=remap(n.name,a.id);
  if(n.name==='road'&&a.junction!==undefined&&a.junction!=='-1')a.junction=remap('junction',a.junction);
  for(const key of ['incomingRoad','connectingRoad','linkedRoad','roadId','mainRoad'])if(a[key]!==undefined)a[key]=remap('road',a[key]);
  if(a.elementType&&a.elementId!==undefined&&['road','junction','signal','object'].includes(a.elementType))a.elementId=remap(a.elementType,a.elementId);
  if(n.name==='priority')for(const key of ['high','low'])if(a[key]!==undefined)a[key]=remap('road',a[key]);
  if(n.name==='junctionReference'&&a.junction!==undefined)a.junction=remap('junction',a.junction);
  if(['signalReference','objectReference'].includes(n.name))a.id=remap(n.name==='signalReference'?'signal':'object',a.id);
  if(n.name==='dependency'&&parent?.name==='signal')a.id=remap('signal',a.id);
  if(n.name==='reference'&&parent?.name==='signal'&&a.id!==undefined&&['signal','object'].includes(a.elementType))a.id=remap(a.elementType,a.id);
  if(a.signalId!==undefined)a.signalId=remap('signal',a.signalId);
  if(['mainTrack','sideTrack'].includes(n.name)&&a.id!==undefined)a.id=remap('road',a.id);
  if(n.name==='partner'&&parent?.name==='switch'&&a.id!==undefined)a.id=remap('switch',a.id);
  if(n.name==='userData'&&['atlas.template','atlas.roundabout'].includes(a.code))a.value=prefix+a.value;
  if(n.name==='userData'&&a.code==='atlas.traffic.countdownTarget'&&a.value){
   let key;try{key=JSON.parse(a.value);}catch{throw Error('导入地图的倒计时绑定无法解析');}
   if(!Array.isArray(key)||key.length!==2)throw Error('导入地图的倒计时绑定无效');
   a.value=JSON.stringify([remap('road',key[0]),remap('signal',key[1])]);
  }
 });
 for(const road of sourceRoads){road.children=road.children.filter(n=>!(n.name==='userData'&&[groupCode,nameCode].includes(n.attributes.code)));road.children.push(tag(groupCode,importedGroup),tag(nameCode,name));}
 if(mode!=='unchanged')sourceRoads[0].children.push(tag('atlas.map.sourceFrame',JSON.stringify({frame:incomingFrame,placement:mode,registration})));
 const edits=[];for(const span of spans(xml,n=>n.path.length===2&&n.name==='road')){
  const road=children(base,'road').find(r=>r.attributes.id===span.attributes.id);if(groupTag(road))continue;
  const raw=xml.slice(span.start,span.end),end=raw.lastIndexOf('</road>');if(end<0)throw Error('原地图道路缺少结束标记');
  edits.push({start:span.start+end,end:span.start+end,text:`<userData code="${groupCode}" value="${originalGroup}"/><userData code="${nameCode}" value="${xmlEscape(baseName)}"/>`});
 }
 const top=spans(xml,n=>n.path.length===2),end=xml.lastIndexOf('</OpenDRIVE>');if(end<0)throw Error('原地图缺少结束标记');
 const roadInsert=top.find(n=>['controller','junction','junctionGroup','station'].includes(n.name))?.start??end;
 edits.push({start:roadInsert,end:roadInsert,text:sourceRoads.map(n=>serializeXml(n)).join('\n')+'\n'});
 const other=incoming.children.filter(n=>!['header','road'].includes(n.name));
 // Keep document-level element ordering when the target already has junction groups or stations.
 for(const kind of ['controller','junction','junctionGroup','station']){const nodes=other.filter(n=>n.name===kind);if(!nodes.length)continue;const order=['controller','junction','junctionGroup','station'],at=top.find(n=>order.indexOf(n.name)>order.indexOf(kind))?.start??end;edits.push({start:at,end:at,text:nodes.map(n=>serializeXml(n)).join('\n')+'\n'});}
 const extras=other.filter(n=>!['controller','junction','junctionGroup','station'].includes(n.name));if(extras.length)edits.push({start:end,end,text:extras.map(n=>serializeXml(n)).join('\n')+'\n'});
 const insertions=new Map();for(const edit of edits){const previous=insertions.get(edit.start);if(previous)previous.text+=edit.text;else insertions.set(edit.start,{...edit});}
 let result=xml;for(const edit of [...insertions.values()].sort((a,b)=>b.start-a.start))result=result.slice(0,edit.start)+edit.text+result.slice(edit.end);
 const catalog=children(document(result),'road').map(r=>({id:r.attributes.id,name:r.attributes.name??'',mapGroupId:groupTag(r),mapGroupName:children(r,'userData').find(n=>n.attributes.code===nameCode)?.attributes.value}));
 const positioning=mode==='geographic'?`经纬度换算后转入首图坐标；抽样最大水平偏差 ${registration.maxResidual.toFixed(3)} m，高程按两图 offset.z 换算`:mode==='header'?'按相同投影的 header.offset 转入当前地图坐标':mode==='nearby'?'已放到当前地图旁，请用“定位配准”拾取对应点':mode==='original'?'按手动选择保留原始坐标，请用对应点复核':'坐标保持不变';
 return {xml:result,id:sourceRoads[0].attributes.id,optimized:true,affected:sourceRoads.map(r=>r.attributes.id),catalog,mapGroupId:importedGroup,report:[`合并 ${name}：新增 ${sourceRoads.length} 条道路，前后地图分别成组；${positioning}，文件之间不自动连接。`,...(!baseFrame.projection?['主地图未声明 geoReference，配准按本地米制坐标解释；不是地理投影校正。']:[]),...(mode!=='geographic'&&baseFrame.projection!==incomingFrame.projection?['投影定义不同；本次为人工刚性配准，不是非线性重投影或大范围测绘精度保证。']:[])]};
}

export function indexMapGroups(roads){
 const groups=new Map();for(const road of roads){if(!road.mapGroupId)continue;let group=groups.get(road.mapGroupId);if(!group){group={kind:'map',id:road.mapGroupId,name:road.mapGroupName||'地图分组',roads:[],bounds:[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]};groups.set(group.id,group);}group.roads.push(road);if(road.bounds)for(let i=0;i<3;i++){group.bounds[i]=Math.min(group.bounds[i],road.bounds[i]);group.bounds[i+3]=Math.max(group.bounds[i+3],road.bounds[i+3]);}}
 return groups;
}
