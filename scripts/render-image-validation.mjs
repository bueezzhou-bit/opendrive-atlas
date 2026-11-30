import {crc32} from 'node:zlib';

/** Container checks catch truncated embedded images without changing source pixels. */
export function validateImageContainer(bytes,mime,file){
 const png=mime==='image/png'||/\.png$/i.test(file);
 if(png){
  if(bytes.length<45||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('Invalid PNG signature: '+file);
  let at=8,header=false,data=false,end=false;
  while(at<bytes.length){if(at+12>bytes.length)throw Error('Truncated PNG chunk: '+file);const length=bytes.readUInt32BE(at),type=bytes.toString('ascii',at+4,at+8),next=at+12+length;if(next>bytes.length||crc32(bytes.subarray(at+4,at+8+length))!==bytes.readUInt32BE(at+8+length))throw Error('PNG chunk checksum or length mismatch: '+file);
   if(!header){if(type!=='IHDR'||length!==13||!bytes.readUInt32BE(at+8)||!bytes.readUInt32BE(at+12))throw Error('Invalid PNG header: '+file);header=true;}if(type==='IDAT')data=true;if(type==='IEND'){if(length||next!==bytes.length||!data)throw Error('Invalid PNG end: '+file);end=true;break;}at=next;
  }
  if(!end)throw Error('Incomplete PNG image: '+file);
 }else if(mime==='image/jpeg'||/\.jpe?g$/i.test(file)){if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes.indexOf(Buffer.from([255,217]),2)<0)throw Error('Invalid JPEG container: '+file);
 }else if(mime==='image/webp'||/\.webp$/i.test(file)){if(bytes.length<12||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP'||bytes.readUInt32LE(4)+8!==bytes.length)throw Error('Invalid WebP container: '+file);}
}
