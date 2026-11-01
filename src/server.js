import os from 'node:os';
import {createProjectAPI} from './server/atlas-project-api.js';
import {rasterCORS} from './server/raster-origin.js';
import {proxyOpenRaster} from './server/open-raster.js';
import {createScenarioService} from './server/scenario-service.js';
import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveViewerGIS,readGISRequest} from './server/viewer-gis.js';
import {createRuntimeInfo} from './server/runtime-info.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.cjs':'text/javascript; charset=utf-8','.json':'application/json','.gltf':'model/gltf+json','.glb':'model/gltf-binary','.bin':'application/octet-stream','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.md':'text/plain; charset=utf-8','.txt':'text/plain; charset=utf-8','.xodr':'application/xml','.xosc':'application/xml'};
const json=(res,code,value)=>{res.writeHead(code,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(value));};
export function createAtlasServer({publicOrigin=process.env.PUBLIC_ORIGIN??'',dataDirectory=null}={}){
 if(publicOrigin){const u=new URL(publicOrigin);if(!['http:','https:'].includes(u.protocol)||u.origin!==publicOrigin)throw Error('PUBLIC_ORIGIN must be an HTTP(S) origin without a path or trailing slash');}
 const scenarios=createScenarioService({publicOrigin});
 const runtime=createRuntimeInfo({root});
 const projects=createProjectAPI(dataDirectory,scenarios,{publicOrigin});
 const server=createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname==='/api/open-raster'&&req.method==='GET')return await proxyOpenRaster(req,res,{publicOrigin});
   if(url.pathname==='/api/open-raster'&&req.method==='OPTIONS'){rasterCORS(req,res,{publicOrigin});res.writeHead(204,{'access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'Range','access-control-max-age':'600'});return res.end();}
   if(url.pathname==='/api/health'&&req.method==='GET')return json(res,200,{name:'OpenDRIVE Atlas',status:'ok',version:'1.0.0',runtime:await runtime(),capabilities:{parallelScenarioApi:true,projectVersions:projects.enabled,persistentTasks:projects.enabled,...scenarios.capacity()}});
   if(await projects.handle(req,res,url))return;
   if(url.pathname==='/api/scenario/capacity'&&req.method==='GET')return json(res,200,scenarios.capacity());
   if(url.pathname==='/api/scenario/map'&&req.method==='POST')return json(res,200,await scenarios.upload(req));
   if(url.pathname==='/api/scenario/compile'&&req.method==='POST')return json(res,200,await scenarios.compile(req,res));
   if(url.pathname==='/api/scenario/dependencies'&&req.method==='POST')return json(res,200,await scenarios.dependencies(req));
   if(url.pathname==='/api/viewer/gis'&&req.method==='POST')return json(res,200,await resolveViewerGIS(await readGISRequest(req,{publicOrigin})));
   if(!['GET','HEAD'].includes(req.method))return json(res,405,{error:'Method not allowed'});
   const pathname=decodeURIComponent(url.pathname);let base,target;
   if(pathname.startsWith('/domain/')){base=path.join(root,'src/domain');target=pathname.slice(8);if(!target.endsWith('.js'))return json(res,404,{error:'Not found'});}
   else if(pathname.startsWith('/vendor/')){base=path.join(root,'vendor');target=pathname.slice(8);if(target==='proj4.js')target='proj4.cjs';}
   else{base=path.join(root,'src/web');target=pathname==='/'?'viewer.html':pathname.slice(1);}
   const file=path.resolve(base,target),relative=path.relative(base,file);
   if(relative.startsWith('..')||path.isAbsolute(relative)||target.includes('\0'))return json(res,403,{error:'Forbidden'});
   const info=await stat(file);if(!info.isFile())return json(res,404,{error:'Not found'});
   res.writeHead(200,{'content-type':mime[path.extname(file)]??'application/octet-stream','content-length':info.size,'cache-control':pathname.startsWith('/assets/')?'public, max-age=3600':'no-cache'});
   if(req.method==='HEAD')return res.end();createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  }catch(error){if(res.headersSent)return res.destroy();json(res,error.code==='ENOENT'?404:error.statusCode??400,{error:error.code==='ENOENT'?'Not found':error.message});}
 });
 server.on('close',()=>{server.cleanup=projects.close().then(()=>scenarios.close()).catch(()=>{});});return server;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const host=process.env.HOST??'localhost',port=Number(process.env.PORT??3100);
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('PORT must be 1–65535');
 const server=createAtlasServer({dataDirectory:process.env.ATLAS_DATA_DIRECTORY??path.join(process.env.LOCALAPPDATA??os.homedir(),'OpenDRIVE-Atlas','data')}),servers=[server],local=host.toLowerCase()==='localhost';
 const listen=(target,address,ipv6Only=false)=>new Promise((resolve,reject)=>{const failed=error=>{target.off('listening',ready);reject(error);},ready=()=>{target.off('error',failed);resolve();};target.once('error',failed);target.once('listening',ready);target.listen({port,host:address,ipv6Only});});
 const close=async()=>{await Promise.all(servers.slice(1).map(target=>new Promise(resolve=>target.close(()=>resolve()))));await new Promise(resolve=>server.close(()=>resolve()));await server.cleanup;};
 try{
  await listen(server,local?'127.0.0.1':host);
  if(local){
   // Both loopback families share one handler and scenario-token store.
   const ipv6=createServer((req,res)=>server.emit('request',req,res));servers.push(ipv6);
   try{await listen(ipv6,'::1',true);}
   catch(error){if(!['EAFNOSUPPORT','EADDRNOTAVAIL'].includes(error.code))throw error;console.warn('IPv6 loopback is unavailable; localhost remains available through IPv4.');}
  }
  const displayHost=local?'localhost':host.includes(':')?`[${host}]`:host;
  console.log(`OpenDRIVE Atlas: http://${displayHost}:${port}/`);
  for(const target of servers)target.on('error',error=>{console.error(error.message);process.exitCode=1;});
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await close();process.exit(0);});
 }catch(error){console.error(error.message);process.exitCode=1;await close();}
}
