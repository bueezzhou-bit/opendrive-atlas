export const PROJECT_FORMAT='atlas-project-v1';
const constructors={Uint8Array,Uint8ClampedArray,Uint16Array,Uint32Array,Int8Array,Int16Array,Int32Array,Float32Array,Float64Array};
export async function encodeProjectValue(value,putBlob){
 const blobs=new WeakMap(),texts=new Map(),ancestors=new Set();let nodes=0;
 async function visit(value,depth){
  if(++nodes>2000000||depth>80)throw Error('项目结构超过安全预算');
  if(value===undefined)return {$atlas:'undefined'};
  if(typeof value==='string'&&value.length>16384){if(!texts.has(value))texts.set(value,{$atlas:'text',data:await visit(new Blob([value],{type:'text/plain;charset=utf-8'}),depth+1)});return texts.get(value);}
  if(value===null||typeof value==='string'||typeof value==='boolean')return value;if(typeof value==='number'){if(!Number.isFinite(value))throw Error('项目包含非有限数值');return value;}
  if(typeof value!=='object')throw Error('项目包含不可保存的对象');
  if(value instanceof Blob){if(!blobs.has(value))blobs.set(value,(async()=>({$atlas:'blob',...await putBlob(value),type:value.type,file:typeof File!=='undefined'&&value instanceof File,name:value.name??'',lastModified:value.lastModified??0}))());return blobs.get(value);}
  if(ArrayBuffer.isView(value)){if(!constructors[value.constructor.name])throw Error('不支持的项目二进制类型');return {$atlas:'typed',kind:value.constructor.name,data:await visit(new Blob([value.buffer.slice(value.byteOffset,value.byteOffset+value.byteLength)]),depth+1)};}
  if(value instanceof ArrayBuffer)return {$atlas:'buffer',data:await visit(new Blob([value]),depth+1)};
  if(ancestors.has(value))throw Error('项目结构包含循环引用');ancestors.add(value);let result;
  if(value instanceof Map)result={$atlas:'map',entries:await visit([...value],depth+1)};
  else if(value instanceof Set)result={$atlas:'set',values:await visit([...value],depth+1)};
  else if(Array.isArray(value)){result=[];for(const item of value)result.push(await visit(item,depth+1));}
  else {if(![Object.prototype,null].includes(Object.getPrototypeOf(value))||Object.hasOwn(value,'$atlas'))throw Error('项目对象类型或保留字段无效');result=Object.create(null);for(const [key,item]of Object.entries(value))Object.defineProperty(result,key,{value:await visit(item,depth+1),enumerable:true,writable:true,configurable:true});}
  ancestors.delete(value);return result;
 }
 return visit(value,0);
}
export async function decodeProjectValue(value,getBlob){
 const cache=new Map();let nodes=0;
 async function visit(value,depth){
  if(++nodes>2000000||depth>80)throw Error('项目结构超过安全预算');
  if(value===null||typeof value!=='object'){if(typeof value==='number'&&!Number.isFinite(value))throw Error('项目含无效数值');return value;}
  if(value.$atlas){
   if(value.$atlas==='undefined')return undefined;
   if(value.$atlas==='text')return (await visit(value.data,depth+1)).text();
   if(value.$atlas==='blob'){if(!/^[a-f0-9]{64}$/.test(value.hash)||!Number.isSafeInteger(value.size)||value.size<0||value.size>512*1024*1024)throw Error('项目资源引用无效');if(!cache.has(value.hash))cache.set(value.hash,getBlob(value));const blob=await cache.get(value.hash);if(!(blob instanceof Blob)||blob.size!==value.size)throw Error('项目资源大小不匹配');return value.file?new File([blob],String(value.name||'file').replace(/[\\/]/g,'_'),{type:value.type,lastModified:value.lastModified}):blob;}
   if(value.$atlas==='typed'||value.$atlas==='buffer'){const blob=await visit(value.data,depth+1),buffer=await blob.arrayBuffer();if(value.$atlas==='buffer')return buffer;const Type=constructors[value.kind];if(!Type||buffer.byteLength%Type.BYTES_PER_ELEMENT)throw Error('项目二进制数据无效');return new Type(buffer);}
   if(value.$atlas==='map')return new Map(await visit(value.entries,depth+1));if(value.$atlas==='set')return new Set(await visit(value.values,depth+1));throw Error('未知项目对象类型');
  }
  if(Array.isArray(value)){const result=[];for(const item of value)result.push(await visit(item,depth+1));return result;}
  const result=Object.create(null);for(const [key,item]of Object.entries(value))Object.defineProperty(result,key,{value:await visit(item,depth+1),enumerable:true,writable:true,configurable:true});return result;
 }
 return visit(value,0);
}
export function projectBlobReferences(value){const refs=new Map();let nodes=0;function walk(value,depth){if(++nodes>2000000||depth>80)throw Error('项目结构超过安全预算');if(!value||typeof value!=='object')return;if(value.$atlas==='blob'){if(!/^[a-f0-9]{64}$/.test(value.hash)||!Number.isSafeInteger(value.size)||value.size<0||value.size>512*1024*1024||refs.has(value.hash)&&refs.get(value.hash).size!==value.size)throw Error('项目资源引用无效');refs.set(value.hash,{hash:value.hash,size:value.size});return;}for(const item of Object.values(value))walk(item,depth+1);}walk(value,0);if(refs.size>10000||[...refs.values()].reduce((n,r)=>n+r.size,0)>2*1024**3)throw Error('项目资源超过10000文件或2 GiB预算');return [...refs.values()];}
