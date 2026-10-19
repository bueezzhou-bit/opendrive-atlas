import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile(new URL('../src/web/viewer-raster-worker.js',import.meta.url),'utf8');
test('public raster range reader clips EOF, bounds requests and retries failed chunks',async()=>{
 const bytes=Uint8Array.from({length:1300000},(_,i)=>i%251),requests=[],attempts=new Map();let active=0,peak=0;
 const scope={Headers,Response,AbortSignal,importScripts(){},postMessage(){},fetch:async(_url,options)=>{const range=new Headers(options.headers).get('Range'),[,a,b]=/^bytes=(\d+)-(\d+)$/.exec(range),start=Number(a),end=Math.min(Number(b),bytes.length-1);requests.push([start,Number(b)]);assert.ok(Number(b)-start+1<=128*1024);const count=attempts.get(start)??0;attempts.set(start,count+1);if(start===524288&&count===0)throw Error('temporary interruption');active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,2));active--;return new Response(bytes.slice(start,end+1),{status:206,headers:{'content-range':`bytes ${start}-${end}/${bytes.length}`}});}};scope.self=scope;vm.runInNewContext(source,scope);const result=await scope.fetch('/api/open-raster?url=test',{headers:{Range:'bytes=0-1500000'}});assert.deepEqual(new Uint8Array(await result.arrayBuffer()),bytes);assert.equal(attempts.get(524288),2);assert.ok(peak<=3);assert.equal(result.headers.get('content-range'),'bytes 0-1299999/1300000');
});
test('public raster exhausted retries report failure instead of an empty layer',async()=>{
 let calls=0;const scope={Headers,Response,AbortSignal,importScripts(){},GeoTIFF:{fromUrl:async()=>{try{await scope.fetch('/api/open-raster?url=test',{headers:{Range:'bytes=0-200'}});}catch{}throw Error('Request failed');}},postMessage(message){scope.lastMessage=message;},fetch:async()=>{calls++;throw Error('offline');}};scope.self=scope;vm.runInNewContext(source,scope);await assert.rejects(scope.fetch('/api/open-raster?url=test',{headers:{Range:'bytes=0-200'}}),/offline/);assert.equal(calls,3);await scope.onmessage({data:{url:'/api/open-raster?url=test'}});assert.match(scope.lastMessage.error,/字节 0–200.*offline/);assert.doesNotMatch(scope.lastMessage.error,/Request failed/);
});
