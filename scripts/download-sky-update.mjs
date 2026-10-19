import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile),dir='output/sky-update-v2';await fs.mkdir(dir,{recursive:true});
for(const [mode,id] of Object.entries({dawn:'qwantani_dawn_puresky',sunset:'qwantani_sunset_puresky',night:'qwantani_dusk_2_puresky'})){
 const {stdout}=await exec('curl.exe',['-sS','-L','--fail','--max-time','25',`https://api.polyhaven.com/files/${id}`]);const entry=JSON.parse(stdout).hdri['4k'].hdr;
 const parts=[],size=entry.size,chunk=512*1024;
 for(let start=0;start<size;start+=chunk)parts.push({start,end:Math.min(size-1,start+chunk-1),file:`${dir}/${mode}-${start}.part`});
 for(let n=0;n<parts.length;n+=8)await Promise.all(parts.slice(n,n+8).map(async part=>{
  for(let attempt=0;attempt<4;attempt++){
   try{const stat=await fs.stat(part.file);if(stat.size===part.end-part.start+1)return;}catch{}
   try{await exec('curl.exe',['-sS','-L','--fail','--max-time','60','--range',`${part.start}-${part.end}`,'-D',part.file+'.headers','-o',part.file,entry.url]);const headers=await fs.readFile(part.file+'.headers','utf8');if(!headers.toLowerCase().includes(`content-range: bytes ${part.start}-${part.end}/`))throw Error('Invalid range');if((await fs.stat(part.file)).size!==part.end-part.start+1)throw Error('Incomplete range');return;}catch(error){await fs.writeFile(part.file,Buffer.alloc(0));if(attempt===3)throw error;}
  }
 }));
 await fs.writeFile(`${dir}/${mode}.hdr`,Buffer.concat(await Promise.all(parts.map(p=>fs.readFile(p.file)))));await fs.writeFile(`${dir}/${mode}.json`,JSON.stringify({mode,id,url:entry.url,size}));console.log('Downloaded',mode,size);
}

