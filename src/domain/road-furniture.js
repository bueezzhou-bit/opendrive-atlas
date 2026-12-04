import {resolveTrafficSign} from './traffic-signs.js';
import {isCatalogTrafficLight} from './traffic-lights.js';
/** Semantic labels only: country-specific numeric codes require an explicit catalog. */
export function furnitureKind(o) {
  if(o.type==='atlasGarageColumn')return 'garageColumn';
  if(o.type==='atlasGarageBeam')return 'garageBeam';
  if(['light','sign'].includes(o.atlasTrafficKind))return o.atlasTrafficKind;
  if(o.kind==='signal'&&(o.atlasCountdownDevice===true||/countdown[\s_-]*(?:timer|display)|倒计时/i.test(o.name??'')))return 'light';
  const label=[o.type,o.subtype,o.subType,o.name].filter(Boolean).join(' ').toLowerCase().replace(/[_-]/g,'');
  // Support labels take precedence over the device they carry.
  if(/(?:signal|trafficlight|sign|utility|electric|power)\s*pole|立杆|电线杆|信号灯杆/.test(label))return 'pole';
  if(/stop\s*line|停止线/.test(label))return 'unknown';
  if(/traffic\s*cone|road\s*cone|交通锥|路锥/.test(label))return 'cone';
  if(/traffic\s*light|signal\s*light|信号灯|红绿灯/.test(label))return 'light';
  if(o.dynamic==='yes'&&isCatalogTrafficLight(o))return 'light';
  if(/guard\s*rail|guardrail|护栏|波形梁/.test(label))return 'guardrail';
  if(/barrier|墙|隔离墩/.test(label))return 'barrier';
  if(/traffic\s*sign|road\s*sign|标志牌|指示牌/.test(label))return 'sign';
  if(/\bpole\b|立杆/.test(label))return 'pole';
  if(/speed\s*limit|stop\s*sign|yield\s*sign|parking\s*sign|限速标志/.test(label))return 'sign';
  if(/no\s*entry|no\s*parking|no\s*stop(?:ping)?|prohibited|禁止驶入|禁止通行|禁止(?:车辆)?(?:长(?:时|时间)|临时)?停|禁停/.test(label))return 'sign';
  if(o.kind==='signal'&&(o.dynamic==='no'||o.dynamic!=='yes'&&resolveTrafficSign(o).kind!=='unknown'))return 'sign';
  return 'unknown';
}

/** Never invent an obstructing solid for an unknown type or unresolved linear facility. */
export function furnitureOmission(o) {
  if(furnitureKind(o)==='unknown')return '类型未识别，不生成占位实体';
  if(o.renderRepeat?.unsupported&&!o.renderRepeat.placements.length)return '沿线定义未支持，不生成包围盒';
  if(!o.end&&furnitureKind(o)==='barrier')return '缺少可用的沿线模型，不生成墙体占位';
  if(!o.end&&furnitureKind(o)==='guardrail'&&Number(o.length)>6)return '护栏路径未解析，不生成直线替代';
  return '';
}

/** Zero-height local barrier outlines are rendered as illustrative line facilities. */
export function outlineFurniture(o,budget=512) {
  const placements=[];let truncated=false;
  for(const outline of o.localOutlines??[]){
    if(outline.length<2||outline.some(c=>Number(c.height)>0))continue;
    const at=c=>{
      const u=Number(c.u),v=Number(c.v),z=Number(c.z??0),yaw=o.heading;
      if(![u,v,z].every(Number.isFinite))return null;
      return {...o,localOutlines:undefined,p:[o.p[0]+u*Math.cos(yaw)-v*Math.sin(yaw),o.p[1]+z,o.p[2]-u*Math.sin(yaw)-v*Math.cos(yaw)]};
    };
    for(let i=0;i<outline.length-1;i++){
      if(placements.length>=budget){truncated=true;break;}
      const a=at(outline[i]),b=at(outline[i+1]);if(a&&b)placements.push({...a,end:b});
    }
  }
  return {placements,truncated,unsupported:placements.length===0};
}

export const dimension=(value,fallback)=>Number.isFinite(Number(value))&&Number(value)>0?Math.min(1000,Number(value)):fallback;

/** Bounded display placements; never mutate or duplicate source records. */
export function repeatFurniture(o,roadLength,place,budget=512) {
  const placements=[];let truncated=false,unsupported=false;
  for(const r of o.repeats??[]){
    const start=Number(r.s),length=Number(r.length),distance=Number(r.distance);
    if(![start,length,distance].every(Number.isFinite)||start<0||length<0||distance<0||start>roadLength){unsupported=true;continue;}
    const continuous=distance===0;
    if(continuous&&!['guardrail','barrier'].includes(furnitureKind(o))){unsupported=true;continue;}
    if(r.detachFromReferenceLine==='true'){unsupported=true;continue;}
    const end=Math.min(roadLength,start+length),step=continuous?3:distance;
    const at=s=>{
      const f=length?(s-start)/length:0,attrs={...o,s};delete attrs.repeats;delete attrs.localOutlines;
      for(const key of ['t','zOffset','height','width','length','radius']){
        const a=Number(r[key+'Start']??o[key]??0),b=Number(r[key+'End']??r[key+'Start']??o[key]??0);
        attrs[key]=a+(b-a)*f;
      }
      return place(attrs);
    };
    const count=continuous?Math.ceil((end-start)/step):Math.floor((end-start)/step)+1;
    const take=Math.min(count,Math.max(0,budget-placements.length));
    for(let i=0;i<take;i++){
      const s=start+i*step,item=at(s);
      if(continuous)item.end=at(Math.min(end,s+step));
      placements.push(item);
    }
    if(take<count)truncated=true;
  }
  return {placements,truncated,unsupported};
}
