import {parseXml,descendants} from './xml-lite.js';
const clean=value=>String(value).split('\n')[0].trim();
/** A matched value is a source declaration, never proof of event execution or function success. */
export function matchStandardScenarioTags(xml,catalogue){
 const root=parseXml(xml),matches=[],add=(id,evidence,status='evidence')=>{const tag=catalogue.tags.find(t=>t.id===id);if(tag)matches.push({id,label:clean(tag.label),path:tag.path.map(clean),status,evidence,sourceVersion:catalogue.version});};
 if(descendants(root,'Vehicle').some(v=>v.attributes.vehicleCategory==='car'))add('tag-20260506-r584','XOSC声明vehicleCategory=car；不足以独立确定“小型轿车”，需人工确认','suggestion');
 const laneChange=descendants(root,'LaneChangeAction');if(laneChange.length){const candidates=catalogue.tags.filter(t=>t.path.some(p=>/变道|换道|切入/.test(p))&&!t.reviewRequired);for(const tag of candidates.slice(0,4))add(tag.id,'XOSC声明LaneChangeAction；对象关系、方向与动作是否触发仍需核对','suggestion');}
 return matches;
}
export function matchStandardRoadTags(roads,catalogue){
 const tag=catalogue.tags.find(t=>t.id==='tag-20260506-r5');if(!tag||!roads.length||!roads.every(r=>r.geometrySegments?.length&&r.geometrySegments.every(g=>g.type==='line')))return [];
 return [{id:tag.id,label:clean(tag.label),path:tag.path.map(clean),status:'evidence',sourceVersion:catalogue.version,evidence:'来源XODR的'+roads.length+'条道路参考线段均声明为line；这是来源地图几何标签，不代表目标路线或动作已执行。'}];
}
export function standardScenarioDescription(entry,functional){
 const labels=[...new Set((functional.standardTags??[]).map(t=>t.label))],actions={SpeedAction:'速度控制',LaneChangeAction:'车道变换',LaneOffsetAction:'车道内横向偏移',FollowTrajectoryAction:'按给定轨迹行驶',AssignRouteAction:'指定行驶路线',LongitudinalDistanceAction:'纵向间距控制'};
 const declared=[...new Set((entry.actions??[]).map(a=>actions[a]).filter(Boolean))];
 return [labels.length?'已确认标准要素：'+labels.join('、'):'标准要素尚待确认',Array.isArray(entry.actors)?'场景文件声明'+entry.actors.length+'个参与者':'',declared.length?'动作声明：'+declared.join('、'):'',functional.capability?'功能关注：'+functional.capability:''].filter(Boolean).join('；')+'。';
}
