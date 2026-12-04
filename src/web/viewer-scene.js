import {createRoadSurfaceCoverage} from '/domain/road-surface-coverage.js';
import {trafficLightRevision} from './viewer-traffic-light-state.js';
import {dimension} from '/domain/road-furniture.js';
import {setupTrafficSelection} from './viewer-traffic-selection.js';
import {setupScenarioTrajectoryEditor} from './viewer-scenario-trajectory.js';
import {setupRouteEditor} from './viewer-route-edit-scene.js';
import {createSurfaceSampler} from '/domain/furniture-ground.js';
import {setupRouteScene} from './viewer-route-scene.js';
import {setupMapInteractions} from './viewer-map-interactions.js';
import {setupPointMeasurementScene} from './viewer-point-measurement-scene.js';
import {renderPixelRatio,renderSchedule} from '/domain/viewer-detail.js';
import {setupWeather} from './viewer-weather.js';
import {vegetationLayout} from '/domain/vegetation-layout.js';
import {createSky} from './viewer-sky.js';
import {createRoadLighting} from './viewer-road-lighting.js';
import {createVehicleLighting} from './viewer-vehicle-lights.js';
import {drapeBuildings} from './viewer-building-ground.js';
import {shapeHandles} from './viewer-shape-handles.js';
import {disposeImported} from './viewer-resource.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadEnvironmentAssets } from './viewer-assets.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildingModelPlacement } from '/domain/gis-display.js';
import { drawAssetFurniture } from './viewer-furniture-assets.js';
import { environmentProfile,resolveEnvironment } from '/domain/viewer-environment.js';
import { surfaceMaterial,surfaceUV } from './viewer-surfaces.js';

