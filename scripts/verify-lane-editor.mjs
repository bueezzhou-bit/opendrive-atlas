import {pathToFileURL} from 'node:url';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {parseXml,children,child} from '../src/domain/xml-lite.js';
const {chromium}=await import(pathToFileURL(process.env.CODEX_PLAYWRIGHT_PATH));
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const road=(id,x,count,links)=>`<road id="${id}" name="Road ${id}" length="30" junction="-1"><link>${links}</link><planView><geometry s="0" x="${x}" y="0" hdg="0" length="30"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right>${Array.from({length:count},(_,i)=>`<lane id="-${i+1}" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane>`).join('')}</right></laneSection></lanes></road>`;
const xml='<OpenDRIVE>'+road('a',0,2,'')+road('b',60,2,'')+'</OpenDRIVE>';
try{
 const page=await browser.newPage({viewport:{width:1400,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:3100/');await page.locator('#file').setInputFiles({name:'lanes.xodr',mimeType:'application/xml',buffer:Buffer.from(xml)});await page.waitForFunction(()=>document.querySelector('#roadcount').textContent==='2');
 await page.locator('#openRoadEditor').click();await page.locator('#editorMode').selectOption('junction');
 await page.locator('#draftRoadPicker').selectOption('a');await page.locator('#setFrom').click();await page.locator('#draftRoadPicker').selectOption('b');await page.locator('#setTo').click();
 await page.locator('#junctionId').fill('manual_J');await page.locator('#loadLaneOptions').click();await page.waitForSelector('#laneRows select');await page.locator('#laneRows [data-side=to]').selectOption('-2');await page.locator('#saveLaneRows').click();
 await page.waitForFunction(()=>document.querySelector('#connectStatus').textContent.includes('草稿预览已同步'));await page.locator('#laneEditor').scrollIntoViewIfNeeded();await page.screenshot({path:'output/lane-editor.png'});
 await page.locator('#applyDraft').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('地图已更新'));
 const pending=page.waitForEvent('download');await page.locator('#exportMap').click();await (await pending).saveAs('output/lane-editor.xodr');
 const root=parseXml(await readFile('output/lane-editor.xodr','utf8'));assert.equal(children(child(root,'junction'),'connection').length,1);assert.match(await readFile('output/lane-editor.xodr','utf8'),/successor id="-2"/);assert.deepEqual(errors,[]);console.log('PASS explicit lane editor preview, apply and export');
}finally{await browser.close();}
