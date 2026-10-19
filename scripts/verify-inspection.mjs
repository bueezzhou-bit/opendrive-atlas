import {pathToFileURL} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=await import(pathToFileURL(process.env.CODEX_PLAYWRIGHT_PATH));
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 // Read-only camera/mesh access in the test response; production has no window hook.
 await page.route('**/viewer-scene.js',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace('return {inspect,','window.__testView={camera,layers};return window.__inspectionScene={inspect,')});});
 await page.goto(process.env.ATLAS_URL??'http://127.0.0.1:3100/');
 assert.equal(await page.locator('#focus').count(),0);
 await page.locator('#file').setInputFiles('tests/fixtures/viewer-osm.osm');await page.waitForFunction(()=>document.querySelector('#roadcount').textContent==='13');
 await page.locator('#openInspector').click();await page.locator('#inspectionType').selectOption('junction');
 assert.ok(await page.locator('#results button').count()>0);await page.locator('#results button').first().click();
 await page.waitForFunction(()=>window.__inspectionScene.inspect().selection?.kind==='junction');
 const junction=await page.evaluate(()=>__inspectionScene.inspect());assert.match(await page.locator('#details').textContent(),/几何包围范围/);
 await mkdir('output',{recursive:true});await page.screenshot({path:'output/junction-inspector.png'});
 await page.locator('[data-close-panel="inspectorPanel"]').click();await page.locator('#top').click();
 const point=await page.evaluate(async()=>{
  const THREE=await import('three'),{camera,layers}=__testView;camera.updateMatrixWorld();
  const rect=document.querySelector('#viewport canvas').getBoundingClientRect();
  for(const mesh of layers.roads.children)for(const range of mesh.userData.ranges){if(range.road.junction==='-1')continue;
   const p=mesh.geometry.attributes.position,v=new THREE.Vector3();const face=Math.floor((range.start+range.end)/2);
   for(let j=0;j<3;j++)v.add(new THREE.Vector3().fromBufferAttribute(p,face*3+j));v.divideScalar(3).project(camera);
   if(Math.abs(v.x)<.85&&Math.abs(v.y)<.85)return {x:rect.left+(v.x+1)*rect.width/2,y:rect.top+(1-v.y)*rect.height/2};
  }throw Error('No visible connecting-road triangle');
 });
 await page.mouse.click(point.x,point.y);assert.equal((await page.evaluate(()=>__inspectionScene.inspect())).selection.kind,'junction');
 await page.keyboard.press('f');assert.match(await page.locator('#status').textContent(),/定位路口/);assert.ok((await page.evaluate(()=>__inspectionScene.inspect())).target.every((v,i)=>Math.abs(v-junction.target[i])<1e-8));
 await page.locator('#pickMode').click();await page.mouse.click(point.x,point.y);assert.equal((await page.evaluate(()=>__inspectionScene.inspect())).selection.kind,'road');
 await page.keyboard.press('f');assert.match(await page.locator('#status').textContent(),/定位道路/);
 await page.locator('#openInspector').click();await page.locator('#search').fill('');await page.locator('#search').press('f');assert.equal(await page.locator('#search').inputValue(),'f');
 await page.locator('#demo').click();await page.waitForFunction(()=>document.querySelector('#roadcount').textContent==='5');assert.equal((await page.evaluate(()=>__inspectionScene.inspect())).selection,null);
 await page.locator('#inspectionType').selectOption('junction');assert.equal(await page.locator('#results button').count(),0);
 assert.deepEqual(errors,[]);await writeFile('output/inspection-report.json',JSON.stringify({removedFocusButton:true,junctionCatalog:true,junctionExtent:true,viewportRoadAndJunctionSelection:true,focusShortcut:true,inputGuard:true,newMapClearsSelection:true,errors},null,2));console.log('PASS junction catalog/extent, viewport road/junction selection, F focus, input guard and new-map reset');
}finally{await browser.close();}
