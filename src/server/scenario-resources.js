import {readdir,readFile,realpath,stat} from 'node:fs/promises';
import path from 'node:path';
import {resolveScenarioDependencies} from '../domain/scenario-dependencies.js';
import {inspectScenario} from '../domain/scenario-import.js';

/** Resolve only an unchanged scene inside the operator-configured resource root. XML never grants disk access. */
export async function resolveLocalScenarioResources(directory,xml,name,parameters={}){
 inspectScenario(xml);if(!directory)return {matched:false,reason:'未配置本机示例目录，请选择场景文件夹读取依赖'};
 const root=await realpath(directory).catch(error=>{if(['ENOENT','ENOTDIR','EACCES','EPERM'].includes(error.code))return null;throw error;});if(!root||!(await stat(root)).isDirectory())return {matched:false,reason:'配置的示例目录不可用，请选择场景文件夹'};const entries=[];let visited=0;
 const owned=async file=>{const resolved=await realpath(file),relative=path.relative(root,resolved);if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('场景资源越过配置的目录');return resolved;};
 async function walk(dir,prefix,depth){if(depth>20)throw Error('场景资源目录过深');for(const item of await readdir(dir,{withFileTypes:true})){if(++visited>20000)throw Error('场景资源目录条目过多');if(item.isSymbolicLink())continue;const full=await owned(path.join(dir,item.name)),rel=prefix+'/'+item.name;if(item.isDirectory())await walk(full,rel,depth+1);else if(item.isFile()&&/\.(xosc|xodr)$/i.test(item.name))entries.push({path:rel,getFile:async()=>{const file=await owned(full),info=await stat(file);if(info.size>32*1024*1024)throw Error('自动资源文件超过 32 MiB，请手动选择来源文件');return new File([await readFile(file)],item.name);}});}}
 await walk(root,path.basename(root),0);const matches=[];
 for(const entry of entries.filter(e=>/\.xosc$/i.test(e.path))){const candidate=path.join(root,...entry.path.split('/').slice(1)),info=await stat(await owned(candidate));if(info.size>8*1024*1024||info.size!==Buffer.byteLength(xml))continue;const file=await entry.getFile();if(await file.text()===xml)matches.push(entry);}
 const named=matches.filter(e=>e.path.split('/').at(-1).toLowerCase()===String(name).toLowerCase()),selected=named.length?named:matches;if(selected.length!==1)return {matched:false,reason:selected.length?'示例目录中有多个相同场景，请选择更小的场景文件夹':'未匹配到内容一致的本机示例，请选择场景文件夹读取原地图与目录'};
 const scene=selected[0],result=await resolveScenarioDependencies(xml,scene.path.split('/').at(-1),entries,{parameters});
 const mapXml=result.map?await result.map.text():null;if(mapXml&&/<!DOCTYPE|<!ENTITY|<include\b/i.test(mapXml))throw Error('来源地图不允许外部实体或 include');
 return {matched:true,scenarioPath:result.scenarioPath,catalogs:result.catalogs,missing:result.missing,mapWarning:result.mapWarning,map:result.map?{name:result.map.name,path:result.mapPath,xml:mapXml}:null};
}
