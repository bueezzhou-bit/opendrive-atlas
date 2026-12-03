import {parseXml,child,children,descendants} from './xml-lite.js';
import {inspectScenario,writeScenarioXml,unusedControllerCatalog} from './scenario-import.js';

const key=value=>value.toLowerCase();
function expand(value,parameters){return String(value??'').replace(/\$\{([\w.-]+)\}|\$([\w.-]+)/g,(_,a,b)=>{const name=a??b;if(!Object.hasOwn(parameters,name))throw Error(`路径或目录引用缺少参数 ${name}`);return String(parameters[name]);});}
function scope(node,inherited,overrides={}){return {...inherited,...Object.fromEntries(children(child(node,'ParameterDeclarations'),'ParameterDeclaration').map(p=>[p.attributes.name,p.attributes.value])),...overrides};}
function references(node,inherited,overrides={}){const found=[];function visit(n,parameters){parameters=scope(n,parameters,n===node?overrides:{});if(n.name==='CatalogReference')found.push({name:expand(n.attributes.catalogName,parameters),entry:expand(n.attributes.entryName,parameters)});for(const c of n.children??[])visit(c,parameters);}visit(node,inherited);return found;}
function relativePath(parts){const result=[];for(const part of parts){if(!part||part==='.')continue;if(part==='..'){if(!result.length)throw Error('引用超出所选文件夹，请选择场景与目录的共同上级文件夹');result.pop();}else result.push(part);}return result.join('/');}
function requestedPath(value,scenarioPath,rootName){
 let path=String(value).replaceAll('\\','/');if(/[\0-\x1f]/.test(path))throw Error('依赖路径包含无效字符');
 if(/^file:/i.test(path)){try{path=decodeURIComponent(new URL(path).pathname);}catch{throw Error('无效 file 路径');}}
 else if(/^[a-z][\w+.-]*:/i.test(path)&&!(/^[a-z]:\//i.test(path)))throw Error('仅从所选文件夹读取依赖，不自动访问网络地址');
 if(path.startsWith('/')||/^[a-z]:\//i.test(path)){
  const parts=path.split('/'),anchors=parts.flatMap((p,i)=>key(p)===key(rootName)?[i]:[]);if(anchors.length!==1)throw Error('绝对路径无法对应所选文件夹，请选择路径对应的共同上级文件夹');
  return relativePath(parts.slice(anchors[0]+1));
 }
 return relativePath([...scenarioPath.split('/').slice(0,-1),...path.split('/')]);
}

/** File entries are supplied only by an explicitly selected browser directory. No disk/network paths are opened here. */
export async function resolveScenarioDependencies(xml,scenarioName,entries,{parameters={},collectConflicts=false,inspectOnly=false,packageCatalogFallback=false}={}){
 if(entries.length>20000)throw Error('场景文件夹条目过多，请选择更小的共同上级文件夹');
 let info;
 if(inspectOnly){
  if(typeof xml!=='string'||xml.length>8*1024*1024||/<!DOCTYPE|<!ENTITY|<include\b/i.test(xml))throw Error('XOSC 无效或包含外部实体');
  const root=parseXml(xml);if(root.name!=='OpenSCENARIO')throw Error('需要 OpenSCENARIO XML .xosc 文件');
  info={root,sourceMap:child(child(root,'RoadNetwork'),'LogicFile')?.attributes.filepath??''};
 }else info=inspectScenario(xml);
 const values=scope(info.root,{},parameters),files=new Map(),rootNames=new Set();
 for(const entry of entries){const path=entry.path.replaceAll('\\','/'),parts=path.split('/');if(parts.length<2||parts.some(p=>p==='..'||p==='.'))throw Error('所选文件夹中的路径无效');rootNames.add(parts[0]);const rel=parts.slice(1).join('/'),k=key(rel);if(files.has(k))throw Error(`文件夹存在重名路径 ${rel}`);files.set(k,{...entry,path:rel});}
 if(rootNames.size!==1)throw Error('请选择一个场景项目文件夹');const rootName=[...rootNames][0];
 const sameName=[...files.values()].filter(f=>key(f.path.split('/').at(-1))===key(scenarioName)),matches=[];
 if(sameName.length>64)throw Error('同名场景过多，请选择更小的文件夹');
 for(const entry of sameName){const file=await entry.getFile();if(file.size<=8*1024*1024&&(await file.text())===xml)matches.push(entry);}
 if(matches.length!==1)throw Error(matches.length?'找到多个内容相同的同名场景，请选择更小的文件夹':'所选文件夹中找不到当前 XOSC，请选择包含该文件及 Catalogs 的共同上级文件夹');
 const scenarioPath=matches[0].path,locations=child(info.root,'CatalogLocations'),directories=[];
 const unused=unusedControllerCatalog(info.root);
 if(!packageCatalogFallback)for(const location of (locations?.children??[]).filter(item=>item!==unused))for(const dir of descendants(location,'Directory'))directories.push(requestedPath(expand(dir.attributes.path,values),scenarioPath,rootName));
 const required=references(info.root,values,parameters),documents=[];let bytes=0;
 const candidates=[...files.values()].filter(f=>/\.xosc$/i.test(f.path)&&(packageCatalogFallback&&f.path!==scenarioPath||directories.some(dir=>key(f.path)===key(dir)||key(f.path).startsWith(key(dir?dir+'/':'')))));
 if(candidates.length>256)throw Error('声明的目录中 XOSC 超过 256 个，请缩小场景项目范围或手动选择目录');
 for(const entry of candidates){
  const file=await entry.getFile();if(file.size>8*1024*1024)throw Error(`目录文件超过 8 MiB：${entry.path}`);bytes+=file.size;if(bytes>64*1024*1024)throw Error('目录扫描超过 64 MiB，请手动选择所需目录');
  const text=await file.text();if(/<!DOCTYPE|<!ENTITY|<include\b/i.test(text))throw Error(`目录文件不允许外部实体或 include：${entry.path}`);
  const root=parseXml(text),catalog=child(root,'Catalog');if(root.name==='OpenSCENARIO'&&catalog)documents.push({root,catalog,path:entry.path});
 }
 // Follow references of selected entries (for example a Maneuver that references a Route catalog).
 const visited=new Set(),selected=new Set(),missing=[];
 for(let index=0;index<required.length;index++){
  const ref=required[index],id=ref.name+'\0'+ref.entry;if(visited.has(id))continue;visited.add(id);if(visited.size>1024)throw Error('目录引用数量过多');
  const matches=documents.filter(d=>d.catalog.attributes.name===ref.name&&d.catalog.children.some(n=>n.attributes.name===ref.entry));
  if(!matches.length){missing.push(`${ref.name} / ${ref.entry}`);continue;}
  for(const d of matches){selected.add(d);for(const node of d.catalog.children.filter(n=>n.attributes.name===ref.entry))required.push(...references(node,scope(d.root,values)));}
 }
 const catalogs=[],conflicts=[];
 for(const name of new Set([...selected].map(d=>d.catalog.attributes.name))){
  const docs=[...selected].filter(d=>d.catalog.attributes.name===name),root=structuredClone(docs[0].root),catalog=child(root,'Catalog'),seen=new Map();catalog.children=[];
  for(const d of docs)for(const entry of d.catalog.children){const id=entry.name+'\0'+entry.attributes.name,serialized=writeScenarioXml(entry);if(seen.has(id)){if(seen.get(id)!==serialized){
   const message='目录条目冲突 '+name+' / '+entry.attributes.name+'，请核对来源文件';
   if(!collectConflicts)throw Error(message);
   conflicts.push(message+'（'+docs.map(doc=>doc.path.split('/').at(-1)).join('、')+'）');
  }continue;}seen.set(id,serialized);catalog.children.push(structuredClone(entry));}
  catalogs.push({name:name+'.xosc',paths:docs.map(d=>d.path),xml:writeScenarioXml(root)});
 }
 if(catalogs.length>16)throw Error('所需目录超过 16 个');
 let map=null,mapPath='',mapWarning='';
 if(info.sourceMap){try{mapPath=requestedPath(expand(info.sourceMap,values),scenarioPath,rootName);const entry=files.get(key(mapPath));if(entry){const file=await entry.getFile();if(file.size>512*1024*1024)throw Error('来源地图超过 512 MiB');map=file;}else mapWarning=`未找到来源地图 ${mapPath}；请选择原地图，不能用目标地图替代`;}catch(error){mapWarning=error.message;}}
 return {catalogs,map,mapPath,scenarioPath,missing:[...new Set(missing)],conflicts:[...new Set(conflicts)],mapWarning};
}
