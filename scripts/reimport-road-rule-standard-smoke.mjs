import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createAtlasServer} from '../src/server.js';
import {scenarioExecutionPreflight,scenarioExecutionState} from '../src/domain/scenario-execution-evidence.js';
const root='D:/Atlas-runtime/road-rules-20261123';process.env.ATLAS_SCENARIO_TEMP_DIR=root+'/native/tmp';
const app=createAtlasServer({dataDirectory:null});await new Promise(r=>app.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.address().port;
const post=async(p,body)=>{const response=await fetch(base+p,{method:'POST',body}),v=await response.json();if(!response.ok)throw Error(v.error);return v;},results=[];
try{for(const suffix of ['001','013']){
 const id='RTC-2025007785-C-'+suffix+'-01',xml=await readFile(root+'/packages/'+id+'/scenario.xosc','utf8'),map=await readFile(root+'/packages/'+id+'/maps/edited.xodr'),original=JSON.parse(gunzipSync(await readFile(root+'/native/'+id+'.bin'))),{token}=await post('/api/scenario/map',map);
 const run=await post('/api/scenario/compile',JSON.stringify({xml,mapToken:token,catalogs:[],parameters:{},duration:Math.ceil(original.duration??original.frames.at(-1).time)+2,terminationPolicy:'stop-trigger'}));
 const execution=scenarioExecutionState(run,scenarioExecutionPreflight(xml,{catalogs:[],parameters:{}}));assert(run.ended&&execution.complete);
 const source=original.frames.map(f=>({time:f.time,s:f.states.find(s=>s.name==='Ego')})).filter(f=>f.s?.visible!==false&&f.s),target=run.frames.map(f=>({time:f.time,s:f.states.find(s=>s.name==='Ego')})).filter(f=>f.s?.visible!==false&&f.s);let max=0,cursor=0;
 for(const f of target){while(cursor+1<source.length&&source[cursor+1].time<f.time)cursor++;const a=source[cursor],b=source[Math.min(cursor+1,source.length-1)],t=b.time>a.time?Math.max(0,Math.min(1,(f.time-a.time)/(b.time-a.time))):0;max=Math.max(max,Math.hypot(...f.s.position.map((v,i)=>v-(a.s.position[i]+(b.s.position[i]-a.s.position[i])*t))));}
 assert(max<.02,'Package replay position error '+max);if(suffix==='013')assert(xml.includes('tailLights')&&xml.includes('revMinor="4"'));
 results.push({id,naturalEnd:run.ended,executionComplete:execution.complete,maxEgoPositionDifferenceM:max,configuredTailLightsRetained:suffix==='013',sutEvaluated:false});
}await writeFile(root+'/package-reimport.json',JSON.stringify({passed:true,results,scope:'Reference replay round trip; no real-world localization or DUT compliance claim'},null,2));console.log(JSON.stringify({passed:true,results}));
}finally{await new Promise(r=>app.close(r));await app.cleanup;}
