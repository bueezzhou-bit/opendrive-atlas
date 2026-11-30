import {libraryURL} from './scenario-library-data.js';
const node=(tag,text)=>{const element=document.createElement(tag);if(text!==undefined)element.textContent=text;return element;};
export function mountUnitStandardEvidence(host,entry,{signal}={}){
 if(!entry.unitStandardEvidence)return;
 const section=node('section'),status=node('p','正在读取功能单元标准依据…');section.append(node('h3','功能单元标准依据与具体用例'),status);host.append(section);
 (async()=>{try{const response=await fetch(libraryURL(entry.unitStandardEvidence),{signal,cache:'no-store'});if(!response.ok)throw Error('来源记录不可用');const evidence=await response.json();if(signal?.aborted||!section.isConnected)return;
  const source=evidence.sourceRequirement??evidence;status.textContent=source.sourceStatus+' · '+source.clause+' · '+source.sourceTitle;
  section.append(node('p','来源：'+source.source.path.split(/[\\/]/).at(-1)),node('p',source.description));
  const table=node('table'),body=node('tbody');table.style.cssText='width:100%;table-layout:fixed;overflow-wrap:anywhere;font-size:12px';for(const [i,row]of source.parameterRows.entries()){const tr=node('tr');for(const value of row)tr.append(node(i===0?'th':'td',value));body.append(tr);}table.append(body);section.append(node('h4','标准原参数表'),table);
  section.append(node('p','实际用例选择工程子域；表中范围不等于本次已覆盖全部组合。车型 ODC、真实接口和被测系统符合性仍需独立确认。'));
  if(evidence.generation){const details=node('details'),list=node('ul');details.append(node('summary','配置采样域、本次取值与分类模型'));for(const d of evidence.generation.dimensions){const o=evidence.generation.observed?.[d.id];list.append(node('li',(evidence.generation.labels?.[d.id]??d.id)+'：配置 '+d.min+'～'+d.max+'，步长 '+d.step+(o?'；本次 '+o.min+'～'+o.max+'（'+o.uniqueCount+' 个取值）':'')));}for(const text of evidence.generation.assumptions??[])list.append(node('li',text));details.append(list);section.append(details);}
  if(evidence.cases){if(evidence.cases.some(c=>c.assessmentWindow?.start>0))section.append(node('p','本组掉头场景按激活后的低速区间进行分类；完整初始接近过程保留在原始 XOSC 和原生执行记录中。'));section.append(node('p','已验证入库：标称 '+evidence.cases.filter(c=>c.kind==='nominal').length+' · 危险 '+evidence.cases.filter(c=>c.kind==='danger').length+' · 边缘 '+evidence.cases.filter(c=>c.kind==='edge').length));const details=node('details'),list=node('ol');details.append(node('summary','具体用例与原生 XOSC'),node('p','单独下载的 XOSC 仍需配套地图和 Catalog。需要完整依赖时，请从场景看板导出场景包。'));for(const c of evidence.cases){const li=node('li'),link=node('a',({nominal:'标称',danger:'危险',edge:'边缘'})[c.kind]+' · '+c.id+(c.engineeringExtension?' · 工程交通扩展':''));link.href=libraryURL(c.scenario);link.download=c.id+'.xosc';li.append(link);list.append(li);}details.append(list);section.append(details);}
 }catch(error){if(!signal?.aborted)status.textContent='标准依据读取失败：'+error.message;}})();
}