/** Batched geometry keeps dense maps independent of the number of road draw calls. */
export function createMapScene(container,onSelect) {
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance',logarithmicDepthBuffer:true});
  renderer.setPixelRatio(renderPixelRatio(devicePixelRatio));
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.BasicShadowMap;
  container.prepend(renderer.domElement);
  renderer.domElement.tabIndex=0;renderer.domElement.setAttribute('aria-label','三维地图，选中道路或路口后按 F 定位');
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(48,1,.2,100000);
  const roadLighting=createRoadLighting(scene),vehicleLighting=createVehicleLighting(scene);let lightingMode='day';
  const sky=createSky(scene,renderer),environmentOverrides=new Map(),lightDirection=new THREE.Vector3(.4,.75,.35).normalize();
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.enableDamping=true;controls.maxPolarAngle=Math.PI*.499;controls.minDistance=2;controls.maxDistance=50000;
  const shapeEditor=shapeHandles(scene,camera,renderer,controls);
  const ambient=new THREE.HemisphereLight(0xdcefff,0x526343,2.1),sun=new THREE.DirectionalLight(0xffefda,3.2);
  sun.position.set(300,600,250);sun.shadow.mapSize.set(1024,1024);sun.shadow.bias=-.0003;scene.add(ambient,sun,sun.target);
  const layers=Object.fromEntries(['roads','markings','edges','centers','objects','signals','buildings','trees','lamps','ground','gis','cityGml','imagery','terrain','customModels','features','tiles'].map(name=>{const g=new THREE.Group();g.name=name;scene.add(g);return [name,g];}));
  const trafficSelection=setupTrafficSelection(scene,camera,container);
  const surfaceMarkFrame=new THREE.Group(),markRoads=new Map(),draftMarkRoads=new Map();
  scene.add(surfaceMarkFrame);
  let selectedSurfaceMark=null,surfaceMarkPicker=null;
  function refreshSurfaceMark(){
    disposeImported(surfaceMarkFrame);surfaceMarkFrame.clear();
    if(!selectedSurfaceMark)return;
    const {roadId,objectId}=selectedSurfaceMark;
    const road=draftMarkRoads.get(roadId)??markRoads.get(roadId);
    const mark=road?.objects.find(item=>item.id===objectId);
    if(!mark)return;
    const height=mark.groundY??mark.p[1];
    const extent=mark.surfaceMarkExtent??[-.3,height,-.3,.3,height,.3];
    const box=new THREE.Box3(new THREE.Vector3(extent[0]-.14,extent[1]-.03,extent[2]-.14),
      new THREE.Vector3(extent[3]+.14,extent[4]+.34,extent[5]+.14));
    const marker=new THREE.Box3Helper(box,0xffcd63);
    marker.material.depthTest=false;marker.renderOrder=35;
    surfaceMarkFrame.position.set(mark.p[0],0,mark.p[2]);
    surfaceMarkFrame.rotation.y=mark.heading;
    surfaceMarkFrame.add(marker);
  }
  function surfaceMarkAt(road,point){
    let closest=null,distance=Infinity;
    for(const mark of road?.objects??[]){
      if(!mark.surfaceMarkExtent)continue;
      const [u0,y0,v0,u1,y1,v1]=mark.surfaceMarkExtent;
      const dx=point.x-mark.p[0],dz=point.z-mark.p[2],c=Math.cos(mark.heading),s=Math.sin(mark.heading);
      const u=c*dx-s*dz,v=s*dx+c*dz;
      if(u<u0-.15||u>u1+.15||v<v0-.15||v>v1+.15||point.y<y0-1||point.y>y1+1)continue;
      const score=Math.hypot(u-(u0+u1)/2,v-(v0+v1)/2);
      if(score<distance){distance=score;closest=mark;}
    }
    return closest;
  }
  let trajectoryCoverage=null;
  function roadCoverage(position,origin=[0,0,0]){if(!trajectoryCoverage){const parts=[];for(const mesh of layers.roads.children){const positions=mesh.geometry.getAttribute('position').array;for(const range of mesh.userData.ranges??[])parts.push({roadId:range.road.id,bounds:range.road.bounds,positions:positions.subarray(range.start*9,range.end*9)});}trajectoryCoverage=createRoadSurfaceCoverage(parts);}return trajectoryCoverage(position.map((value,index)=>value-origin[index]));}
  function routeSurface(position,origin=[0,0,0]){const hit=roadCoverage(position,origin);return Number.isFinite(hit.height)?{...hit,height:hit.height+origin[1]}:hit;}
  function pickRoadSurface(event){
    if(!layers.roads.visible)return null;const rect=renderer.domElement.getBoundingClientRect();if(!rect.width||!rect.height)return null;
    const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),camera);
    const hit=ray.intersectObjects(layers.roads.children,false)[0];if(!hit)return null;
    const face=hit.object.geometry.index?hit.object.geometry.index.getX(hit.faceIndex*3)/3:hit.faceIndex,range=hit.object.userData.ranges?.find(item=>face>=item.start&&face<item.end);
    return range?{roadId:range.road.id,position:hit.point.toArray()}:null;
  }
  const scenarioTrajectory=setupScenarioTrajectoryEditor({scene,camera,controls,canvas:renderer.domElement,roadCoverage,roadSurface:routeSurface,pickRoad:pickRoadSurface});
  const routeEditor=setupRouteEditor({scene,camera,controls,canvas:renderer.domElement,pickRoad:pickRoadSurface});
  const interactions=setupMapInteractions({container,canvas:renderer.domElement,camera,controls,scene,meshes:()=>layers.roads.visible?layers.roads.children:[]});
  const roadMaterial=surfaceMaterial('asphalt_02',0xffffff,renderer);roadMaterial.vertexColors=true;
  const groundMaterial=surfaceMaterial('grass_path_2',0x819c77,renderer);
  const whiteMaterial=new THREE.MeshBasicMaterial({color:0xf0eee0,side:THREE.DoubleSide}),yellowMaterial=new THREE.MeshBasicMaterial({color:0xf9cb52,side:THREE.DoubleSide});
  const highlightMaterial=new THREE.MeshBasicMaterial({color:0x5affd0,transparent:true,opacity:.5,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  let bounds=new THREE.Box3(),selection,allAnchors=[],allObjects=[],allSignals=[],occupied=new Set(),totalTriangles=0,denseMap=false;
  let assets;
  const assetsReady=loadEnvironmentAssets(renderer).then(result=>{assets=result;assets.setLighting(lightingMode);return result;});
  let top=false,lastTime=0,frames=0;
  const key=(x,z)=>`${Math.floor(x/12)},${Math.floor(z/12)}`;
  const disposeOwnedMaps=o=>{if(o.userData.ownedTexture)o.material?.map?.dispose();};
  const disposeMaterial=m=>{if(Array.isArray(m))m.forEach(item=>item.dispose());else m?.dispose();};
  const weather=setupWeather({scene,renderer,camera,controls,sky,sun,ambient,roadMaterial,groundMaterial,surfaceAt:routeSurface,isDense:()=>denseMap,setLightingMode:value=>{lightingMode=value;roadLighting.setMode(value);vehicleLighting.setMode(value);assets?.setLighting(value);lightDirection.copy(sun.position).sub(sun.target.position).normalize();}});
  const routing=setupRouteScene(scene,camera,controls,ids=>{const samplers=new Map();for(const mesh of layers.roads.children)for(const range of mesh.userData.ranges||[])if(ids.has(range.road.id)){const positions=mesh.geometry.getAttribute('position').array;samplers.set(range.road.id,createSurfaceSampler(positions.subarray(range.start*9,range.end*9)));}return (x,z,roadIds,expected)=>{let best=null;for(const id of roadIds){const y=samplers.get(id)?.(x,z);if(y!==null&&y!==undefined&&(best===null||Math.abs(y-expected)<Math.abs(best-expected)))best=y;}return best;}});let routePickCallback=null;
  function clear(){interactions.setLaneTargets([]);
    pointMeasurement.clear();
    selectedSurfaceMark=null;markRoads.clear();draftMarkRoads.clear();refreshSurfaceMark();
    trajectoryCoverage=null;
    routeEditor.clear();
    scenarioTrajectory.clear();
    trafficSelection.clear();
    routing.clear();vehicleLighting.clear();routePickCallback=null;roadLighting.setFixtures([]);
    drawCallback=null;drawHover=null;geoPick=null;interactions.setLanePorts([]);interactions.selectRoads([]);interactions.boxSelect(null);showDrawPoints([]);showPlacement();
    lastGIS=null;shapeEditor.clear();select(null);for(const [name,group] of Object.entries(layers)){if(['imagery','terrain','customModels','features','tiles','cityGml'].includes(name)){disposeImported(group);group.clear();group.position.set(0,0,0);group.rotation.set(0,0,0);group.userData={};continue;}group.traverse(o=>{disposeOwnedMaps(o);o.geometry?.dispose();if(name!=='roads'&&name!=='markings')disposeMaterial(o.material);});group.clear();group.userData={};}
    bounds=new THREE.Box3();allAnchors=[];allObjects=[];allSignals=[];occupied=new Set();totalTriangles=0;denseMap=false;weather.refreshControls();
  }
  function batch(roads){
    weather.invalidateSurfaces();
    trajectoryCoverage=null;
    const size=roads.reduce((n,r)=>n+r.positions.length,0),positions=new Float32Array(size),colors=new Float32Array(size);
    let offset=0;const ranges=[];
    for(const road of roads){positions.set(road.positions,offset);colors.set(road.colors,offset);ranges.push({start:offset/9,end:(offset+road.positions.length)/9,road});
      road.vertexStart=offset/3;road.vertexCount=road.positions.length/3;offset+=road.positions.length;
      bounds.expandByPoint(new THREE.Vector3(...road.bounds.slice(0,3)));bounds.expandByPoint(new THREE.Vector3(...road.bounds.slice(3)));
      allAnchors.push(...road.anchors);allObjects.push(...road.objects);allSignals.push(...road.signals);
      for(let i=0;i<road.positions.length;i+=9)occupied.add(key(road.positions[i],road.positions[i+2]));
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();
    surfaceUV(geometry,3);
    const mesh=new THREE.Mesh(geometry,roadMaterial);mesh.receiveShadow=true;mesh.userData.ranges=ranges;layers.roads.add(mesh);totalTriangles+=size/9;
    if(totalTriangles>450000&&!denseMap){denseMap=true;renderer.shadowMap.enabled=false;sun.castShadow=false;}
    mesh.userData.markings=[];
    for(const road of roads){road.mesh=mesh;markRoads.set(road.id,road);}
    for(const [name,material] of [['white',whiteMaterial],['yellow',yellowMaterial],['edges',new THREE.LineBasicMaterial({color:0xff9e42})],['centers',new THREE.LineBasicMaterial({color:0x41ddff})]]){
      const lines=new Float32Array(roads.reduce((n,r)=>n+r[name].length,0));let cursor=0;for(const r of roads){lines.set(r[name],cursor);cursor+=r[name].length;}
      if(lines.length){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(lines,3));const line=material.isMeshBasicMaterial?new THREE.Mesh(g,material):new THREE.LineSegments(g,material);(layers[name]??layers.markings).add(line);line.userData.ranges=[];let start=0;for(const r of roads){line.userData.ranges.push({id:r.id,start,end:start+r[name].length/3});start+=r[name].length/3;}mesh.userData.markings.push(line);}
    }
    for(const road of roads){delete road.positions;delete road.colors;delete road.white;delete road.yellow;delete road.anchors;}
  }
  function update(batches){
    weather.invalidateSurfaces();
    trajectoryCoverage=null;
    select(null);
    const incoming=batches.flat(),byId=new Map(incoming.map(r=>[r.id,r])),retained=new Map();
    for(const id of markRoads.keys())if(!byId.has(id))markRoads.delete(id);
    // Preserve unchanged GPU batches, including their lane markings.
    for(const mesh of [...layers.roads.children]){
      const previous=mesh.userData.ranges.map(range=>range.road);
      if(previous.every(r=>byId.get(r.id)?.revision===r.revision)){
        for(const r of previous)retained.set(r.id,r);
      }else{
        mesh.removeFromParent();mesh.geometry.dispose();
        for(const line of mesh.userData.markings){line.removeFromParent();line.geometry.dispose();}
      }
    }
    bounds=new THREE.Box3();allAnchors=[];allObjects=[];allSignals=[];occupied=new Set();
    const pending=incoming.filter(r=>!retained.has(r.id));
    const anchors=incoming.flatMap(r=>r.anchors),objects=incoming.flatMap(r=>r.objects),signals=incoming.flatMap(r=>r.signals);
    for(const r of incoming){bounds.expandByPoint(new THREE.Vector3(...r.bounds.slice(0,3)));bounds.expandByPoint(new THREE.Vector3(...r.bounds.slice(3)));for(let i=0;i<r.positions.length;i+=9)occupied.add(key(r.positions[i],r.positions[i+2]));}
    totalTriangles=layers.roads.children.reduce((n,m)=>n+m.geometry.attributes.position.count/3,0);
    for(let i=0;i<pending.length;i+=400)batch(pending.slice(i,i+400));
    allAnchors=anchors;allObjects=objects;allSignals=signals;
    refreshSurfaceMark();
    return incoming.map(r=>retained.get(r.id)||r);
  }
  function fit(road,close=false){
    if(bounds.isEmpty())return;
    const box=road?new THREE.Box3(new THREE.Vector3(...road.bounds.slice(0,3)),new THREE.Vector3(...road.bounds.slice(3))):bounds;
    const center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
    const distance=Math.max(close?25:110,size.length())/Math.min(1,camera.aspect)*(close?.85:1.3);
    controls.target.copy(center);camera.position.copy(center).add(new THREE.Vector3(top?0:.55,top?distance:distance*.7,top?.01:distance*.65));
    if(!top)camera.position.x+=distance*.4;
    controls.maxDistance=Math.max(controls.maxDistance,distance*3);
    camera.far=Math.max(20000,distance*8);camera.updateProjectionMatrix();controls.update();
    sun.castShadow=!denseMap&&distance<3000;sun.position.copy(center).addScaledVector(lightDirection,700);sun.target.position.copy(center);
    const shadowSize=Math.min(600,Math.max(150,distance*.5));Object.assign(sun.shadow.camera,{left:-shadowSize,right:shadowSize,top:shadowSize,bottom:-shadowSize,near:1,far:1600});sun.shadow.camera.updateProjectionMatrix();
  }
  function select(road){interactions.setLaneTargets([]);
    if(selection){scene.remove(selection);selection.traverse(o=>{o.geometry?.dispose();if(o.material&&o.material!==highlightMaterial)o.material.dispose();});selection=null;}
    if(!road)return;
    selection=new THREE.Group();selection.userData={kind:road.kind??'road',id:road.id};
    const members=road.roads||[road];
    for(const member of members){const source=member.mesh.geometry.attributes.position.array;
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(source.slice(member.vertexStart*3,(member.vertexStart+member.vertexCount)*3),3));selection.add(new THREE.Mesh(g,highlightMaterial));}
    if(road.kind==='junction'||road.kind==='roundabout'){
      const box=new THREE.Box3(new THREE.Vector3(...road.bounds.slice(0,3)),new THREE.Vector3(...road.bounds.slice(3)));box.expandByScalar(.5);
      const frame=new THREE.Box3Helper(box,0xffcf6b);frame.material.depthTest=false;frame.renderOrder=20;selection.add(frame);
    }
    selection.visible=layers.roads.visible;scene.add(selection);
  }
  function instanced(group,geometry,material,items){
    if(!items.length){geometry.dispose();material.dispose();return;}
    const mesh=new THREE.InstancedMesh(geometry,material,items.length),dummy=new THREE.Object3D();
    items.forEach((item,i)=>{dummy.position.set(...item.p);dummy.scale.set(...item.s);dummy.rotation.set(0,item.r??0,0);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);if(item.color)mesh.setColorAt(i,new THREE.Color(item.color));});
    mesh.castShadow=group==='buildings'||group==='trees';mesh.receiveShadow=true;mesh.computeBoundingSphere();layers[group].add(mesh);
  }
  const material=(color)=>new THREE.MeshStandardMaterial({color,roughness:.85});
  function refreshLayer(name,input,draw){
    const group=layers[name],signature=JSON.stringify([assets?.count??0,input]);
    if(group.userData.signature===signature)return group.userData.result;
    group.traverse(o=>{disposeOwnedMaps(o);o.geometry?.dispose();disposeMaterial(o.material);});group.clear();
    const result=draw();group.userData={signature,result};return result;
  }
  function environment(road){
    if(!allAnchors.length){
      refreshLayer('ground',['blank'],()=>{const g=new THREE.PlaneGeometry(500,500);g.rotateX(-Math.PI/2);surfaceUV(g,2);const m=groundMaterial.clone();m.onBeforeCompile=groundMaterial.onBeforeCompile;m.customProgramCacheKey=groundMaterial.customProgramCacheKey;layers.ground.add(new THREE.Mesh(g,m));});
      bounds.set(new THREE.Vector3(-250,0,-250),new THREE.Vector3(250,0,250));return;
    }
    if(bounds.isEmpty())return;
    const traffic=trafficSelection.inspect();
    const near=p=>!road||(p[0]>road.bounds[0]-450&&p[0]<road.bounds[3]+450&&p[2]>road.bounds[2]-450&&p[2]<road.bounds[5]+450)||Boolean(traffic&&Math.hypot(p[0]-traffic.position[0],p[2]-traffic.position[2])<60);
    const anchors=allAnchors.filter(a=>near(a.p));
    const center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());
    refreshLayer('ground',[center.toArray(),size.toArray(),document.getElementById('roadTerrain')?.checked],()=>{
    const groundGeometry=new THREE.PlaneGeometry(Math.max(500,size.x*1.3),Math.max(500,size.z*1.3),64,64);groundGeometry.rotateX(-Math.PI/2);if(document.getElementById('roadTerrain')?.checked){const samples=allAnchors.filter((_,i)=>i%Math.max(1,Math.ceil(allAnchors.length/2000))===0).map(a=>a.p),v=groundGeometry.attributes.position;for(let i=0;i<v.count;i++){let weight=0,total=0;for(const p of samples){const d=(p[0]-center.x-v.getX(i))**2+(p[2]-center.z-v.getZ(i))**2,w=1/(d+100)**2;weight+=w;total+=w*p[1];}const height=weight?total/weight:bounds.min.y;v.setY(i,height-bounds.min.y-.3);}groundGeometry.computeVertexNormals();}surfaceUV(groundGeometry,2);
    const terrainMaterial=groundMaterial.clone();terrainMaterial.onBeforeCompile=groundMaterial.onBeforeCompile;terrainMaterial.customProgramCacheKey=groundMaterial.customProgramCacheKey;
    const ground=new THREE.Mesh(groundGeometry,terrainMaterial);ground.position.set(center.x,bounds.min.y-1,center.z);ground.receiveShadow=true;layers.ground.add(ground);
    });
    const blocks=[],roofs=[],trunks=[],crowns=[],poles=[],heads=[],windows=[];
    const free=(x,z,radius)=>{for(let dx=-radius;dx<=radius;dx+=6)for(let dz=-radius;dz<=radius;dz+=6)if(occupied.has(key(x+dx,z+dz)))return false;return true;};
    const used=new Set();
    const stride=Math.max(1,Math.ceil(anchors.length/2200));
    for(let i=0;i<anchors.length;i+=stride){
      const {p,heading}=anchors[i],nx=-Math.sin(heading),nz=-Math.cos(heading),seed=(Math.sin(p[0]*.78+p[2]*.23+12.7)*43758.54)%1;
      const profile=environmentProfile(resolveEnvironment(anchors[i],environmentOverrides.get(anchors[i].roadId),document.getElementById('environmentPreset')?.value));
      const height=profile.height+Math.abs(seed)*profile.variation;
      const siteKind=profile.kind==='city'?['commercial','residential','school','hospital','industrial','park'][Math.floor(Math.abs(seed)*6)]:profile.kind;
      const offset=siteKind==='residential'?65:profile.offset,spacing=siteKind==='residential'?100:profile.spacing;
      const x=p[0]+nx*offset,z=p[2]+nz*offset,id=`${Math.floor(x/spacing)},${Math.floor(z/spacing)}`;
      if(profile.height&&!used.has(id)&&free(x,z,22)){
        used.add(id);blocks.push({p:[x,p[1]+height/2,z],s:[16,height,13],r:heading,kind:siteKind,variant:profile.kind==='residential'?0:1,color:i%3===0?0xb6bbaa:0x879999});roofs.push({p:[x,p[1]+height-.5,z],s:[17,1,14],r:heading});
        for(let y=5;y<height-2;y+=4)windows.push({p:[x+Math.sin(heading)*6.55,p[1]+y,z+Math.cos(heading)*6.55],s:[13,1.1,.08],r:heading});
      }
      for(const planting of vegetationLayout(profile.kind,seed,profile.trees)){
        const tx=p[0]+nx*planting.outward+Math.cos(heading)*planting.along,tz=p[2]+nz*planting.outward-Math.sin(heading)*planting.along,h=planting.height;
        if(!free(tx,tz,2))continue;
        trunks.push({p:[tx,p[1]+h/4,tz],s:[.3,h/2,.3],height:h,variant:planting.variant,r:planting.rotation});crowns.push({p:[tx,p[1]+h*.75,tz],s:[2.3,h*.5,2.3],color:i%2?0x3c7252:0x577e4b});
      }
      // Anchors can share a coarse occupancy cell with the road; search outward for the verge.
      const lampOffset=[0,3,6,9].find(offset=>free(p[0]+nx*offset,p[2]+nz*offset,0));
      if(i%(stride*2)===0&&lampOffset!==undefined){
        const height=profile.kind==='highway'?12:['residential','park','traditional','rural'].includes(profile.kind)?5:8;
        const lx=p[0]+nx*lampOffset,lz=p[2]+nz*lampOffset;
        poles.push({p:[lx,p[1]+height/2,lz],s:[.16,height,.16],height,variant:['park','traditional'].includes(profile.kind)?3:profile.kind==='highway'?1:height===5?2:0});heads.push({p:[lx,p[1]+height,lz],s:[2.2,.18,.5],r:heading});
      }
    }
    const cube=()=>new THREE.BoxGeometry(1,1,1);
    refreshLayer('buildings',blocks,()=>{
      const buildings=[],residentialBuildings=[],traditionalBuildings=[],pavilions=[],benches=[],aircons=[];
      for(const site of blocks){
        const [x,y,z]=site.p,ground=y-site.s[1]/2,a=site.r;
        const point=(dx,dz,height)=>[x+Math.cos(a)*dx+Math.sin(a)*dz,ground+height,z-Math.sin(a)*dx+Math.cos(a)*dz];
        if(site.kind==='park'){
          pavilions.push({p:point(0,0,2.75),s:[5.9894,5.5,5.9894],r:a});
          for(const dx of [-7,7]){benches.push({p:point(dx,0,.55),s:[2.2,1.1,.8],r:a});}
          continue;
        }
        if(site.kind==='traditional'){
          const variant=traditionalBuildings.length%3,dimensions=[[8.6862,6,7.7805],[5.4365,4.5,4.1034],[11.1737,7,5.7138]][variant];
          traditionalBuildings.push({variant,p:point(0,0,dimensions[1]/2),s:dimensions,r:a});
          continue;
        }
        if(site.kind==='residential'){
          if(free(x,z,40))residentialBuildings.push({p:point(0,0,24),s:[72,48,15],height:48,r:a});
          continue;
        }
        const variant=site.kind==='industrial'?2:site.kind==='commercial'?3:['school','hospital'].includes(site.kind)?4:site.kind==='rural'?0:site.variant;
        const dimensions=variant===2?[24,8.5,16]:variant===3?[16,16.5,16]:variant===4?[24,12.5,12]:variant===0?[12,12.6,12]:[12,24.6,12];
        buildings.push({...site,variant,p:[x,ground+dimensions[1]/2,z],s:dimensions});
        if(['industrial','commercial','hospital'].includes(site.kind))aircons.push({p:point(3,1,dimensions[1]+.6),s:[1.6,1.2,.7],r:a});
      }
      assets?.place('residentialBuildings',layers.buildings,residentialBuildings);assets?.place('traditionalBuildings',layers.buildings,traditionalBuildings);assets?.place('pavilions',layers.buildings,pavilions);assets?.place('buildings',layers.buildings,buildings);assets?.place('benches',layers.buildings,benches);assets?.place('aircons',layers.buildings,aircons);
    });
    const treeModels=trunks.map(t=>({p:[t.p[0],t.p[1]+t.height/4,t.p[2]],s:[t.height*.7,t.height,t.height*.7],height:t.height,variant:t.variant,r:t.r}));
    refreshLayer('trees',treeModels,()=>{if(!assets?.place('trees',layers.trees,treeModels)){instanced('trees',new THREE.CylinderGeometry(1,1,1,5),material(0x695742),trunks);instanced('trees',new THREE.IcosahedronGeometry(1,1),material(0xffffff),crowns);}});
    const lampModels=poles.map((p,i)=>({p:p.p,anchor:[p.p[0],p.p[1]-p.height/2,p.p[2]],s:p.s,height:p.height,variant:p.variant,r:heads[i].r-Math.PI/2}));
    roadLighting.setFixtures(lampModels);
    refreshLayer('lamps',lampModels,()=>{if(!assets?.place('roadLamps',layers.lamps,lampModels)){instanced('lamps',cube(),material(0x5f7278),poles);instanced('lamps',cube(),new THREE.MeshStandardMaterial({color:0xffffce,emissive:0xffd488,emissiveIntensity:1.2}),heads);}});
    const grounded=document.getElementById('furnitureGround')?.checked??true;
    const objects=refreshLayer('objects',[allObjects,road?.bounds,grounded,trafficLightRevision()],()=>drawAssetFurniture(layers.objects,allObjects,near,assets,grounded)),signals=refreshLayer('signals',[allSignals,road?.bounds,grounded,trafficLightRevision()],()=>drawAssetFurniture(layers.signals,allSignals,near,assets,grounded));
    return {buildings:blocks.length,trees:trunks.length,lamps:poles.length,objects:allObjects.length,signals:allSignals.length,displayedSignals:signals.sources,displayed:objects.sources,furniture:{objects,signals},complex:allObjects.filter(o=>o.complex).length};
  }
  function lighting(value){weather.lighting(value);}
  function inspect(){return {rendering:{pixelRatio:renderer.getPixelRatio(),shadows:renderer.shadowMap.enabled,shadowSize:sun.shadow.mapSize.x,textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries},weather:weather.inspect(),pointMeasurement:pointMeasurement.inspect(),assetLOD:assets?.inspect?.()??null,vehicleLights:vehicleLighting.inspect(),traffic:trafficSelection.inspect(),camera:camera.position.toArray(),target:controls.target.toArray(),selection:selection?.userData??null,batches:layers.roads.children.map(m=>m.uuid),markings:layers.markings.children.map(m=>m.uuid),gis:layers.gis.children.map(m=>m.uuid),triangles:totalTriangles};}
  function selectTrafficHead(head){
    const element=head?.kind==='object'?'object':head?.kind==='signal'?'signal':null;
    const matches=(element==='object'?allObjects:element==='signal'?allSignals:[]).filter(item=>item.id===head.id&&item.roadId===head.roadId);
    if(matches.length!==1){trafficSelection.clear();return false;}
    // Reuse rendered, origin-adjusted furniture, including its road surface correction.
    const source=matches[0],placement={p:source.p,groundY:source.groundY,zOffset:Number(source.zOffset??0),heading:source.heading,height:dimension(source.height,1.1),width:dimension(source.width,.35),length:dimension(source.length,.4)};
    return trafficSelection.show({id:source.id,roadId:source.roadId,element,kind:'light',placement},document.getElementById('furnitureGround').checked);
  }
  let lastGIS=null,terrainDrape=false;
  function refreshGISGround(){if(lastGIS)setGIS(lastGIS.data,lastGIS.style);}
  function setGIS(data,style='footprints'){
    lastGIS={data,style};
    if(terrainDrape&&layers.terrain.children.length){
      data=drapeBuildings(THREE,data,layers.gis,layers.terrain);
    }

    const group=layers.gis;group.traverse(o=>{o.geometry?.dispose();disposeMaterial(o.material);});group.clear();
    const placements=new Map();
    if(style==='models'&&assets)for(const b of data.buildings){const p=buildingModelPlacement(b);if(p)placements.set(b,p);}
    if(placements.size&&!assets.place('buildings',group,[...placements.values()]))placements.clear();
    const cells=new Map();for(const b of data.buildings){const p=b.rings[0][0],key=`${Math.floor(p[0]/500)},${Math.floor(p[1]/500)}`;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(b);}
    for(const cell of cells.values())for(const estimated of [false,true]){
      const geometries=[];
      for(const building of cell.filter(b=>(b.heightSource!=='source-height')===estimated)){
        if(placements.has(building))continue;
        const ringPath=ring=>ring.map(p=>new THREE.Vector2(p[0],-p[1]));
        const shape=new THREE.Shape(ringPath(building.rings[0]));for(const ring of building.rings.slice(1))shape.holes.push(new THREE.Path(ringPath(ring)));
        const geometry=new THREE.ExtrudeGeometry(shape,{depth:Math.max(.2,building.height-building.minHeight),bevelEnabled:false,steps:1});geometry.rotateX(-Math.PI/2);geometry.translate(0,building.base,0);geometries.push(geometry);
      }
      if(geometries.length){const merged=mergeGeometries(geometries);geometries.forEach(g=>g.dispose());const m=material(estimated?0xb39a72:0x728f9f);if(estimated){m.transparent=true;m.opacity=.65;m.depthWrite=false;}const mesh=new THREE.Mesh(merged,m);mesh.castShadow=!estimated;mesh.receiveShadow=true;group.add(mesh);}
    }
  }
  let region;
  function previewRegion(anchor,size){
    if(region){scene.remove(region);region.geometry.dispose();region.material.dispose();region=null;}
    if(!anchor)return;
    const h=size/2,points=[[-h,-h],[h,-h],[h,h],[-h,h],[-h,-h]].map(([x,z])=>new THREE.Vector3(anchor[0]+x,anchor[1]+1,anchor[2]+z));
    region=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:0x54ffe0,depthTest:false}));region.renderOrder=10;scene.add(region);
  }
  const draftPreview=new THREE.Group();scene.add(draftPreview);
  function previewDraft(batches,highlightIds=[]){
    const changed=new Set(highlightIds);
    draftPreview.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});draftPreview.clear();
    // Change indices only on affected batches; retain their vertex buffers and all other meshes.
    for(const mesh of layers.roads.children){const ranges=mesh.userData.ranges;const touched=ranges.some(r=>changed.has(r.road.id));
      for(const object of [mesh,...mesh.userData.markings]){
        if(!batches||!touched){if(object.userData.draftMasked){object.geometry.setIndex(null);object.userData.draftMasked=false;}continue;}
        const index=[];for(const r of object===mesh?ranges:object.userData.ranges){if(changed.has(r.road?.id??r.id))continue;const factor=object===mesh?3:1;for(let i=r.start*factor;i<r.end*factor;i++)index.push(i);}object.geometry.setIndex(index);object.userData.draftMasked=true;
      }
    }
    draftMarkRoads.clear();
    if(!batches){refreshSurfaceMark();return;}
    for(const road of batches.flat()){
      draftMarkRoads.set(road.id,road);
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(road.positions,3));const surface=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0x32dfb6,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1}));surface.userData.roadId=road.id;draftPreview.add(surface);
      for(const [key,color] of [['white',0xf0eee0],['yellow',0xf9cb52]])if(road[key]?.length){const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(road[key],3));const marking=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide}));marking.userData.diagnostic='markings';marking.visible=layers.markings.visible;draftPreview.add(marking);}
      for(const [key,color] of [['edges',0xff9e42],['centers',0x41ddff]])if(road[key]?.length){const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(road[key],3));const line=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color}));line.userData.diagnostic=key;line.visible=layers[key].visible;draftPreview.add(line);}
    }
    refreshSurfaceMark();
  }
  layers.edges.visible=false;layers.centers.visible=false;
  let down,lastPickedRoad=null,geoPick=null,drawCallback=null,drawHover=null;const drawn=new THREE.Group();scene.add(drawn);
  function showDrawPoints(points,markers=true){disposeImported(drawn);drawn.clear();if(!points.length)return;const g=new THREE.BufferGeometry().setFromPoints(points.map(p=>new THREE.Vector3(...p)));drawn.add(new THREE.Line(g,new THREE.LineBasicMaterial({color:0xffc261,depthTest:false})));if(markers)drawn.add(new THREE.Points(g,new THREE.PointsMaterial({color:0xffe1a3,size:9,sizeAttenuation:false,depthTest:false})));drawn.renderOrder=30;}
  const placement=new THREE.Group();scene.add(placement);
  const pointMeasurement=setupPointMeasurementScene({scene,camera,canvas:renderer.domElement,container,sources:()=>[...Object.entries({roads:'路面',terrain:'地形',ground:'地面示意',objects:'道路目标物',signals:'交通信号',buildings:'建筑示意',trees:'植被示意',lamps:'照明设施',gis:'GIS 建筑',customModels:'导入模型',features:'导入要素',tiles:'三维瓦片'}).map(([key,name])=>({group:layers[key],name})),{group:draftPreview,name:'草稿路面'}]});
  function showPlacement(lines=[],center=null){disposeImported(placement);placement.clear();for(const points of lines){const geometry=new THREE.BufferGeometry().setFromPoints(points.map(p=>new THREE.Vector3(...p)));const line=new THREE.Line(geometry,new THREE.LineBasicMaterial({color:0xffc261,depthTest:false,transparent:true,opacity:.8}));line.renderOrder=35;placement.add(line);}if(center){const geometry=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...center)]);const marker=new THREE.Points(geometry,new THREE.PointsMaterial({color:0xffefaa,size:13,sizeAttenuation:false,depthTest:false}));marker.renderOrder=36;placement.add(marker);}}
  renderer.domElement.addEventListener('pointermove',e=>{if(!drawHover||e.buttons)return;const rect=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera);const hit=ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-controls.target.y),new THREE.Vector3());if(hit)drawHover(hit.toArray());});
  renderer.domElement.addEventListener('pointerdown',e=>{renderer.domElement.focus({preventScroll:true});down=[e.clientX,e.clientY];});
  renderer.domElement.addEventListener('pointerup',e=>{
    lastPickedRoad=null;
    if(pointMeasurement.handlePointerUp(e,down))return;
    if(drawCallback&&e.button===0&&down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<=5){const rect=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera);const hit=ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-controls.target.y),new THREE.Vector3());if(hit)drawCallback(hit.toArray());return;}
    if(geoPick&&e.button===0&&down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<=5){const request=geoPick;geoPick=null;const rect=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera);let point=null;for(const name of request.names){const group=layers[name];if(!group?.visible)continue;const hit=ray.intersectObjects(group.children,true)[0];if(hit){point=request.local?group.worldToLocal(hit.point.clone()).toArray():hit.point.toArray();break;}}request.callback(point);return;}
    if(e.button!==0||!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5||!layers.roads.visible)return;
    const rect=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera);
    const hit=ray.intersectObjects(layers.roads.children,false)[0];
    if(!routePickCallback&&routing.pickIssue(ray))return;
    if(!routePickCallback&&layers.markings.visible&&surfaceMarkPicker?.active()){
      const draftSurfaces=draftPreview.children.filter(item=>item.userData.roadId!==undefined);
      const draftHit=ray.intersectObjects(draftSurfaces,false)[0];
      const front=draftHit&&(!hit||draftHit.distance<hit.distance)?draftHit:hit;
      const face=front?.object.geometry.index?front.object.geometry.index.getX(front.faceIndex*3)/3:front?.faceIndex;
      const road=front===draftHit?draftMarkRoads.get(front?.object.userData.roadId):
        front?.object.userData.ranges?.find(range=>face>=range.start&&face<range.end)?.road;
      const mark=front&&surfaceMarkAt(road,front.point);
      if(mark&&surfaceMarkPicker.select(road,mark.id))return;
    }
    if(hit){const face=hit.object.geometry.index?hit.object.geometry.index.getX(hit.faceIndex*3)/3:hit.faceIndex;const range=hit.object.userData.ranges.find(r=>face>=r.start&&face<r.end);if(range){if(routePickCallback){const callback=routePickCallback;routePickCallback=null;renderer.domElement.style.cursor='';callback(range.road.id,hit.point.toArray());return;}lastPickedRoad=range.road;onSelect(range.road);}else onSelect(null);}else onSelect(null);
  });
  renderer.domElement.addEventListener('dblclick',e=>{if(e.button===0&&lastPickedRoad&&!drawCallback&&!geoPick)onSelect(lastPickedRoad,true);});
  new ResizeObserver(()=>{const w=container.clientWidth,h=container.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}).observe(container);
  renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();document.querySelector('#status').textContent='显卡上下文丢失，请刷新并重新打开地图';});
  weather.refreshControls();camera.position.set(100,100,100);
  let lodTick=0,loading=false,lastLoadingFrame=-Infinity,lastRender=-Infinity;
  renderer.setAnimationLoop(time=>{const scheduled=renderSchedule(time,lastRender,weather.profile().maxFps);if(scheduled===null)return;lastRender=scheduled;if(loading&&time-lastLoadingFrame<200)return;lastLoadingFrame=time;controls.update();shapeEditor.update();interactions.update();routing.update(time);const playback=routing.lightingState();weather.update(time,playback);lightDirection.copy(sun.position).sub(sun.target.position).normalize();vehicleLighting.update(playback,camera);trafficSelection.update();scenarioTrajectory.update();routeEditor.update();pointMeasurement.update();roadLighting.update(camera,layers.lamps.visible);if((lodTick++&3)===0)assets?.updateLOD(camera,container.clientHeight);weather.reflect(time);renderer.render(scene,camera);frames++;if(time-lastTime>1000){document.querySelector('#performance').textContent=`${Math.round(frames*1000/(time-lastTime))} FPS · ${renderer.info.render.triangles.toLocaleString()} 三角面 · ${renderer.info.render.calls} 次绘制${denseMap?' · 大地图几何优化（保持清晰度）':''}`;frames=0;lastTime=time;}});
  return {...interactions,setSurfaceMarkPicker:picker=>{surfaceMarkPicker=picker;},trafficSignalMetadata:()=>allSignals,
    highlightSurfaceMark:mark=>{selectedSurfaceMark=mark;refreshSurfaceMark();},pointMeasurement:{...pointMeasurement,begin(onPoint,onCancel,options){routePickCallback=null;geoPick=null;drawCallback=null;drawHover=null;interactions.boxSelect(null);pointMeasurement.begin(onPoint,onCancel,options);}},routing,scenarioTrajectory,routeEditor,routeSurface,selectTrafficHead,selectTraffic:item=>trafficSelection.show(item,document.getElementById('furnitureGround').checked),clearTrafficSelection:()=>trafficSelection.clear(),focusTraffic:()=>{const target=trafficSelection.inspect();if(!target)return false;environment({bounds:target.bounds});fit({bounds:target.bounds},true);trafficSelection.update();return true;},routePick:callback=>{if(callback){pointMeasurement.stop();geoPick=null;drawCallback=null;drawHover=null;}routePickCallback=callback;renderer.domElement.style.cursor=callback?'crosshair':'';},setLoading:value=>{loading=value;},setRoadEnvironment:(id,kind)=>{if(kind==='auto')environmentOverrides.delete(id);else environmentOverrides.set(id,kind);},getRoadEnvironment:id=>environmentOverrides.get(id)||'auto',saveEnvironments:()=>[...environmentOverrides],restoreEnvironments:entries=>{environmentOverrides.clear();for(const [id,kind] of entries||[])if(typeof id==='string'&&typeof kind==='string')environmentOverrides.set(id,kind);},drawRoad:(callback,hover=null)=>{if(callback)pointMeasurement.stop();drawCallback=callback;drawHover=hover;},showPlacement,showDrawPoints,addGeoPart:(name,object)=>{layers[name].add(object);if(name==='terrain')refreshGISGround();},removeGeoPart:(name,object)=>{layers[name].remove(object);disposeImported(object);if(name==='terrain')refreshGISGround();},fitGeoPart:object=>{object.updateWorldMatrix(true,true);const box=new THREE.Box3().setFromObject(object);if(!box.isEmpty())fit({bounds:[...box.min.toArray(),...box.max.toArray()]});},restoreView:v=>{if(v?.camera?.length===3&&v?.target?.length===3){camera.position.fromArray(v.camera);controls.target.fromArray(v.target);top=Boolean(v.top);controls.update();}},saveView:()=>({camera:camera.position.toArray(),target:controls.target.toArray(),top}),focusPoint:p=>{const direction=camera.position.clone().sub(controls.target).normalize();controls.target.fromArray(p);camera.position.copy(controls.target).addScaledVector(direction,25);controls.update();},setBuildingTerrain:value=>{terrainDrape=value;refreshGISGround();},shapeEditor,roadReferenceHeight:()=>bounds.isEmpty()?0:(bounds.min.y+bounds.max.y)/2,fitGeo:names=>{const box=new THREE.Box3();for(const name of names){layers[name].updateMatrixWorld(true);for(const o of layers[name].children)box.expandByObject(o);}if(!box.isEmpty())fit({bounds:[...box.min.toArray(),...box.max.toArray()]});},pickGeoPoint:(names,local=false,callback=()=>{})=>{if(names)pointMeasurement.stop();geoPick=names?{names,local,callback}:null;},alignGeo:(names,t)=>{for(const name of names){layers[name].position.set(t.x,t.z,-t.y);layers[name].rotation.y=t.angle;layers[name].updateMatrixWorld(true);}refreshGISGround();},setGeoLayer:(name,object)=>{const g=layers[name];disposeImported(g);g.clear();if(object)g.add(object);if(name==='terrain')refreshGISGround();},inspect,restoreWeatherControls:()=>weather.refreshControls(),update,previewDraft,clear,batch,fit,select,environment,lighting,assetsReady,setGIS,previewRegion,regionCenter:()=>controls.target.toArray(),gisOffset:(x,y,z,angle=0)=>{for(const name of ['gis','customModels','features']){layers[name].position.set(x,z,-y);layers[name].rotation.y=angle;layers[name].updateMatrixWorld(true);}refreshGISGround();},view:(value)=>{top=value==='top';const d=camera.position.distanceTo(controls.target);camera.position.copy(controls.target).add(top?new THREE.Vector3(0,d,.01):new THREE.Vector3(d*.4,d*.7,d*.65));controls.update();},toggle:(name,visible)=>{layers[name].visible=visible;for(const o of draftPreview.children)if(o.userData.diagnostic===name)o.visible=visible;if(name==='roads'&&selection)selection.visible=visible;if(name==='roads'||name==='markings')surfaceMarkFrame.visible=layers.roads.visible&&layers.markings.visible;}};
}



