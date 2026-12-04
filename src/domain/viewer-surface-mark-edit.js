import {child,children,parseXml,serializeXml} from './xml-lite.js';
import {spans} from './viewer-delete.js';
import {surfaceSymbols,resolveSurfaceSymbol,isEditableSurfaceMark} from './road-surface-symbols.js';
import {readObjectMarkings} from './viewer-object-markings.js';
import {readJunctionContext} from './viewer-junction-context.js';

const symbolCode='atlas.surfaceMark.symbol';
const node=(name,attributes={},children=[])=>({name,attributes,children,text:''});
const allowed=new Set(surfaceSymbols.map(([id])=>id));
function roadRanges(xml){return spans(xml,item=>item.path.length===2&&item.name==='road');}
function editableObject(object){
  const source=readObjectMarkings(object),attributes=object.attributes;
  return isEditableSurfaceMark(attributes,source.symbol)?{id:attributes.id,name:attributes.name,s:attributes.s,t:attributes.t,
    symbol:source.symbol??'',automatic:resolveSurfaceSymbol(attributes)}:null;
}
export function readSurfaceMarkEditor(xml,{roadId,junctionId}){
  let IDs=new Set([roadId]);
  if(junctionId){
    const context=readJunctionContext(xml,junctionId);
    IDs=new Set([...context.connectorIds,...context.arms.map(arm=>arm.roadId)]);
  }
  return roadRanges(xml).filter(range=>IDs.has(range.attributes.id)).map(range=>{
    const road=parseXml(xml.slice(range.start,range.end));
    const objects=children(child(road,'objects'),'object');
    const marks=objects.map(editableObject).filter(item=>item?.id);
    return {id:road.attributes.id,name:road.attributes.name,length:Number(road.attributes.length),marks};
  });
}
export function patchSurfaceMark(xml,{roadId,junctionId,objectId,symbol,s,t,hdg,length,width}){
  if(typeof roadId!=='string'||(symbol!==''&&!allowed.has(symbol)))throw Error('路面标志类型或道路无效');
  if(junctionId&&!readSurfaceMarkEditor(xml,{junctionId}).some(road=>road.id===roadId))throw Error('道路不属于当前路口编辑范围');
  const ranges=roadRanges(xml),matches=ranges.filter(range=>range.attributes.id===roadId);
  if(matches.length!==1)throw Error('无法唯一定位道路');
  const [range]=matches,road=parseXml(xml.slice(range.start,range.end));
  let objects=child(road,'objects'),object;
  if(objectId){
    const matches=children(objects,'object').filter(candidate=>candidate.attributes.id===objectId);
    if(matches.length!==1||!editableObject(matches[0]))throw Error('无法唯一定位可配置的路面标志');
    object=matches[0];
  }else{
    if(!allowed.has(symbol)||![s,t,hdg,length,width].every(Number.isFinite)||s<0||s>Number(road.attributes.length)||
      Math.abs(t)>100||Math.abs(hdg)>Math.PI*2||length<.05||length>80||width<.05||width>80)throw Error('请填写有效的里程、横移、朝向和标志尺寸');
    if(!objects){
      objects=node('objects');
      const next=road.children.findIndex(item=>['signals','surface','railroad','userData','include','dataQuality'].includes(item.name));
      road.children.splice(next<0?road.children.length:next,0,objects);
    }
    const ids=new Set(spans(xml,item=>item.name==='object').map(item=>item.attributes.id));
    let number=1;while(ids.has('atlas-mark-'+number))number++;
    object=node('object',{id:'atlas-mark-'+number,name:surfaceSymbols.find(row=>row[0]===symbol)[1],type:symbol==='crosswalk'?'crosswalk':'roadMark',
      s,t,hdg,length,width,height:0,zOffset:.01,orientation:'none'});
    // Objects precede tunnel and bridge records in the OpenDRIVE objects group.
    objects.children.unshift(object);
  }
  object.children=object.children.filter(item=>item.name!=='userData'||item.attributes.code!==symbolCode);
  if(symbol)object.children.push(node('userData',{code:symbolCode,value:symbol}));
  return {xml:xml.slice(0,range.start)+serializeXml(road)+xml.slice(range.end),id:roadId,affected:[roadId],
    trafficEdited:true,report:[`道路 ${roadId} · ${objectId?'配置':'新增'}路面标志 ${object.attributes.id}`]};
}
