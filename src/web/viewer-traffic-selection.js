import * as THREE from 'three';
import {dimension} from '/domain/road-furniture.js';

/** One selection overlay, independent of instanced source materials and map data. */
export function setupTrafficSelection(scene,camera,container){
 const group=new THREE.Group();group.name='SelectedTraffic';scene.add(group);
 const label=document.createElement('div');label.id='trafficSelectionLabel';label.className='traffic-selection-label';label.hidden=true;container.append(label);
 const projected=new THREE.Vector3();let target=null;
 function clear(){for(const child of [...group.children]){child.geometry?.dispose();child.material?.dispose();group.remove(child);}target=null;label.hidden=true;label.textContent='';}
 function show(item,grounded=true){
  clear();const o=item?.placement;if(!o?.p?.every(Number.isFinite)||o.p.length!==3)return false;
  const h=dimension(o.height,item.kind==='light'?1.1:1),w=dimension(o.width,item.kind==='light'?.35:.8),d=dimension(o.length,.4),base=(grounded&&Number.isFinite(o.groundY)?o.groundY:o.p[1])+Number(o.zOffset??0),center=[o.p[0],base+h/2,o.p[2]];
  if(!center.every(Number.isFinite))return false;
  const geometry=new THREE.BoxGeometry(d+.22,h+.22,w+.22),edges=new THREE.EdgesGeometry(geometry);geometry.dispose();
  const frame=new THREE.LineSegments(edges,new THREE.LineBasicMaterial({color:0x63ffdc,depthTest:false,depthWrite:false}));frame.renderOrder=90;frame.position.fromArray(center);frame.rotation.set(Number(o.pitch)||0,Number(o.heading)||0,Number(o.roll)||0);group.add(frame);
  frame.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(frame);target={id:item.id,roadId:item.roadId,element:item.element,position:center,bounds:[...box.min.toArray(),...box.max.toArray()]};
  label.textContent=`${item.element} ${item.id}`;label.title=`${label.textContent} · 道路 ${item.roadId} · F 定位`;update();return true;
 }
 function update(){if(!target)return;projected.fromArray(target.position);projected.y+=(target.bounds[4]-target.bounds[1])/2+.3;projected.project(camera);label.hidden=projected.z< -1||projected.z>1||Math.abs(projected.x)>1||Math.abs(projected.y)>1;if(!label.hidden){label.style.left=(projected.x+1)*container.clientWidth/2+'px';label.style.top=(1-projected.y)*container.clientHeight/2+'px';}}
 return {show,clear,update,inspect:()=>target?structuredClone(target):null};
}
