import {readDeterministicScenarioDistribution} from '/domain/scenario-parameter-distribution.js';
import {libraryURL} from './scenario-library-data.js';
import {projectRequest,projectWorker} from './viewer-project-ui.js';

const pendingSubmissions=new Map();
const element=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});

export async function mountLibraryDistribution(host,entry,templates,{signal}){
 const panel=element('section'),heading=element('h3','参数分布批量运行'),label=element('label','配套模板 '),select=element('select');
 const run=element('button','提交批量运行'),status=element('p','正在读取参数分布…'),history=element('a','打开任务中心 ↗');
 panel.className='library-repair library-distribution';label.append(select);run.type='button';run.disabled=true;status.setAttribute('role','status');
 history.href='/task-center.html';history.target='_blank';history.rel='noopener';
 panel.append(heading,label,run,status,history);host.append(panel);
 let distribution;
 try{
  const response=await fetch(libraryURL(entry.scenario),{signal});
  if(!response.ok)throw Error('参数分布文件读取失败');
  distribution=readDeterministicScenarioDistribution(await response.text());
 }catch(error){if(!signal.aborted)status.textContent=error.message;return;}
 const compatible=templates.filter(t=>t.importable&&t.file.toLowerCase()===distribution.file.toLowerCase());
 for(const template of compatible)select.add(new Option(template.title,template.id));
 if(compatible.some(t=>t.id===entry.distributionBinding))select.value=entry.distributionBinding;
 if(!compatible.length){status.textContent='场景库中找不到配套模板 '+distribution.file;return;}
 status.textContent='已展开 '+distribution.rows.length+' 组。提交后可在任务中心查看进度、重试失败组和回放已完成组。';run.disabled=false;
 run.onclick=async()=>{
  const templateId=select.value,key=JSON.stringify([entry.id,templateId]);
  if(pendingSubmissions.get(key)?.inFlight)return;
  const submission=pendingSubmissions.get(key)??{id:crypto.randomUUID()};
  pendingSubmissions.set(key,submission);
  submission.inFlight=true;run.disabled=select.disabled=true;
  try{
   const {capabilities}=await projectRequest('/api/storage/status');
   if(!capabilities?.parameterDistributionTasks)throw Error('后台尚未启用参数分布任务，请保存工作并重启后台后提交。');
   if(!submission.version){
    status.textContent='正在保存配套模板快照…';
    submission.version=await projectWorker('save-distribution-template',{templateId});
   }
   status.textContent='快照已保存，正在确认后台任务…';
   const {projectId,versionId}=submission.version;
   const job=await projectRequest('/api/tasks',{type:'distribution',distributionId:entry.id,projectId,versionId,submissionId:submission.id});
   pendingSubmissions.delete(key);
   history.href='/task-center.html?job='+encodeURIComponent(job.id);
   history.textContent='查看本次任务 ↗';
   status.textContent='持久任务已确认提交。关闭场景库页面后，后台会继续运行。';
  }catch(error){status.textContent=error.message;}
  finally{submission.inFlight=false;run.disabled=select.disabled=false;}
 };
}
