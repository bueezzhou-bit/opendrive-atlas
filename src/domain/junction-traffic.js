import {parseXml,child,children,xmlEscape} from './xml-lite.js';
import {spans} from './viewer-delete.js';
import {readJunctionContext} from './viewer-junction-context.js';
import {furnitureKind} from './road-furniture.js';
import {resolveTrafficLight} from './traffic-lights.js';
import {resolveTrafficSign,configuredTrafficSignKinds} from './traffic-signs.js';
import {speedKmh} from './route-speed.js';

const fields={kind:'atlas.traffic.kind',face:'atlas.traffic.face',sign:'atlas.traffic.sign',value:'atlas.traffic.value',unit:'atlas.traffic.unit',countdown:'atlas.traffic.countdownTarget'};
const faces=new Set(['round','left','right','straight','uturn','countdown']);
const signs=new Set(configuredTrafficSignKinds);
const kinds=new Set(['light','sign']);

/** Source catalog attributes stay intact; Atlas edits are explicit extension data. */
export function readTrafficMetadata(node){
 const values=new Map(children(node,'userData').map(n=>[n.attributes.code,n.attributes.value]));
 const kind=values.get(fields.kind),sign=values.get(fields.sign),result={...(kinds.has(kind)?{atlasTrafficKind:kind}:{}),...(kind!=='sign'&&faces.has(values.get(fields.face))?{atlasTrafficFace:values.get(fields.face)}:{}),...(kind!=='light'&&signs.has(sign)?{atlasTrafficSign:sign}:{})};
 if(node.name==='signal'&&/^countdown[\s_-]*timer$/i.test(values.get('type')??''))result.atlasCountdownDevice=true;
 if(values.has(fields.countdown))result.atlasCountdownTarget=values.get(fields.countdown);
 // Objects have no standard value/unit attributes. Invalid extension pairs must
 // not fall back to a stale vendor attribute and create a different speed limit.
 if(node.name==='object'&&kind!=='light'&&['speed-limit','minimum-speed'].includes(sign)&&(values.has(fields.value)||values.has(fields.unit))){
  const value=values.get(fields.value),unit=values.get(fields.unit),kmh=speedKmh(value,unit);
  const valid=['km/h','mph','m/s'].includes(unit)&&kmh!==null&&kmh>0;
  result.value=valid?Number(value):null;result.unit=valid?unit:'';
 }
 return result;
}

function inventory(xml,junctionId,approachDistance){
 if(typeof junctionId!=='string'||!junctionId||junctionId==='-1')throw Error('请选择有效路口 ID');
 if(!Number.isFinite(approachDistance)||approachDistance<0||approachDistance>200)throw Error('路口接入道路范围应为 0–200 米');
 const context=readJunctionContext(xml,junctionId),top=spans(xml,n=>n.path.length===2&&['road','junction','controller'].includes(n.name)),roads=top.filter(n=>n.name==='road');
 const connectors=new Set(context.connectorIds),arms=new Map();for(const arm of context.arms){if(!arms.has(arm.roadId))arms.set(arm.roadId,[]);arms.get(arm.roadId).push(arm.end);}
 const junction=top.find(n=>n.name==='junction'&&n.attributes.id===junctionId),controllerIds=new Set(junction?children(parseXml(xml.slice(junction.start,junction.end)),'controller').map(n=>n.attributes.id):[]);
 const references=new Map(),all=[],warnings=[...context.warnings];
 const include=(road,s)=>connectors.has(road.attributes.id)?'connector':Number.isFinite(s)&&s>=0&&s<=Number(road.attributes.length)&&arms.get(road.attributes.id)?.some(end=>Math.abs(s-(end==='start'?0:Number(road.attributes.length)))<=approachDistance)?'approach':null;
 for(const range of roads){
  const node=parseXml(xml.slice(range.start,range.end));
  for(const reference of children(child(node,'signals'),'signalReference'))if(include(node,Number(reference.attributes.s)))references.set(reference.attributes.id,'reference');
  for(const [element,container]of [['signal','signals'],['object','objects']])for(const item of children(child(node,container),element)){
   const attributes={...item.attributes,...readTrafficMetadata(item),kind:element},kind=furnitureKind(attributes);
   if(element==='object'&&!['light','sign'].includes(kind))continue;
   const related=element==='signal'?[...children(item,'dependency'),...children(item,'reference').filter(n=>n.attributes.elementType==='signal')].map(n=>n.attributes.id).filter(Boolean):[];
   all.push({roadId:node.attributes.id,id:item.attributes.id,element,kind:['light','sign'].includes(kind)?kind:'unknown',attributes,association:include(node,Number(item.attributes.s)),range,related});
  }
 }
 for(const controller of top.filter(n=>n.name==='controller'&&controllerIds.has(n.attributes.id)))for(const control of children(parseXml(xml.slice(controller.start,controller.end)),'control'))references.set(control.attributes.signalId,'controller');
 // A stop line may reference its physical light on a different source road.
 let added=true;while(added){added=false;for(const item of all)if(item.element==='signal'&&(item.association||references.has(item.id)))for(const id of item.related)if(!references.has(id)){references.set(id,'dependency');added=true;}}
 const seen=new Map();for(const item of all)if(item.element==='signal'){seen.set(item.id,(seen.get(item.id)||0)+1);if(references.has(item.id))item.association=references.get(item.id);}
 for(const id of references.keys())if(!seen.has(id))warnings.push(`信号引用 ${id} 缺少实体定义`);else if(seen.get(id)>1)warnings.push(`信号编号 ${id} 存在重复定义，不能自动配置`);
 const items=all.filter(item=>item.association).map(item=>({...item,face:resolveTrafficLight(item.attributes),sign:resolveTrafficSign(item.attributes),ambiguous:item.element==='signal'&&seen.get(item.id)>1}));
 return {id:junctionId,exists:context.exists,approachDistance,items,warnings:[...new Set(warnings)]};
}

