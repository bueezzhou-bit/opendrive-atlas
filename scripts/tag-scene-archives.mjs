import {spawn} from 'node:child_process';
import {open} from 'node:fs/promises';
const jobs=[];for(let n=0;n<4;n++){const log=await open('output/scenario-tagging-20261124/shard-'+n+'.log','a');jobs.push(new Promise((resolve,reject)=>{const child=spawn(process.execPath,['scripts/tag-scene-archive-shard.mjs','--shard='+n],{windowsHide:true,stdio:['ignore',log.fd,log.fd]});child.on('error',reject);child.on('exit',async code=>{await log.close();code===0?resolve(n):reject(Error('Tag shard '+n+' exit '+code));});}));}await Promise.all(jobs);console.log('All tag shards complete');
