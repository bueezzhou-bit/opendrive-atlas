import {child,descendants,parseXml} from './xml-lite.js';
import {inspectVehicleKinematics,VEHICLE_KINEMATICS_POLICY} from './scenario-vehicle-kinematics.js';
import {reviewParking,PARKING_QUALITY_RULES} from './parking-quality-review.js';

export const SCENARIO_QUALITY_RULES='scenario-quality-v1';
export const qualityVersions=[SCENARIO_QUALITY_RULES,PARKING_QUALITY_RULES,VEHICLE_KINEMATICS_POLICY.version];
const fileName=value=>value?.split(/[\\/]/).at(-1);

export function reviewScenarioQuality({xml,mapXml,mapName,catalogs=[],run,parking=false,plan=run?.rulePresentation}){
  const checks=[];
  const add=(code,status,message,detail={})=>checks.push({code,status,message,...detail});
  function parse(text,root,code){
    if(typeof text!=='string'||!text.trim()){
      add(code,'insufficient',`缺少 ${root} 文件。`);
      return null;
    }
    try{
      const node=parseXml(text);
      if(node.name!==root)throw Error('根元素不匹配');
      return node;
    }catch{add(code,'failed',`${root} 文件无法解析。`);return null;}
  }
  const scenario=parse(xml,'OpenSCENARIO','scenario-xml'),map=parse(mapXml,'OpenDRIVE','road-map');
  if(scenario&&map){
    const logic=child(child(scenario,'RoadNetwork'),'LogicFile')?.attributes.filepath;
    if(logic&&!logic.includes('$')&&mapName&&fileName(logic)!==fileName(mapName)){
      add('road-map','failed',`XOSC 声明的地图 ${fileName(logic)} 与归档地图 ${fileName(mapName)} 不一致。`);
    }else if(logic?.includes('$'))add('road-map','insufficient','地图路径引用参数，当前证据缺少解析后的路径。');
    else add('road-map','passed','场景与匹配地图可读取。');
  }
  if(scenario){
    const required=descendants(scenario,'CatalogReference').map(node=>node.attributes)
      .filter(ref=>!ref.catalogName?.includes('$')&&!ref.entryName?.includes('$'));
    if(required.length){
      const found=new Set();
      for(const file of catalogs){
        const root=parse(file,'OpenSCENARIO','catalog-xml'),catalog=child(root,'Catalog');
        if(catalog)for(const node of catalog.children)if(node.attributes.name)found.add(catalog.attributes.name+'\0'+node.attributes.name);
      }
      const missing=[...new Set(required.filter(ref=>!found.has(ref.catalogName+'\0'+ref.entryName)).map(ref=>ref.catalogName+'/'+ref.entryName))];
      add('catalog-links',missing.length?'insufficient':'passed',missing.length?'缺少 Catalog 条目：'+missing.slice(0,8).join('、'):'Catalog 引用可解析。');
    }
  }
  if(!Array.isArray(run?.frames)||run.frames.length<2)add('replay','insufficient','此版本未保留可读取的回放。');
  else {
    const bad=run.frames.findIndex((frame,index)=>!Number.isFinite(frame.time)||index>0&&frame.time<=run.frames[index-1].time||
      !Array.isArray(frame.states)||frame.states.some(state=>state.visible!==false&&
        (state.position?.length!==3||!state.position.every(Number.isFinite)||!Number.isFinite(state.heading))));
    if(bad>=0)add('replay','failed','回放时间戳或参与者位姿无效。',{time:Number.isFinite(run.frames[bad]?.time)?run.frames[bad].time:undefined});
    else if(run.ended!==true)add('replay','insufficient','有回放帧，但缺少完成终止的证据。');
    else add('replay','passed','已保留完整回放，时间戳和可见参与者位姿有效。');
    if(bad<0){
      const motion=inspectVehicleKinematics(run);
      if(!motion.passed){
        const first=motion.violations.reduce((a,b)=>a.time<=b.time?a:b);
        add('vehicle-motion','failed',`${first.actor} 存在${first.code==='sustained-vehicle-sideslip'?'持续侧滑式位移':'异常加速度'}。`,
          {time:first.time,measured:first.lateralSpeed??first.acceleration,unit:first.lateralSpeed===undefined?'m/s²':'m/s'});
      }else if(motion.actors.some(actor=>actor.samples>=3))add('vehicle-motion','passed','未发现现有规则定义的明显侧滑或异常加速度。');
      else add('vehicle-motion','insufficient','缺少可用于车辆运动检查的连续采样。');
    }
  }
  if(parking)checks.push(...reviewParking({mapXml:map?mapXml:null,run,plan}).checks);
  return {rules:qualityVersions,status:checks.some(c=>c.status==='failed')?'failed':checks.every(c=>c.status==='passed')?'passed':'insufficient',checks};
}
