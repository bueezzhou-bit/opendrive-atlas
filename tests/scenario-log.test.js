import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {scenarioLogDiagnostics} from '../src/server/scenario-log.js';
import {createAtlasServer} from '../src/server.js';
import {inspectScenario} from '../src/domain/scenario-import.js';

const fallback='Unsupported object type: text - interpret as NONE';
test('only exact map signalReference compatibility messages are nonfatal, never signal actions or malformed lookalikes',()=>{
 const known='[] [error] INFO: signal element "signalReference" not supported yet',fatal=[known+'; invalid lane','[] [error] INFO: signal element "signal" not supported yet','[] [error] TrafficSignalAction not supported yet'];
 const result=scenarioLogDiagnostics([known,...fatal].join('\n'));assert.deepEqual(result.errors,fatal);assert.equal(result.diagnostics.length,1);assert.match(result.diagnostics[0],/跨道路适用关系/);
});
test('only the exact native text-object fallback is a retained compatibility diagnostic',()=>{
 const log=`[] [error] ${fallback}\r\n[0.010] [warn] ${fallback}\n[] [warn] 3D model car.osgb not located\n[] [warn] parameter deprecated`;
 const result=scenarioLogDiagnostics(log);assert.deepEqual(result.errors,[]);assert.equal(result.diagnostics.length,2);assert.match(result.diagnostics[0],/2 条文字对象兼容提示/);assert.match(result.diagnostics[0],/原地图不修改/);assert.match(result.diagnostics[1],/parameter deprecated/);
});

test('real errors, unsupported actions and lookalike fallbacks still block execution',()=>{
 const fatal=['[] [warn] ParameterAction ModifyAction not supported yet','[] [error] No matching road with ID 9','[] [error] MiscObject category other not supported yet',`[] [error] ${fallback}; invalid lane`,`[] [error] ${fallback} [error] Broken action`,'[] [error] Unsupported object type: truck - interpret as NONE','[] [error] Unsupported object type: cone - interpret as NONE','[] [error] Unsupported object type: guide-post-extra - interpret as NONE','[] [error] Unsupported object type: rail-pole - interpret as NONE; invalid lane',`[unexpected] [error] ${fallback}`];
 const result=scenarioLogDiagnostics([`[] [error] ${fallback}`,...fatal].join('\n'));assert.deepEqual(result.errors,fatal);assert.equal(result.diagnostics.length,1);
});

test('only the known rail-pole and guide-post map fallbacks join the static decoration diagnostic',()=>{
 const result=scenarioLogDiagnostics('[] [error] Unsupported object type: rail-pole - interpret as NONE\n[0.010] [error] Unsupported object type: guide-post - interpret as NONE\n[] [error] Unsupported object type: guide-post - interpret as NONE\n[] [warn] parameter deprecated');assert.deepEqual(result.errors,[]);assert.equal(result.diagnostics.length,2);assert.match(result.diagnostics[0],/3 条静态装饰对象兼容提示/);assert.match(result.diagnostics[0],/rail-pole × 1、guide-post × 2/);assert.match(result.diagnostics[0],/原地图不修改/);assert.match(result.diagnostics[1],/parameter deprecated/);
});

