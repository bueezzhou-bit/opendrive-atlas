/** Display-only presets; never change source land use or exported road data. */
export const environmentKinds={city:'城市综合街区',residential:'住宅小区',commercial:'商业街区',school:'学校周边',hospital:'医院周边',industrial:'工业园区',park:'公园绿地',traditional:'传统街区',rural:'乡村道路',highway:'高快速路'};
export function inferredEnvironment(type=''){
 if(/motorway|trunk|highway|高速|快速/i.test(type))return 'highway';
 if(/residential|living_street|lowSpeed|居民/i.test(type))return 'residential';
 if(/rural/i.test(type))return 'rural';
 if(/pedestrian|cycleway/i.test(type))return 'park';
 if(/town|urban|primary|secondary|tertiary|service/i.test(type))return 'city';
 return null;
}
export function resolveEnvironment(road={},override,preset='auto'){
 return Object.hasOwn(environmentKinds,override)?override:Object.hasOwn(environmentKinds,preset)?preset:inferredEnvironment(road.environmentType)||'city';
}
export function environmentProfile(kind='auto',road={}){
 if(kind==='auto')kind=resolveEnvironment(road);
 const profiles={city:[18,12,38,75,5],residential:[48,0,65,100,7],commercial:[22,14,40,85,5],school:[9,3,40,85,6],hospital:[16,4,40,85,6],industrial:[8,4,42,90,4],park:[1,0,34,70,8],traditional:[6,0,32,45,5],rural:[5,2,32,110,7],highway:[0,0,70,200,4]};
 const [height,variation,offset,spacing,trees]=profiles[kind]||profiles.city;
 return {kind,height,variation,offset,spacing,trees};
}

