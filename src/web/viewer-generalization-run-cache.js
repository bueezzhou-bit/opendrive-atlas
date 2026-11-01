import {MAX_GENERALIZATION_ENTRIES} from '../domain/scenario-generalization-budget.js';
const DEFAULT_MAX_BYTES=64*1024*1024;
const MAX_ENTRIES=MAX_GENERALIZATION_ENTRIES;
const MAX_DEPTH=64;

// Count the same UTF-8 bytes as TextEncoder without allocating a second payload.
function utf8Bytes(text){
 let bytes=0;
 for(let index=0;index<text.length;index++){
  const code=text.charCodeAt(index);
  if(code<0x80)bytes++;
  else if(code<0x800)bytes+=2;
  else if(code>=0xd800&&code<=0xdbff&&index+1<text.length&&text.charCodeAt(index+1)>=0xdc00&&text.charCodeAt(index+1)<=0xdfff){bytes+=4;index++;}
  else bytes+=3;
 }
 return bytes;
}

function reject(code,reason){throw Object.assign(new TypeError(reason),{code,reason});}

export function prepareGeneralizationRun(run,maxBytes=DEFAULT_MAX_BYTES){
 let bytes=0;
 const ancestors=new Set();
 const emit=text=>{bytes+=utf8Bytes(text);if(bytes>maxBytes)reject('RUN_CACHE_CAPACITY','byte-capacity');return text;};
 function visit(value,depth){
  if(value===null)return emit('null');
  if(typeof value==='string')return emit(JSON.stringify(value));
  if(typeof value==='boolean')return emit(value?'true':'false');
  if(typeof value==='number'){
   if(!Number.isFinite(value))reject('RUN_CACHE_INVALID','non-finite-number');
   // JSON.parse retains -0, unlike a JSON.stringify/parse round trip.
   return emit(Object.is(value,-0)?'-0':String(value));
  }
  if(typeof value!=='object')reject('RUN_CACHE_INVALID','unsupported-value');
  if(depth>MAX_DEPTH)reject('RUN_CACHE_INVALID','maximum-depth');
  if(ancestors.has(value))reject('RUN_CACHE_INVALID','cyclic-run');
  const array=Array.isArray(value),prototype=Object.getPrototypeOf(value);
  if(array?prototype!==Array.prototype:prototype!==Object.prototype&&prototype!==null)reject('RUN_CACHE_INVALID','unsupported-object');
  const keys=Reflect.ownKeys(value);
  if(keys.some(key=>typeof key==='symbol'))reject('RUN_CACHE_INVALID','symbol-property');
  ancestors.add(value);
  const parts=[emit(array?'[':'{')];
  if(array){
   if(keys.some(key=>key!=='length'&&(!/^(0|[1-9][0-9]*)$/.test(key)||Number(key)>=value.length)))reject('RUN_CACHE_INVALID','array-property');
   for(let index=0;index<value.length;index++){
    const descriptor=Object.getOwnPropertyDescriptor(value,index);
    if(!descriptor)reject('RUN_CACHE_INVALID','sparse-array');
    if(!Object.hasOwn(descriptor,'value'))reject('RUN_CACHE_INVALID','accessor-property');
    if(index)parts.push(emit(','));
    parts.push(visit(descriptor.value,depth+1));
   }
  }else{
   let count=0;
   for(const key of keys){
    const descriptor=Object.getOwnPropertyDescriptor(value,key);
    if(!Object.hasOwn(descriptor,'value'))reject('RUN_CACHE_INVALID','accessor-property');
    // Replay workers may spread absent optional distance/steering fields.
    // Their undefined object values are omitted; arrays may never lose slots.
    if(descriptor.value===undefined)continue;
    if(!descriptor.enumerable)reject('RUN_CACHE_INVALID','non-enumerable-property');
    if(count++)parts.push(emit(','));
    parts.push(emit(JSON.stringify(key)),emit(':'),visit(descriptor.value,depth+1));
   }
  }
  parts.push(emit(array?']':'}'));ancestors.delete(value);
  return parts.join('');
 }
 return {json:visit(run,0),bytes};
}

