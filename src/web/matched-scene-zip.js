import {child,parseXml} from '/domain/xml-lite.js';
import {resolveScenarioDependencies} from '/domain/scenario-dependencies.js';
const MiB=1024*1024;
const crcTable=Uint32Array.from({length:256},(_,value)=>{for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);return value;});
const view=bytes=>new DataView(bytes);
const decode=new TextDecoder('utf-8',{fatal:true});

export async function readMatchedSceneZip(zip,{converted=false}={}){
 if(zip.size>(converted?322:256)*MiB||zip.size<22)throw Error('请选择 256 MiB 以内的 ZIP 场景包');
 const tail=await zip.slice(Math.max(0,zip.size-65557)).arrayBuffer(),end=view(tail);
 let footer=tail.byteLength-22;
 while(footer>=0&&(end.getUint32(footer,true)!==0x06054b50||footer+22+end.getUint16(footer+20,true)!==tail.byteLength))footer--;
 if(footer<0||end.getUint32(footer+4,true)!==0)throw Error('ZIP 目录无效或使用分卷');
 const count=end.getUint16(footer+10,true),offset=end.getUint32(footer+16,true),size=end.getUint32(footer+12,true);
 if(count!==end.getUint16(footer+8,true)||count>2048||size>4*MiB||offset+size!==zip.size-tail.byteLength+footer)throw Error('ZIP 目录超出支持范围');
 const data=await zip.slice(offset,offset+size).arrayBuffer(),central=view(data),names=new Set(),entries=[];
 let index=0,total=0;
 for(let i=0;i<count;i++){
  if(index+46>size||central.getUint32(index,true)!==0x02014b50)throw Error('ZIP 目录条目不完整');
  const flags=central.getUint16(index+8,true),method=central.getUint16(index+10,true),crc=central.getUint32(index+16,true),compressed=central.getUint32(index+20,true),length=central.getUint32(index+24,true),nameLength=central.getUint16(index+28,true),local=central.getUint32(index+42,true),mode=(central.getUint32(index+38,true)>>>16)&0o170000;
  const name=decode.decode(new Uint8Array(data,index+46,nameLength)).replaceAll('\\','/');
  index+=46+nameLength+central.getUint16(index+30,true)+central.getUint16(index+32,true);
  if(index>size||!name||/[\x00-\x1f:]/.test(name)||name.replace(/\/$/,'').split('/').some(p=>!p||p==='.'||p==='..')||names.has(name.toLowerCase())||flags&~(8|2048|6)||![0,8].includes(method)||mode&&![0o100000,0o040000].includes(mode))throw Error('ZIP 含重复、不安全或不支持的条目');
  names.add(name.toLowerCase());
  if(!/\.(xosc|xodr)$/i.test(name))continue;
  if(length>(/\.xosc$/i.test(name)?8:256)*MiB||(total+=length)>320*MiB||local+30>offset)throw Error('ZIP 场景资源超出大小限制');
  const header=view(await zip.slice(local,local+30).arrayBuffer());
  const start=local+30+header.getUint16(26,true)+header.getUint16(28,true);
  if(header.getUint32(0,true)!==0x04034b50||header.getUint16(6,true)!==flags||header.getUint16(8,true)!==method||start+compressed>offset||decode.decode(await zip.slice(local+30,local+30+header.getUint16(26,true)).arrayBuffer()).replaceAll('\\','/')!==name)throw Error('ZIP 本地文件头不一致');
  const chunks=[];let bytes=0,check=0xffffffff;
  const stream=zip.slice(start,start+compressed).stream();
  const expanded=method===8?stream.pipeThrough(new DecompressionStream('deflate-raw')):stream;
  for await(const chunk of expanded){bytes+=chunk.length;if(bytes>length)throw Error('ZIP 解压超过声明大小');for(const byte of chunk)check=(check>>>8)^crcTable[(check^byte)&255];chunks.push(chunk);}
  if(bytes!==length||((check^0xffffffff)>>>0)!==crc)throw Error('ZIP 资源 CRC 或大小不匹配');
  const file=new File(chunks,[name.split('/').at(-1)][0]);entries.push({path:'package/'+name,file,getFile:async()=>file});
 }
 if(index!==size)throw Error('ZIP 目录尾部无效');
 const scenarios=[];
 for(const entry of entries.filter(e=>/\.xosc$/i.test(e.path))){const xml=await entry.file.text();if(/<!DOCTYPE|<!ENTITY|<include\b/i.test(xml))throw Error('场景包不得包含外部实体');const root=parseXml(xml);if(root.name==='OpenSCENARIO'&&child(root,'Storyboard'))scenarios.push({...entry,xml});}
 const rootScene=scenarios.find(e=>e.path.toLowerCase()==='package/scenario.xosc');
 const selected=rootScene??(scenarios.length===1?scenarios[0]:null);
 if(!selected)throw Error('未能确定唯一场景入口。请提供一个场景或根目录 scenario.xosc');
 const alternate=new Set(scenarios.filter(e=>e.path!==selected.path).map(e=>e.path));
 const available=entries.filter(e=>!alternate.has(e.path)),warnings=[];
 let deps;
 try{deps=await resolveScenarioDependencies(selected.xml,selected.file.name,available);}catch(error){
  if(!/绝对路径无法对应|引用超出所选文件夹/.test(error.message))throw error;
 }
 if(!deps||deps.missing.length){
  const local=await resolveScenarioDependencies(selected.xml,selected.file.name,available,{packageCatalogFallback:true});
  if(local.missing.length)throw Error('缺少必需 Catalog 条目：'+local.missing.join('、'));
  deps=local;
  if(local.catalogs.length)warnings.push('Catalog 原目录无法完整解析，已按包内目录名和条目名匹配必需资源。');
 }
 let map=deps.map;
 if(!map){
  const declared=child(child(parseXml(selected.xml),'RoadNetwork'),'LogicFile')?.attributes.filepath??'';
  const localPath=!/^[a-z][\w+.-]*:/i.test(declared)||/^[a-z]:[\\/]|^file:/i.test(declared);
  const name=declared.replaceAll('\\','/').split('/').at(-1).toLowerCase();
  const candidates=entries.filter(e=>/\.xodr$/i.test(e.path)&&(!name||e.file.name.toLowerCase()===name));
  if(localPath&&candidates.length===1){map=candidates[0].file;warnings.push(declared?'XOSC 的原地图路径不可用，已使用包内唯一同名 XODR：'+map.name:'XOSC 未声明地图，已使用包内唯一 XODR：'+map.name);}
 }
 if(!map)throw Error(deps.mapWarning||'缺少可唯一匹配的 XODR');
 return {map,scenario:selected.file,catalogs:deps.catalogs,warnings};
}

export async function readMatchedSceneArchive(file){
 const header=new Uint8Array(await file.slice(0,4).arrayBuffer());
 if(header[0]===0x50&&header[1]===0x4b)return readMatchedSceneZip(file);
 if(file.size>256*MiB)throw Error('请选择 256 MiB 以内的压缩包');
 const response=await fetch('/api/scenario/archive',{method:'POST',body:file});
 if(!response.ok){const result=await response.json().catch(()=>null);throw Error(response.status===405||response.status===404?'请更新后台后导入 7z、RAR 或 TAR。':result?.error??'场景压缩包转换失败');}
 return readMatchedSceneZip(await response.blob(),{converted:true});
}
