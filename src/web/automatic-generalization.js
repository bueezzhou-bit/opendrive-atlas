import {capabilityGenerationTargets} from '/domain/functional-capability-campaign.js';
import {createTrajectoryCurveControls} from './trajectory-curve-controls.js';
import {createTrajectorySegmentControls} from './trajectory-segment-controls.js';
import {trajectorySegmentDimension} from '/domain/scenario-generalization.js';
import {suggestScenarioFunctions} from '/domain/scenario-functional-suggestions.js';
import {AUTOMATION_LEVELS,automationLevel,automationLevelLabel,validateAutomationLevel} from '/domain/driving-automation.js';
import {displayValue} from '/domain/scenario-display-units.js';
import {samplingGrid} from '/domain/scenario-sampling-grid.js';
import {displayUnit,isSpeedDimension} from '/domain/scenario-display-units.js';
import {setUnitInput,readUnitInput} from './scenario-unit-input.js';
import {projectRequest,projectWorker} from './viewer-project-ui.js';
import {renderAutomaticFlow} from './automatic-flow.js';
import {automaticRevisionURL,automaticStagePage,renderAutomaticTaskInspector} from './automatic-task-inspector.js';
import {validateAutomaticSettings} from '/domain/automatic-generalization.js';
const $=id=>document.getElementById(id),node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e;};
const params=new URLSearchParams(location.search),templateId=params.get('template');let activeLevel='',levelDrafts={},step=0,source,catalogue,versions=[],jobId=params.get('task'),busy=false,currentJob,tagMatches=[],capturedEnvironment,lastPlan,pendingSubmission,revisionJob,sourceVersion,revisionIssue;
const status=text=>$('status').textContent=text,number=id=>Number($(id).value);
for(const level of AUTOMATION_LEVELS)$('automationLevel').append(new Option(automationLevelLabel(level.id),level.id));

for(const input of document.querySelectorAll('input[type=number]'))input.required=true;
function addConstraint(value={}){if($('constraintRows').children.length>=64){status('组合约束最多64项');return;}const row=node('div');row.className='row';const left=node('select'),op=node('select'),right=node('select'),constant=node('input'),remove=node('button','×');left.dataset.left='';op.dataset.op='';right.dataset.right='';constant.dataset.value='';left.setAttribute('aria-label','约束左侧参数');right.setAttribute('aria-label','约束右侧参数或常数');op.setAttribute('aria-label','约束比较关系');constant.setAttribute('aria-label','约束常数');for(const d of source.dimensions){left.append(new Option(d.label+(displayUnit(d)?'（'+displayUnit(d)+'）':''),d.id));right.append(new Option(d.label+(displayUnit(d)?'（'+displayUnit(d)+'）':''),d.id));}right.prepend(new Option('固定数值',''));for(const symbol of ['<','<=','>','>=','==','!='])op.append(new Option(symbol,symbol));constant.type='number';constant.required=true;constant.step='any';constant.value=String(value.value??0);constant.style.width='90px';left.value=value.left??source.dimensions[0]?.id??'';setUnitInput(constant,value.value??0,source.dimensions.find(d=>d.id===left.value));left.onchange=()=>{setUnitInput(constant,readUnitInput(constant),source.dimensions.find(d=>d.id===left.value));constant.setAttribute('aria-label','约束常数 '+displayUnit(constant.unitDimension));};constant.setAttribute('aria-label','约束常数 '+displayUnit(constant.unitDimension));op.value=value.op??'<=';right.value=value.right??'';constant.hidden=constant.disabled=Boolean(right.value);right.onchange=()=>{constant.hidden=constant.disabled=Boolean(right.value);};remove.type='button';remove.setAttribute('aria-label','删除这条约束');remove.onclick=()=>{row.remove();updateStepSummary();};row.append(left,op,right,constant,remove);$('constraintRows').append(row);updateStepSummary();}
$('addConstraint').onclick=()=>addConstraint();
function unit(){const selected=catalogue.functional.units.find(u=>u.id===$('primaryUnit').value);$('capability').replaceChildren(new Option('请选择关注能力（可选）',''),...(selected?.capabilities??[]).map(c=>new Option(c.name,c.name)));for(const input of $('associatedUnits').querySelectorAll('input')){input.disabled=input.value===$('primaryUnit').value;if(input.disabled)input.checked=false;}}
function rememberLevel() {
 const key = activeLevel || 'draft';
 levelDrafts[key] = {
  primaryUnitId: $('primaryUnit').value,
  associatedUnitIds: [...$('associatedUnits').querySelectorAll('input:checked')].map(input => input.value),
  capability: $('capability').value,
 };
}
function applyFunctionalFields(config) {
 $('primaryUnit').value = config.primaryUnitId ?? '';
 unit();
 $('capability').value = config.capability ?? '';
 for (const input of $('associatedUnits').querySelectorAll('input')) {
  input.checked = !input.disabled && (config.associatedUnitIds ?? []).includes(input.value);
 }
}
function proposeFunctions({apply = false} = {}) {
 const selectedTags = tagMatches.filter(tag => tagSelections.get(tag.id));
 const proposal = suggestScenarioFunctions(source.entry, selectedTags, catalogue.functional);
 $('functionSuggestion').textContent = proposal
  ? '匹配建议，提交前可修改。' + proposal.reasons.join('。')
  : '当前标签不足以匹配功能单元，请手动选择。';
 if (proposal && apply) applyFunctionalFields(proposal);
 return proposal;
}
$('automationLevel').onchange = () => {
 const wasUnspecified = !activeLevel;
 rememberLevel();
 activeLevel = $('automationLevel').value;
 const previous = levelDrafts[activeLevel || 'draft'] ?? (wasUnspecified ? levelDrafts.draft : null);
 if (previous) applyFunctionalFields(previous);
 else {
  applyFunctionalFields({});
  proposeFunctions({apply: true});
 }
};
$('applyFunctionSuggestion').onclick = () => proposeFunctions({apply: true});

