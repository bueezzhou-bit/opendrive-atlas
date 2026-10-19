import {pathToFileURL} from 'node:url';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {parseXml,children,child} from '../src/domain/xml-lite.js';
const {chromium}=await import(pathToFileURL(process.env.CODEX_PLAYWRIGHT_PATH));
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const road=(id,x,count,links)=>`<road id="${id}" name="Road ${id}" length="30" junction="-1"><link>${links}</link><planView><geometry s="0" x="${x}" y="0" hdg="0" length="30"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right>${Array.from({length:count},(_,i)=>`<lane id="-${i+1}" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane>`).join('')}</right></laneSection></lanes></road>`;
const xml='<OpenDRIVE>'+road('a',0,3,'<successor elementType="road" elementId="b" contactPoint="start"/>')+road('b',30,1,'<predecessor elementType="road" elementId="a" contactPoint="end"/><successor elementType="road" elementId="c" contactPoint="start"/>')+road('c',60,3,'<predecessor elementType="road" elementId="b" contactPoint="end"/>')+'</OpenDRIVE>';
try{
 const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:3100/');await page.locator('#file').setInputFiles({name:'bottleneck.xodr',mimeType:'application/xml',buffer:Buffer.from(xml)});await page.waitForFunction(()=>document.querySelector('#roadcount').textContent==='3');
 await page.locator('#openInspector').click();await page.locator('#results button').filter({hasText:'b ·'}).click();await page.locator('[data-close-panel="inspectorPanel"]').click();await page.locator('#openRoadEditor').click();
 assert.equal(await page.locator('#assignJunction').isVisible(),false);await page.locator('#optimizeRoad').click();await page.waitForFunction(()=>document.querySelector('#connectStatus').textContent.includes('草稿预览已同步'));
 assert.match(await page.locator('#optimizationReport').textContent(),/补充 2 条/);await page.locator('#applyDraft').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('地图已更新'));
 await mkdir('output',{recursive:true});const pending=page.waitForEvent('download');await page.locator('#exportMap').click();const download=await pending;await download.saveAs('output/optimized-road.xodr');
 const root=parseXml(await readFile('output/optimized-road.xodr','utf8')),b=children(root,'road').find(n=>n.attributes.id==='b');assert.equal(children(child(child(child(b,'lanes'),'laneSection'),'right'),'lane').length,3);
 await page.locator('#closeRoadEditor').click();await page.locator('#file').setInputFiles('tests/fixtures/viewer-osm.osm');await page.waitForFunction(()=>document.querySelector('#roadcount').textContent==='13');
 await page.locator('#openInspector').click();await page.locator('#inspectionType').selectOption('junction');await page.locator('#results button').first().click();await page.locator('[data-close-panel="inspectorPanel"]').click();
 await page.locator('#openRoadEditor').click();await page.locator('#editorMode').selectOption('junction');await page.locator('#useSelectedJunction').click();assert.match(await page.locator('#junctionId').inputValue(),/^osm_j_/);assert.equal(await page.locator('#optimizeRoad').isVisible(),false);
 await page.locator('#optimizeJunction').click();await page.waitForFunction(()=>document.querySelector('#connectStatus').textContent.includes('草稿预览已同步'));assert.match(await page.locator('#optimizationReport').textContent(),/重建/);
 await page.screenshot({path:'output/junction-optimization.png'});await page.locator('#applyDraft').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('地图已更新'));
 assert.deepEqual(errors,[]);await writeFile('output/optimization-browser.json',JSON.stringify({roadLanesAfter:3,modeSwitch:true,junctionIdFill:true,roadPreviewApplyExport:true,junctionPreviewApply:true,errors},null,2));console.log('PASS road bottleneck optimization/export, mode switching, selected junction ID, junction optimization/preview/apply');
}finally{await browser.close();}
