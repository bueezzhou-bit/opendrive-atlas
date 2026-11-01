import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createAtlasServer} from '../src/server.js';

// Uses a fresh browser profile and ephemeral local service; never attaches to an editor.
const args=process.argv.slice(2),arg=name=>{const i=args.indexOf(name);return i<0?undefined:args[i+1];};
const modulePath=arg('--playwright-module'),browserPath=arg('--browser-path');
const {chromium}=await import(modulePath?pathToFileURL(path.resolve(modulePath)).href:'playwright');
const output=path.resolve(arg('--output')??'smoke-optimization-results');await fs.mkdir(output,{recursive:true});
const server=createAtlasServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`,errors=[],checks=[];let browser,failure;
try{
 browser=await chromium.launch({headless:true,...(browserPath?{executablePath:browserPath}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const context=await browser.newContext({viewport:{width:1242,height:676}}),page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/scenario-library.html');await page.waitForFunction(()=>document.querySelectorAll('#cards .card').length>0);await page.waitForFunction(()=>document.getElementById('atlasRuntimeButton')?.dataset.state);
 assert.equal(await page.locator('#atlasRuntimeButton').getAttribute('data-state'),'ready');checks.push('new service runtime and parallel capabilities');
 await page.locator('#atlasRuntimeButton').click();await page.locator('#atlasRuntimeDialog').getByRole('button',{name:'关闭',exact:true}).click();
 const storage=await page.evaluate(async()=>{
  const {saveScenarioAssets}=await import('/scenario-asset-storage.js'),{inspectScenarioStorage}=await import('/scenario-storage-maintenance.js');
  const context=id=>({id,template:{id:'smoke',title:'Isolated smoke data'},sourceMap:new Blob(['map']),targetMap:new Blob(['target'])});
  const record=(id,contextId)=>({id,templateId:'smoke',contextId,kind:'nominal',status:'generated',entry:{xml:'<OpenSCENARIO/>'}});
  await saveScenarioAssets(context('used'),[record('asset','used')]);await saveScenarioAssets(context('orphan'),[]);await saveScenarioAssets(context('late'),[]);
  const before=await inspectScenarioStorage();
  // A reference committed after the review must protect that context at reclamation.
  await saveScenarioAssets(context('late'),[record('late-asset','late')]);
  const reclaimed=await inspectScenarioStorage({reclaimIds:before.orphans.map(row=>row.id)}),after=await inspectScenarioStorage();
  return {before,reclaimed,after};
 });
 assert.equal(storage.before.orphans.length,2);assert.equal(storage.reclaimed.reclaimed,1);assert.equal(storage.after.assets,2);assert.equal(storage.after.contexts,2);assert.equal(storage.after.orphans.length,0);checks.push('atomic reclamation preserves referenced and concurrently referenced contexts');
 const identities=await page.evaluate(async()=>{
  const {createTemplateArchive}=await import('/viewer-template-archive.js');let state={libraryTemplate:{id:'smoke',title:'Smoke'},sourceRevision:1,mapRevision:1,routeRevision:1,xml:'<OpenSCENARIO/>',sourceMap:new Blob(['source']),targetMap:new Blob(['target']),catalogs:[],route:{waypoints:[[0,0,0],[10,0,0]]}};
  const archive=createTemplateArchive({getState:()=>state,getRows:()=>[],getPacket:()=>null,bindTemplate:()=>{},onStatus:()=>{}}),first=await archive.ensure(state);
  state={...state,sourceRevision:2,mapRevision:2,routeRevision:2};const same=await archive.ensure(state);state={...state,routeRevision:3,route:{waypoints:[[0,0,0],[20,0,0]]}};const changed=await archive.ensure(state);archive.dispose();return {first:first.id,same:same.id,changed:changed.id};
 });assert.equal(identities.first,identities.same);assert.notEqual(identities.first,identities.changed);checks.push('archive context reuse follows content rather than transient revision counters');
 await page.locator('#scenarioStorageManage').click();await page.waitForFunction(()=>document.querySelector('.atlas-storage-dialog [data-summary]')?.textContent.includes('可回收 0 个'));assert(await page.locator('.atlas-storage-dialog [data-reclaim]').isDisabled());await page.locator('.atlas-storage-dialog [data-close]').click();checks.push('storage worker and confirmation gate');
 await page.screenshot({path:path.join(output,'library-desktop.png')});
 await page.setViewportSize({width:390,height:844});assert(await page.locator('header h1').isVisible());assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:path.join(output,'library-mobile.png')});checks.push('library narrow title and bounds');
 for(const route of ['/','/scenario-library-dashboard.html','/generalization-results.html']){
  const tab=await context.newPage();tab.on('pageerror',error=>errors.push(error.message));await tab.goto(base+route);await tab.waitForFunction(()=>document.getElementById('atlasRuntimeButton')?.dataset.state);
  assert.equal(await tab.locator('#atlasRuntimeButton').getAttribute('data-state'),'ready');await tab.close();
 }
 checks.push('runtime diagnostics mounted on all four pages');assert.deepEqual(errors,[]);
}catch(error){failure=error;console.error(error.stack);}
finally{await browser?.close();await new Promise(resolve=>server.close(resolve));await fs.writeFile(path.join(output,'evidence.json'),JSON.stringify({passed:!failure,checks,errors,error:failure?.stack,scope:'Fresh isolated browser and ephemeral server. Synthetic storage records; no simulator or user database claims.'},null,2));}
if(failure)process.exitCode=1;else console.log(`PASS ${checks.length} optimization smoke checks`);
