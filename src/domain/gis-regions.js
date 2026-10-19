/** Merge overlapping imports by source identity, with an explicit bounded workload. */
export function mergeGISRegions(regions, limit=50000){
 const buildings=new Map();
 for(const region of regions)for(const building of region.result.buildings){
  const key=`${region.source}:${building.id}`;
  buildings.set(key,building);
 }
 if(buildings.size>limit)throw Error(`建筑总数超过 ${limit}，请先移除分区`);
 return [...buildings.values()];
}
export function gisRegionKey(source,anchor,extent){return JSON.stringify([source,anchor.map(v=>Math.round(v)),extent]);}
