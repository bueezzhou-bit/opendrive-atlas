import {parseXml,qualifiedNameOf} from './xml-lite.js';

const GML=/^http:\/\/www\.opengis\.net\/gml(?:\/3\.2)?$/;
const local=node=>qualifiedNameOf(node).split(':').at(-1);
const gml=(node,name)=>GML.test(node.namespaceURI)&&local(node)===name;
const geometryTypes=new Set(['Polygon','Triangle','Rectangle','PolygonPatch']);

function ring(boundary,dimension){
  const element=boundary?.children.find(node=>gml(node,'LinearRing'));
  if(!element)return null;
  const list=element.children.find(node=>gml(node,'posList'));
  const positions=element.children.filter(node=>gml(node,'pos'));
  const size=Number(list?.attributes.srsDimension??element.attributes.srsDimension??positions[0]?.attributes.srsDimension??dimension??(positions[0]?.text.trim().split(/\s+/).length||3));
  if(size!==2&&size!==3)return null;
  const values=(list?.text||positions.map(pos=>pos.text).join(' ')).trim().split(/\s+/).map(Number);
  if(values.length<size*4||values.length%size||values.some(value=>!Number.isFinite(value)))return null;
  const points=[];
  for(let i=0;i<values.length;i+=size)points.push(values.slice(i,i+size));
  if(!points[0].every((value,index)=>value===points.at(-1)[index]))return null;
  points.pop();
  return points;
}

export function readCityGML(xml){
  const root=parseXml(xml);
  if(local(root)!=='CityModel'||!/^http:\/\/www\.opengis\.net\/citygml\/[123]\.0$/.test(root.namespaceURI))throw Error('请选择 CityGML 1.0、2.0 或 3.0 的 CityModel 文件');
  const envelope=root.children.find(node=>gml(node,'boundedBy'))?.children.find(node=>gml(node,'Envelope'));
  const faces=[];let skipped=0,vertices=0,externalLinks=0,missingLinks=0;
  const ids=new Set(),localLinks=new Set();
  function walk(node,crs,dimension){
    const attributes=node.attributes;
    crs=attributes.srsName??crs;
    dimension=attributes.srsDimension??dimension;
    for(const [name,namespace] of Object.entries(node.attributeNamespaces??{})){
      if(name.endsWith(':id')&&GML.test(namespace))ids.add(attributes[name]);
      if(name.endsWith(':href')&&namespace==='http://www.w3.org/1999/xlink'){
        if(attributes[name].startsWith('#'))localLinks.add(attributes[name].slice(1));
        else externalLinks++;
      }
    }
    if(GML.test(node.namespaceURI)&&geometryTypes.has(local(node))){
      const exterior=ring(node.children.find(item=>gml(item,'exterior')),dimension);
      const holes=node.children.filter(item=>gml(item,'interior')).map(item=>ring(item,dimension));
      if(!exterior||holes.some(item=>!item))skipped++;
      else{
        vertices+=exterior.length+holes.reduce((sum,item)=>sum+item.length,0);
        if(vertices>400000)throw Error('CityGML 超过 40 万顶点，请分块导入');
        faces.push({exterior,holes,crs});
      }
    }
    for(const item of node.children)walk(item,crs,dimension);
  }
  walk(root,envelope?.attributes.srsName,envelope?.attributes.srsDimension);
  for(const id of localLinks)if(!ids.has(id))missingLinks++;
  if(!faces.length)throw Error('CityGML 中没有可绘制的 GML 多边形');
  return {faces,skipped,externalLinks,missingLinks};
}