const tagSelections = new Map();
function renderTags() {
 const host = $('standardTags');
 host.replaceChildren();
 for (const tag of tagMatches) {
  const label = node('label');
  const check = node('input');
  const text = node('span', tag.label + ' · ' + (tag.status === 'evidence' ? '来源声明' : tag.status === 'confirmed' ? '已核对' : '待核对建议'));
  label.className = 'check';
  check.type = 'checkbox';
  if (!tagSelections.has(tag.id)) tagSelections.set(tag.id, tag.status === 'evidence' || tag.status === 'confirmed');
  check.checked = tagSelections.get(tag.id);
  check.dataset.tag = tag.id;
  check.onchange = () => {
   tagSelections.set(tag.id, check.checked);
   proposeFunctions();
  };
  label.title = tag.path.join(' / ') + '\n' + tag.evidence;
  label.append(check, text);
  host.append(label);
 }
 if (!tagMatches.length) host.append(node('p', '未找到可可靠匹配的标签，可查询标准库人工选择。'));
}

function updateStepSummary() {
 if (step === 1) {
  const dimensions = $('dimensionRows').querySelectorAll('[data-use]:checked').length;
  const constraints = $('constraintRows').children.length;
  $('samplingSummary').textContent = '已选 ' + dimensions + ' 个采样维度，配置 ' + constraints + ' 条组合约束。后台采样时应用源约束与组合约束，并记录拒绝原因。';
 }
 if (step === 2) {
  const enabled = [];
  if (number('nominalTarget') > 0 || number('nominalCountTarget') > 0) enabled.push('标称覆盖');
  if (number('dangerTarget') > 0) enabled.push('危险评估');
  if (number('edgeTarget') > 0) enabled.push('边缘评估');
  $('evaluationSummary').textContent = (enabled.length ? '已启用 ' + enabled.join('、') : '请选择至少一项目标')
   + '。最多执行 ' + number('roundLimit') + ' 轮，归档后检查累计缺口，达标后提前停止。';
 }
}
$('automaticForm').addEventListener('input', updateStepSummary);
$('automaticForm').addEventListener('change', updateStepSummary);
function showStep(){if(step!==3)$('confirmSnapshot').checked=false;updateStepSummary();document.querySelectorAll('.step').forEach(e=>e.hidden=Number(e.dataset.page)!==step);document.querySelectorAll('[data-step]').forEach(e=>e.classList.toggle('selected',Number(e.dataset.step)===step));$('previous').disabled=step===0;$('stepCount').textContent=`${step+1} / 4`;$('next').textContent=step===3?'保存快照并提交持久任务':'下一步';if(step===3){const a=settings();$('submissionSummary').textContent=`${source.entry.title} / ${automationLevelLabel(a.functional.automationLevel)} / ${$('primaryUnit').selectedOptions[0].textContent}；${$('environment').selectedOptions[0].textContent}；选定${a.dimensions.length}个参数。本次最多自动运行${a.roundLimit}轮，每轮最多${a.candidateLimit}次仿真派发、${a.proposalLimit}次廉价提案、运行预算${a.minutes}分钟。标称最低组覆盖目标${a.targets.nominal*100}%、最低${a.targets.nominalCount}项，危险${a.targets.danger}项、边缘${a.targets.edge}项。目标达成提前停止。`;const override=executionOverride();if(override)$('submissionSummary').textContent+=' 调试设置：'+(override.fit===undefined?'沿用环境适配方式':override.fit?'缩放至路线全长':'保留原始纵向距离与速度')+'；'+('无有效StopTrigger时最多 '+override.duration+' 秒；有StopTrigger时以原条件为准')+'。';if(revisionJob)$('submissionSummary').textContent+=' 来源任务：'+revisionJob.id+'。';}}
function addDimensionRow(d){const row=node('tr');row.dataset.id=d.id;const use=node('input');use.type='checkbox';use.dataset.use='';use.checked=false;const name=node('td',d.label+' '+displayUnit(d)),check=node('td');name.title=d.label;check.append(use);row.append(check,name);for(const key of ['min','max']){const cell=node('td'),input=node('input');input.type='number';input.required=true;input.step=d.integer?(isSpeedDimension(d)?'3.6':'1'):'.01';input.dataset[key]='';input.disabled=true;setUnitInput(input,d[key]??d.value,d);input.value=String(Number(Number(input.value).toFixed(2)));input.setAttribute('aria-label',d.label+(key==='min'?'最小值':'最大值'));cell.append(input);row.append(cell);}const stepCell=node('td'),stepInput=node('input');stepInput.type='number';stepInput.min='.05';stepInput.step='.01';stepInput.required=true;stepInput.disabled=true;stepInput.dataset.samplingStep='';stepInput.value=String(d.integer?displayValue(1,d):.05);stepInput.setAttribute('aria-label',d.label+'采样步长（'+displayUnit(d)+'）');stepCell.append(stepInput);row.append(stepCell,node('td','均匀'));use.onchange=()=>row.querySelectorAll('input[type=number]').forEach(input=>input.disabled=!use.checked);$('dimensionRows').append(row);return row;}
function settings(){return {...(params.has('coverageGap')&&!revisionJob?{targetBasis:'additional'}:{}),policyVersion:3,samplingMethod:$('samplingMethod').value,representativeWeight:number('representativeWeight'),proposalLimit:number('proposalLimit'),stagnationLimit:number('stagnationLimit'),...(revisionJob?.automatic.criticalDimensions?{criticalDimensions:[...revisionJob.automatic.criticalDimensions]}:{}),...(revisionJob?{basedOn:{taskId:revisionJob.id,projectId:revisionJob.projectId,versionId:revisionJob.versionId}}:{}),functional:{catalogueVersion:catalogue.functional.version,automationLevel:$('automationLevel').value,primaryUnitName:catalogue.functional.units.find(u=>u.id===$('primaryUnit').value)?.name,primaryUnitId:$('primaryUnit').value,associatedUnitIds:[...$('associatedUnits').querySelectorAll('input:checked')].map(i=>i.value),capability:$('capability').value},dimensions:[...$('dimensionRows').children].filter(row=>row.querySelector('[data-use]').checked).map(row=>({id:row.dataset.id,unit:source.dimensions.find(d=>d.id===row.dataset.id)?.unit,integer:source.dimensions.find(d=>d.id===row.dataset.id)?.integer,step:Number(row.querySelector('[data-sampling-step]').value),min:Number(readUnitInput(row.querySelector('[data-min]'))),max:Number(readUnitInput(row.querySelector('[data-max]'))),distribution:'uniform'})),constraints:[...$('constraintRows').children].map(row=>({left:row.querySelector('[data-left]').value,op:row.querySelector('[data-op]').value,...(row.querySelector('[data-right]').value?{right:row.querySelector('[data-right]').value}:{value:Number(readUnitInput(row.querySelector('[data-value]')))})})),targets:{nominal:number('nominalTarget')/100,nominalCount:number('nominalCountTarget'),danger:number('dangerTarget'),edge:number('edgeTarget')},coverageBins:number('coverageBins'),roundLimit:number('roundLimit'),candidateLimit:number('candidateLimit'),minutes:number('timeBudget'),complexity:number('complexity'),rarity:number('rarity'),seed:$('seed').value.trim(),dangerLevel:$('dangerLevel').value,brakingClass:$('brakingClass').value};}
function validate(){if(revisionIssue)throw Error(revisionIssue);if(sourceVersion&&!revisionJob)throw Error('原任务快照尚未就绪');const override=executionOverride();if(override&&(!Number.isFinite(override.duration)||override.duration<.1||override.duration>180))throw Error('调试仿真上限须为0.1–180秒');validateAutomationLevel($('automationLevel').value,{required:true});if(step===0&&!$('primaryUnit').value)throw Error('请选择主功能单元');if(step>=1){if($('environment').value==='template'&&!source.templateEnvironment)throw Error('模板缺少已保存的可执行路线，请选择主页项目环境');if($('environment').value==='project'&&!$('projectVersion').value)throw Error('请先在主页保存包含地图与路线的项目版本');for(const d of settings().dimensions)samplingGrid(d);if(!settings().dimensions.length)throw Error('至少选择一个参数并核对上下限');const a=settings(),ids=new Set(a.dimensions.map(d=>d.id));if(a.constraints.some(c=>!ids.has(c.left)||(c.right?!ids.has(c.right):!Number.isFinite(c.value))))throw Error('约束参数必须同时勾选，且约束常数须为有限数值');}if(step>=2){for(const input of $('automaticForm').querySelectorAll('input[type=number]'))if(!input.checkValidity())throw Error('请检查数值范围：'+input.closest('label')?.textContent);validateAutomaticSettings(settings());}}
async function captureCurrentEnvironment(){const session=params.get('bridge');if(!session||!window.opener||window.opener.closed)throw Error('原场景库页面已关闭，请重新从主页进入或选择项目版本环境');return new Promise((resolve,reject)=>{const requestId=crypto.randomUUID(),finish=(error,value)=>{clearTimeout(timer);window.removeEventListener('message',receive);error?reject(Error(error)):resolve(value);},receive=event=>{if(event.origin!==location.origin||event.source!==window.opener||event.data?.type!=='atlas-auto-environment-result'||event.data.session!==session||event.data.requestId!==requestId)return;finish(event.data.error,event.data.environment);},timer=setTimeout(()=>finish('获取主页环境超时，请检查主页与场景库仍然打开'),15000);window.addEventListener('message',receive);window.opener.postMessage({type:'atlas-auto-environment',session,requestId},location.origin);});}
async function run(action){if(busy)return;busy=true;$('next').disabled=true;try{await action();}catch(error){status(error.message);}finally{busy=false;$('next').disabled=false;}}
$('previous').onclick=()=>{if(step>0){step--;showStep();}};
document.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>run(async()=>{if(Number(b.dataset.step)>step)validate();step=Number(b.dataset.step);showStep();}));
$('next').onclick=()=>run(async()=>{if((step===1||step===3)&&$('environment').value==='current'){capturedEnvironment=await captureCurrentEnvironment();if(!capturedEnvironment?.route?.route?.dense?.length)throw Error('主页缺少可执行路线，未提交任务');}validate();if(step<3){step++;showStep();return;}if(!$('confirmSnapshot').checked)throw Error('请勾选确认功能、环境及自动执行轮数');const storageStatus=await projectRequest('/api/storage/status');if(params.has('coverageGap')&&!revisionJob&&!storageStatus.capabilities?.coverageGapTargets)throw Error('请保存工作后更新后台，再提交补生成任务。');if(number('nominalCountTarget')>0&&!storageStatus.capabilities?.nominalQuantityTarget)throw Error('后台尚未加载标称最低数量控制，请保存工作并重启后台后提交。');if(storageStatus.availableBytes<storageStatus.automaticReserveBytes)throw Error('本地数据目录剩余空间不足512 MiB，请先在后台页面调整存储路径或释放空间');if(number('automaticParallel')>1&&!storageStatus.capabilities?.automaticParallel)throw Error('请保存工作并重启后台，启用自动泛化多节点执行。');if(!storageStatus.capabilities?.representativeSampling)throw Error('后台尚未加载轨迹段与新版采样，请保存工作并重启后提交。');if(!storageStatus.capabilities?.adaptiveSamplingV3)throw Error('后台尚未加载新版分层采样、可执行预筛与红橙危险分类，请保存工作并重启后再提交。');if(!storageStatus.capabilities?.xoscStopPolicy)throw Error('后台尚未加载XOSC停止条件优先策略，请保存工作并重启后台后再提交。');if(!storageStatus.capabilities?.coverageDirectedSampling)throw Error('当前后台尚未加载覆盖定向采样与唯一归类功能；请保存工作后重启后台再提交。');status('保存输入快照及功能关联…');rememberLevel();const automatic=settings(),riskOptions={...(revisionJob?.riskOptions??{}),deceleration:number('deceleration'),reactionTime:number('reactionTime'),comparisonDeceleration:3,comparisonModel:'dual-braking-v1',baselineModel:source?.riskModel??revisionJob?.riskOptions?.baselineModel??'unbraked-route-v1'},version=versions.find(v=>v.versionId===$('projectVersion').value),standardTags=tagMatches.filter(t=>$('standardTags').querySelector(`[data-tag="${t.id}"]`)?.checked).map(t=>({...t,status:t.status==='evidence'?'evidence':'confirmed'}));const parametersOverride=source?.trafficInterference?{TrafficInterference:$('trafficInterferenceEnabled').checked}:undefined;const fingerprint=JSON.stringify({parametersOverride,automatic,parallel:number('automaticParallel'),riskOptions,sourceVersion,executionSettingsOverride:executionOverride(),environment:$('environment').value,projectId:version?.projectId,versionId:version?.versionId,standardTags,currentMap:capturedEnvironment?{name:capturedEnvironment.map.workingFile.name,size:capturedEnvironment.map.workingFile.size,lastModified:capturedEnvironment.map.workingFile.lastModified,route:capturedEnvironment.route}:null});if(!pendingSubmission||pendingSubmission.fingerprint!==fingerprint){const snapshot=await projectWorker('save-automatic',{templateId,automatic,sourceVersion,parametersOverride,executionSettingsOverride:executionOverride(),levelConfigurations:Object.fromEntries(AUTOMATION_LEVELS.filter(level=>levelDrafts[level.id]?.primaryUnitId).map(level=>[level.id,levelDrafts[level.id]])),environment:$('environment').value,environmentSnapshot:capturedEnvironment,projectId:version?.projectId,versionId:version?.versionId,standardTags},status);pendingSubmission={fingerprint,snapshot,id:crypto.randomUUID()};}const snapshot=pendingSubmission.snapshot;status('快照已保存，正在确认后台任务…');const job=await projectRequest('/api/tasks',{type:'automatic',submissionId:pendingSubmission.id,projectId:snapshot.projectId,versionId:snapshot.versionId,templateId,automatic:snapshot.automatic,riskOptions,parallel:number('automaticParallel'),minutes:automatic.minutes});jobId=job.id;history.replaceState(null,'','?task='+encodeURIComponent(jobId));$('configuration').hidden=true;$('taskView').hidden=false;status('持久任务已确认提交；关闭页面不影响后台执行。');await refreshJob();});
$('automaticForm').onsubmit=e=>e.preventDefault();$('primaryUnit').onchange=unit;
$('environment').onchange=()=>{$('projectLabel').hidden=$('environment').value!=='project';$('environmentStatus').textContent=$('environment').value==='current'?'将从原主页即时读取地图与路线，提交时再次固定快照；不替换主页场景。':$('environment').value==='project'?'请选择主页保存的项目版本；提交时固定所选版本的地图与路线。':source.templateEnvironment?'已找到模板归档环境，提交前会再次验证。':'模板尚无已保存可执行路线，请先在主页规划并保存项目环境。';};
let tagTimer;$('tagSearch').oninput=()=>{clearTimeout(tagTimer);tagTimer=setTimeout(()=>{const query=$('tagSearch').value.trim(),host=$('tagResults');host.replaceChildren();host.hidden=!query;if(!query)return;for(const tag of catalogue.tags.tags.filter(t=>t.path.join(' / ').includes(query)).slice(0,30)){const b=node('button',tag.path.map(s=>s.split('\n')[0]).join(' / '));b.type='button';b.title=tag.reviewRequired?'原表定义待确认，暂不采用':tag.attribute??tag.note??'';b.disabled=tag.reviewRequired;b.onclick=()=>{if(!tagMatches.some(t=>t.id===tag.id))tagMatches.push({id:tag.id,label:tag.label.split('\n')[0],path:tag.path,status:'confirmed',evidence:'用户从标准目录主动选择',sourceVersion:catalogue.tags.version});tagSelections.set(tag.id,true);renderTags();proposeFunctions();};host.append(b);}},180);};
function progressText(job){const p=job.progress;if(!p)return '等待准备源场景与统计组。';return `累计正式场景 ${p.total} · 标称 ${p.nominal} · 危险 ${p.danger} · 边缘 ${p.edge}。缺口：标称最低组覆盖还差 ${(p.missing.nominal*100).toFixed(1)} 个百分点${p.missing.nominalCount!==undefined?'，标称数量还差 '+p.missing.nominalCount+' 项':''}，危险 ${p.missing.danger} 项，边缘 ${p.missing.edge} 项。`;}
async function refreshJob(){if(!jobId)return;try{currentJob=await projectRequest('/api/tasks/'+encodeURIComponent(jobId)+'?limit=1');const job=currentJob;renderCoverageGaps(job);if(job.type!=='automatic')throw Error('该任务不是多轮自动泛化任务，请从任务中心查看');$('pageTitle').textContent=(job.templateTitle??job.sourceName??'模板')+' · 自动泛化';$('taskLink').href='/task-center.html?job='+job.id;$('taskRecordsLink').href='/task-center.html?job='+job.id;$('taskHeading').textContent=job.stopReason==='retry-completed'?'本次失败项重试已结束':job.stopReason==='no-progress'?'目标连续无增量，已暂停搜索':job.stopReason==='proposal-limit'?'廉价提案预算已用尽，已暂停搜索':job.waitingReason==='storage'?'存储空间不足，已暂停派发':job.waitingReason==='capacity'?'等待后台空闲':job.waitingReason==='priority-task'?'等待优先任务完成':job.waitingReason==='foreground'?'等待前台操作完成':({running:'后台运行中',completed:job.progress?.reached?'累计目标已达成':job.stopReason==='round-limit'?'计划轮数已用尽':'累计结果变化，可设置轮数继续',paused:'已暂停',interrupted:'服务重启后待继续',failed:'任务异常，已完成检查点保留',queued:'已排队',pausing:'正在保存暂停检查点',cancelled:'已取消'}[job.status]??job.status);$('roundStatus').textContent=`已完成 ${job.rounds?.filter(r=>r.finishedAt).length??0} / ${job.roundLimit} 轮 · 本轮${job.automatic.policyVersion===3?'仿真派发':'候选尝试'}上限 ${job.automatic.candidateLimit} · 本机节点上限 ${job.parallel??1} 路 · 单轮运行预算 ${job.automatic.minutes} 分钟 · 等待不消耗运行预算`;$('taskMessage').textContent=automationLevelLabel(job.automatic.functional.automationLevel)+' · '+progressText(job)+(job.error?' 异常：'+job.error:'');$('goalProgress').replaceChildren(...['nominal','danger','edge'].map(k=>{const e=node('div');e.className='target '+k;e.append(node('h3',{nominal:'标称组合覆盖',danger:'危险达标',edge:'边缘达标'}[k]),node('strong',!(job.automatic.targets[k]||k==='nominal'&&job.automatic.targets.nominalCount)?'本次未启用':k==='nominal'?job.progress?`${(job.progress.coverage.minimumGroupRatio*100).toFixed(1)}% / ${job.automatic.targets.nominal*100}%`:'待统计':`${job.progress?.[k]??0} / ${job.automatic.targets[k]}`));if(k==='nominal'&&job.automatic.targets.nominalCount)e.append(node('small',`已收录 ${job.progress?.nominal??0} / 最低 ${job.automatic.targets.nominalCount} 项；覆盖与数量均须达标`));return e;}));$('reviseJob').href=automaticRevisionURL(job,1);renderAutomaticFlow($('flow'),job,{onSelect:stage=>inspectStage(stage)});if(!$('flowInspector').hidden)inspectStage(Number($('flowInspector').dataset.stage),{focus:false});$('pauseJob').disabled=!['running','queued'].includes(job.status);$('resumeJob').disabled=!['paused','interrupted','failed','cancelled'].includes(job.status)||job.resultPublishing;$('extendPanel').hidden=!['completed','paused','interrupted','failed'].includes(job.status)||job.progress?.reached===true||job.resultPublishing;$('sceneList').href='/scenario-library-dashboard.html#template='+encodeURIComponent(job.templateId)+(job.automatic.functional.automationLevel?'&level='+job.automatic.functional.automationLevel:'');const table=node('table'),header=node('tr');for(const label of ['轮次','候选尝试','运行用时（不含等待）','状态'])header.append(node('th',label));table.append(header);for(const round of job.rounds??[]){const row=node('tr');for(const label of [round.number,round.attempted+(job.automatic.policyVersion===3?' 次仿真派发 / '+(round.proposed??0)+' 次提案':''),(round.activeMs/1000).toFixed(1)+' 秒',round.finishedAt?round.reason==='no-progress'?'连续无目标增量':round.reason==='proposal-limit'?'廉价提案到限':round.reason==='retry-completed'?'失败项重试结束':round.reason==='targets-reached'?'达标提前结束':round.reason==='time-limit'?'单轮时间到限':'单轮候选到限':'进行中 / 有检查点'])row.append(node('td',label));table.append(row);}$('roundTable').replaceChildren(table);}catch(error){status(error.message);}}
$('refreshJob').onclick=refreshJob;for(const [id,action]of [['pauseJob','pause'],['resumeJob','resume']])$(id).onclick=async()=>{try{await projectRequest('/api/tasks/'+jobId+'/'+action,{});await refreshJob();}catch(error){status(error.message);}};
$('extendJob').onclick=async()=>{const b=$('extendJob');b.disabled=true;try{for(const id of ['extraRounds','extraCandidates','extraMinutes'])if(!$(id).checkValidity())throw Error('请填写有效的追加轮数和单轮预算');await projectRequest('/api/tasks/'+jobId+'/extend',{roundLimit:number('extraRounds'),candidateLimit:number('extraCandidates'),minutes:number('extraMinutes')});status('已追加轮数，继续同一任务；历史覆盖与正式结果保留。');await refreshJob();}catch(error){status(error.message);}finally{b.disabled=false;}};
try{
 const storage=await projectRequest('/api/storage/status');$('levelCompatibility').textContent=storage.capabilities?.automationLevels?'等级与功能配置将固定到本次任务和归档中。':'当前后台需更新后才能提交分等级任务；可先核对本页配置。';if(!storage.capabilities?.automaticGeneralization)throw Error('当前后台尚未启用自动泛化接口；请先保存工作并更新后台服务。');
 if(jobId){$('taskView').hidden=false;status('任务状态来自本机持久后台；点击流程阶段可查看配置并调试新任务。');await refreshJob();if(params.has('stage'))inspectStage(Math.max(0,Math.min(7,Number(params.get('stage'))||0)));}
 else {if(params.get('fromTask')){revisionJob=await projectRequest('/api/tasks/'+encodeURIComponent(params.get('fromTask'))+'?limit=1');if(revisionJob.type!=='automatic'||revisionJob.templateId!==templateId)throw Error('来源任务类型或模板不匹配');sourceVersion={projectId:revisionJob.projectId,versionId:revisionJob.versionId};}if(!templateId)throw Error('请从场景库模板的“自动泛化”入口进入');[source,catalogue,{versions}]=await Promise.all([projectWorker('automatic-source',{templateId,sourceVersion},status),projectRequest('/api/storage/functional-catalogue'),projectRequest('/api/projects')]);if(source.entry.functional?.catalogVersion?.startsWith('reference-20260524')){const current=catalogue.functionalV2??await fetch('/assets/functional-framework.json',{cache:'no-cache'}).then(r=>r.json());catalogue={...catalogue,functional:current};}$('functionalCatalogNotice').textContent='采用模板对应的'+catalogue.functional.units.length+'项功能目录（'+catalogue.functional.version+'）；历史归属保留原版本。功能关联不代表被测系统已通过测试。';const minima=capabilityGenerationTargets(source.entry);if(minima&&!revisionJob){$('nominalCountTarget').value=minima.nominalCount;$('dangerTarget').value=minima.danger;$('edgeTarget').value=minima.edge;}$('trafficInterferenceSetting').hidden=!source.trafficInterference;if(source.trafficInterference)$('trafficInterferenceEnabled').checked=source.trafficInterference.enabled;if(params.has('coverageGap')&&!revisionJob){
 const targets=['nominalCountTarget','dangerTarget','edgeTarget'];
 const values=params.get('coverageGap').split(',').map(Number);
 if(values.length!==3||!values.some(Boolean)||values.some(n=>!Number.isSafeInteger(n)||n<0||n>10000))throw Error('缺口参数无效，请重新从覆盖矩阵进入');
 targets.forEach((id,i)=>$(id).value=values[i]);$('nominalTarget').value=0;
 $('functionalCatalogNotice').textContent+=' 看板缺口（标称 / 危险 / 边缘）：'+values.join(' / ')+'。已预填本次需新增数量，后台将以任务启动时同配置组的有效数量为基线。';
 }const preset=source.entry.automaticPreset;if(preset?.riskOptions&&!revisionJob){$('deceleration').value=preset.riskOptions.deceleration??6;$('reactionTime').value=preset.riskOptions.reactionTime??.2;}$('templateName').textContent=source.entry.title;renderPreflight(source.preflight);if(source.riskModel==='low-speed-signed-motion-v1')$('functionalCatalogNotice').textContent+=' 本模板采用独立低速带方向评估，保留停车和倒车；与前向模型分组统计。';$('pageTitle').textContent=source.entry.title+' · 自动泛化';$('primaryUnit').replaceChildren(new Option('请选择主功能单元',''),...catalogue.functional.units.map(u=>new Option(u.category+' / '+u.name,u.id)));levelDrafts=structuredClone(source.entry.functional?.levelConfigurations??{});activeLevel=automationLevel(source.entry.functional?.automationLevel);$('automationLevel').value=activeLevel;$('primaryUnit').value=source.entry.functional?.primaryUnitId??'';for(const u of catalogue.functional.units){const label=node('label'),input=node('input');input.type='checkbox';input.value=u.id;input.checked=source.entry.functional?.associatedUnitIds?.includes(u.id)??false;label.append(input,node('span',u.name));$('associatedUnits').append(label);}unit();$('capability').value=source.entry.functional?.capability??'';$('originalDescription').textContent='原场景描述：'+(source.entry.description??'未填写');tagMatches=source.entry.functional?.standardTags??source.matches;renderTags();proposeFunctions({apply:!$('primaryUnit').value});$('projectVersion').replaceChildren(...versions.map(v=>new Option(v.name+' / '+v.label+' / '+new Date(v.createdAt).toLocaleString(),v.versionId)));for(const d of source.dimensions){d.label=source.entry.automaticPreset?.labels?.[d.id]??d.label;addDimensionRow(d);}if(source.entry.automaticPreset?.dimensions?.length&&!revisionJob){for(const row of $('dimensionRows').children){const preset=source.entry.automaticPreset.dimensions.find(d=>d.id===row.dataset.id),use=row.querySelector('[data-use]');use.checked=Boolean(preset);use.onchange();if(preset){row.querySelector('[data-sampling-step]').value=String(preset.step??.05);setUnitInput(row.querySelector('[data-min]'),preset.min,row.querySelector('[data-min]').unitDimension);setUnitInput(row.querySelector('[data-max]'),preset.max,row.querySelector('[data-max]').unitDimension);}}}
 const segments=createTrajectorySegmentControls(()=>source.dimensions,d=>{
  source.dimensions.push(d);const row=addDimensionRow(d),use=row.querySelector('[data-use]');
  use.checked=$('dimensionRows').querySelectorAll('[data-use]:checked').length<12;use.onchange();
 },id=>{
  const row=[...$('dimensionRows').rows].find(r=>r.dataset.id===id);
  return row?[...row.querySelectorAll('[data-min],[data-max]')].map(input=>input.value===''?NaN:Number(input.value)):[];
 });
 const curves=createTrajectoryCurveControls(id=>{const row=[...$('dimensionRows').rows].find(r=>r.dataset.id===id);return row?{label:source.dimensions.find(d=>d.id===id).label,check:row.querySelector('[data-use]'),inputs:[...row.querySelectorAll('[data-min],[data-max]')]}:null;});
 $('dimensionRows').closest('table').before(segments.section,curves.section);curves.refresh(source.curves);segments.refresh();$('dimensionRows').addEventListener('input',()=>{if(segments.section.open)segments.draw();if(curves.section.open)curves.draw();});if(params.get('bridge'))$('environment').append(new Option('主页当前地图与路线（即时快照）','current'));$('environment').value=source.templateEnvironment?'template':params.get('bridge')?'current':'project';$('environment').onchange();lastPlan=(await projectRequest('/api/tasks')).jobs.find(j=>j.type==='automatic'&&j.templateId===templateId);$('loadLastPlan').hidden=!lastPlan;$('loadLastPlan').onclick=()=>{location.href=automaticRevisionURL(lastPlan,1);};$('configuration').hidden=false;$('tuningFit').closest('label').hidden=false;if(revisionJob){$('loadLastPlan').hidden=true;applyJobPlan(revisionJob);step=automaticStagePage(Math.max(0,Math.min(7,Number(params.get('stage'))||0)));if(step===1&&Number(params.get('stage'))===3)$('executionTuning').open=true;}showStep();status(revisionJob?'调试草稿已载入。修改后核对并提交新任务；原任务不变。':'模板已就绪。请选择功能单元及参数范围，再提交持久任务。');}
}catch(error){status(error.message);$('next').disabled=true;}

