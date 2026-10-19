import test from 'node:test';
import assert from 'node:assert/strict';
import {createAtlasServer} from '../src/server.js';
import {assertScenarioOrigin} from '../src/server/scenario-origin.js';

const request=(origin,host='127.0.0.1:3100',encrypted=false,extra={})=>({headers:{...(origin===undefined?{}:{origin}),host,...extra},socket:{encrypted}});
const denied=fn=>assert.throws(fn,error=>error.statusCode===403&&/页面地址与服务地址不匹配/.test(error.message));

test('scenario origins normalize host case and default ports but keep protocol and effective port boundaries',()=>{
 for(const origin of ['http://LOCALHOST:3100','http://127.0.0.1:3100','http://[::1]:3100'])assert.doesNotThrow(()=>assertScenarioOrigin(request(origin)));
 for(const [origin,host,encrypted]of [['http://LOCALHOST:80','127.0.0.1',false],['https://localhost:443','[::1]',true],['http://EXAMPLE.test:80','example.test',false],['https://example.test','EXAMPLE.TEST:443',true]])assert.doesNotThrow(()=>assertScenarioOrigin(request(origin,host,encrypted)));
 for(const origin of ['http://localhost:3101','http://127.0.0.1:80','https://localhost:3100','https://127.0.0.1:3100','http://127.0.0.2:3100','http://foreign.example:3100'])denied(()=>assertScenarioOrigin(request(origin)));
 assert.doesNotThrow(()=>assertScenarioOrigin(request(undefined)),'Existing non-browser CLI access is preserved');
});

test('scenario origins reject opaque, malformed and non-origin values without trusting forwarded hosts',()=>{
 for(const origin of ['null','','not an origin','file://localhost','data:text/html,test','http://localhost:3100/','http://localhost:3100/path','http://localhost:3100?x=1','http://localhost:3100#fragment','http://user:password@localhost:3100','http://@localhost:3100','http://localhost:','http://localhost:3100\\','http://localhost:3100 http://foreign.test','http://local\nhost:3100'])denied(()=>assertScenarioOrigin(request(origin)));
 for(const host of ['user@localhost:3100','localhost:3100/path','localhost:3100?x=1','malformed:port'])denied(()=>assertScenarioOrigin(request('http://localhost:3100',host)));
 denied(()=>assertScenarioOrigin({headers:{origin:'http://undefined'},socket:{encrypted:false}}));
 denied(()=>assertScenarioOrigin(request('https://foreign.example','127.0.0.1:3100',false,{'x-forwarded-host':'foreign.example','x-forwarded-proto':'https'})));
 const options={publicOrigin:'https://atlas.example'};
 assert.doesNotThrow(()=>assertScenarioOrigin(request('https://ATLAS.example:443','internal.test:3100'),options));
 for(const origin of ['https://atlas.example:444','http://atlas.example','https://atlas.example.evil.test','https://atlas.example/'])denied(()=>assertScenarioOrigin(request(origin,'internal.test:3100'),options));
});

test('all dynamic scenario endpoints accept same-port loopback aliases and enforce origin failures on a real server',async()=>{
 const server=createAtlasServer({publicOrigin:'https://atlas.example'});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=server.address().port,base=`http://127.0.0.1:${port}`,paths=['/api/scenario/map','/api/scenario/compile','/api/scenario/dependencies'];
 const post=(pathname,origin,extra={})=>fetch(base+pathname,{method:'POST',headers:{...(origin===undefined?{}:{Origin:origin}),...extra},body:pathname.endsWith('/map')?'<OpenDRIVE><header revMajor="1" revMinor="6"/></OpenDRIVE>':pathname.endsWith('/compile')?'{}':'{'});
 try{
  for(const origin of [`http://localhost:${port}`,`http://127.0.0.1:${port}`,`http://[::1]:${port}`,undefined])for(const pathname of paths){const response=await post(pathname,origin);assert.equal(response.status,pathname.endsWith('/map')?200:400,`${pathname} accepts ${origin??'CLI without Origin'}`);assert.equal(response.headers.has('access-control-allow-origin'),false,'No permissive CORS policy is introduced');await response.text();}
  for(const origin of ['https://foreign.example','null','not-an-origin',`http://localhost:${port===65535?port-1:port+1}`,`https://localhost:${port}`,`http://localhost:${port}/path`])for(const pathname of paths){const response=await post(pathname,origin);assert.equal(response.status,403,`${pathname} rejects ${origin}`);assert.match((await response.json()).error,/页面地址与服务地址不匹配/);}
  for(const pathname of paths){const response=await post(pathname,'https://atlas.example',{Host:`internal.test:${port}`});assert.equal(response.status,pathname.endsWith('/map')?200:400,`${pathname} accepts only the configured proxy origin`);await response.text();}
  for(const pathname of paths){const response=await post(pathname,'https://forged.example',{'X-Forwarded-Host':'forged.example','X-Forwarded-Proto':'https'});assert.equal(response.status,403);await response.text();}
 }finally{await new Promise(resolve=>server.close(resolve));await server.cleanup;}
});
