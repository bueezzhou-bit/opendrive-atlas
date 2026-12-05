import {mkdir,writeFile} from 'node:fs/promises';
import {createAtlasServer} from '../src/server.js';
const {chromium}=await import(process.env.ATLAS_PLAYWRIGHT_MODULE??'playwright');
const label=process.argv[2]??'current';
if(!/^[a-z0-9-]{1,40}$/i.test(label))throw Error('Use an alphanumeric benchmark label');
await mkdir('output',{recursive:true});
const app=createAtlasServer();
await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.ATLAS_BROWSER_EXECUTABLE,headless:true,
  args:['--enable-unsafe-swiftshader','--enable-precise-memory-info']});
 const base='http://127.0.0.1:'+app.address().port,page=await browser.newPage({viewport:{width:1280,height:820}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const library=[];
 for(let i=0;i<3;i++){
  await page.goto(base+'/scenario-library.html');
  await page.locator('#cards article').first().waitFor({timeout:30000});
  const first=await page.evaluate(()=>performance.now());
  await page.locator('#cards canvas[data-ready=true]').first().waitFor();
  library.push(await page.evaluate(first=>({cardsMs:first,thumbnailMs:performance.now(),heap:performance.memory?.usedJSHeapSize,
   templates:document.querySelector('#total').textContent}),first));
 }
 const previews=await page.evaluate(async()=>{
  const {renderLibraryPreview}=await import('/scenario-library-preview.js');
  const {sampleScenario}=await import('/domain/scenario-adapt.js');
  const actors=Array.from({length:30},(_,i)=>({name:'Actor-'+i,dimensions:{length:4.5,width:1.8}}));
  const frames=Array.from({length:6001},(_,i)=>({time:i*.05,states:actors.map((actor,j)=>({name:actor.name,position:[i*.06+j*5,0,j%3*3.5],heading:0,speed:1.2,steer:0,wheel:0,visible:true}))}));
  const run={frames,entities:actors,ego:actors[0].name,duration:300},data={run,preview:{shapes:[],points:[]}};
  const details=[];
  for(let i=0;i<4;i++){
   const c=document.createElement('canvas');c.style.cssText='width:680px;height:240px';document.body.append(c);
   const t=performance.now();renderLibraryPreview(c,data,250);const first=performance.now()-t;
   const start=performance.now();for(let j=0;j<50;j++)renderLibraryPreview(c,data,(j*19)%300);
   details.push({firstMs:first,redraw50Ms:performance.now()-start});c.remove();
  }
  let checksum=0;const t=performance.now();for(let i=0;i<6000;i++) checksum+=sampleScenario(run,(i*19.13)%300)[0].position[0];
  return {details,sample6000Ms:performance.now()-t,checksum,heap:performance.memory?.usedJSHeapSize};
 });
 await page.goto(base+'/');
 const fixture=await page.evaluate(()=>{
  const lanes='<lanes><laneSection s="0"><center><lane id="0" type="none"><roadMark sOffset="0" type="broken" width=".12" color="yellow"/></lane></center>'+['left','right'].map((side,i)=>'<'+side+'>'+Array.from({length:3},(_,j)=>'<lane id="'+((j+1)*(i?-1:1))+'" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/><roadMark sOffset="0" type="broken" width=".15" color="white"/></lane>').join('')+'</'+side+'>').join('')+'</laneSection></lanes>';
  return '<OpenDRIVE><header revMajor="1" revMinor="4"/>'+Array.from({length:720},(_,i)=>'<road id="'+i+'" name="Grid '+i+'" length="250" junction="-1"><planView><geometry x="'+(i%24*260)+'" y="'+(Math.floor(i/24)*35)+'" s="0" hdg="0" length="250"><line/></geometry></planView>'+lanes+'</road>').join('')+'</OpenDRIVE>';
 });
 const map=[];
 for(let i=0;i<3;i++){
  if(i)await page.goto(base+'/');
  const result=await page.evaluate(async text=>{
   const input=document.querySelector('#file'),counter=document.querySelector('#roadcount'),status=document.querySelector('#status'),start=performance.now();
   let first,peakHeap=performance.memory?.usedJSHeapSize??0;
   return new Promise((resolve,reject)=>{
    const ticker=setInterval(()=>{peakHeap=Math.max(peakHeap,performance.memory?.usedJSHeapSize??0);},50);
    const observer=new MutationObserver(()=>{
     if(first===undefined&&/^\d+$/.test(counter.textContent)&&Number(counter.textContent)>0)first=performance.now()-start;
     if(status.textContent.includes('载入完成')){observer.disconnect();clearInterval(ticker);const heap=performance.memory?.usedJSHeapSize;resolve({firstMs:first,readyMs:performance.now()-start,heap,peakSampledHeap:Math.max(peakHeap,heap??0)||null,roads:counter.textContent});}
     if(status.textContent.includes('读取失败')){observer.disconnect();clearInterval(ticker);reject(Error(status.textContent));}
    });
    observer.observe(counter,{subtree:true,childList:true,characterData:true});observer.observe(status,{subtree:true,childList:true,characterData:true});
    const event=new DataTransfer();event.items.add(new File([text],'perf-grid.xodr'));input.files=event.files;input.dispatchEvent(new Event('change'));
   });
  },fixture);map.push(result);
 }
 const result={library,previews,map,errors};await writeFile('output/viewer-performance-'+label+'.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await browser?.close();app.closeAllConnections();await new Promise(r=>app.close(r));await app.cleanup;}
