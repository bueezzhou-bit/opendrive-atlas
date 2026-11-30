import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {gunzipSync} from 'node:zlib';
import {decodeProjectValue} from '../src/domain/atlas-project-codec.js';
import {scenarioWeatherTimeline,sampleScenarioWeather} from '../src/domain/viewer-weather.js';
import {retainScenarioReplayInputs} from '../src/domain/scenario-replay-inputs.js';
const root='output/weather-library-audit-20261128',data='D:/OpenDRIVE-Atlas/data',inventory=JSON.parse(await readFile(root+'/inventory.json','utf8')),db=new DatabaseSync(data+'/atlas.sqlite',{readOnly:true}),decode=v=>decodeProjectValue(v,async r=>new Blob([await readFile(data+'/blobs/'+r.hash)])),results=[];
try{for(const item of inventory.rows.filter(r=>r.environmentEvents)){
 const encoded=JSON.parse(db.prepare("SELECT payload FROM library_records WHERE bucket='assets' AND id=?").get(item.id).payload),packet=await decode(encoded.packet),run=packet.format==='gzip'?JSON.parse(gunzipSync(new Uint8Array(await packet.blob.arrayBuffer()))):JSON.parse(packet.json),xml=await decode(encoded.entry.xml),timeline=scenarioWeatherTimeline(run),original=JSON.stringify(run.replayInputs),rebuilt=retainScenarioReplayInputs({...run,replayInputs:undefined},xml,encoded.entry.parameters??{}).replayInputs;
 assert.deepEqual(rebuilt.environmentInit,run.replayInputs.environmentInit);assert.deepEqual(rebuilt.environmentEvents,run.replayInputs.environmentEvents);const checks=[];
 for(const event of run.replayInputs.environmentEvents){assert(event.time>=0&&event.time<=run.duration);assert(run.executionEvidence.elements.some(e=>e.kind===7&&e.started&&e.completed&&Math.abs(e.time-event.time)<1e-8),'Weather event time must match a completed original action');const before=sampleScenarioWeather(timeline,Math.max(0,event.time-.001)),at=sampleScenarioWeather(timeline,event.time),again=sampleScenarioWeather(timeline,event.time);assert.deepEqual(at,again);assert.equal(at.source,'retained-executed-environment');checks.push({time:event.time,before:{period:before.values.period,visibility:before.values.visibility},at:{period:at.values.period,visibility:at.values.visibility},matchesCompletedNativeAction:true});}
 assert.equal(JSON.stringify(run.replayInputs),original);results.push({id:item.id,sourceAndRetainedInputsAgree:true,events:checks,runUnchanged:true});
}const report={passed:true,archives:results.length,events:results.reduce((n,r)=>n+r.events.length,0),results};await writeFile(root+'/event-verification.json',JSON.stringify(report,null,2));console.log(JSON.stringify({...report,results:undefined}));}finally{db.close();}
