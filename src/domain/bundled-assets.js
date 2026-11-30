export const environmentAssetCatalog={
 poles:['community/furniture/support-pole.glb'],cones:['community/furniture/traffic-cone.glb'],
 buildings:['lod/modular_urban_apartments_facade/apartment-2-far.glb','lod/modular_urban_apartments_facade/apartment-4-far.glb','lod/polyhaven-buildings/factory-hall-far.glb','lod/polyhaven-buildings/brick-offices-far.glb','lod/polyhaven-buildings/brick-campus-far.glb'],
 pavilions:['lod/community/pavilion-far.glb'],
 residentialBuildings:['lod/community/residential-block-far.glb'],
 roadLamps:['community/road-lamps/urban.glb','community/road-lamps/highway.glb','community/road-lamps/residential.glb','polyhaven/street_lamp_01/street_lamp_01_1k.gltf'],
 traditionalBuildings:['lod/community/chinese-house-far.glb','lod/community/chinese-store-far.glb','lod/community/chinese-restaurant-far.glb'],
 benches:['polyhaven/painted_wooden_bench/painted_wooden_bench_1k.gltf'],aircons:['polyhaven/exterior_aircon_unit/exterior_aircon_unit_1k.gltf'],
 trees:['lod/tree_small_02/tree_small_02_1k-far.glb','lod/shrub_02/shrub_02_1k-far.glb','polyhaven/fern_02/fern_02_1k.gltf','polyhaven/shrub_sorrel_01/shrub_sorrel_01_1k.gltf'],
 lamps:['polyhaven/street_lamp_01/street_lamp_01_1k.gltf'],signals:['traffic-realistic/traffic-head.glb'],signs:['vrspace/sign-neutral-2k.glb'],stopSigns:['vrspace/sign-stop-2k.glb'],guardrails:['opengameart/guardrail/guardrail.glb'],barriers:['polyhaven/concrete_road_barrier/concrete_road_barrier_1k.gltf'],obstacles:[]
};
export const skyFiles={day:'day.hdr',dawn:'dawn-4k.hdr',sunset:'sunset-4k.hdr',night:'night-clouds-4k.hdr'};
export const routeCarFile='route-car/model3-preview.glb';
export const actorAssetFiles={suv:'scenario-actors/suv.glb',truck:'scenario-actors/truck.glb',bus:'scenario-actors/bus.glb',pedestrian:'scenario-actors/pedestrian-v3.glb',cyclist:'scenario-actors/cyclist-v3.glb',motorcyclist:'scenario-actors/motorcyclist-v3.glb'};
export function bundledModelFiles(){const result=new Set([routeCarFile,...Object.values(actorAssetFiles)]);for(const file of Object.values(environmentAssetCatalog).flat()){result.add(file);if(file.startsWith('lod/')&&file.endsWith('-far.glb'))for(const level of ['near','mid'])result.add(file.replace('-far.glb','-'+level+'.glb'));}return [...result].sort();}
