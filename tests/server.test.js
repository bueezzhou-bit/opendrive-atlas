import test from 'node:test';
import assert from 'node:assert/strict';
import {createAtlasServer} from '../src/server.js';
import {request} from 'node:http';
test('standalone server serves app, workers, vendor and health without OpenX, and restricts GIS origins',async()=>{
 const server=createAtlasServer({publicOrigin:'https://atlas.example'});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base=`http://127.0.0.1:${server.address().port}`;
 try{
  assert.equal((await(await fetch(base+'/api/health')).json()).status,'ok');
  const html=await(await fetch(base)).text();assert.match(html,/atlas-brand" href="\/"/);assert.ok(!html.includes('class="atlas-edition"'));assert.ok(!html.includes('返回 OpenX'));
  for(const url of ['/viewer-worker.js','/domain/osm-import.js','/vendor/proj4.js','/vendor/three.module.js','/assets/lod/tree_small_02/tree_small_02_1k-far.glb'])assert.equal((await fetch(base+url,{method:'HEAD'})).status,200,url);
  const index=base+'/assets/scenario-library/index.json',cached=await fetch(index,{method:'HEAD'});
  const etag=cached.headers.get('etag');
  assert(etag);
  assert.equal((await fetch(index,{headers:{'If-None-Match':etag}})).status,304);
  assert.equal((await fetch(index,{method:'HEAD',headers:{'If-None-Match':'"different"'}})).status,200);
  assert.equal((await fetch(base+'/templates/source-c225716.svg')).headers.get('content-type'),'image/svg+xml');
  assert.equal((await fetch(base+'/domain/..%2Fserver.js')).status,403);
  const body=JSON.stringify({});
  assert.equal((await fetch(base+'/api/viewer/gis',{method:'POST',headers:{Origin:'https://untrusted.example'},body})).status,403);
  assert.equal((await fetch(base+'/api/viewer/gis',{method:'POST',headers:{Origin:'https://atlas.example'},body})).status,400);
  assert.equal((await fetch(base+'/api/projects')).status,404);
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test('unknown Host cannot bypass local API protection by matching its own Origin',async()=>{
 const server=createAtlasServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 try{
  for(const origin of [undefined,'http://rebound.example'])for(const pathname of ['/','/api/health','/api/scenario/map']){
   const response=await new Promise((resolve,reject)=>{const req=request(base+pathname,{method:pathname.endsWith('/map')?'POST':'GET',headers:{Host:'rebound.example',...(origin?{Origin:origin}:{})}},res=>{let body='';res.setEncoding('utf8');res.on('data',text=>body+=text);res.on('end',()=>resolve({status:res.statusCode,body}));});req.on('error',reject);req.end(pathname.endsWith('/map')?'<OpenDRIVE><header/></OpenDRIVE>':undefined);});assert.equal(response.status,403);assert.match(JSON.parse(response.body).error,/Host 不受信任/);
  }
  assert.equal((await fetch(base+'/api/health')).status,200);
 }finally{await new Promise(resolve=>server.close(resolve));await server.cleanup;}
});