function renderPreflight(preflight){
 const host=node('details');host.id='templatePreflight';host.open=true;
 host.append(node('summary','模板执行预检与单位核对'));
 for(const speed of preflight?.speeds??[])host.append(node('p',speed.id+' · 源参数 '+speed.sourceValue+' '+speed.sourceUnit+' → 界面 '+Number(speed.displayValue.toFixed(2))+' '+speed.displayUnit));
 host.append(node('p','关键动作：'+((preflight?.requiredElements??[]).map(e=>e.name).join('、')||'未识别，执行时核对自然结束证据')));
 host.append(node('p',preflight?.stopTrigger?.present?preflight.fixedDuration==null?'已识别全局StopTrigger：依赖动作或其他动态条件，执行中持续检查，不按30秒进展截断。':'已识别全局StopTrigger：可推算停止时间 '+preflight.fixedDuration+' 秒，优先于备用时长。':'未发现有效的全局StopTrigger：执行到第2步设置的备用时长上限。'));host.append(node('p','当前执行能力上限180秒；原StopTrigger未满足时触及此上限或单轮预算，记录资源中止，不算自然完成。'));if(preflight?.semanticPrefilter?.supported)host.append(node('p','已识别从后方超车再切入的模板语义：目标车位于主车后方时，要求目标速度倍率大于1。原覆盖分母保留；包含被预筛排除的区间时，目标可能无法达到。触发时间估计仅用于选样排序。'));
 host.append(node('p','按界面单位设置两位小数和至少0.05的采样步长，范围宽度须为步长的整数倍。XOSC速度动作值保留m/s换算精度。'));
 document.querySelector('[data-page="1"] h3').before(host);
}

