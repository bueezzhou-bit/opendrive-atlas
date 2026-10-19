import {formatXml} from './xml-format.js';
import {child,children,descendants,parseXml} from './xml-lite.js';
import {inspectScenario,writeScenarioXml} from './scenario-import.js';
import {exportAdaptedScenario} from './scenario-export.js';

const encoder=new TextEncoder(),table=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
const header=(size,values)=>{const bytes=new Uint8Array(size),view=new DataView(bytes.buffer);for(const [offset,value,width]of values)width===2?view.setUint16(offset,value,true):view.setUint32(offset,value,true);return bytes;};

/** ZIP32 with CRC and relative, unique entries. Maps are compressed in chunks instead of copied into a single buffer. */
export async function scenarioZip(files){
 const parts=[],central=[],seen=new Set();let offset=0;
 for(const {path,content}of files){
  if(!/^[\w ./-]+$/.test(path)||path.startsWith('/')||path.split('/').some(p=>!p||p==='.'||p==='..')||seen.has(path.toLowerCase()))throw Error('场景包包含无效或重复路径');seen.add(path.toLowerCase());
  const name=encoder.encode(path),blob=content instanceof Blob?content:new Blob([content]),chunks=[];let crc=0xffffffff,size=0,compressed=0;
  const checksum=new TransformStream({transform(bytes,controller){size+=bytes.length;for(const byte of bytes)crc=table[(crc^byte)&255]^(crc>>>8);controller.enqueue(bytes);}});
  let method=0,stream=blob.stream().pipeThrough(checksum);
  try{const compression=new CompressionStream('deflate-raw');stream=stream.pipeThrough(compression);method=8;}catch{/* Stored ZIP entries remain readable where raw DEFLATE is unavailable. */}
  const reader=stream.getReader();for(;;){const {done,value}=await reader.read();if(done)break;chunks.push(value);compressed+=value.length;}
  crc=(crc^0xffffffff)>>>0;if(size>0xffffffff||compressed>0xffffffff||offset+30+name.length+compressed>0xffffffff)throw Error('场景包超过 ZIP32 容量');
  parts.push(header(30,[[0,0x04034b50],[4,20,2],[6,0x800,2],[8,method,2],[12,33,2],[14,crc],[18,compressed],[22,size],[26,name.length,2]]),name,...chunks);
  central.push(header(46,[[0,0x02014b50],[4,20,2],[6,20,2],[8,0x800,2],[10,method,2],[14,33,2],[16,crc],[20,compressed],[24,size],[28,name.length,2],[42,offset]]),name);offset+=30+name.length+compressed;
 }
 if(files.length>65535)throw Error('场景包文件数过多');const centralSize=central.reduce((sum,c)=>sum+c.length,0);parts.push(...central,header(22,[[0,0x06054b50],[8,files.length,2],[10,files.length,2],[12,centralSize],[16,offset]]));return new Blob(parts,{type:'application/zip'});
}

/** Keep configured source actions separately from the adapted timed replay. Every map/catalog path is package-relative. */
export async function buildScenarioPackage({xml,name,parameters={},catalogs=[],sourceMap,targetMap,run=null}){
 if(!sourceMap)throw Error('请先读取原场景 XODR，不能将目标地图配给原场景');
 const info=inspectScenario(xml),root=info.root,files=[],prefix=run?'source/':'';
 for(const p of children(child(root,'ParameterDeclarations'),'ParameterDeclaration'))if(Object.hasOwn(parameters,p.attributes.name))p.attributes.value=String(parameters[p.attributes.name]);
 let network=child(root,'RoadNetwork');if(!network){network={name:'RoadNetwork',attributes:{},children:[],text:''};root.children.push(network);}let logic=child(network,'LogicFile');if(!logic){logic={name:'LogicFile',attributes:{},children:[],text:''};network.children.unshift(logic);}logic.attributes.filepath='maps/source.xodr';network.children=network.children.filter(n=>n.name!=='SceneGraphFile');
 for(const directory of descendants(child(root,'CatalogLocations'),'Directory'))directory.attributes.path='catalogs';
 const catalogNames=new Set();for(const c of catalogs){if(/<!DOCTYPE|<!ENTITY|<include\b/i.test(c.xml))throw Error('目录不允许外部实体或 include');const parsed=parseXml(c.xml),catalog=child(parsed,'Catalog'),id=catalog?.attributes.name;if(!/^[-\w .]{1,100}$/.test(id??''))throw Error('目录名称不安全或无效');if(catalogNames.has(id))throw Error('目录名称重复，请重新匹配依赖');catalogNames.add(id);for(const directory of descendants(parsed,'Directory'))directory.attributes.path='.';files.push({path:prefix+'catalogs/'+id+'.xosc',content:writeScenarioXml(parsed)});}
 const required=info.catalogs.map(id=>String(id).replace(/^\$(\w+)$/,(_,key)=>parameters[key]??info.parameters.find(p=>p.name===key)?.value??'$'+key));for(const id of required)if(!catalogNames.has(id))throw Error('场景包缺少目录 '+id);
 files.push({path:prefix+'scenario.xosc',content:'<?xml version="1.0" encoding="UTF-8"?>\n'+writeScenarioXml(root)},{path:prefix+'maps/source.xodr',content:sourceMap});
 if(run){if(!targetMap)throw Error('缺少适配路线地图');files.push({path:'scenario.xosc',content:exportAdaptedScenario(run,'maps/edited.xodr')},{path:'maps/edited.xodr',content:targetMap});}
 files.push({path:'README.txt',content:`OpenDRIVE Atlas 场景包\n导入名称：${name}\n${run?'scenario.xosc 是适配后的定时轨迹，关联 maps/edited.xodr。\nsource/scenario.xosc 保留配置后的原始 Action 和轨迹，关联 source/maps/source.xodr。':'scenario.xosc 保留配置后的原始 Action 和轨迹，关联 maps/source.xodr。'}\n目录文件位于对应场景的 catalogs/ 下。文件路径已改为相对路径，外部 SceneGraphFile 未打包。\n场景适配不能保证改变路形后的碰撞及欧氏距离条件等价。\n`});
 for(const file of files)if(/\.(?:xosc|xodr)$/i.test(file.path)){const source=file.content instanceof Blob?await file.content.text():file.content;file.content=formatXml(source);}
 return scenarioZip(files);
}
