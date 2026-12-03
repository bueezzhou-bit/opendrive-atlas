import {createReadStream} from 'node:fs';
import {open,stat} from 'node:fs/promises';
import {Readable,Transform} from 'node:stream';
import {createInflateRaw} from 'node:zlib';
import {PROJECT_FORMAT,projectBlobReferences} from '../domain/atlas-project-codec.js';
const table=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
const checksum=(crc,bytes)=>{for(const b of bytes)crc=table[(crc^b)&255]^(crc>>>8);return crc;};
const u16=(b,o,v)=>b.writeUInt16LE(v,o),u32=(b,o,v)=>b.writeUInt32LE(v>>>0,o);
async function write(output,bytes){if(output.destroyed)throw Error('项目下载已取消');if(output.write(bytes))return;await new Promise((resolve,reject)=>{const clean=()=>{output.off('drain',done);output.off('error',fail);output.off('close',close);},done=()=>{clean();resolve();},fail=error=>{clean();reject(error);},close=()=>fail(Error('项目下载已断开'));output.once('drain',done);output.once('error',fail);output.once('close',close);});}
/** Streaming ZIP32 with data descriptors: large maps never accumulate in a single buffer. */
export async function exportProjectZip(store,version,output){
 const refs=projectBlobReferences(version.state);for(const ref of refs)await store.verifyBlob(ref);
 const files=[{name:'manifest.json',stream:()=>Readable.from([Buffer.from(JSON.stringify(version))])},...refs.map(ref=>({name:'blobs/'+ref.hash,stream:()=>createReadStream(store.blobPath(ref.hash))}))];
 output.writeHead?.(200,{'content-type':'application/zip','content-disposition':`attachment; filename="atlas-${version.projectId}-${version.versionId}.zip"`});
 await streamStoredZip(files,output);
}