/** Membership follows topology and explicit references, never nearest geometry. */
export function readJunctionTraffic(xml,junctionId,{approachDistance=80}={}){
 const result=inventory(xml,junctionId,approachDistance);
 return {...result,items:result.items.map(({range,...item})=>item)};
}

function attribute(source,name,value){
 const end=source.match(/^<(?:[^>"']|"[^"]*"|'[^']*')*>/)?.[0];if(!end)throw Error('信号标签格式无效');
 const pattern=new RegExp('\\s'+name+'\\s*=\\s*(?:"[^"]*"|\'[^\']*\')');
 const tag=pattern.test(end)?end.replace(pattern,` ${name}="${xmlEscape(value)}"`):end.replace(/\s*\/?>$/,m=>` ${name}="${xmlEscape(value)}"${m}`);
 return tag+source.slice(end.length);
}
function metadata(source,element,changes){
 const ranges=spans(source,n=>n.path.length===2&&n.name==='userData'&&Object.values(fields).includes(n.attributes.code)&&Object.hasOwn(changes,n.attributes.code));
 for(const range of ranges.sort((a,b)=>b.start-a.start))source=source.slice(0,range.start)+source.slice(range.end);
 const added=Object.entries(changes).filter(([,value])=>value!==null).map(([code,value])=>`<userData code="${code}" value="${xmlEscape(value)}"/>`).join('');
 if(/\/\s*>$/.test(source))return source.replace(/\/\s*>$/,`>${added}</${element}>`);
 return source.replace(new RegExp(`</${element}\\s*>$`),`${added}</${element}>`);
}

/** Re-check scoped identity before touching one element; unrelated XML is byte-preserved. */
export function patchJunctionTraffic(xml,junctionId,patch,{approachDistance=80}={}){
 if(!patch||typeof patch!=='object'||!['signal','object'].includes(patch.element)||typeof patch.roadId!=='string'||typeof patch.id!=='string'||!patch.id)throw Error('交通信号配置目标无效');
 const current=inventory(xml,junctionId,approachDistance),matches=current.items.filter(item=>item.roadId===patch.roadId&&item.id===patch.id&&item.element===patch.element);
 if(!current.exists)throw Error('草稿中找不到该路口');
 if(matches.length!==1||matches[0].ambiguous)throw Error('当前路口中找不到唯一交通信号，无法修改');
 const target=matches[0],kind=patch.kind??target.kind,updates={[fields.value]:null,[fields.unit]:null,[fields.countdown]:null};
 if(!kinds.has(kind))throw Error('请先明确配置为交通信号灯或交通标志');
 if(kind==='light'){
  if(patch.signKind!==undefined||patch.value!==undefined||patch.unit!==undefined)throw Error('交通信号灯不能配置标志限速');
  const face=patch.face??target.face;if(!faces.has(face))throw Error('信号灯灯面无效');
  if(face==='countdown'){
   const binding=patch.countdownTarget??target.attributes.atlasCountdownTarget;
   if(binding){
    const candidates=current.items.filter(item=>JSON.stringify([item.roadId,item.id])===binding&&
     item.kind==='light'&&item.face!=='countdown'&&!item.ambiguous&&item!==target);
    if(candidates.length!==1)throw Error('请选择当前路口中唯一有效的交通灯作为倒计时时序来源');
    updates[fields.countdown]=binding;
   }
  }
  updates[fields.face]=face;updates[fields.sign]=null;
 }else{
  if(patch.face!==undefined)throw Error('交通标志不能配置灯面');
  const signKind=patch.signKind??target.sign.kind;if(!signs.has(signKind))throw Error('交通标志类型无效');
  updates[fields.sign]=signKind;updates[fields.face]=null;
  if(['speed-limit','minimum-speed'].includes(signKind)){
   const value=patch.value??target.sign.value,unit=patch.unit??(target.sign.unit||'km/h'),kmh=speedKmh(value,unit);
   if(kmh===null||kmh<=0||!['km/h','mph','m/s'].includes(unit))throw Error('限速须为大于 0 且不超过 300 km/h 的有效数值');
   updates.value=Number(value);updates.unit=unit;
  }else if(patch.value!==undefined||patch.unit!==undefined)throw Error('仅最高或最低限速标志可配置速度值');
 }
 updates[fields.kind]=kind;
 const roadSource=xml.slice(target.range.start,target.range.end),ranges=spans(roadSource,n=>n.path.join('/')===`road/${patch.element==='signal'?'signals':'objects'}/${patch.element}`&&n.attributes.id===patch.id);
 if(ranges.length!==1)throw Error('交通信号存在重复编号，无法修改');
 const range=ranges[0];let replacement=roadSource.slice(range.start,range.end);
 if(Object.hasOwn(updates,'value')){
  if(patch.element==='signal'){replacement=attribute(replacement,'value',updates.value);replacement=attribute(replacement,'unit',updates.unit);}
  else{updates[fields.value]=updates.value;updates[fields.unit]=updates.unit;}
  delete updates.value;delete updates.unit;
 }
 replacement=metadata(replacement,patch.element,updates);
 const start=target.range.start+range.start,end=target.range.start+range.end,patched=xml.slice(0,start)+replacement+xml.slice(end);
 return {xml:patched,id:patch.roadId,junctionId,trafficEdited:true,trafficId:patch.id,element:patch.element,vertices:0,report:[`已配置路口 ${junctionId} 的${kind==='light'?'信号灯':'交通标志'} ${patch.id}；源目录编号及几何保持不变。`]};
}
