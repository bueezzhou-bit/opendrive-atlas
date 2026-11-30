import {readMapStream} from './viewer-map.js';
import {spans} from './viewer-delete.js';
import {parseXml,lexXmlTokens} from './xml-lite.js';

export function normalizeGeoreference(input){
 if(typeof input!=='string'||!input.trim()||input.length>8192)throw Error('请粘贴有效的 geoReference 投影定义');
 let value=input.trim();if(value.startsWith('<')){const node=parseXml(value);if(node.name!=='geoReference'||node.children.length)throw Error('只能粘贴完整 geoReference 元素或投影定义');value=node.text.trim();}
 if(!value||value.length>4096||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value))throw Error('geoReference 内容无效或过长');return value;
}

/** Read only the header; cancel the stream before large road bodies are materialized. */
export async function readMapGeolocation(file){
 let header;const found={};
 const prefix=new Uint8Array(await file.slice(0,3).arrayBuffer()),byteOffset=prefix[0]===239&&prefix[1]===187&&prefix[2]===191?3:0;
 try{await readMapStream(file.stream().pipeThrough(new TextDecoderStream()),()=>{},()=>{},()=>{},null,null,{byteOffset,onElement:(node,range)=>{if(node.name==='header'){header={node,...range};throw found;}}});}catch(error){if(error!==found)throw error;}
 if(!header)throw Error('地图缺少 header，无法设置地理定位');
 const metadata={georeference:header.node.children.find(n=>n.name==='geoReference')?.text?.trim()??'',offset:header.node.children.find(n=>n.name==='offset')?.attributes??{}};
 return {...header,metadata};
}

export function mapGeolocation(metadata,anchor,proj4,target){
 if(!metadata?.georeference?.trim())throw Error('地图缺少 geoReference，请先提供明确的投影定义');
 if(!Array.isArray(anchor)||anchor.length!==2||!anchor.every(Number.isFinite))throw Error('地图定位锚点无效');
 let projection,crs;try{crs=new proj4.Proj(metadata.georeference);projection=proj4(crs,'EPSG:4326');}catch{throw Error('无法解析 geoReference 投影定义');}
 if(crs.projName==='longlat'||crs.to_meter&&crs.to_meter!==1)throw Error('仅支持以米为单位的平面投影');
 const o=Object.fromEntries(['x','y','z','hdg'].map(k=>[k,Number(metadata.offset?.[k]??0)]));
 if(!Object.values(o).every(Number.isFinite))throw Error('header.offset 包含无效数值');
 const c=Math.cos(o.hdg),s=Math.sin(o.hdg),rotated=[c*anchor[0]-s*anchor[1],s*anchor[0]+c*anchor[1]],world=[rotated[0]+o.x,rotated[1]+o.y];
 const valid=p=>Array.isArray(p)&&p.length>=2&&p.slice(0,2).every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=85;
 const current=projection.forward(world);if(!valid(current))throw Error('当前地图无法转换为有效经纬度');
 if(!target)return {current,offset:o};
 if(!valid(target))throw Error('目标经纬度无效（经度 ±180°，纬度 ±85°）');
 const projected=projection.inverse(target);if(!projected.slice(0,2).every(Number.isFinite))throw Error('目标位置无法转换到地图投影');
 const offset={...o,x:projected[0]-rotated[0],y:projected[1]-rotated[1]};
 const check=projection.forward(projected);if(!valid(check)||Math.abs(check[0]-target[0])>1e-6||Math.abs(check[1]-target[1])>1e-6)throw Error('目标位置超出当前投影可用范围');
 return {current,target,offset,delta:[offset.x-o.x,offset.y-o.y]};
}

export async function relocateMap(file,offset,{georeference}={}){
 if(offset&&!['x','y','z','hdg'].every(k=>typeof offset[k]==='number'&&Number.isFinite(offset[k])))throw Error('地图定位偏移无效');
 if(!offset&&georeference===undefined)throw Error('未提供地图定位修改');
 const header=await readMapGeolocation(file);let xml=await file.slice(header.start,header.end).text();const opening=lexXmlTokens(xml).next().value;if(opening.empty)xml=opening.raw.slice(0,-2)+'></'+opening.qualifiedName+'>';
 const insert=lexXmlTokens(xml).next().value.end,elements=spans(xml,n=>!n.foreign&&n.path.length===2),existing=elements.filter(n=>n.qualifiedName.split(':').at(-1)==='offset');
 if(existing.length>1)throw Error('地图含重复 offset，未修改');
 const prefix=header.node.qualifiedName?.includes(':')?header.node.qualifiedName.split(':')[0]+':':'',references=elements.filter(n=>n.qualifiedName.split(':').at(-1)==='geoReference'),reference=references[0],edits=[];
 if(references.length>1)throw Error('地图含重复 geoReference，未修改');
 if(georeference!==undefined){const value=normalizeGeoreference(georeference),tag=`<${prefix}geoReference><![CDATA[${value.replaceAll(']]>',']]]]><![CDATA[>')}]]></${prefix}geoReference>`,start=reference?.start??insert;edits.push({start,end:reference?.end??start,text:tag});}
 if(offset){if(!header.metadata.georeference&&!georeference)throw Error('地图缺少有效 geoReference，未修改');const tag=`<${prefix}offset x="${offset.x}" y="${offset.y}" z="${offset.z}" hdg="${offset.hdg}"/>`,start=existing[0]?.start??reference?.end??insert;edits.push({start,end:existing[0]?.end??start,text:tag});}
 let next=xml;for(const edit of edits.reverse().sort((a,b)=>b.start-a.start))next=next.slice(0,edit.start)+edit.text+next.slice(edit.end);
 return new File([file.slice(0,header.start),next,file.slice(header.end)],file.name.replace(/(?:_edited)?\.xodr$/i,'')+'_edited.xodr',{type:'application/xml'});
}
