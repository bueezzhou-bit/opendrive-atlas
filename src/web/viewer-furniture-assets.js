import {drawTrafficSigns} from './viewer-traffic-signs.js';
import {furnitureKind} from '/domain/road-furniture.js';
import {drawFurniture} from './viewer-furniture.js';
import {furnitureAssetKind,furnitureAssetPlacements} from '/domain/furniture-assets.js';
import {resolveTrafficLight} from '/domain/traffic-lights.js';
import {addCountdownDisplay} from './viewer-countdown-display.js';

/** Batch authored traffic assets in their source object/signal layer, including repeats. */
export function drawAssetFurniture(group,sources,near,assets,grounded=true,limit=10000){
 const batches=new Map(),fallback=[],signs=[];let instances=0,assetSources=0,truncated=0;
 for(const source of sources){
  const repeat=source.renderRepeat,placements=repeat&&(repeat.placements.length||repeat.truncated)?repeat.placements:[source],remaining=[];let shown=false;
  for(const o of placements){
   if(!near(o.p)&&!(o.end&&near(o.end.p)))continue;
   if(furnitureKind(o)==='light'&&resolveTrafficLight(o)==='countdown'){
    if(instances+signs.length>=limit){truncated++;continue;}
    addCountdownDisplay(group,o,grounded);instances++;shown=true;continue;
   }
   if(furnitureKind(o)==='sign'){if(instances+signs.length>=limit){truncated++;continue;}signs.push(o);shown=true;continue;}
   const kind=furnitureAssetKind(o),items=assets?.has(kind)?furnitureAssetPlacements(o,grounded):[];
   if(!items.length){remaining.push(o);continue;}
   if(instances+signs.length+items.length>limit){truncated++;continue;}
   if(!batches.has(kind))batches.set(kind,[]);batches.get(kind).push(...items.map(item=>kind==='signals'?{...item,signal:o}:item));instances+=items.length;shown=true;
  }
  if(shown)assetSources++;
  if(remaining.length){fallback.push(repeat?{...source,renderRepeat:{...repeat,placements:remaining}}:source);}
  else if(!shown&&repeat?.unsupported)fallback.push(source);
  if(shown&&repeat?.truncated)truncated++;
 }
 for(const [kind,items] of batches)assets.place(kind,group,items);
 const signCount=drawTrafficSigns(group,signs,grounded);instances+=signCount;
 const stats=drawFurniture(group,fallback,near,Math.max(0,limit-instances),grounded);
 return {...stats,sources:Math.min(sources.length,stats.sources+assetSources),instances:stats.instances+instances,detailed:stats.detailed+instances,assetInstances:instances,truncated:stats.truncated+truncated};
}
