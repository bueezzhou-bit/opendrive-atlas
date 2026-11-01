import {spans} from './viewer-delete.js';
import {lexXmlTokens,xmlEscape} from './xml-lite.js';
// ASAM OpenDRIVE 1.8.1 e_laneType. Legacy/deprecated values remain explicit for old maps.
export const LANE_TYPES=['driving','border','stop','shoulder','restricted','parking','median','biking','walking','curb','entry','exit','onRamp','offRamp','connectingRamp','slipLane','shared','none','rail','tram','HOV','bidirectional','bus','mwyEntry','mwyExit','roadWorks','sidewalk','special1','special2','special3','taxi'];
const atRoad=(xml,id)=>{const found=spans(xml,node=>node.path.length===2&&node.name==='road'&&node.attributes.id===String(id));if(found.length!==1)throw Error('道路不存在或标识不唯一');return found[0];};
export function readLaneProperties(xml,roadId){
 const road=atRoad(xml,roadId),raw=xml.slice(road.start,road.end),sections=spans(raw,n=>n.path.join('/')==='road/lanes/laneSection');
 return sections.map((section,index)=>({index,s:Number(section.attributes.s),singleSide:section.attributes.singleSide==='true',lanes:spans(raw.slice(section.start,section.end),n=>n.name==='lane'&&n.path.length===3&&['left','center','right'].includes(n.path[1])).map(lane=>({id:Number(lane.attributes.id),side:lane.path[1],type:lane.attributes.type??'none',level:lane.attributes.level??'',attributes:{...lane.attributes}}))}));
}
export function editLaneProperties(xml,roadId,changes){
 if(!Array.isArray(changes)||!changes.length||changes.length>4096)throw Error('请选择需要修改的车道');const road=atRoad(xml,roadId),raw=xml.slice(road.start,road.end),sections=spans(raw,n=>n.path.join('/')==='road/lanes/laneSection'),edits=[],seen=new Set();
 for(const change of changes){const key=change.section+':'+change.side+':'+change.id;if(seen.has(key))throw Error('不能重复修改同一车道');seen.add(key);if(!Number.isInteger(change.section)||!sections[change.section]||!['left','center','right'].includes(change.side)||!Number.isInteger(change.id))throw Error('车道段或车道标识无效');
  if(change.type!==undefined&&!LANE_TYPES.includes(change.type)||change.level!==undefined&&!['','true','false'].includes(change.level))throw Error('车道类型或level无效');
  const version=spans(xml,n=>n.path.length===2&&n.name==='header')[0]?.attributes;if(change.type&&version?.revMajor==='1'&&Number(version.revMinor)<8&&['walking','shared','slipLane'].includes(change.type))throw Error('该车道类型需要 OpenDRIVE 1.8；当前地图请使用对应旧版类型');const section=sections[change.section],part=raw.slice(section.start,section.end),lanes=spans(part,n=>n.name==='lane'&&n.path.length===3&&n.path[1]===change.side&&Number(n.attributes.id)===change.id);if(lanes.length!==1)throw Error('指定车道不存在或不唯一');
  const lane=lanes[0],offset=road.start+section.start+lane.start,token=[...lexXmlTokens(part.slice(lane.start,lane.end))].find(t=>t.kind==='tag'),tag=token.raw;
  let next=tag;for(const name of ['type','level'])if(change[name]!==undefined){const pattern=new RegExp('\\s'+name+'\\s*=\\s*(?:"[^"]*"|\'[^\']*\')');const value=change[name];if(next.match(pattern))next=next.replace(pattern,value===''?'':` ${name}="${xmlEscape(value)}"`);else if(value!=='')next=next.replace(/\/?\s*>$/,end=>` ${name}="${xmlEscape(value)}"${end}`);}
  edits.push({start:offset,end:offset+tag.length,text:next});
 }
 for(const edit of edits.sort((a,b)=>b.start-a.start))xml=xml.slice(0,edit.start)+edit.text+xml.slice(edit.end);return {xml,report:[`更新道路 ${roadId} 的 ${changes.length} 条车道属性；宽度曲线、标线、连接和扩展内容保留。`]};
}