export async function streamStoredZip(files,output){
 if(files.length>65535)throw Error('ZIP 文件数超出限制');
 const central=[];let offset=0;
 for(const file of files){const name=Buffer.from(file.name),local=Buffer.alloc(30);u32(local,0,0x04034b50);u16(local,4,20);u16(local,6,2056);u16(local,26,name.length);const start=offset;await write(output,local);await write(output,name);offset+=30+name.length;let crc=0xffffffff,size=0;
  for await(const chunk of file.stream()){const bytes=typeof chunk==='string'?Buffer.from(chunk):chunk;crc=checksum(crc,bytes);size+=bytes.length;offset+=bytes.length;if(offset>0xffffffff)throw Error('项目包超出ZIP32预算');await write(output,bytes);}crc=(crc^0xffffffff)>>>0;
  const descriptor=Buffer.alloc(16);u32(descriptor,0,0x08074b50);u32(descriptor,4,crc);u32(descriptor,8,size);u32(descriptor,12,size);await write(output,descriptor);offset+=16;
  const header=Buffer.alloc(46);u32(header,0,0x02014b50);u16(header,4,20);u16(header,6,20);u16(header,8,2056);u32(header,16,crc);u32(header,20,size);u32(header,24,size);u16(header,28,name.length);u32(header,42,start);central.push(Buffer.concat([header,name]));
 }
 const centralOffset=offset;for(const bytes of central){await write(output,bytes);offset+=bytes.length;}const end=Buffer.alloc(22);u32(end,0,0x06054b50);u16(end,8,central.length);u16(end,10,central.length);u32(end,12,offset-centralOffset);u32(end,16,centralOffset);await write(output,end);output.end();
}
export async function importProjectZip(store,file){
 const info=await stat(file);if(info.size>2.2*1024**3)throw Error('项目包超过2.2 GiB');const handle=await open(file,'r');
 const read=async(position,length)=>{const b=Buffer.alloc(length),r=await handle.read(b,0,length,position);if(r.bytesRead!==length)throw Error('项目包已截断');return b;};
 try{const tail=await read(Math.max(0,info.size-65557),Math.min(info.size,65557));let end=-1;for(let i=tail.length-22;i>=0;i--)if(tail.readUInt32LE(i)===0x06054b50&&i+22+tail.readUInt16LE(i+20)===tail.length){end=i;break;}if(end<0)throw Error('不是完整项目ZIP');
  const count=tail.readUInt16LE(end+10),centralSize=tail.readUInt32LE(end+12),centralOffset=tail.readUInt32LE(end+16),endOffset=info.size-tail.length+end;if(tail.readUInt16LE(end+4)||tail.readUInt16LE(end+6)||count!==tail.readUInt16LE(end+8)||count<1||count>10001||centralSize>4*1024*1024||centralOffset+centralSize!==endOffset)throw Error('不支持分卷、ZIP64或超预算项目包');
  const central=await read(centralOffset,centralSize),entries=new Map(),ranges=[];let pos=0,total=0;
  for(let i=0;i<count;i++){
   if(pos+46>central.length||central.readUInt32LE(pos)!==0x02014b50)throw Error('项目ZIP目录损坏');const flags=central.readUInt16LE(pos+8),method=central.readUInt16LE(pos+10),crc=central.readUInt32LE(pos+16),compressed=central.readUInt32LE(pos+20),size=central.readUInt32LE(pos+24),n=central.readUInt16LE(pos+28),extra=central.readUInt16LE(pos+30),comment=central.readUInt16LE(pos+32),external=central.readUInt32LE(pos+38),offset=central.readUInt32LE(pos+42);const name=central.subarray(pos+46,pos+46+n).toString('utf8');pos+=46+n+extra+comment;
   if(pos>central.length||flags&~(8|2048)||![0,8].includes(method)||central.readUInt16LE(pos-46-n-extra-comment+34)!==0||entries.has(name)||!(/^(manifest\.json|blobs\/[a-f0-9]{64})$/.test(name))||((external>>>16)&0o170000)&&((external>>>16)&0o170000)!==0o100000||size>(name==='manifest.json'?128:512)*1024*1024||(total+=size)>2.1*1024**3)throw Error('项目包包含不支持、重复或不安全的文件');
   const local=await read(offset,30);if(local.readUInt32LE(0)!==0x04034b50||local.readUInt16LE(6)!==flags||local.readUInt16LE(8)!==method)throw Error('项目ZIP头不一致');const localName=await read(offset+30,local.readUInt16LE(26));if(localName.toString('utf8')!==name)throw Error('项目ZIP路径不一致');const start=offset+30+local.readUInt16LE(26)+local.readUInt16LE(28),finish=start+compressed;if(finish>centralOffset)throw Error('项目ZIP范围无效');ranges.push([offset,finish]);entries.set(name,{name,start,compressed,size,crc,method});
  }
  if(pos!==central.length)throw Error('项目ZIP目录尾部无效');ranges.sort((a,b)=>a[0]-b[0]);if(ranges.some((r,i)=>i&&r[0]<ranges[i-1][1]))throw Error('项目ZIP内容范围重叠');
  const content=entry=>{let size=0,crc=0xffffffff;const verify=new Transform({transform(bytes,_,callback){size+=bytes.length;if(size>entry.size)return callback(Error('项目ZIP解压超过声明大小'));crc=checksum(crc,bytes);callback(null,bytes);},flush(callback){callback(size!==entry.size||((crc^0xffffffff)>>>0)!==entry.crc?Error('项目ZIP大小或CRC校验失败'):null);}});const source=entry.compressed?createReadStream(file,{start:entry.start,end:entry.start+entry.compressed-1}):Readable.from([]);const result=entry.method===8?source.pipe(createInflateRaw()):source;source.on('error',e=>verify.destroy(e));result.on('error',e=>verify.destroy(e));return result.pipe(verify);};
  const manifestEntry=entries.get('manifest.json');if(!manifestEntry)throw Error('项目包缺少清单');const chunks=[];for await(const bytes of content(manifestEntry))chunks.push(bytes);const manifest=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(manifest.format!==PROJECT_FORMAT)throw Error('项目格式版本不受支持');const refs=projectBlobReferences(manifest.state);if(entries.size!==refs.length+1||refs.some(ref=>entries.get('blobs/'+ref.hash)?.size!==ref.size))throw Error('项目资源与清单不一致');
  for(const ref of refs)await store.putBlob(content(entries.get('blobs/'+ref.hash)),{expectedHash:ref.hash});return store.saveVersion({name:manifest.name,label:'导入：'+manifest.label,state:manifest.state,provenance:{projectId:manifest.projectId,versionId:manifest.versionId,createdAt:manifest.createdAt}});
 }finally{await handle.close();}
}
