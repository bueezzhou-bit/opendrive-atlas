import {unitText,displayUnit} from '/domain/scenario-display-units.js';
const node=(tag,text,className)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;};

/** Source XML is untrusted text. Never insert it using innerHTML. */
export function createDimensionEvidenceTooltip({onOpen=()=>{}}={}){
 const popup=node('div',undefined,'dimension-evidence-popup');popup.id='generalizationDimensionEvidence';popup.hidden=true;popup.tabIndex=-1;popup.setAttribute('role','dialog');popup.setAttribute('aria-modal','false');popup.setAttribute('aria-label','泛化维度的 XOSC 来源');document.body.append(popup);
 const events=new AbortController();let anchor=null,timer=null,suppress=false;
 function hide(){clearTimeout(timer);popup.hidden=true;anchor?.removeAttribute('aria-describedby');anchor=null;}
 function later(){clearTimeout(timer);timer=setTimeout(()=>{if(!popup.matches(':hover')&&!popup.contains(document.activeElement)&&!anchor?.matches(':hover')&&!anchor?.contains(document.activeElement))hide();},180);}
 function show(dimension,trigger){
  if(suppress)return;onOpen();hide();anchor=trigger;anchor.setAttribute('aria-describedby',popup.id);popup.replaceChildren();
  const header=node('header'),title=node('strong',dimension.label),close=node('button','×');close.type='button';close.setAttribute('aria-label','关闭');close.title='关闭';close.setAttribute('data-atlas-close','');close.onclick=()=>{const target=anchor?.querySelector('.gen-dimension-info');suppress=true;hide();target?.focus({preventScroll:true});queueMicrotask(()=>{suppress=false;});};header.append(title,close);popup.append(header);
  const evidence=dimension.sourceEvidence,unitStatus=({known:'根据引用字段确定',partial:'部分用途的单位未确定',mixed:'多种单位混用，请逐处核对',unknown:'单位未知，未按参数名称推断'})[evidence?.unitStatus]??'单位未知';
  popup.append(node('p',`类型：${dimension.source==='parameter'?dimension.type:dimension.integer?'整数属性':'数值属性'}${dimension.source==='parameter'&&dimension.integer?'（整数）':''} · 当前显示值：${unitText(dimension.value,dimension)} ${displayUnit(dimension)}（源文件值 ${dimension.value} ${dimension.unit}）`),node('p',`单位：${dimension.unit||'未确定'} · ${unitStatus}`));
  if(dimension.min!==undefined||dimension.max!==undefined)popup.append(node('p',`已有解析约束：${dimension.exclusiveMin?'(':'['}${dimension.min??'无下限'}, ${dimension.max??'无上限'}${dimension.exclusiveMax?')':']'}；不等同于建议泛化范围。`));
  const addSource=(source,heading)=>{const section=node('section');section.append(node('b',heading),node('p',`源文件第 ${source.line} 行 · ${source.path}${source.attribute?'/@'+source.attribute:''}`,'dimension-source-path'));const code=node('code',source.xml),pre=node('pre');pre.append(code);section.append(pre);if(source.truncated)section.append(node('p','声明较长，片段已截断；请到源文件查看完整约束。'));popup.append(section);return section;};
  for(const declaration of evidence?.declarations??[])addSource(declaration,`根声明${declaration.name!==dimension.parameterName?' / 别名':''}：${declaration.name}`);
  if(!evidence?.uses?.length)popup.append(node('p','未发现可归属到此根参数的字段引用，具体含义和单位需要工程师核对源文件。'));
  if(dimension.rateConvention)popup.append(node('p','此源文件使用负速度变化率：单位 m/s²，负值绝对值越大制动越强。沿用源文件约定，不代表所有 XOSC 的通用符号规则。'));
  for(const use of evidence?.uses??[]){const section=addSource(use,`${use.meaning}${use.reference?' · $'+use.reference:''}`);section.insertBefore(node('p',`参与者：${use.actor}${use.action?' · Action：'+use.action:''}${use.event?' · Event：'+use.event:''}${use.condition?' · Condition：'+use.condition:''}`),section.children[1]);section.append(node('p',`原始值：${use.rawValue} · 单位：${use.unit||'未确定'} · 依据：${use.basis}`));}
  popup.append(node('p','只读来源说明；修改泛化范围不会覆盖原文件。'));popup.hidden=false;
  const r=trigger.getBoundingClientRect(),leftSpace=Math.max(0,r.left-18),rightSpace=Math.max(0,innerWidth-r.right-18),desired=Math.min(490,innerWidth-16),sideSpace=Math.max(leftSpace,rightSpace);
  popup.style.width=`${sideSpace>=240?Math.min(desired,sideSpace):desired}px`;popup.style.maxHeight='calc(100vh - 24px)';
  let bounds=popup.getBoundingClientRect(),left,top;
  if(leftSpace>=bounds.width){left=r.left-bounds.width-10;top=Math.max(8,Math.min(innerHeight-bounds.height-8,r.top));}
  else if(rightSpace>=bounds.width){left=r.right+10;top=Math.max(8,Math.min(innerHeight-bounds.height-8,r.top));}
  else{left=Math.max(8,Math.min(innerWidth-bounds.width-8,r.left));const below=innerHeight-r.bottom-16,above=r.top-16,useBelow=below>=above;popup.style.maxHeight=`${Math.max(90,useBelow?below:above)}px`;bounds=popup.getBoundingClientRect();top=useBelow?r.bottom+8:Math.max(8,r.top-bounds.height-8);}
  popup.style.left=`${Math.max(8,left)}px`;popup.style.top=`${top}px`;
 }
 popup.addEventListener('pointerenter',()=>clearTimeout(timer));popup.addEventListener('pointerleave',later);popup.addEventListener('focusout',e=>{if(!popup.contains(e.relatedTarget)&&!anchor?.contains(e.relatedTarget))later();});
 document.addEventListener('pointerdown',e=>{if(!popup.contains(e.target)&&!anchor?.contains(e.target))hide();},{signal:events.signal});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!popup.hidden){e.preventDefault();e.stopPropagation();popup.querySelector('header button').click();}},{capture:true,signal:events.signal});
 document.addEventListener('scroll',e=>{if(!popup.contains(e.target)&&!popup.contains(document.activeElement))hide();},{capture:true,signal:events.signal});window.addEventListener('resize',hide,{signal:events.signal});
 return {bind(summary,dimension){const button=node('button','ⓘ','gen-dimension-info');button.type='button';button.setAttribute('aria-label',`${dimension.label} XOSC 字段来源`);button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-controls',popup.id);summary.append(button);summary.addEventListener('pointerenter',()=>show(dimension,summary));summary.addEventListener('pointerleave',later);button.addEventListener('focus',()=>show(dimension,summary));button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();show(dimension,summary);popup.focus({preventScroll:true});});},hide,dispose(){events.abort();hide();popup.remove();}};
}