function renderCoverageGaps(job){
 let host=$('coverageGaps');
 if(!host){host=node('article');host.id='coverageGaps';host.className='panel';$('taskView').append(host);}
 host.replaceChildren();
 if(!(job.automatic.policyVersion>=2)){
  host.hidden=false;host.append(node('p','当前为历史采样任务。使用新算法时，请进入模板配置并载入最近任务方案，核对参数步长后新建统计组。'));
  const link=node('a','基于此任务调试新方案 ↗');link.href=automaticRevisionURL(job,1);host.append(link);return;
 }
 host.hidden=!job.coverageCells;if(!job.coverageCells)return;
 host.append(node('h2','标称覆盖缺口与阻塞原因'));
 host.append(node('p','采样算法：分箱缺口定向提案与新增覆盖优先排序。每个场景按危险 > 边缘 > 标称唯一归类。待验证含未尝试及仅一次未计入标称的格。反复未达标指至少两个不同组合未计入标称。不可达须穷举离散候选并逐项有硬性阻塞证据。所有状态均保留在原覆盖分母。'));
 const labels=Object.fromEntries((job.automatic.dimensions??[]).map(d=>[d.id,d.label??d.id]));
 const table=node('table'),head=node('tr');
 for(const label of ['参数组合','已覆盖','待验证','反复未达标','有证据不可达','配置网格'])head.append(node('th',label));table.append(head);
 for(const cell of [...job.coverageCells].sort((a,b)=>a.covered/a.total-b.covered/b.total).slice(0,12)){
  const row=node('tr');for(const value of [cell.ids.map(id=>labels[id]).join(' × '),cell.covered,cell.untried+cell.triedUnqualified-(cell.repeatedFailure??0),cell.repeatedFailure??0,cell.unreachable??0,cell.total])row.append(node('td',value));table.append(row);
  if(cell.unreachableEvidence?.length){const detail=node('tr'),td=node('td'),list=node('details');td.colSpan=6;list.append(node('summary','查看不可达证据（最多 12 格）'));for(const item of cell.unreachableEvidence)list.append(node('p','分箱 '+item.cell.split('/').map(i=>Number(i)+1).join(' / ')+' · 已核对 '+item.checked+' 个组合 · '+item.reasons.join('；')));td.append(list);detail.append(td);table.append(detail);}
 }
 const wrap=node('div');wrap.className='table-wrap';wrap.append(table);host.append(wrap);
 const names={'classified-danger':'归类为危险，未计入标称','classified-edge':'归类为边缘，未计入标称','trigger-unobserved':'关键动作未触发','action-running':'关键动作未完成','observation-pending':'观察尚未结束','evidence-unavailable':'缺少执行证据','execution-incomplete':'执行时长不足','priority-target-disabled':'评估命中未启用类别，保留候选','danger-inconclusive':'风险证据不足'};
 for(const reason of job.coverageBlockers??[])host.append(node('p',(names[reason.code]??reason.code)+' · '+reason.count+' 项'));
}

