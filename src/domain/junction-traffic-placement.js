import {parseXml} from './xml-lite.js';
import {spans} from './viewer-delete.js';
import {parseViewerRoad,sampleViewerRoad} from './viewer-map.js';
import {dimension} from './road-furniture.js';

/** Resolve a scoped inventory against the same sampled road surface as the viewer. */
export function placeJunctionTraffic(xml,items,origin=[0,0,0],{step=3}={}){
 if(!Array.isArray(items))throw Error('交通信号清单无效');
 if(!Array.isArray(origin)||origin.length!==3||!origin.every(Number.isFinite))throw Error('地图坐标原点无效');
 if(!Number.isFinite(step)||step<=0)throw Error('道路采样步长无效');
 const wanted=new Set(items.map(item=>item.roadId)),ranges=new Map(),roads=new Map();
 // Parse and sample only referenced roads; unrelated city roads are never rebuilt.
 for(const range of spans(xml,n=>n.path.length===2&&n.name==='road'&&wanted.has(n.attributes.id))){
  const id=range.attributes.id;if(!ranges.has(id))ranges.set(id,[]);ranges.get(id).push(range);
 }
 for(const id of wanted){
  const matches=ranges.get(id)??[];
  if(matches.length!==1){roads.set(id,{warning:matches.length?'道路编号存在重复定义，无法定位':'找不到信号所在道路'});continue;}
  try{
   const range=matches[0],road=parseViewerRoad(parseXml(xml.slice(range.start,range.end))),sampled=sampleViewerRoad(road,step,origin);
   roads.set(id,{road,sampled});
  }catch(error){roads.set(id,{warning:`道路定位失败：${error.message}`});}
 }
 return items.map(item=>{
  const result={...item,placement:null},entry=roads.get(item.roadId);
  const reject=warning=>({...result,placementWarning:warning});
  if(item.ambiguous)return reject('信号编号存在重复定义，无法定位');
  if(entry?.warning)return reject(entry.warning);
  const group=item.element==='signal'?'signals':item.element==='object'?'objects':null;
  if(!group)return reject('交通信号元素类型无效');
  const matches=entry.sampled[group].filter(source=>source.id===item.id);
  if(matches.length!==1)return reject(matches.length?'交通信号存在重复定义，无法定位':'找不到唯一交通信号');
  const source=matches[0],s=Number(source.s??0),t=Number(source.t??0),zOffset=Number(source.zOffset??0);
  if(![s,t,zOffset,source.heading,...source.p].every(Number.isFinite)||s<0||s>entry.road.length)return reject('交通信号坐标无效，无法定位');
  if(source.groundY!==undefined&&!Number.isFinite(source.groundY))return reject('交通信号路面高程无效，无法定位');
  const light=item.kind==='light',sign=item.kind==='sign';
  // The sign renderer applies all three Euler angles for signal and object plates.
  // Lamp assets only apply heading, so do not invent pitch/roll for their overlay.
  const pitch=sign?Number(source.pitch??0):0,roll=sign?Number(source.roll??0):0;
  if(![pitch,roll].every(Number.isFinite))return reject('交通标志旋转角度无效，无法定位');
  // Defaults match the existing lamp/sign renderer; unknown source types get no invented solid size.
  const height=dimension(source.height,light?1.1:sign?1:0),width=dimension(source.width,light?.35:sign?.8:0),length=dimension(source.length,light?.4:sign?.045:0);
  return {...result,placement:{p:[...source.p],groundY:source.groundY,zOffset,heading:source.heading,pitch,roll,height,width,length}};
 });
}
