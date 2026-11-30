import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {buildRenderInventory} from './deployment-render-assets.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),inventory=await buildRenderInventory(root);
await writeFile(new URL('../src/web/assets/render-resources.manifest.json',import.meta.url),JSON.stringify(inventory,null,2)+'\n');console.log(JSON.stringify({resources:inventory.resources.length,bytes:inventory.resources.reduce((sum,row)=>sum+row.bytes,0)}));
