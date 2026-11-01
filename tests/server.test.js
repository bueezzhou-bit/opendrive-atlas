import test from 'node:test';
import assert from 'node:assert/strict';
import {createAtlasServer} from '../src/server.js';
test('standalone server serves app, workers, vendor and health without OpenX, and restricts GIS origins',async()=>{
 const server=createAtlasServer({publicOrigin:'https://atlas.example'});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base=`http://127.0.0.1:${server.address().port}`;
 try{
  assert.equal((await(await fetch(base+'/api/health')).json()).status,'ok');
  const html=await(await fetch(base)).text();assert.match(html,/atlas-brand" href="\/"/);assert.ok(!html.includes('class="atlas-edition"'));assert.ok(!html.includes('返回 OpenX'));
  for(const url of ['/viewer-worker.js','/domain/osm-import.js','/vendor/proj4.js','/vendor/three.module.js','/assets/lod/tree_small_02/tree_small_02_1k-far.glb'])assert.equal((await fetch(base+url,{method:'HEAD'})).status,200,url);
  assert.equal((await fetch(base+'/templates/source-c225716.svg')).headers.get('content-type'),'image/svg+xml');
  assert.equal((await fetch(base+'/domain/..%2Fserver.js')).status,403);
  const body=JSON.stringify({});
  assert.equal((await fetch(base+'/api/viewer/gis',{method:'POST',headers:{Origin:'https://untrusted.example'},body})).status,403);
  assert.equal((await fetch(base+'/api/viewer/gis',{method:'POST',headers:{Origin:'https://atlas.example'},body})).status,400);
  assert.equal((await fetch(base+'/api/projects')).status,404);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
