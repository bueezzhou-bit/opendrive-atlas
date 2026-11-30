import * as THREE from 'three';

export function setupPointMeasurementScene({scene,camera,canvas,container,sources}){
 const overlay=new THREE.Group();overlay.name='point-measurement';scene.add(overlay);const labels=[];let points=[],request=null;
 const visible=object=>{for(let node=object;node;node=node.parent)if(!node.visible)return false;return Array.isArray(object.material)?object.material.some(material=>material.visible!==false):object.material?.visible!==false;};
 function stop(notify=true){const previous=request;request=null;if(previous){canvas.style.cursor='';if(notify)previous.onCancel();}}
 function show(next=[]){
  points=next.map(p=>({...p,point:[...p.point]}));overlay.traverse(object=>{object.geometry?.dispose();object.material?.dispose();});overlay.clear();for(const label of labels)label.remove();labels.length=0;
  if(!points.length)return;const geometry=new THREE.BufferGeometry().setFromPoints(points.map(p=>new THREE.Vector3(...p.point))),colors=points.flatMap((_,i)=>i?[1,.77,.32]:[.22,.96,.83]);geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const markers=new THREE.Points(geometry,new THREE.PointsMaterial({size:12,sizeAttenuation:false,vertexColors:true,depthTest:false}));markers.renderOrder=61;overlay.add(markers);
  if(points.length===2){const line=new THREE.Line(geometry.clone(),new THREE.LineBasicMaterial({color:0xffcb61,depthTest:false}));line.renderOrder=60;overlay.add(line);}
  for(let i=0;i<points.length;i++){const label=document.createElement('span');label.className='map-measurement-label';label.dataset.measurementPoint=i?'B':'A';label.textContent=points[i].label||(i?'B':'A');label.setAttribute('aria-label',`测量点 ${label.textContent}`);container.append(label);labels.push(label);}update();
 }
 function update(){if(!labels.length)return;const rect=canvas.getBoundingClientRect(),parent=container.getBoundingClientRect();for(let i=0;i<labels.length;i++){const p=new THREE.Vector3(...points[i].point).project(camera),label=labels[i];label.hidden=p.z< -1||p.z>1||Math.abs(p.x)>1||Math.abs(p.y)>1;label.style.left=rect.left-parent.left+(p.x+1)*rect.width/2+'px';label.style.top=rect.top-parent.top+(1-p.y)*rect.height/2+'px';}}
 return {begin(onPoint,onCancel=()=>{},options={}){stop();request={onPoint,onCancel,options};canvas.style.cursor='crosshair';},stop,show,clear(){stop();show();},update,
  handlePointerUp(event,down){
   if(!request)return false;if(event.button!==0||!down||Math.hypot(event.clientX-down[0],event.clientY-down[1])>5)return true;
   const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return true;const ray=new THREE.Raycaster();scene.updateMatrixWorld(true);camera.updateMatrixWorld();ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),camera);
   const candidates=[];for(const {group,name}of sources()){if(!group?.visible)continue;group.traverse(object=>{if(object.isMesh&&visible(object))candidates.push({object,name});});}
   const roadId=hit=>{const face=hit.object.geometry.index?hit.object.geometry.index.getX(hit.faceIndex*3)/3:hit.faceIndex;return hit.object.userData.roadId??hit.object.userData.ranges?.find(r=>face>=r.start&&face<r.end)?.road?.id;},options=request.options;
   const hit=ray.intersectObjects(candidates.map(item=>item.object),false).find(hit=>{if(!visible(hit.object))return false;const id=roadId(hit);return options.roadIds?options.roadIds.includes(id):options.excludeRoadIds?Boolean(id)&&!options.excludeRoadIds.includes(id):true;});request.onPoint(hit?{point:hit.point.toArray(),surface:candidates.find(item=>item.object===hit.object).name,roadId:roadId(hit)}:null);return true;
  },inspect:()=>({active:Boolean(request),points:points.map(p=>({...p,point:[...p.point]}))})};
}
