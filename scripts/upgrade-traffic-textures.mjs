import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(process.argv[2] || import.meta.url),sharp=require('sharp');
const root='src/web/assets/',manifest=JSON.parse(await fs.readFile(root+'traffic-assets.manifest.json'));
await fs.mkdir(root+'vrspace/pbr-2k',{recursive:true});
for(const source of manifest.sources[0].files.filter(f=>f.name.startsWith('textures/'))){
 const bytes=execFileSync('curl.exe',['-fL','--retry','3','--max-time','60',source.url],{maxBuffer:16000000,stdio:['ignore','pipe','ignore']});if(createHash('sha256').update(bytes).digest('hex')!==source.sha256)throw Error('Source hash mismatch');
 const name=source.name.split('/').at(-1);
 await sharp(bytes).resize({width:2048,height:2048,fit:'inside',withoutEnlargement:true}).png().toFile(root+'vrspace/pbr-2k/'+name);
}
for(const name of ['traffic-light','sign-neutral','sign-stop']){
 const input=await fs.readFile(root+'vrspace/'+name+'.glb'),length=input.readUInt32LE(12),json=JSON.parse(input.subarray(20,20+length));
 for(const image of json.images)image.uri=image.uri.replace('pbr/','pbr-2k/');
 const text=JSON.stringify(json),data=Buffer.from(text+' '.repeat((4-Buffer.byteLength(text)%4)%4)),tail=input.subarray(20+length),header=Buffer.from(input.subarray(0,20));
 header.writeUInt32LE(20+data.length+tail.length,8);header.writeUInt32LE(data.length,12);
 await fs.writeFile(root+'vrspace/'+name+'-2k.glb',Buffer.concat([header,data,tail]));
}


