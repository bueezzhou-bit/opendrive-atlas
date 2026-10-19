import fs from 'node:fs/promises';
import crypto from 'node:crypto';
const dir='src/web/assets/scenario-actors';await fs.mkdir(dir,{recursive:true});
const models=[['suv','sage-five-door-crossover-suv-1db314ad','Sage five-door crossover SUV'],['truck','7-5-t-class-box-truck-with-roll-up-door-12baea66','7.5 t box truck'],['bus','12-m-low-floor-city-bus-8e3c7229','12 m city bus'],['bicycle','city-bicycle-58a2a324','City bicycle'],['motorcycle','sport-motorcycle-e21e8303','Sport motorcycle'],['pedestrian','relaxed-walk-jordan-3d-person-animated-7ab9479d','Jordan animated walk']];
const manifest=[];
for(const [kind,slug,name] of models){const source=`https://www.innerscene.com/tools/library/3d-parts/${slug}`,url=`https://www.innerscene.com/api/library/${slug}/download`;let data;
 for(let attempt=0;attempt<4;attempt++){try{const response=await fetch(url);if(!response.ok)throw Error(`${response.status}`);data=Buffer.from(await response.arrayBuffer());if(data.subarray(0,4).toString()!=='glTF')throw Error('Download is not GLB');break;}catch(error){if(attempt===3)throw Error(`${kind}: ${error.message}`);}}
 await fs.writeFile(`${dir}/${kind}-source.glb`,data);manifest.push({kind,name,source,download:url,file:`${kind}-source.glb`,license:'CC0-1.0',author:kind==='pedestrian'?'Innerscene / MakeHuman CC0':'Innerscene',bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')});console.log(kind,data.length);
}
await fs.writeFile(`${dir}/manifest.json`,JSON.stringify({retrieved:'2026-10-14',models},null,2));await fs.writeFile(`${dir}/sources.json`,JSON.stringify(manifest,null,2));
