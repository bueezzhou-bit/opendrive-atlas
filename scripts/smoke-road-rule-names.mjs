import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createAtlasServer} from '../src/server.js';
const {chromium}=await import(pathToFileURL(process.argv[2]).href),output='D:/Atlas-runtime/road-rules-20261123/naming-browser';await mkdir(output,{recursive:true});
const app=createAtlasServer({dataDirectory:null});await new Promise(r=>app.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.address().port,browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'}),page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
try{
 await page.goto(base+'/scenario-library.html');await page.waitForFunction(()=>document.getElementById('total').textContent.includes('566'));
 await page.locator('summary').filter({hasText:/^道路通行规定场景/}).click();await page.locator('summary').filter({hasText:/^机动车 ·/}).click();
 await page.locator('summary').filter({hasText:/^特征道路通行 ·/}).first().click();assert(!/《|第[一二三四五六七八九十百]+条/.test(await page.locator('#categories').innerText()));
 await page.getByRole('searchbox',{name:'搜索模板',exact:true}).fill('相邻车道有车时的变道间隙选择');let card=page.locator('article[data-id="rule-RR-045"]');await card.getByRole('button',{name:'查看详情',exact:true}).click();await page.getByRole('heading',{name:'对应法条与原始测试要求'}).waitFor();assert((await page.locator('#detailBody').innerText()).includes('第四十四条'));assert((await page.locator('#detailBody').innerText()).includes('变更车道不得影响'));
 await page.getByRole('button',{name:'筛选同一法条的场景',exact:true}).click();assert((await page.locator('#tagSearch').inputValue()).includes('第四十四条'));assert(await page.locator('article.card').count()>1);assert.equal(await page.locator('#search').inputValue(),'');
 await page.locator('summary').filter({hasText:/^机动车 ·/}).click();await page.locator('summary').filter({hasText:/^特征道路通行 ·/}).first().click();
 await page.screenshot({path:output+'/law-filter.png'});
 await page.locator('#tagSearch').fill('');await page.getByRole('searchbox',{name:'搜索模板',exact:true}).fill('货物载质量边界检查');card=page.getByRole('article',{name:'货物载质量边界检查',exact:true});await card.getByRole('button',{name:'参数用例 10',exact:true}).click();await page.getByRole('heading',{name:'对应法条与原始测试要求'}).waitFor();await page.waitForFunction(()=>document.querySelectorAll('#detailBody ol li').length===10);assert(await page.locator('#detailImport').isDisabled());assert((await page.locator('#detailBody').innerText()).includes('载物应当符合核定的载质量'));await page.screenshot({path:output+'/definition-law-detail.png'});assert.deepEqual(errors,[]);
 await writeFile(output+'/summary.json',JSON.stringify({passed:true,renamedLaneScene:true,lawFilter:true,originalRequirementInDetails:true,definitionCases:10,unboundImportDisabled:true,pageErrors:errors},null,2));console.log(JSON.stringify({passed:true}));
}finally{await browser.close();app.closeAllConnections();await new Promise(r=>app.close(r));await app.cleanup;}
