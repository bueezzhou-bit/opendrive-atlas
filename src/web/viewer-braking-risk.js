import {summarizeBrakingRisk} from '/domain/scenario-risk-presentation.js';

const ns='http://www.w3.org/2000/svg';
const labels={red:'全力制动无法避撞',orange:'全力可避撞，3 m/s² 仍碰撞',green:'两种制动均可避撞',unknown:'证据不足',unavailable:'时间不可用'};
const outcomeLabels={avoided:'避免碰撞',collision:'仍有碰撞',unknown:'证据不足',unavailable:'时间不可用'};
const palette={green:'#287d5e',orange:'#b6782c',red:'#b64354',unknown:'#526472',unavailable:'#3b4e5d'};
let serial=0;
const node=(tag,className,text)=>{const element=document.createElement(tag);if(className)element.className=className;if(text!==undefined)element.textContent=String(text);return element;};
const svg=(tag,attributes={},text)=>{const element=document.createElementNS(ns,tag);for(const [key,value]of Object.entries(attributes))element.setAttribute(key,String(value));if(text!==undefined)element.textContent=String(text);return element;};
const seconds=value=>`${Number(value.toFixed(3))} s`;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const detailText=(trial,label)=>{
 if(!trial)return `${label}：未记录对照试验`;
 const timing=[['碰撞时刻',trial.collisionTime],['制动指令时刻',trial.commandTime],['实际制动时刻',trial.effectiveBrakeTime]].filter(([,value])=>finite(value)).map(([name,value])=>`${name} ${seconds(value)}`).join(' · '),diagnostics=Array.isArray(trial.diagnostics)?trial.diagnostics.filter(item=>typeof item==='string').slice(0,3).join('；'):'';
 return `${label}：${outcomeLabels[trial.state]??outcomeLabels.unknown}${timing?' · '+timing:''}${diagnostics?' · '+diagnostics:''}`;
};