export async function prepareGeneralizationRunPacket(run){
 const prepared=prepareGeneralizationRun(run);
 if(typeof CompressionStream==='undefined')return prepared;
 const blob=await new Response(new Blob([prepared.json]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
 return blob.size<prepared.bytes?{blob,bytes:blob.size,rawBytes:prepared.bytes,format:'gzip'}:prepared;
}

/** Session-only replay storage. Successful runs are never evicted implicitly.
 * The byte budget includes the ID and lossless JSON payload in UTF-8, not a
 * JavaScript heap estimate. At most two parsed copies are retained for access;
 * get() returns an independent clone. Undefined object fields are omitted.
 * Unsupported values, sparse arrays and capacity overflow reject atomically.
 */
export function createGeneralizationRunCache({maxBytes=DEFAULT_MAX_BYTES,maxEntries=MAX_ENTRIES,hotEntries=2}={}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1)throw new RangeError('maxBytes must be a positive safe integer');
 if(!Number.isSafeInteger(maxEntries)||maxEntries<1||maxEntries>MAX_ENTRIES)throw new RangeError('maxEntries must be between 1 and 10000');
 if(!Number.isSafeInteger(hotEntries)||hotEntries<0||hotEntries>2)throw new RangeError('hotEntries must be between 0 and 2');
 const entries=new Map(),hot=new Map();let bytes=0;
 const failure=(code,reason)=>({ok:false,code,reason,totalBytes:bytes,maxBytes,maxEntries});
 return Object.freeze({
  put(id,run){
   if(typeof id!=='string'||!id.length)return failure('RUN_CACHE_INVALID','invalid-id');
   const previous=entries.get(id);
   if(!previous&&entries.size>=maxEntries)return failure('RUN_CACHE_CAPACITY','entry-capacity');
   const idBytes=utf8Bytes(id),available=maxBytes-bytes+(previous?.bytes??0)-idBytes;
   if(available<0)return failure('RUN_CACHE_CAPACITY','byte-capacity');
   let serialized;
   try{serialized=prepareGeneralizationRun(run,available);}
   catch(error){return failure(error?.code==='RUN_CACHE_CAPACITY'?'RUN_CACHE_CAPACITY':'RUN_CACHE_INVALID',error?.reason??'serialization-failed');}
   const entry={json:serialized.json,bytes:idBytes+serialized.bytes};
   entries.set(id,entry);bytes+=entry.bytes-(previous?.bytes??0);
   if(previous?.json!==entry.json)hot.delete(id);
   return {ok:true,bytes:entry.bytes,totalBytes:bytes,replaced:Boolean(previous)};
  },
  // Internal worker output only: structural validation/serialization already ran
  // in prepareGeneralizationRun. Check transport shape, bytes and budget here.
  putPrepared(id,prepared){
   const compressed=prepared?.format==='gzip';
   if(typeof id!=='string'||!id.length||!Number.isSafeInteger(prepared?.bytes)||prepared.bytes<2||(compressed?!(prepared.blob instanceof Blob)||prepared.blob.size!==prepared.bytes||!Number.isSafeInteger(prepared.rawBytes)||prepared.rawBytes<1||prepared.rawBytes>DEFAULT_MAX_BYTES:typeof prepared.json!=='string'||utf8Bytes(prepared.json)!==prepared.bytes))return failure('RUN_CACHE_INVALID','invalid-prepared-run');
   const previous=entries.get(id);if(!previous&&entries.size>=maxEntries)return failure('RUN_CACHE_CAPACITY','entry-capacity');
   const entry={...prepared,bytes:utf8Bytes(id)+prepared.bytes};
   if(bytes-(previous?.bytes??0)+entry.bytes>maxBytes)return failure('RUN_CACHE_CAPACITY','byte-capacity');
   entries.set(id,entry);bytes+=entry.bytes-(previous?.bytes??0);hot.delete(id);
   return {ok:true,bytes:entry.bytes,totalBytes:bytes,replaced:Boolean(previous)};
  },
  getPacket(id){const entry=entries.get(id);if(!entry)return undefined;return entry.format==='gzip'?{format:'gzip',blob:entry.blob,rawBytes:entry.rawBytes,bytes:entry.blob.size}:{json:entry.json,bytes:utf8Bytes(entry.json)};},
  async getAsync(id){
   const entry=entries.get(id);if(!entry)return undefined;
   if(entry.format!=='gzip')return this.get(id);
   const text=await new Response(entry.blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
   if(utf8Bytes(text)!==entry.rawBytes)throw Error('轨迹缓存解压长度不一致');
   return JSON.parse(text);
  },
  get(id){
   const entry=entries.get(id);if(!entry)return undefined;
   if(entry.format==='gzip')throw Error('Compressed replay requires getAsync');
   const parsed=hot.has(id)?hot.get(id):JSON.parse(entry.json);
   if(hotEntries){hot.delete(id);hot.set(id,parsed);while(hot.size>hotEntries)hot.delete(hot.keys().next().value);}
   return structuredClone(parsed);
  },
  has:id=>entries.has(id),
  delete(id){const entry=entries.get(id);if(!entry)return false;entries.delete(id);hot.delete(id);bytes-=entry.bytes;return true;},
  clear(){entries.clear();hot.clear();bytes=0;},
  get expandedBytes(){return [...entries.values()].reduce((sum,e)=>sum+(e.rawBytes??utf8Bytes(e.json)),0);},
  get size(){return entries.size;},
  get bytes(){return bytes;},
  get maxBytes(){return maxBytes;},
  get maxEntries(){return maxEntries;}
 });
}