test('native text-map execution preserves participant motion while unsupported parameter actions remain rejected',{skip:process.platform!=='win32',timeout:120000},async()=>{
 const asset=name=>readFile(new URL('../src/web/assets/scenarios/cut-in/'+name,import.meta.url),'utf8'),original=await asset('map.xodr'),xml=await asset('scene.xosc'),catalogs=[await asset('VehicleCatalog.xosc')];
 const object='<object id="900" name="Pavement label" type="text" s="80" t="-3" zOffset="0" hdg="0" pitch="0" roll="0" length="2" width="1" height="0" orientation="+"/>',withText=original.replace('<objects>','<objects>'+object);assert.notEqual(withText,original);
 const server=createAtlasServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const post=async(path,body)=>{const response=await fetch(base+path,{method:'POST',body:typeof body==='string'?body:JSON.stringify(body)});return {status:response.status,data:await response.json()};};
 try{
  const plainMap=(await post('/api/scenario/map',original)).data,baseRun=await post('/api/scenario/compile',{mapToken:plainMap.token,xml,catalogs,duration:1});assert.equal(baseRun.status,200,JSON.stringify(baseRun.data));
  const textMap=(await post('/api/scenario/map',withText)).data,textRun=await post('/api/scenario/compile',{mapToken:textMap.token,xml,catalogs,duration:1});assert.equal(textRun.status,200,JSON.stringify(textRun.data));assert.deepEqual(textRun.data.entities,baseRun.data.entities);assert.deepEqual(textRun.data.frames,baseRun.data.frames);assert(textRun.data.diagnostics.some(d=>/文字对象兼容提示/.test(d)));assert.equal(await asset('map.xodr'),original);
  const signal='<signal id="900" s="80" t="-3" dynamic="yes" orientation="+" country="CN" type="1000001" subtype="-1" zOffset="5" width="1" height="1"/>',referenced=withText.replace('<signals>','<signals>'+signal+'<signalReference id="900" s="80" t="-3" orientation="+"/>'),refMap=(await post('/api/scenario/map',referenced)).data,refRun=await post('/api/scenario/compile',{mapToken:refMap.token,xml,catalogs,duration:1});assert.equal(refRun.status,200,JSON.stringify(refRun.data));assert.deepEqual(refRun.data.frames,textRun.data.frames);assert(refRun.data.diagnostics.some(d=>/signalReference/.test(d)));
  const invalidMark=original.replace(/(<roadMark\s+sOffset=")[^"]+/, (_match,prefix)=>prefix+'99999');assert.notEqual(invalidMark,original);
  const markMap=(await post('/api/scenario/map',invalidMark)).data;
  const input={mapToken:markMap.token,xml,catalogs,duration:1};
  const strict=await post('/api/scenario/compile',input);assert.equal(strict.status,400,JSON.stringify(strict.data).slice(0,500));assert.match(strict.data.error,/Roadmark sOffset.*ignoring roadmark/);
  const markPreview=await post('/api/scenario/compile',{...input,previewOnly:true});assert.equal(markPreview.status,200,JSON.stringify(markPreview.data).slice(0,500));assert.deepEqual(markPreview.data.frames,baseRun.data.frames);assert.match(markPreview.data.previewWarnings[0],/超出道路长度/);
  const parameter=inspectScenario(xml).parameters.find(p=>['double','int'].includes(p.parameterType));assert(parameter);const action=`<GlobalAction><ParameterAction parameterRef="${parameter.name}"><ModifyAction><Rule><AddValue value="1"/></Rule></ModifyAction></ParameterAction></GlobalAction>`,unsupported=xml.replace('<Actions>','<Actions>'+action),rejected=await post('/api/scenario/compile',{mapToken:textMap.token,xml:unsupported,catalogs,duration:1});assert.equal(rejected.status,400);assert.match(rejected.data.error,/ModifyAction.*not supported/);assert(!rejected.data.error.includes(fallback),'the true failure must not be hidden behind the compatible object');
 }finally{await new Promise(r=>server.close(r));await server.cleanup;}
});

test('only exact ignored road marks are demoted, and only for preview',()=>{
 const mark='[] [error] Roadmark sOffset 49.39 beyond road length 35.23, ignoring roadmark';
 const errors=[mark+'; invalid lane','[] [error] Roadmark sOffset 49.39 beyond road length 35.23','[] [error] Geometry length is invalid'];
 assert.deepEqual(scenarioLogDiagnostics(mark).errors,[mark]);
 const preview=scenarioLogDiagnostics([mark,mark,...errors].join('\n'),{previewOnly:true});
 assert.deepEqual(preview.errors,errors);assert.match(preview.previewWarnings[0],/2 条.*49.39.*35.23/);
});