function applyJobPlan(plan){
 revisionIssue='';
 for(const saved of plan.automatic.dimensions){
  if(source.dimensions.some(d=>d.id===saved.id))continue;
  const segment=trajectorySegmentDimension(source.dimensions,saved.id);
  if(segment){source.dimensions.push(segment);addDimensionRow(segment);}
 }
 const missing=plan.automatic.dimensions.filter(d=>!source.dimensions.some(s=>s.id===d.id));
 if(missing.length)revisionIssue='原任务参数已无法匹配：'+missing.map(d=>d.label??d.id).join('、');
 if(plan.automatic.dimensions.some(d=>d.distribution!=='uniform'))revisionIssue='此任务包含非均匀分布，请保留原任务；当前调试表仅支持均匀分布';
 if(revisionIssue)throw Error(revisionIssue);
 rememberLevel();$('automaticParallel').value=plan.parallel??1;const a=plan.automatic;activeLevel=automationLevel(a.functional.automationLevel);$('automationLevel').value=activeLevel;$('primaryUnit').value=a.functional.primaryUnitId;unit();$('capability').value=a.functional.capability??$('capability').value;for(const input of $('associatedUnits').querySelectorAll('input'))input.checked=a.functional.associatedUnitIds.includes(input.value)&&!input.disabled;for(const row of $('dimensionRows').children){const d=a.dimensions.find(d=>d.id===row.dataset.id);row.querySelector('[data-use]').checked=Boolean(d);row.querySelector('[data-use]').onchange();if(d){row.querySelector('[data-sampling-step]').value=String(d.step??(row.querySelector('[data-min]').unitDimension.integer?displayValue(1,row.querySelector('[data-min]').unitDimension):.05));setUnitInput(row.querySelector('[data-min]'),d.min,row.querySelector('[data-min]').unitDimension);setUnitInput(row.querySelector('[data-max]'),d.max,row.querySelector('[data-max]').unitDimension);}}$('constraintRows').replaceChildren();for(const c of a.constraints??[])addConstraint(c);for(const [id,key]of [['roundLimit','roundLimit'],['candidateLimit','candidateLimit'],['timeBudget','minutes'],['complexity','complexity'],['rarity','rarity'],['coverageBins','coverageBins'],['seed','seed']])$(id).value=a[key];$('nominalTarget').value=a.targets.nominal*100;$('nominalCountTarget').value=a.targets.nominalCount??0;$('dangerTarget').value=a.targets.danger;$('edgeTarget').value=a.targets.edge;$('deceleration').value=plan.riskOptions?.deceleration??a.riskOptions?.deceleration??6;$('reactionTime').value=plan.riskOptions?.reactionTime??a.riskOptions?.reactionTime??.1;$('dangerLevel').value=a.dangerLevel??'any';$('brakingClass').value=a.brakingClass??'any';if(a.brakingClass==='green'){$('brakingClass').value='';status('旧方案的危险绿色目标不适用于新分类，请选择红/橙或任意红橙');}$('environment').value='project';$('projectVersion').value=plan.versionId;$('environment').onchange();tagMatches=a.functional.standardTags??tagMatches;tagSelections.clear();renderTags();proposeFunctions();status('已载入最近任务的配置与输入环境版本，修改后请重新核对并提交。');
 if(!$('projectVersion').value)throw Error('原任务输入版本未出现在项目列表中，未自动改用其他环境');

 const e=plan.items?.[0]?.configuration?.executionSettings;
 $('samplingMethod').value=a.samplingMethod??'lhs';$('representativeWeight').value=a.representativeWeight??0;$('proposalLimit').value=a.proposalLimit??Math.min(100000,Math.max(64,a.candidateLimit*64));$('stagnationLimit').value=a.stagnationLimit??80;$('executionTuning').hidden=false;$('tuningFit').checked=false;$('tuningDuration').value=e?.duration??30;
 $('revisionNotice').hidden=false;$('revisionNotice').textContent='基于任务 '+plan.id+' 的原始输入快照创建调试草稿。原任务与归档保留；修改配置后独立统计，相同语义配置仍可累计覆盖。'+(!a.functional.automationLevel?' 历史任务原未指定自动化等级，新任务请核对所选等级。':'')+' 新策略默认保留原始运动学；危险只收录红/橙，绿色复核标称或边缘。';
}
function executionOverride(){return $('tuningOverride').checked?{fit:$('tuningFit').checked,manualDuration:true,duration:number('tuningDuration')}:undefined;}
$('tuningOverride').onchange=()=>{$('tuningFields').hidden=!$('tuningOverride').checked;for(const input of $('tuningFields').querySelectorAll('input'))input.disabled=!$('tuningOverride').checked;};
function inspectStage(stage,{focus=true}={}){if(!currentJob)return;renderAutomaticTaskInspector($('flowInspector'),currentJob,stage);if(focus){$('flowInspector').scrollIntoView({block:'nearest'});$('flowInspectorTitle').tabIndex=-1;$('flowInspectorTitle').focus({preventScroll:true});}}
