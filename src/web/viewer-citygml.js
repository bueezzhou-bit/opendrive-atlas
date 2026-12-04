import * as THREE from 'three';
import {readCityGML} from '/domain/citygml.js';
import {createMapProjection} from '/domain/gis.js';

function sourceProjection(name){
  const value=name?.trim();
  if(!value)throw Error('CityGML 缺少源坐标系，请填写 EPSG 编号或 PROJ 定义');
  if(/^(?:OGC:)?CRS84$|\/CRS84$/i.test(value))return 'EPSG:4326';
  const code=/EPSG(?::|\/)[\d:/]*?(\d+)$/i.exec(value)?.[1];
  if(!code)return value;
  const number=Number(code),zone=number%100;
  if(zone>=1&&zone<=60&&(Math.floor(number/100)===326||Math.floor(number/100)===327)){
    return `+proj=utm +zone=${zone} ${number>=32700?'+south ':''}+datum=WGS84 +units=m`;
  }
  if(number>=25828&&number<=25838)return `+proj=utm +zone=${zone} +ellps=GRS80 +units=m`;
  return 'EPSG:'+code;
}

function faceGeometry(face,project,positions){
  const rings=[face.exterior,...face.holes].map(ring=>ring.map(project));
  const outer=rings[0],normal=new THREE.Vector3(),base=new THREE.Vector3(...outer[0]);
  for(let i=1;i<outer.length-1;i++){
    const a=new THREE.Vector3(...outer[i]).sub(base),b=new THREE.Vector3(...outer[i+1]).sub(base);
    normal.add(a.cross(b));
  }
  if(normal.lengthSq()<1e-12)return false;
  const drop=[0,1,2].reduce((a,b)=>Math.abs(normal.getComponent(a))>=Math.abs(normal.getComponent(b))?a:b);
  const flattened=rings.map(ring=>ring.map(p=>new THREE.Vector2(...p.filter((_,index)=>index!==drop))));
  const points=rings.flat(),faces=THREE.ShapeUtils.triangulateShape(flattened[0],flattened.slice(1));
  for(const triangle of faces)for(const index of triangle)positions.push(...points[index]);
  return faces.length>0;
}

export function setupCityGML(context){
  const $=id=>document.getElementById(id),input=$('cityGmlFile'),status=$('cityGmlStatus');
  let revision=0,mesh=null;
  const reset=()=>{revision++;mesh=null;input.value='';$('cityGmlFit').disabled=$('cityGmlClear').disabled=true;status.textContent='';};
  document.addEventListener('map-source-change',reset);
  $('cityGmlClear').onclick=()=>{context().scene.setGeoLayer('cityGml',null);reset();};
  $('cityGmlFit').onclick=()=>{if(mesh)context().scene.fitGeoPart(mesh);};
  $('cityGmlLoad').onclick=()=>{input.value='';input.click();};
  input.onchange=async()=>{
    const file=input.files[0],current=++revision;
    if(!file)return;
    try{
      const {scene,metadata,origin}=context(),mode=$('cityGmlAxes').value,override=$('cityGmlCRS').value.trim();
      if(!scene||!origin)throw Error('请先载入地图');
      if(file.size>15*1024*1024)throw Error('CityGML 超过 15 MiB，请分块导入');
      status.textContent='正在读取 CityGML…';
      const text=await file.text();
      if(current!==revision)return;
      const data=readCityGML(text),positions=[],converters=new Map();
      const mapProjection=mode==='local'?null:createMapProjection(metadata,origin,globalThis.proj4);
      let rendered=0;
      for(const face of data.faces){
        let geographic;
        if(mapProjection){
          const definition=sourceProjection(override||face.crs);
          if(!converters.has(definition))converters.set(definition,globalThis.proj4(definition,'EPSG:4326'));
          geographic=converters.get(definition);
        }
        const project=coordinates=>{
          const [a,b,height=0]=coordinates;
          const [x,z]=mapProjection?mapProjection.toLocal(geographic.forward(mode==='yx'?[b,a]:[a,b])):[a-origin[0],-b-origin[2]];
          const y=height-origin[1]-(mapProjection?Number(metadata.offset?.z??0):0);
          if(![x,y,z].every(Number.isFinite))throw Error('坐标转换失败，请检查源坐标系及轴顺序');
          return [x,y,z];
        };
        if(faceGeometry(face,project,positions))rendered++;
      }
      if(!rendered)throw Error('没有可三角化的 CityGML 表面');
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geometry.computeVertexNormals();
      mesh=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({color:0xb9b5a5,side:THREE.DoubleSide}));
      scene.setGeoLayer('cityGml',mesh);
      $('cityGmlFit').disabled=$('cityGmlClear').disabled=false;
      status.textContent=`${file.name} · ${rendered} 个表面 · 跳过 ${data.skipped+data.faces.length-rendered} 个退化或未支持表面 · ${data.externalLinks+data.missingLinks} 个未解析引用。请核对与地图的水平位置和高程。`;
    }catch(error){if(current===revision)status.textContent=String(error.message??error);}
  };
}
