import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {inflateRawSync} from 'node:zlib';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {decodeProjectValue} from '../src/domain/atlas-project-codec.js';
import {buildGeneralizationPackage} from '../src/domain/scenario-generalization-package.js';
import {createGeneralizationRunCache} from '../src/domain/scenario-run-cache.js';
import {parseXml,descendants} from '../src/domain/xml-lite.js';
import {createAtlasServer} from '../src/server.js';

// Read-only archive checks and an isolated native server never publish results.
const root=process.argv[2]??'D:/Atlas-runtime/functional-fill-20261118',output=path.join(root,'package-verification'),uiZip=process.argv.find(a=>a.startsWith('--ui-zip='))?.slice(9),reportName=uiZip?'ui-summary.json':'summary.json';
await mkdir(output,{recursive:true});process.env.ATLAS_SCENARIO_TEMP_DIR=path.join(output,'native');
const db=new DatabaseSync('D:/OpenDRIVE-Atlas/data/atlas.sqlite',{readOnly:true}),hash=b=>createHash('sha256').update(b).digest('hex');
const decode=v=>decodeProjectValue(v,async ref=>{const b=await readFile('D:/OpenDRIVE-Atlas/data/blobs/'+ref.hash);assert.equal(hash(b),ref.hash);return new Blob([b]);});
const get=async(bucket,id)=>decode(JSON.parse(db.prepare('SELECT payload FROM library_records WHERE bucket=? AND id=?').get(bucket,id).payload));
const audit=JSON.parse(await readFile(path.join(root,'archive-verification.json'),'utf8'));
const cases=(uiZip?['danger']:['nominal','danger','edge']).map(kind=>Object.entries(audit.rows).find(([,v])=>v.caseId==='IX-001'&&v.kind===kind)?.[0]);
assert(cases.every(Boolean),'Qualified IX-001 classes must exist');
function unpack(buffer){const files=new Map();let at=0;while(buffer.readUInt32LE(at)===0x04034b50){const method=buffer.readUInt16LE(at+8),crc=buffer.readUInt32LE(at+14),size=buffer.readUInt32LE(at+18),length=buffer.readUInt32LE(at+22),names=buffer.readUInt16LE(at+26),extra=buffer.readUInt16LE(at+28),name=buffer.subarray(at+30,at+30+names).toString(),start=at+30+names+extra,data=buffer.subarray(start,start+size),raw=method===8?inflateRawSync(data):data;assert([0,8].includes(method));assert.equal(raw.length,length);let actual=0xffffffff;for(const byte of raw){actual^=byte;for(let bit=0;bit<8;bit++)actual=actual&1?0xedb88320^(actual>>>1):actual>>>1;}assert.equal((actual^0xffffffff)>>>0,crc);files.set(name,raw.toString());at=start+size;}assert.equal(buffer.readUInt32LE(at),0x02014b50);assert.equal(buffer.readUInt32LE(buffer.length-22),0x06054b50);assert.equal(buffer.readUInt16LE(buffer.length-12),files.size);return files;}
const app=createAtlasServer({dataDirectory:null});await new Promise(r=>app.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.address().port;
const post=async(p,body)=>{const r=await fetch(base+p,{method:'POST',body});const v=await r.json();if(!r.ok)throw Error(v.error??r.status);return v;};
const report={startedAt:new Date().toISOString(),scope:'Native timed-replay package round trip; not ADS closed-loop or cross-simulator certification',rows:[]};
try{for(const id of cases){const row={id};try{
 const record=await get('assets',id),ctx=await get('contexts',record.contextId),cache=createGeneralizationRunCache();assert(cache.putPrepared(id,record.packet).ok);const original=await cache.getAsync(id);row.kind=record.kind;
 const filename=uiZip??path.join(output,record.kind+'.zip');if(!uiZip){const blob=await buildGeneralizationPackage({entries:[record.entry],sourceMap:ctx.sourceMap,targetMap:ctx.targetMap,catalogs:ctx.catalogs,summary:{qualifiedOnly:true}});await writeFile(filename,Buffer.from(await blob.arrayBuffer()));}const bytes=await readFile(filename),files=unpack(bytes),entry=uiZip?{sourceFile:'scenario.xosc',adaptedFile:'scenario.xosc',kind:record.kind}:JSON.parse(files.get('results.json')).entries[0];if(!uiZip)assert.equal(entry.inclusion,'automatic-qualified');assert.equal(entry.kind,record.kind);
 for(const key of ['sourceFile','adaptedFile']){const name=entry[key];assert(files.has(name));const xml=parseXml(files.get(name));for(const ref of descendants(xml,'LogicFile'))assert(files.has(path.posix.normalize(path.posix.join(path.posix.dirname(name),ref.attributes.filepath))));}
 const xml=files.get(entry.adaptedFile),map=files.get(uiZip?'maps/source.xodr':'maps/edited.xodr'),catalogs=[...files].filter(([n])=>n.startsWith('catalogs/')).map(([,v])=>v);
 const expected=parseXml(await ctx.targetMap.text()),actual=parseXml(map);assert.deepEqual(actual,expected,'Packaged target map changed XML semantics');
 const token=(await post('/api/scenario/map',map)).token,run=await post('/api/scenario/compile',JSON.stringify({xml,mapToken:token,catalogs,duration:Math.ceil(original.duration+2),terminationPolicy:'stop-trigger'}));assert(run.ended,'Reimport did not end naturally');
 let maxPositionError=0,compared=0,cursor=0;for(const f of original.frames){while(cursor+1<run.frames.length&&run.frames[cursor+1].time<f.time-1e-7)cursor++;const a=run.frames[cursor],b=run.frames[Math.min(cursor+1,run.frames.length-1)];if(f.time<a.time-1e-6||f.time>b.time+1e-6)continue;const t=b.time>a.time?(f.time-a.time)/(b.time-a.time):0;for(const s of f.states.filter(s=>s.visible)){const sa=a.states.find(x=>x.name===s.name),sb=b.states.find(x=>x.name===s.name);if(!sa?.visible||!sb?.visible)continue;const delta=Math.hypot(...s.position.map((v,i)=>v-(sa.position[i]+(sb.position[i]-sa.position[i])*t)));maxPositionError=Math.max(maxPositionError,delta);compared++;}}
 assert(compared>original.frames.length*.9,'Insufficient shared visible samples');assert(maxPositionError<=.001,'Timed replay exceeded 1 mm engineering round-trip tolerance');Object.assign(row,{passed:true,zipSha256:hash(bytes),files:files.size,naturalEnd:run.ended,comparedPositions:compared,maxPositionErrorM:maxPositionError,mapSemanticEquality:true,package:filename});cache.clear();
 }catch(error){row.passed=false;row.error=error.stack;}report.rows.push(row);await writeFile(path.join(output,reportName),JSON.stringify(report,null,2));console.log(JSON.stringify(row));}
 report.finishedAt=new Date().toISOString();report.passed=report.rows.every(r=>r.passed);await writeFile(path.join(output,reportName),JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;
}finally{db.close();await new Promise(r=>app.close(r));await app.cleanup;}