/** Read-only view shared by the editor tooltip and the result-details drawer. */
export function createBrakingRiskView(risk,{showSensitivity=false}={}){
 const summary=summarizeBrakingRisk(risk),host=node('section','braking-risk');host.dataset.level=summary.level;host.dataset.score=summary.score??'unknown';host.dataset.scoreVersion=summary.scoreVersion;host.dataset.referenceState=summary.referenceOutcome.state;host.setAttribute('aria-label','双制动避碰时间轴与危险评分');
 const heading=node('div','braking-risk-heading'),value=node('div','braking-risk-score'),score=node('strong','',summary.score===null?'—':summary.score),caption=node('span','',' / 100');value.append(node('small','','制动危险评分'),node('div'));value.lastChild.append(score,caption);
 const description=node('div','braking-risk-verdict');description.append(node('strong','',summary.label));
 if(summary.level==='none')description.append(node('span','','当前轨迹未检测到基准碰撞'));
 else{description.append(node('span','braking-risk-full-minimum',`全力最小成功提前量：${finite(summary.requiredLeadTime)?seconds(summary.requiredLeadTime):'未记录成功'}`),node('span','braking-risk-moderate-minimum',`3 m/s² 最小成功提前量：${finite(summary.moderateRequiredLeadTime)?seconds(summary.moderateRequiredLeadTime):risk?.comparison?.model==='dual-braking-v1'?'未记录成功':'缺少对照评估'}`));}
 heading.append(value,description);host.append(heading);
 const meter=node('div','braking-risk-meter');meter.setAttribute('aria-hidden','true');if(summary.score!==null){const indicator=node('i');indicator.style.left=`${summary.score}%`;meter.append(indicator);}else meter.classList.add('is-unrated');const scale=node('div','braking-risk-scale');scale.append(node('span','','低危险 · 0'),node('span','','50'),node('span','','100 · 极端危险'));host.append(meter,scale,node('p','braking-risk-reason',summary.reason));
 const trials=summary.trials.filter(trial=>finite(trial.lead)&&trial.lead>0&&trial.lead<=10);
 host.dataset.baselineModel=risk?.baseline?.model??'recorded-ego-motion-v1';
 if(risk?.baseline?.model==='low-speed-signed-motion-v1')host.append(node('p','braking-risk-baseline','独立低速带方向模型 · 保留原始减速、停车及倒车；主车速度上限4.2 m/s（工程参数）。反应与制动不得跨越行驶方向切换点，结果与前向不减速模型分组统计。'));
 if(risk?.baseline?.model==='unbraked-route-v1')host.append(node('p','braking-risk-baseline',`不减速路线基准${risk.baseline.changed?'（已去除源主车减速）':''} · 首次碰撞 ${finite(risk.firstCollisionTime)?seconds(risk.firstCollisionTime):'未确认'}。制动指令时刻＝基准碰撞时刻－提前量；实际制动再加反应延迟。其他参与者时序保持不变。${risk.baseline.diagnostics?.length?' 基准诊断：'+risk.baseline.diagnostics.join('；'):''}`));
 if(trials.length){
  const figure=node('figure','braking-risk-timeline'),caption=node('figcaption','','制动提前量（相对基准碰撞时刻）');figure.append(caption);
  const width=440,left=18,right=18,start=Math.min(.8,...trials.map(trial=>trial.lead)),end=Math.max(2.2,...trials.map(trial=>trial.lead)),span=end-start,half=.05,x=lead=>left+(lead-start+half)/(span+2*half)*(width-left-right),chart=svg('svg',{viewBox:`0 0 ${width} 107`,role:'group','aria-label':'横轴为制动提前秒数；红色全力制动无法避撞，橙色仅全力可避撞，绿色两种制动均可避撞，灰色证据不足或时间不可用',class:'braking-risk-chart'}),patternId=`brake-unknown-${++serial}`,defs=svg('defs'),pattern=svg('pattern',{id:patternId,width:7,height:7,patternUnits:'userSpaceOnUse'});pattern.append(svg('rect',{width:7,height:7,fill:'#233c4a'}),svg('path',{d:'M-1 1L1 -1M0 7L7 0M6 8L8 6',stroke:'#526573','stroke-width':1}));defs.append(pattern);chart.append(defs,svg('rect',{x:left,y:27,width:width-left-right,height:33,rx:3,fill:`url(#${patternId})`}));
  const selected=node('p','braking-risk-trial-detail');selected.setAttribute('role','status');selected.setAttribute('aria-live','polite');let active=null;
  const show=(trial,element)=>{active?.classList.remove('is-active');active=element;active.classList.add('is-active');selected.replaceChildren(node('strong','',`提前 ${seconds(trial.lead)}：${labels[trial.state]}`),node('span','',detailText(trial.full,'全力制动')),node('span','',detailText(trial.moderate,'3 m/s² 制动')));if(trial.duplicate)selected.append(node('span','','同一时间点存在重复记录，暂不合并判定。'));};
  trials.forEach((trial,index)=>{
   // Each recorded experiment occupies at most a 0.1 s cell. Gaps stay hatched.
   const before=index?Math.max(0,(trial.lead-trials[index-1].lead)/2):half,after=index<trials.length-1?Math.max(0,(trials[index+1].lead-trial.lead)/2):half,a=trial.lead-Math.min(half,before),b=trial.lead+Math.min(half,after),label=`提前 ${seconds(trial.lead)}：${labels[trial.state]}。${detailText(trial.full,'全力制动')}。${detailText(trial.moderate,'3 m/s² 制动')}`,rect=svg('rect',{x:x(a)+.7,y:27,width:Math.max(1,x(b)-x(a)-1.4),height:33,rx:2,fill:palette[trial.state]??palette.unknown,tabindex:0,role:'button','aria-label':label,'data-lead':trial.lead,'data-state':trial.state,'data-full-state':trial.full?.state??'missing','data-moderate-state':trial.moderate?.state??'missing',class:'braking-risk-cell'});rect.append(svg('title',{},label));rect.addEventListener('pointerenter',()=>show(trial,rect));rect.addEventListener('focus',()=>show(trial,rect));rect.addEventListener('click',()=>show(trial,rect));rect.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();show(trial,rect);}});chart.append(rect);
   if(trial.state==='red')chart.append(svg('path',{d:`M${(x(a)+x(b))/2-3} 41l6 6m-6 0l6-6`,class:'braking-risk-symbol','pointer-events':'none'}));
   else if(trial.state==='green')chart.append(svg('path',{d:`M${(x(a)+x(b))/2-4} 44l3 3 5-6`,class:'braking-risk-symbol','pointer-events':'none'}));
   else chart.append(svg('text',{x:(x(a)+x(b))/2,y:47,'text-anchor':'middle',class:'braking-risk-symbol','pointer-events':'none'},trial.state==='orange'?'!':trial.state==='unavailable'?'–':'?'));
  });
  chart.append(svg('line',{x1:x(2),x2:x(2),y1:18,y2:63,class:'braking-risk-threshold','pointer-events':'none'}),svg('text',{x:x(2),y:12,'text-anchor':'middle',class:'braking-risk-threshold-label'},'2.0 s 阈值'));
  const ticks=[start,...[.8,1.2,1.6,2,2.2].filter(value=>value>start+.13&&value<end-.13),end].filter((value,index,array)=>!index||value-array[index-1]>.13);
  for(const tick of ticks){chart.append(svg('line',{x1:x(tick),x2:x(tick),y1:63,y2:67,class:'braking-risk-tick'}),svg('text',{x:x(tick),y:80,'text-anchor':'middle',class:'braking-risk-axis'},Number(tick.toFixed(2))));}
  chart.append(svg('text',{x:left,y:102,class:'braking-risk-axis'},'较晚制动'),svg('text',{x:width-right,y:102,'text-anchor':'end',class:'braking-risk-axis'},'更早制动 →（秒）'));
  figure.append(chart,selected);host.append(figure);const initial=trials.find(trial=>finite(summary.requiredLeadTime)&&Math.abs(trial.lead-summary.requiredLeadTime)<1e-6)??trials.find(trial=>Math.abs(trial.lead-2)<1e-6)??trials[0],element=[...chart.querySelectorAll('.braking-risk-cell')].find(item=>Number(item.dataset.lead)===initial.lead);show(initial,element);
  const legend=node('div','braking-risk-legend');for(const [state,label]of Object.entries(labels)){const item=node('span'),swatch=node('i');swatch.style.background=palette[state];item.append(swatch,document.createTextNode(label));legend.append(item);}host.append(legend);
 }else host.append(node('p','braking-risk-empty','没有可展示的制动试验，不补造时间点。'));
 if(showSensitivity&&trials.length){
  const detail=node('details','braking-risk-method'),reference=trials.find(trial=>Math.abs(trial.lead-2)<1e-6);
  detail.append(node('summary','','提前量敏感性与归类参考'));
  detail.append(node('p','',reference?'提前 2 s 判定：'+labels[reference.state]:'未记录提前 2 s 的成对试验，无法从邻近结果推定。'));
  const settings=[['全力减速度',risk.options?.deceleration,'m/s²'],['反应延迟',risk.options?.reactionTime,'s']].filter(([,value])=>finite(value));
  if(settings.length)detail.append(node('p','',settings.map(([label,value,unit])=>label+' '+value+' '+unit).join(' · ')));
  const ordered=[...trials].sort((a,b)=>a.lead-b.lead);
  const changes=ordered.slice(1).flatMap((trial,index)=>trial.state===ordered[index].state?[]:[seconds(ordered[index].lead)+' → '+seconds(trial.lead)+'：'+labels[ordered[index].state]+' → '+labels[trial.state]]);
  detail.append(node('p','',changes.length?changes.join('；'):'已扫描点的双制动结论一致。'));
  detail.append(node('p','','变化范围来自相邻试验点。场景正式类别还取决于执行有效性、危险目标和边缘条件。'));
  host.append(detail);
 }
 const formula=node('details','braking-risk-method'),method=node('summary','','双制动评分规则');formula.append(method,node('p','','每个色块对应同一实际提前量的两次试验：红色＝全力制动无法避撞；橙色＝全力制动能避免、3 m/s² 制动无法避免；绿色＝两种制动均能避免。未知或时间不可用显示灰色，不补造对照结果。'),node('p','','仅在两组均完整、一致地扫描 0.8–2.0 s（间隔不超过 0.1 s）且结果单调时评分：2.0 s 为绿色，按 3 m/s² 最小成功提前量映射到 0–49 分；为橙色，按全力最小成功提前量映射到 50–95 分；全力在窗口内全部失败为 100 分。分段内，越需要提前制动，分数越高。缺点、矛盾、旧单模型或非单调结果不评分。'),node('p','','分数是当前两种减速度、反应延迟、参与者轨迹及包围盒模型下的工程指标，不是事故概率，也不改写原始风险等级。“极端危险”仅指 2 秒全力制动窗口内未能避碰，不表示所有更早制动或其他避险行为都无效。'));host.append(formula);return host;
}
