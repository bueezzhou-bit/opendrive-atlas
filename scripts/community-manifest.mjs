import fs from 'node:fs/promises';
import crypto from 'node:crypto';
const root='src/web/assets/lod/community';
const specs=[
 ['residential-block','Residential building lowpoly apartment block','output/residential-building.zip','https://opengameart.org/content/residential-building-lowpoly-apartment-block','Mixazzz','residential'],
 ['chinese-house','Old Chinese Roof House','output/asset-review/freepoly/chinese-house.blend','https://freepoly.org/library','Freepoly','traditional'],
 ['chinese-store','Chinese Wood Building Store','output/asset-review/freepoly/chinese-store.blend','https://freepoly.org/library','Freepoly','traditional'],
 ['chinese-restaurant','Old Chinese Restaurant','output/asset-review/freepoly/chinese-restaurant.blend','https://freepoly.org/library','Freepoly','traditional'],
 ['pavilion','Chinese four corner pavilion','output/chinese-pavilion.zip','https://vvaytoyek.itch.io/chinese-four-corner-pavilion-free','VVayToyek','park']
];
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const models=[];
for(const [id,title,original,source,author,environment] of specs){
 const originalBytes=await fs.readFile(original),lods=[];
 for(const level of ['near','mid','far']){
  const file=`${root}/${id}-${level}.glb`,bytes=await fs.readFile(file),json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  const triangles=json.meshes.reduce((n,m)=>n+m.primitives.reduce((sum,p)=>sum+json.accessors[p.indices??p.attributes.POSITION].count/3,0),0);
  lods.push({level,file,bytes:bytes.length,sha256:hash(bytes),triangles,materials:json.materials.length});
 }
 models.push({id,title,source,author,environment,license:['pavilion','residential-block'].includes(id)?'CC0, explicit asset-page declaration':'CC0, publisher library declaration; no separate per-file license found',original:{file:original,bytes:originalBytes.length,sha256:hash(originalBytes)},lods});
}
await fs.writeFile('src/web/assets/community/manifest.json',JSON.stringify({reviewed:'2026-10-05',models},null,2)+'\n');
