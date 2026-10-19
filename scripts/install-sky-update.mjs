import fs from 'node:fs/promises';
import crypto from 'node:crypto';
const root='src/web/assets/skies',old=JSON.parse(await fs.readFile(`${root}/manifest.json`,'utf8')),records=old.filter(x=>x.mode==='day');
for(const [mode,file] of Object.entries({dawn:'dawn-4k.hdr',sunset:'sunset-4k.hdr',night:'night-clouds-4k.hdr'})){
 const metadata=JSON.parse(await fs.readFile(`output/sky-update-v2/${mode}.json`,'utf8')),bytes=await fs.readFile(`output/sky-update-v2/${mode}.hdr`);
 if(bytes.length!==metadata.size||!bytes.subarray(0,256).toString().includes('#?RADIANCE'))throw Error(`Incomplete HDR: ${mode}`);
 await fs.writeFile(`${root}/${file}`,bytes);
 records.push({mode,file,source:`https://polyhaven.com/a/${metadata.id}`,url:metadata.url,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,license:'CC0-1.0',processing:mode==='night'?'Dusk cloud photography, cool dark grading in viewer shader; not original night capture':'Original photographic HDR; display exposure set in viewer shader'});
}
await fs.writeFile(`${root}/manifest.json`,JSON.stringify(records,null,2)+'\n');
