export function buildSceneTagTree(definitions,assertions=[],{query='',onlyAsserted=false}={}){
 const byId=new Map();for(const assertion of assertions){const matches=byId.get(assertion.tag_id)??[];matches.push(assertion);byId.set(assertion.tag_id,matches);}
 const root={name:'场景多层要素',path:[],children:new Map(),records:[],total:0,asserted:0},q=query.trim().toLowerCase(),row=/^(?:第)?(\d+)(?:行)?$/.exec(q);
 for(const definition of definitions){const matches=byId.get(definition.id)??[];if(onlyAsserted&&!matches.length)continue;
  if(q&&(row?definition.source_row!==Number(row[1]):!(definition.path_zh.join(' / ')+' '+definition.key).toLowerCase().includes(q)))continue;
  let parent=root;const lineage=[root];for(const name of definition.path_zh){if(!parent.children.has(name))parent.children.set(name,{name,path:[...parent.path,name],children:new Map(),records:[],total:0,asserted:0});parent=parent.children.get(name);lineage.push(parent);}
  parent.records.push({definition,matches});for(const node of lineage){node.total++;if(matches.length)node.asserted++;}
 }
 return root;
}
const number=value=>Number.isInteger(value)?String(value):new Intl.NumberFormat('zh-CN',{useGrouping:false,maximumFractionDigits:6}).format(value);
export function sceneTagValue(assertion){const value=assertion.value,unit=assertion.unit==='m_per_100m'?'%':assertion.unit&&assertion.unit!=='1'?' '+assertion.unit:'';
 if(value===true)return '是';if(value===false)return '否';if(value===null||value===undefined)return '未提供附加数值';
 if(typeof value==='number')return number(value)+unit;if(typeof value==='string')return value+unit;
 if(Number.isFinite(value.min)&&Number.isFinite(value.max))return (value.min===value.max?number(value.min):number(value.min)+'～'+number(value.max))+unit;
 if(Number.isFinite(value.visual_range_m))return number(value.visual_range_m)+' m';return JSON.stringify(value)+unit;
}
