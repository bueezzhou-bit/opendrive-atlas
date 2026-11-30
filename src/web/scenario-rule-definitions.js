import {libraryURL} from './scenario-library-data.js';
const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
export function drawRuleDefinition(canvas){canvas.width=800;canvas.height=300;const c=canvas.getContext('2d');c.fillStyle='#10242d';c.fillRect(0,0,800,300);c.fillStyle='#b7d5df';c.font='24px sans-serif';c.textAlign='center';c.fillText('条款定义与10例参数化用例',400,130);c.fillText('待专属模型／真实接口绑定后执行',400,175);canvas.dataset.ready='true';}
export async function mountRuleDefinitions(host,entry,{signal}={}){
 if(!entry.standardDefinitionFile)return;const section=node('section'),status=node('p','正在读取新附件条款与参数化用例…');section.append(node('h3','新附件 · 条款与参数化用例'),status);host.append(section);
 try{const r=await fetch(libraryURL(entry.standardDefinitionFile),{signal,cache:'no-store'});if(!r.ok)throw Error('定义读取失败');const d=await r.json();if(signal?.aborted||!section.isConnected)return;
 status.textContent=d.executionStatus==='model-binding-pending'?'10例参数用例已定义 · 待模型绑定，未执行':'10例参数用例已定义 · 参考执行记录另行核验，不代表被测系统通过';
 section.append(node('p',`${d.category} · 附件 PDF 第 ${d.source.pdfPage} 页 · ${d.source.law}${d.source.article}`),node('p',d.source.status),node('p',d.bindingReason));
 const download=node('a','下载完整定义及10例参数');download.href=libraryURL(entry.standardDefinitionFile);download.download=d.id+'.json';section.append(download);
 const list=node('ol');for(const item of d.cases){const li=node('li'),link=node('a',item.id+' · '+Object.entries(item.parameters).map(([k,v])=>k+'='+v).join('，'));link.href=libraryURL(item.file);link.download=item.id+'.json';li.append(link);if(item.scenario){const x=node('a',' 配套 XOSC');x.href=libraryURL(item.scenario);x.download=item.id+'.xosc';li.append(x);}list.append(li);}section.append(list,node('p','参数为明确标注的工程示例；未执行用例不能替代真实测试结果。需要接入真实模型并按附件要求记录重复测试。'));
 if(d.executionStatus!=='model-binding-pending'){const validationURL=entry.standardDefinitionFile.replace(/\/[^/]+\/definition\.json$/,'/native-validation.json'),response=await fetch(libraryURL(validationURL),{signal,cache:'no-store'});if(response.ok){const proof=await response.json(),completed=d.cases.filter(c=>proof.cases?.[c.id]?.passed&&proof.cases[c.id].repeats===3).length;if(!signal?.aborted&&section.isConnected)status.textContent=`${completed}/10例参考输入完成3次原生重复执行；未评价被测系统或法规符合性。`;}}
 }catch(error){if(!signal?.aborted)status.textContent='定义读取失败：'+error.message;}
}
